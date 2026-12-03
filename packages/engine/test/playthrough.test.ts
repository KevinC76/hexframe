import { describe, expect, it } from "vitest";
import { PRESET_SQUADS } from "../../content/src/index";
import { applyCommand, createGame } from "../src/engine";
import { eq } from "../src/hex";
import { attackOptions, legalMoves, pendingOptions } from "../src/queries";
import { nextRandom } from "../src/rng";
import type { Command, GameState, Side } from "../src/types";
import { content } from "./util";

/** A random-but-legal bot used to fuzz the engine through complete games. */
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

function checkInvariants(s: GameState) {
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

describe("R-FUZZ random legal playthroughs", () => {
  const runs: [string, number][] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): [string, number] => ["three-beacons", n]),
    ...[11, 12, 13, 14].map((n): [string, number] => ["deep-space", n]),
    ...[21, 22, 23, 24].map((n): [string, number] => ["lumen-lake", n]),
  ];
  for (const [scenarioId, seed] of runs) {
    it(`${scenarioId} seed ${seed}: game reaches the end with a winner and invariants hold`, () => {
      let { state } = createGame(content, scenarioId, { RED: PRESET_SQUADS.accord, BLUE: PRESET_SQUADS.dominion }, seed);
      let rs = seed * 7919;
      const r = () => {
        const [v, n] = nextRandom(rs);
        rs = n;
        return v;
      };
      let steps = 0;
      const ticks: Record<string, number> = {};
      while (state.status !== "ENDED" && steps < 3000) {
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
      expect(state.status).toBe("ENDED");
      expect(state.winner).not.toBeNull();
      expect(state.players.RED.vp + state.players.BLUE.vp).toBeGreaterThan(0);
      console.log(`${scenarioId} seed ${seed}: ${steps} steps, VP RED ${state.players.RED.vp} BLUE ${state.players.BLUE.vp}`);
    });
  }
});
