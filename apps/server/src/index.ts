/**
 * HEXFRAME realtime server: authoritative game host.
 * Clients send validated commands; the engine decides legality and rolls dice;
 * each player receives a redacted view (no opponent hand, no deck order, no RNG seed).
 */
import { createHash, randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { CONTENT } from "@hexframe/content";
import {
  applyCommand,
  ClientMessage,
  createGame,
  DEFAULT_OPTIONS,
  type MatchOptions,
  other,
  redactFor,
  validateSquad,
  type GameEvent,
  type GameState,
  type Side,
  type SquadInput,
} from "@hexframe/engine";
import { Server, type Socket } from "socket.io";
import { persist } from "./persistence";

const PORT = Number(process.env.SERVER_PORT ?? 4000);
const ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

interface Seat {
  name: string;
  tokenHash: string;
  socketId: string | null;
}

interface Room {
  code: string;
  scenarioId: string;
  options: MatchOptions;
  seats: Partial<Record<Side, Seat>>;
  squads: Partial<Record<Side, SquadInput>>;
  state: GameState | null;
  matchId: string | null;
  expiresAt: number;
}

const rooms = new Map<string, Room>();
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

function newCode(): string {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    if (!rooms.has(code)) return code;
  }
}

const httpServer = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server(httpServer, {
  cors: { origin: ORIGIN, methods: ["GET", "POST"] },
  maxHttpBufferSize: 16 * 1024, // commands are tiny; refuse large payloads
});

// ───────────── helpers ─────────────

function lobbyView(room: Room) {
  return {
    code: room.code,
    scenarioId: room.scenarioId,
    options: room.options,
    seats: {
      RED: room.seats.RED ? { name: room.seats.RED.name, connected: !!room.seats.RED.socketId } : null,
      BLUE: room.seats.BLUE ? { name: room.seats.BLUE.name, connected: !!room.seats.BLUE.socketId } : null,
    },
    squadsReady: { RED: !!room.squads.RED, BLUE: !!room.squads.BLUE },
    started: !!room.state,
  };
}

function broadcast(room: Room, events: GameEvent[] = []) {
  for (const side of ["RED", "BLUE"] as const) {
    const sid = room.seats[side]?.socketId;
    if (!sid) continue;
    io.to(sid).emit("room:update", {
      lobby: lobbyView(room),
      you: side,
      state: room.state ? redactFor(room.state, side) : null,
      events, // events never contain card identities or RNG state
    });
  }
}

function seatOf(room: Room, socket: Socket): Side | null {
  if (room.seats.RED?.socketId === socket.id) return "RED";
  if (room.seats.BLUE?.socketId === socket.id) return "BLUE";
  return null;
}

/** Simple token bucket per socket: 20 messages, refilling 10/second. */
function rateLimiter() {
  let tokens = 20;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(20, tokens + ((now - last) / 1000) * 10);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

type Ack = (res: { ok: true; [k: string]: unknown } | { ok: false; error: string }) => void;
const safeAck = (ack: unknown): Ack => (typeof ack === "function" ? (ack as Ack) : () => {});

// ───────────── socket handlers ─────────────

io.on("connection", (socket) => {
  const allow = rateLimiter();
  let roomCode: string | null = null;

  const guard = <T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, payload: unknown, ack: Ack): T | null => {
    if (!allow()) {
      ack({ ok: false, error: "Too many requests; slow down." });
      return null;
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      ack({ ok: false, error: "Invalid request." });
      return null;
    }
    return parsed.data;
  };

  socket.on("room:create", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.createRoom, payload, ack);
    if (!data) return;
    if (!CONTENT.scenarios[data.scenarioId]) return ack({ ok: false, error: "Unknown scenario." });
    const token = randomUUID();
    const room: Room = {
      code: newCode(),
      scenarioId: data.scenarioId,
      // New rooms play a fresh board every match; the creator can switch back to the original layout.
      options: { ...DEFAULT_OPTIONS, layout: "RANDOM", terrain: "RANDOM" },
      seats: { RED: { name: data.displayName, tokenHash: hashToken(token), socketId: socket.id } },
      squads: {},
      state: null,
      matchId: null,
      expiresAt: Date.now() + ROOM_TTL_MS,
    };
    rooms.set(room.code, room);
    roomCode = room.code;
    await persist.roomCreated(room.code, room.scenarioId, new Date(room.expiresAt), "RED", data.displayName, room.seats.RED!.tokenHash);
    ack({ ok: true, code: room.code, side: "RED", playerToken: token });
    broadcast(room);
  });

  socket.on("room:join", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.joinRoom, payload, ack);
    if (!data) return;
    const room = rooms.get(data.code);
    if (!room) return ack({ ok: false, error: "Room not found." });
    if (room.seats.BLUE) return ack({ ok: false, error: "Room is full." });
    const token = randomUUID();
    room.seats.BLUE = { name: data.displayName, tokenHash: hashToken(token), socketId: socket.id };
    roomCode = room.code;
    await persist.seatJoined(room.code, "BLUE", data.displayName, room.seats.BLUE.tokenHash);
    ack({ ok: true, code: room.code, side: "BLUE", playerToken: token });
    broadcast(room);
  });

  socket.on("room:resume", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.resume, payload, ack);
    if (!data) return;
    const room = rooms.get(data.code) ?? (await persist.loadRoom(data.code));
    if (!room) return ack({ ok: false, error: "Room not found." });
    rooms.set(room.code, room);
    const h = hashToken(data.playerToken);
    const side = (["RED", "BLUE"] as const).find((s) => room.seats[s]?.tokenHash === h);
    if (!side) return ack({ ok: false, error: "Seat not found for this browser." });
    room.seats[side]!.socketId = socket.id;
    roomCode = room.code;
    ack({ ok: true, code: room.code, side });
    broadcast(room);
  });

  // Only the room creator (RED) may pick the map, and only before anyone locks in a squad.
  socket.on("room:setScenario", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.setScenario, payload, ack);
    if (!data) return;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room || seatOf(room, socket) !== "RED") return ack({ ok: false, error: "Only the room creator can choose the map." });
    if (!CONTENT.scenarios[data.scenarioId]) return ack({ ok: false, error: "Unknown map." });
    if (room.state || room.squads.RED || room.squads.BLUE) return ack({ ok: false, error: "The map is locked once a squad is ready." });
    room.scenarioId = data.scenarioId;
    await persist.scenarioChanged(room.code, room.scenarioId);
    ack({ ok: true });
    broadcast(room);
  });

  // Squad size, objective mode and layout: creator only, locked once a squad is ready.
  socket.on("room:setOptions", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.setOptions, payload, ack);
    if (!data) return;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room || seatOf(room, socket) !== "RED") return ack({ ok: false, error: "Only the room creator can change match settings." });
    if (room.state || room.squads.RED || room.squads.BLUE) return ack({ ok: false, error: "Settings are locked once a squad is ready." });
    room.options = data;
    await persist.optionsChanged(room.code, room.options);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on("squad:submit", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const data = guard(ClientMessage.submitSquad, payload, ack);
    if (!data) return;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    const side = room ? seatOf(room, socket) : null;
    if (!room || !side) return ack({ ok: false, error: "Join a room first." });
    if (room.state) return ack({ ok: false, error: "The match already started." });
    const errors = validateSquad(CONTENT, { ...CONTENT.scenarios[room.scenarioId]!, squadSize: room.options.squadSize }, data);
    if (errors.length) return ack({ ok: false, error: errors.join(" ") });
    room.squads[side] = data;
    await persist.squadSubmitted(room.code, side, data);
    ack({ ok: true });
    if (room.squads.RED && room.squads.BLUE) {
      const seed = randomInt(1, 2 ** 31 - 1);
      const { state, events } = createGame(CONTENT, room.scenarioId, { RED: room.squads.RED, BLUE: room.squads.BLUE }, seed, room.options);
      room.state = state;
      room.matchId = await persist.matchStarted(room.code, seed, state, events);
      broadcast(room, events);
    } else {
      broadcast(room);
    }
  });

  socket.on("game:command", async (payload, rawAck) => {
    const ack = safeAck(rawAck);
    const command = guard(ClientMessage.command, payload, ack);
    if (!command) return;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    const side = room ? seatOf(room, socket) : null;
    if (!room || !side || !room.state) return ack({ ok: false, error: "No match in progress." });
    const res = applyCommand(CONTENT, room.state, side, command);
    if (!res.ok) return ack({ ok: false, error: res.error });
    room.state = res.state;
    await persist.eventsAppended(room.matchId, res.state, res.events);
    broadcast(room, res.events); // before the ack, so the sender's view is fresh when its ack arrives
    ack({ ok: true });
  });

  socket.on("disconnect", () => {
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room) return;
    const side = seatOf(room, socket);
    if (side) {
      room.seats[side]!.socketId = null;
      const opp = room.seats[other(side)]?.socketId;
      if (opp) io.to(opp).emit("room:update", { lobby: lobbyView(room), you: other(side), state: room.state ? redactFor(room.state, other(side)) : null, events: [] });
    }
  });
});

// Expire idle rooms.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) if (room.expiresAt < now) rooms.delete(code);
}, 60_000).unref();

httpServer.listen(PORT, () => {
  console.log(`HEXFRAME server listening on :${PORT} (persistence: ${persist.enabled ? "postgres" : "memory"})`);
});

export type { Room };
