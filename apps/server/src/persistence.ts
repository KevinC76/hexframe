/**
 * Optional Postgres persistence. When DATABASE_URL is unset, every call is a no-op
 * and rooms live in memory only. Failures are logged and never crash a match.
 */
import { getDb } from "@hexframe/db";
import { DEFAULT_OPTIONS, type GameEvent, type GameState, type MatchOptions, type Side, type SquadInput } from "@hexframe/engine";
import type { Room } from "./index";

const db = getDb();
const SNAPSHOT_EVERY = 1; // POC: snapshot after every command for simple resume

async function safe<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  if (!db) return null;
  try {
    return await fn();
  } catch (e) {
    console.error(`[persistence] ${label} failed:`, e instanceof Error ? e.message : e);
    return null;
  }
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

export const persist = {
  enabled: !!db,

  roomCreated: (code: string, scenarioId: string, expiresAt: Date, side: Side, name: string, tokenHash: string) =>
    safe("roomCreated", () =>
      db!.room.create({
        data: { code, scenarioId, expiresAt, seats: { create: { side, displayName: name, playerTokenHash: tokenHash, connected: true } } },
      }),
    ),

  scenarioChanged: (code: string, scenarioId: string) =>
    safe("scenarioChanged", () => db!.room.update({ where: { code }, data: { scenarioId } })),

  optionsChanged: (code: string, options: MatchOptions) =>
    safe("optionsChanged", () => db!.room.update({ where: { code }, data: { options: json(options) } })),

  seatJoined: (code: string, side: Side, name: string, tokenHash: string) =>
    safe("seatJoined", async () => {
      const room = await db!.room.findUniqueOrThrow({ where: { code } });
      await db!.roomSeat.create({ data: { roomId: room.id, side, displayName: name, playerTokenHash: tokenHash, connected: true } });
      await db!.room.update({ where: { id: room.id }, data: { status: "DRAFT" } });
    }),

  squadSubmitted: (code: string, side: Side, squad: SquadInput) =>
    safe("squadSubmitted", async () => {
      const room = await db!.room.findUniqueOrThrow({ where: { code } });
      await db!.squadSelection.upsert({
        where: { roomId_side: { roomId: room.id, side } },
        update: { unitIds: squad.unitIds, deckCardIds: squad.deck },
        create: { roomId: room.id, side, unitIds: squad.unitIds, deckCardIds: squad.deck },
      });
    }),

  matchStarted: async (code: string, seed: number, state: GameState, events: GameEvent[]): Promise<string | null> =>
    safe("matchStarted", async () => {
      const room = await db!.room.update({ where: { code }, data: { status: "PLAYING" } });
      const match = await db!.match.create({ data: { roomId: room.id, rngSeed: seed } });
      await db!.matchEvent.createMany({ data: events.map((e) => ({ matchId: match.id, seq: Number(e.seq), type: e.t, payload: json(e) })) });
      await db!.matchSnapshot.create({ data: { matchId: match.id, seq: state.seq, state: json(state) } });
      return match.id;
    }),

  eventsAppended: (matchId: string | null, state: GameState, events: GameEvent[]) =>
    safe("eventsAppended", async () => {
      if (!matchId || !events.length) return;
      await db!.matchEvent.createMany({ data: events.map((e) => ({ matchId, seq: Number(e.seq), type: e.t, payload: json(e) })) });
      if (state.seq % SNAPSHOT_EVERY === 0 || state.status === "ENDED")
        await db!.matchSnapshot.upsert({
          where: { matchId_seq: { matchId, seq: state.seq } },
          update: { state: json(state) },
          create: { matchId, seq: state.seq, state: json(state) },
        });
      if (state.status === "ENDED") {
        await db!.match.update({
          where: { id: matchId },
          data: { endedAt: new Date(), winnerSide: state.winner, finalVp: { RED: state.players.RED.vp, BLUE: state.players.BLUE.vp } },
        });
      }
    }),

  /** Rebuild a room after a server restart (latest snapshot). */
  loadRoom: async (code: string): Promise<Room | null> =>
    (await safe("loadRoom", async () => {
      const r = await db!.room.findUnique({
        where: { code },
        include: { seats: true, squads: true, matches: { orderBy: { startedAt: "desc" }, take: 1, include: { snapshots: { orderBy: { seq: "desc" }, take: 1 } } } },
      });
      if (!r || r.expiresAt.getTime() < Date.now()) return null;
      const match = r.matches[0];
      const room: Room = {
        code: r.code,
        scenarioId: r.scenarioId,
        options: { ...DEFAULT_OPTIONS, ...((r.options as Partial<MatchOptions> | null) ?? {}) },
        seats: Object.fromEntries(r.seats.map((s) => [s.side, { name: s.displayName, tokenHash: s.playerTokenHash, socketId: null }])),
        squads: Object.fromEntries(r.squads.map((s) => [s.side, { unitIds: s.unitIds as string[], deck: s.deckCardIds as string[] }])),
        state: (match?.snapshots[0]?.state as unknown as GameState) ?? null,
        matchId: match?.id ?? null,
        expiresAt: r.expiresAt.getTime(),
      };
      return room;
    })) ?? null,
};
