/**
 * End-to-end smoke test against a running server (default http://localhost:4000).
 * Two clients create/join a room, submit squads, and play a full match with a
 * random-but-legal bot, checking redaction, validation and resume along the way.
 *   pnpm --filter @hexframe/server smoke
 */
import { CONTENT, PRESET_SQUADS, presetSquad } from "@hexframe/content";
import { attackOptions, eq, legalMoves, pendingOptions, type Command, type GameState, type Side } from "@hexframe/engine";
import { io, type Socket } from "socket.io-client";

const URL = process.env.SMOKE_URL ?? "http://localhost:4000";
type Ack = { ok: boolean; error?: string; [k: string]: unknown };
type Update = { you: Side; state: GameState | null; lobby: { scenarioId: string; options?: { squadSize: number } } };

function client() {
  const s = io(URL, { transports: ["websocket"], forceNew: true });
  let latest: Update | null = null;
  s.on("room:update", (u: Update) => (latest = u));
  const call = (ev: string, p: unknown) => new Promise<Ack>((res) => s.timeout(5000).emit(ev, p, (e: Error | null, r: Ack) => res(e ? { ok: false, error: "timeout" } : r)));
  return { s, call, latest: () => latest };
}

const assert = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
  console.log(`  ✓ ${msg}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bot(s: GameState, side: Side, step: number): Command {
  const p = s.pending;
  if (p?.kind === "FORCED_MOVE") return { type: "FORCED_MOVE", path: [] };
  if (p?.kind === "RESPONSE_WINDOW") {
    const o = pendingOptions(CONTENT, s, side)[0];
    return o && step % 2 ? { type: "RESPOND", sourceUnitId: o.sourceUnitId, abilityId: o.abilityId, cardId: o.cardId } : { type: "PASS" };
  }
  const act = s.activation!;
  const u = s.units[act.unitId]!;
  const onBase = !!u.hex && (eq(u.hex, s.bases.RED) || eq(u.hex, s.bases.BLUE));
  if (!act.advanceUsed) {
    const m = legalMoves(CONTENT, s, "ADVANCE");
    if (m.length) return { type: "ADVANCE", to: m[step % m.length]!.hex };
  }
  if (!act.primaryUsed) {
    const a = attackOptions(CONTENT, s)[0];
    if (a) return a.aoe ? { type: "ATTACK", ...a.source, aoeRotation: a.aoe[0]!.rotation } : { type: "ATTACK", ...a.source, targetIds: [a.targetIds[0]!] };
    if (onBase) {
      const d = legalMoves(CONTENT, s, "DASH")[0];
      if (d) return { type: "DASH", to: d.hex };
    }
    return { type: "ENERGIZE" };
  }
  return { type: "END_ACTIVATION" };
}

async function main() {
  console.log(`Smoke test against ${URL}`);
  const A = client();
  const B = client();
  await sleep(300);

  const bad = await A.call("room:create", { displayName: "<script>", scenarioId: "three-beacons" });
  assert(!bad.ok, "rejects invalid display names");

  const created = await A.call("room:create", { displayName: "Nova", scenarioId: "three-beacons" });
  assert(created.ok && typeof created.code === "string", `room created (${created.code})`);
  const joined = await B.call("room:join", { code: created.code, displayName: "Vega" });
  assert(joined.ok && joined.side === "BLUE", "second player joined as BLUE");
  const third = client();
  await sleep(200);
  assert(!(await third.call("room:join", { code: created.code, displayName: "Extra" })).ok, "room rejects a third player");
  third.s.close();

  const MAP = process.env.SMOKE_MAP ?? "lumen-lake";
  assert(!(await B.call("room:setScenario", { scenarioId: MAP })).ok, "only the room creator may change the map");
  assert(!(await A.call("room:setScenario", { scenarioId: "nowhere" })).ok, "rejects unknown maps");
  assert((await A.call("room:setScenario", { scenarioId: MAP })).ok, `creator switched the map to ${MAP}`);
  await sleep(200);
  assert(B.latest()?.lobby.scenarioId === MAP, "the joining player sees the new map");

  const SIZE = Number(process.env.SMOKE_SIZE ?? 4) as 3 | 4 | 5;
  const OPTIONS = { squadSize: SIZE, mode: process.env.SMOKE_MODE ?? "SALVAGE", layout: "RANDOM" };
  assert(!(await B.call("room:setOptions", OPTIONS)).ok, "only the room creator may change match settings");
  assert(!(await A.call("room:setOptions", { ...OPTIONS, squadSize: 7 })).ok, "rejects an invalid squad size");
  assert((await A.call("room:setOptions", OPTIONS)).ok, `creator set ${SIZE}v${SIZE} ${OPTIONS.mode} RANDOM`);
  await sleep(200);
  assert(B.latest()?.lobby.options?.squadSize === SIZE, "the joining player sees the match settings");
  assert(!(await A.call("squad:submit", presetSquad("accord", SIZE === 3 ? 4 : 3))).ok, "rejects a squad of the wrong size");

  const illegal = await A.call("squad:submit", { unitIds: ["ma-lancer", "ma-lancer", "ma-bastion"], deck: PRESET_SQUADS.accord.deck });
  assert(!illegal.ok, "rejects an illegal squad");
  assert((await A.call("squad:submit", presetSquad("accord", SIZE))).ok, "RED squad accepted");
  assert(!(await A.call("room:setScenario", { scenarioId: "three-beacons" })).ok, "map is locked once a squad is ready");
  assert(!(await A.call("room:setOptions", OPTIONS)).ok, "settings are locked once a squad is ready");
  assert((await B.call("squad:submit", presetSquad("dominion", SIZE))).ok, "BLUE squad accepted");
  await sleep(300);

  const ua = A.latest()!;
  const ub = B.latest()!;
  assert(ua.state && ub.state, "both players received the game state");
  assert(ua.state!.scenarioId === MAP, `match started on ${MAP}`);
  assert(Object.keys(ua.state!.units).length === SIZE * 2, `${SIZE * 2} units on the field`);
  assert(ua.state!.match?.mode === OPTIONS.mode, `match mode is ${OPTIONS.mode}`);
  assert(ua.state!.players.BLUE.hand.every((c) => c === "hidden"), "RED cannot see BLUE's hand");
  assert(ub.state!.players.RED.hand.every((c) => c === "hidden"), "BLUE cannot see RED's hand");
  assert(ua.state!.rng === 0 && ua.state!.players.RED.deck.every((c) => c === "hidden"), "RNG seed and deck order are hidden");

  const notYours = ua.state!.activation!.side === "RED" ? B : A;
  assert(!(await notYours.call("game:command", { type: "ENERGIZE" })).ok, "rejects commands from the inactive player");
  assert(!(await A.call("game:command", { type: "TELEPORT" })).ok, "rejects unknown command types");

  // Resume: a fresh socket with RED's token regains the seat.
  const A2 = client();
  await sleep(200);
  const resumed = await A2.call("room:resume", { code: created.code, playerToken: created.playerToken });
  assert(resumed.ok && resumed.side === "RED", "seat resumed with the stored token");
  A.s.close();
  const players: Record<Side, ReturnType<typeof client>> = { RED: A2, BLUE: B };
  await sleep(200);

  let steps = 0;
  let cur = players.RED.latest()!.state!;
  for (; steps < 4000 && cur.status !== "ENDED"; steps++) {
    const side = cur.pending ? cur.pending.awaiting : cur.activation!.side;
    // Wait until this player's view has caught up with the latest state.
    for (let i = 0; i < 200 && (players[side].latest()?.state?.seq ?? -1) < cur.seq; i++) await sleep(5);
    const view = players[side].latest()!.state!;
    const cmd = bot(view, side, steps);
    let r = await players[side].call("game:command", cmd);
    while (!r.ok && /slow down/.test(r.error ?? "")) {
      await sleep(250); // respect the server's rate limit
      r = await players[side].call("game:command", cmd);
    }
    if (!r.ok) throw new Error(`step ${steps}: ${cmd.type} rejected: ${r.error}`);
    cur = players[side].latest()!.state!;
  }
  const final = players.BLUE.latest()!.state!;
  assert(final.status === "ENDED", `full match finished in ${steps} commands — winner ${final.winner} (RED ${final.players.RED.vp} / BLUE ${final.players.BLUE.vp} VP)`);
  A2.s.close();
  B.s.close();
  console.log("SMOKE TEST PASSED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
