import { expect } from "vitest";
import { PRESET_SQUADS, presetSquad } from "../../content/src/index";
import { applyCommand, createGame } from "../src/engine";
import { eq } from "../src/hex";
import { attackOptions, legalMoves, pendingOptions } from "../src/queries";
import { nextRandom } from "../src/rng";
import type { MatchOptions } from "../src/setup";
import type { Command, GameState, Side } from "../src/types";
import { content } from "./util";

export /** A random-but-legal bot used to fuzz the engine through complete games. */
function botCommand(s: GameState, side: Side, r: () => number): Command {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
  const p = s.pending;
  if (p?.kind === "FORCED_MOVE") return { type: "FORCED_MOVE", path: [] };
  if (p?.kind === "RESPONSE_WINDOW") {
    const opts = pendingOptions(content, s, side);
    if (opts.length && r() < 0.5) {
      const o = pick(opts);
      return { type: "RESPOND", sourceUnitId: o.sourceUnitId, abilityId: o.abilityId, cardId: o.cardId };
    }
    return { type: "PASS" };
  }
  const act = s.activation!;
  const u = s.units[act.unitId]!;
  const onBase = u.hex && (eq(u.hex, s.bases.RED) || eq(u.hex, s.bases.BLUE));
  if (!act.advanceUsed && (onBase || r() < 0.6)) {
    const moves = legalMoves(content, s, "ADVANCE");
    if (moves.length) return { type: "ADVANCE", to: pick(moves).hex };
  }
  if (!act.primaryUsed) {
    const atks = attackOptions(content, s);
    if (atks.length && r() < 0.8) {
      const a = pick(atks);
      if (a.aoe) return { type: "ATTACK", ...a.source, aoeRotation: pick(a.aoe).rotation };
      return { type: "ATTACK", ...a.source, targetIds: [pick(a.targetIds)] };
    }
    if (onBase) {
      const d = legalMoves(content, s, "DASH");
      if (d.length) return { type: "DASH", to: pick(d).hex };
    }
    return { type: "ENERGIZE" };
  }
  return { type: "END_ACTIVATION" };
}

export function checkInvariants(s: GameState) {
  const occupied = new Set<string>();
  for (const u of Object.values(s.units)) {
    expect(u.hp).toBeGreaterThan(0);
    if (u.hex) {
      const k = `${u.hex.q},${u.hex.r}`;
      expect(occupied.has(k)).toBe(false);
      occupied.add(k);
    }
  }
}


/** Plays a whole game with the random bot and returns the final state. */
export function playToEnd(scenarioId: string, seed: number, options?: MatchOptions): GameState {
  const squads = options
    ? { RED: presetSquad("accord", options.squadSize), BLUE: presetSquad("dominion", options.squadSize) }
    : { RED: PRESET_SQUADS.accord, BLUE: PRESET_SQUADS.dominion };
  let { state } = createGame(content, scenarioId, squads, seed, options);
  let rs = seed * 7919;
  const r = () => {
    const [v, n] = nextRandom(rs);
    rs = n;
    return v;
  };
  let steps = 0;
  const ticks: Record<string, number> = {};
  while (state.status !== "ENDED" && steps < 4000) {
    const side = state.pending ? state.pending.awaiting : state.activation!.side;
    const cmd = botCommand(state, side, r);
    const res = applyCommand(content, state, side, cmd);
    if (!res.ok) throw new Error(`step ${steps}: ${cmd.type} rejected: ${res.error}`);
    state = res.state;
    checkInvariants(state);
    for (const u of Object.values(state.units)) {
      expect(u.tick).toBeGreaterThanOrEqual(ticks[u.id] ?? 0);
      ticks[u.id] = u.tick;
    }
    steps++;
  }
  return state;
}
