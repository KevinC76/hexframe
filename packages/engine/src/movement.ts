import {
  elevationAt,
  enemyBlockerAt,
  engagedWith,
  hasPassive,
  hexAt,
  isOccupiedForEnding,
  terrainAt,
} from "./board";
import { eq, key, neighbors } from "./hex";
import type { ContentPack, GameState, Hex, UnitState } from "./types";

export interface MoveOptions {
  /** Base distance before modifiers (Advance = 3 + Speed, Dash = 2, "Move N" = N). */
  distance: number;
  ignoreEngagement?: boolean;
}

export interface Reach {
  hex: Hex;
  cost: number;
  path: Hex[];
}

/** Movement budget after start-of-move penalties (Engagement, Water, Debris). */
export function moveBudget(content: ContentPack, state: GameState, u: UnitState, opts: MoveOptions): number {
  if (!u.hex) return 0;
  let budget = opts.distance;
  if (!opts.ignoreEngagement && engagedWith(state, u).length > 0) budget -= 1;
  if (!hasPassive(content, u, "HOVER")) {
    const t = terrainAt(state, u.hex);
    if (t === "WATER" || t === "DEBRIS") budget -= 1;
  }
  return Math.max(0, budget);
}

/**
 * All legal end hexes for a move action, with the cheapest path to each.
 * Implements: enemies block, allies pass, can't end occupied/on start/on impassable,
 * climbing costs +1 per level, descending is free, Jump from elevated start, Hover.
 */
export function reachable(
  content: ContentPack,
  state: GameState,
  u: UnitState,
  opts: MoveOptions,
): Map<string, Reach> {
  const out = new Map<string, Reach>();
  if (!u.hex) return out;
  const budget = moveBudget(content, state, u, opts);
  const hover = hasPassive(content, u, "HOVER");
  const startElev = elevationAt(state, u.hex);
  const jumping = startElev > 0;

  interface Node {
    hex: Hex;
    cost: number;
    ref: number; // jump reference elevation, or current elevation when walking
    path: Hex[];
  }
  const best = new Map<string, number>();
  const queue: Node[] = [{ hex: u.hex, cost: 0, ref: startElev, path: [u.hex] }];

  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    for (const n of neighbors(cur.hex)) {
      const cell = hexAt(state, n);
      if (!cell) continue;
      if (cell.terrain === "IMPASSABLE" && !hover) continue;
      const elev = cell.elevation;
      // Enemy pieces block, unless we are jumping over them at a lower elevation.
      if (enemyBlockerAt(state, u.side, n) && !(jumping && elev < cur.ref)) continue;

      let step = 1;
      let ref = cur.ref;
      if (!hover) {
        if (jumping) {
          step += Math.max(0, elev - cur.ref);
          ref = Math.max(cur.ref, elev);
        } else {
          step += Math.max(0, elev - elevationAt(state, cur.hex));
          ref = elev;
        }
      }
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = `${key(n)}|${ref}`;
      if ((best.get(k) ?? Infinity) <= cost) continue;
      best.set(k, cost);
      const path = [...cur.path, n];
      queue.push({ hex: n, cost, ref, path });

      const canEnd =
        !eq(n, u.hex) && cell.terrain !== "IMPASSABLE" && !isOccupiedForEnding(state, n, u.id);
      if (canEnd) {
        const prev = out.get(key(n));
        if (!prev || prev.cost > cost) out.set(key(n), { hex: n, cost, path });
      }
    }
  }
  return out;
}
