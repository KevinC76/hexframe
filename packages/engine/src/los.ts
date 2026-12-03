import { baseOwnerAt, elevationAt, garrisonAt, unitAt } from "./board";
import { distance, eq, linePair } from "./hex";
import type { GameState, Hex, Side } from "./types";

export interface LosOptions {
  /** Area-of-effect attacks ignore units and Garrisons for LoS. */
  ignorePieces?: boolean;
}

/**
 * Line of Sight from `from` to `to` for the acting `side`.
 * - Adjacent hexes never need LoS.
 * - Blocked by terrain higher than both ends.
 * - Blocked by enemy units / Garrisons / structures at the same elevation as both ends.
 * - When the ends differ in elevation, also blocked by terrain or enemies at an
 *   elevation equal to the higher end.
 * - Allies never block.
 * - When the line runs exactly along a hex edge the acting player chooses the side,
 *   so LoS is clear if either candidate line is clear.
 */
export function hasLos(state: GameState, side: Side, from: Hex, to: Hex, opts: LosOptions = {}): boolean {
  if (distance(from, to) <= 1) return true;
  const ea = elevationAt(state, from);
  const et = elevationAt(state, to);
  const hi = Math.max(ea, et);
  const differ = ea !== et;

  const blocked = (h: Hex): boolean => {
    const e = elevationAt(state, h);
    if (e > hi) return true;
    if (differ && e >= hi) return true;
    if (opts.ignorePieces) {
      // Structures still block AoE.
      const b = baseOwnerAt(state, h);
      return !!b && b !== side && (differ ? e === hi : e === ea);
    }
    const enemyHere =
      (() => {
        const u = unitAt(state, h);
        if (u && u.side !== side) return true;
        const g = garrisonAt(state, h);
        if (g && g.side !== side) return true;
        const b = baseOwnerAt(state, h);
        return !!b && b !== side;
      })();
    if (!enemyHere) return false;
    return differ ? e === hi : e === ea;
  };

  const clear = (line: Hex[]) => line.filter((h) => !eq(h, from) && !eq(h, to)).every((h) => !blocked(h));
  const [a, b] = linePair(from, to);
  return clear(a) || clear(b);
}
