"use client";
/**
 * Dev/test-only hooks for Playwright (never installed in production builds).
 * `__hexframe.step()` plays one sensible command for the local player: it walks toward
 * the nearest enemy and attacks when possible, so e2e tests can reach combat quickly.
 */
import { CONTENT } from "@hexframe/content";
import { attackOptions, distance, eq, legalMoves, pendingOptions, type Command, type GameState } from "@hexframe/engine";
import { computeHighlights, isMyTurn, onHexClick, sendCommand } from "./interaction";
import { useGame } from "./store";

function botCommand(s: GameState, side: "RED" | "BLUE", prefer?: "MELEE" | "RANGED"): Command {
  const p = s.pending;
  if (p?.kind === "FORCED_MOVE") return { type: "FORCED_MOVE", path: [] };
  if (p?.kind === "RESPONSE_WINDOW") return { type: "PASS" };
  void pendingOptions;
  const act = s.activation!;
  const u = s.units[act.unitId]!;
  const enemies = Object.values(s.units).filter((x) => x.side !== side && x.hex);
  const near = (h: { q: number; r: number }) => Math.min(99, ...enemies.map((e) => distance(e.hex!, h)));
  const atks = attackOptions(CONTENT, s).filter((o) => !o.aoe && o.targetIds.length);
  const pick =
    atks.find((o) => (prefer === "MELEE" ? o.weapon.range <= 1 : prefer === "RANGED" ? o.weapon.range > 1 : true)) ?? atks[0];
  if (!act.primaryUsed && pick) return { type: "ATTACK", ...pick.source, targetIds: [pick.targetIds[0]!] };
  if (!act.advanceUsed) {
    const moves = legalMoves(CONTENT, s, "ADVANCE").sort((a, b) => near(a.hex) - near(b.hex));
    if (moves[0]) return { type: "ADVANCE", to: moves[0].hex };
  }
  const onBase = !!u.hex && (eq(u.hex, s.bases.RED) || eq(u.hex, s.bases.BLUE));
  if (!act.primaryUsed) {
    if (onBase) {
      const d = legalMoves(CONTENT, s, "DASH")[0];
      if (d) return { type: "DASH", to: d.hex };
    }
    return { type: "ENERGIZE" };
  }
  return { type: "END_ACTIVATION" };
}

export function installDevtools() {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return;
  (window as unknown as { __hexframe: unknown }).__hexframe = {
    myTurn: () => {
      const { state, you } = useGame.getState();
      return isMyTurn(state, you);
    },
    status: () => useGame.getState().state?.status,
    /** Click the first highlighted Advance hex through the real click handler; returns false if none. */
    clickFirstMove: () => {
      const { state, you, mode } = useGame.getState();
      const hl = computeHighlights(state, you, mode);
      const first = [...hl.moves.keys()][0];
      if (!first) return false;
      const [q, r] = first.split(",").map(Number) as [number, number];
      onHexClick({ q, r });
      return true;
    },
    lastAttackKind: () => useGame.getState().attacks.at(-1)?.kind ?? null,
    lastAttack: () => {
      const a = useGame.getState().attacks.at(-1);
      return a ? { kind: a.kind, weaponId: a.weaponId ?? null, born: a.born } : null;
    },
    async step(prefer?: "MELEE" | "RANGED") {
      const { state, you } = useGame.getState();
      if (!state || !you || !isMyTurn(state, you)) return null;
      const cmd = botCommand(state, you, prefer);
      await sendCommand(cmd);
      const err = useGame.getState().error;
      return err ? `REJECTED ${cmd.type}: ${err}` : cmd.type;
    },
  };
}
