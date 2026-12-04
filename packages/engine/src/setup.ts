/**
 * Match options chosen in the lobby: squad size, objective mode and objective layout.
 * `resolveScenario` turns a base scenario + options into the scenario actually played.
 * Pure and deterministic: the same (scenario, options, seed) always gives the same result.
 */
import { distance, key, neighbors } from "./hex";
import { nextRandom } from "./rng";
import { randomVariant } from "./variants";
import type { GoalDef, Hex, PlacementDef, ScenarioDef } from "./types";

export const SQUAD_SIZES = [3, 4, 5] as const;
export type SquadSize = (typeof SQUAD_SIZES)[number];
export const OBJECTIVE_MODES = ["CONTROL", "PRIORITY", "SALVAGE"] as const;
export type ObjectiveMode = (typeof OBJECTIVE_MODES)[number];
export const OBJECTIVE_LAYOUTS = ["FIXED", "RANDOM"] as const;
export type ObjectiveLayout = (typeof OBJECTIVE_LAYOUTS)[number];
export const TERRAIN_LAYOUTS = ["FIXED", "RANDOM"] as const;
export type TerrainLayout = (typeof TERRAIN_LAYOUTS)[number];

export interface MatchOptions {
  squadSize: SquadSize;
  mode: ObjectiveMode;
  layout: ObjectiveLayout;
  /** RANDOM generates a new board variant (terrain, Garrisons, pickups) from the match seed. */
  terrain?: TerrainLayout;
}

export const DEFAULT_OPTIONS: MatchOptions = { squadSize: 3, mode: "CONTROL", layout: "FIXED" };

export const MODE_INFO: Record<ObjectiveMode, { label: string; summary: string }> = {
  CONTROL: {
    label: "Beacon Control",
    summary: "Hold beacons. Each beacon you control at the end of a Phase scores 3 VP.",
  },
  PRIORITY: {
    label: "Prime Beacon",
    summary: "The central Prime beacon scores 6 VP at the end of each Phase; every other beacon scores 2 VP.",
  },
  SALVAGE: {
    label: "Salvage Run",
    summary: "Pick up data cores and carry them to your Base. A core delivered next to your Base scores 4 VP.",
  },
};

/** VP values used by the modes (kept here so rules docs and tests share one source). */
export const VP = { control: 3, prime: 6, secondary: 2, delivery: 4 } as const;

/** Number of objectives on the board: a 5v5 match gets two extra (one mirrored pair). */
export const objectiveCount = (size: SquadSize) => (size === 5 ? 5 : 3);

/**
 * Builds the played scenario. Objectives from the base scenario are reused when the layout is FIXED
 * (adding a mirrored pair for 5v5); a RANDOM layout picks new mirrored positions with the seed.
 */
export function resolveScenario(original: ScenarioDef, options: MatchOptions, seed: number): ScenarioDef {
  const fixedHexes = original.placements.filter((p) => p.kind === "OBJECTIVE").map((p) => ({ q: p.q, r: p.r }));
  // A random variant keeps the map's own objective hexes clear when they are still used.
  const base = options.terrain === "RANDOM" ? randomVariant(original, seed, options.layout === "FIXED" ? fixedHexes : []) : original;
  const others = base.placements.filter((p) => p.kind !== "OBJECTIVE");
  const fixed = base.placements.filter((p): p is Extract<PlacementDef, { kind: "OBJECTIVE" }> => p.kind === "OBJECTIVE");
  const want = objectiveCount(options.squadSize);
  let spots: Hex[];
  if (options.layout === "RANDOM") spots = randomSpots(base, others, want, seed);
  else {
    spots = fixed.map((o) => ({ q: o.q, r: o.r }));
    if (spots.length < want) spots = [...spots, ...randomSpots(base, [...others, ...fixed], want - spots.length, seed, spots)];
  }
  // Centre-most first so the Prime beacon (PRIORITY) is the one nearest the middle.
  spots.sort((a, b) => distance(a, { q: 0, r: 0 }) - distance(b, { q: 0, r: 0 }) || a.q - b.q || a.r - b.r);
  const isSalvage = options.mode === "SALVAGE";
  const objectives: PlacementDef[] = spots.map((h, i) => ({
    kind: "OBJECTIVE",
    id: `${isSalvage ? "core" : "beacon"}-${i + 1}`,
    q: h.q,
    r: h.r,
    ...(isSalvage ? { pickup: true } : {}),
    ...(options.mode === "PRIORITY" ? { vp: i === 0 ? VP.prime : VP.secondary } : {}),
  }));
  return { ...base, squadSize: options.squadSize, goals: goalsFor(options.mode, base.phases), placements: [...others, ...objectives] };
}

function goalsFor(mode: ObjectiveMode, phases: number): GoalDef[] {
  const all = Array.from({ length: phases }, (_, i) => i + 1);
  if (mode === "SALVAGE") return [{ kind: "DELIVER", vpPerDelivery: VP.delivery }];
  return [{ kind: "OBJECTIVE_CONTROL", vpPerObjective: VP.control, phases: all }];
}

/**
 * Picks `count` objective hexes, point-symmetric so neither side is favoured:
 * the centre hex (if count is odd and it is free) plus mirrored pairs (h, -h).
 * Every spot is passable, free, reachable from both Bases, at least 3 hexes from each Base
 * and at least 2 hexes from every other objective.
 */
function randomSpots(base: ScenarioDef, taken: PlacementDef[], count: number, seed: number, existing: Hex[] = []): Hex[] {
  const passable = new Map(base.map.hexes.filter((h) => h.terrain !== "IMPASSABLE").map((h) => [key(h), h]));
  const bases = taken.filter((p) => p.kind === "BASE").map((p) => ({ q: p.q, r: p.r }));
  const reach = reachable(passable, bases[0] ?? { q: 0, r: 0 });
  const used = new Set(taken.map((p) => key(p)));
  const chosen: Hex[] = [...existing];
  const ok = (h: Hex) =>
    passable.has(key(h)) &&
    reach.has(key(h)) &&
    !used.has(key(h)) &&
    bases.every((b) => distance(b, h) >= 3) &&
    chosen.every((c) => distance(c, h) >= 2);

  let rng = seed | 0;
  const rand = () => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return v;
  };
  const out: Hex[] = [];
  let need = count;
  const centre = { q: 0, r: 0 };
  if (need % 2 === 1 && ok(centre)) {
    out.push(centre);
    chosen.push(centre);
    need -= 1;
  }
  // Candidates: one representative per mirrored pair, away from the centre.
  const pool = [...passable.values()]
    .map((h) => ({ q: h.q, r: h.r }))
    .filter((h) => (h.q > 0 || (h.q === 0 && h.r > 0)) && distance(h, centre) >= 2);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  for (const h of pool) {
    if (need < 2) break;
    const m = { q: -h.q, r: -h.r };
    if (!ok(h) || !ok(m) || distance(h, m) < 2) continue;
    out.push(h, m);
    chosen.push(h, m);
    need -= 2;
  }
  if (need > 0 && ok(centre)) out.push(centre);
  return out;
}

function reachable(passable: Map<string, Hex>, from: Hex): Set<string> {
  const seen = new Set([key(from)]);
  const queue = [from];
  while (queue.length) {
    const h = queue.shift()!;
    for (const n of neighbors(h)) {
      if (!passable.has(key(n)) || seen.has(key(n))) continue;
      seen.add(key(n));
      queue.push(n);
    }
  }
  return seen;
}
