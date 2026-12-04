/**
 * Random map variants: new terrain, Garrison and pickup positions for every match, drawn from the seed.
 * Pure and deterministic. Every variant is point-symmetric ((q,r) ↔ (-q,-r)), keeps the Bases clear
 * and leaves every passable hex reachable, so both sides get the same board.
 */
import { distance, key, neighbors } from "./hex";
import { nextRandom } from "./rng";
import type { Hex, MapDef, MapHexDef, PlacementDef, ScenarioDef, TerrainType } from "./types";

/** How many of each feature (per mirrored pair) a map's variants get. */
export interface TerrainMix {
  hills: number;
  water: number;
  debris: number;
  staticField: number;
  blockers: number;
  /** Typical blob size for water (rivers and ponds). */
  waterSize?: number;
}

export const DEFAULT_MIX: TerrainMix = { hills: 3, water: 1, debris: 1, staticField: 1, blockers: 2, waterSize: 4 };

type Rand = () => number;
const rngFrom = (seed: number): Rand => {
  let st = seed | 0;
  return () => {
    const [v, next] = nextRandom(st);
    st = next;
    return v;
  };
};
const mirror = (h: Hex): Hex => ({ q: -h.q, r: -h.r });
const pick = <T>(r: Rand, xs: T[]): T => xs[Math.floor(r() * xs.length)]!;

/** Returns the scenario with a freshly generated board and re-placed Garrisons and pickups. */
export function randomVariant(base: ScenarioDef, seed: number, keepClear: Hex[] = []): ScenarioDef {
  const r = rngFrom(seed ^ 0x5bd1e995);
  const mix = base.terrainMix ?? DEFAULT_MIX;
  const bases = base.placements.filter((p) => p.kind === "BASE").map((p) => ({ q: p.q, r: p.r }));
  const cells = new Map<string, MapHexDef>(
    base.map.hexes.map((h) => [key(h), { q: h.q, r: h.r, elevation: 0, terrain: "NONE" as TerrainType }]),
  );
  const onBoard = (h: Hex) => cells.has(key(h));
  const protectedHex = (h: Hex) =>
    bases.some((b) => distance(b, h) <= 1) || keepClear.some((k) => distance(k, h) === 0 || distance(mirror(k), h) === 0);
  const plain = (h: Hex) => {
    const c = cells.get(key(h));
    return !!c && c.terrain === "NONE" && c.elevation === 0;
  };
  const setPair = (h: Hex, v: Partial<MapHexDef>) => {
    for (const x of [h, mirror(h)]) Object.assign(cells.get(key(x))!, v);
  };
  const all = [...cells.values()].map((c) => ({ q: c.q, r: c.r }));

  /** Grows a connected blob from a random start and paints it (and its mirror). */
  const blob = (size: number, paint: (h: Hex, i: number) => Partial<MapHexDef>, minFromCentre = 0) => {
    const starts = all.filter((h) => plain(h) && !protectedHex(h) && distance(h, { q: 0, r: 0 }) >= minFromCentre);
    if (!starts.length) return;
    let at = pick(r, starts);
    const done: Hex[] = [];
    for (let i = 0; i < size; i++) {
      setPair(at, paint(at, i));
      done.push(at);
      const next = done
        .flatMap((d) => neighbors(d))
        .filter((n) => onBoard(n) && plain(n) && !protectedHex(n) && !done.some((d) => key(d) === key(n)));
      if (!next.length) break;
      at = pick(r, next);
    }
  };

  for (let i = 0; i < mix.hills; i++) blob(2 + Math.floor(r() * 3), (_, j) => ({ elevation: j === 0 && r() < 0.5 ? 2 : 1 }));
  for (let i = 0; i < mix.water; i++) blob((mix.waterSize ?? 4) + Math.floor(r() * 2), () => ({ terrain: "WATER" }), 1);
  for (let i = 0; i < mix.debris; i++) blob(2 + Math.floor(r() * 2), () => ({ terrain: "DEBRIS" }));
  for (let i = 0; i < mix.staticField; i++) blob(2 + Math.floor(r() * 2), () => ({ terrain: "STATIC_FIELD" }));

  // Blockers one pair at a time; undo any that would cut the board in two.
  for (let i = 0, tries = 0; i < mix.blockers && tries < 40; tries++) {
    const h = pick(r, all.filter((x) => plain(x) && !protectedHex(x) && distance(x, { q: 0, r: 0 }) >= 1));
    if (!h) break;
    setPair(h, { terrain: "IMPASSABLE", elevation: 3 });
    if (connected(cells, bases[0]!)) i++;
    else setPair(h, { terrain: "NONE", elevation: 0 });
  }

  const hexes = base.map.hexes.map((h) => cells.get(key(h))!);
  // The engine caches map lookups by id, so every distinct board needs its own id.
  const map: MapDef = { ...base.map, id: `${base.map.id}~${terrainHash(hexes)}`, hexes };
  return { ...base, map, placements: replace(base.placements, map, bases, keepClear, r) };
}

/** Re-places Garrisons (in each side's own half) and pickups (mirrored pairs) on free passable hexes. */
function replace(placements: PlacementDef[], map: MapDef, bases: Hex[], keepClear: Hex[], r: Rand): PlacementDef[] {
  const keep = placements.filter((p) => p.kind === "BASE" || p.kind === "OBJECTIVE");
  const used = new Set([...keep, ...keepClear, ...keepClear.map(mirror)].map((p) => key(p)));
  const passable = map.hexes.filter((h) => h.terrain !== "IMPASSABLE");
  const free = (h: Hex) => !used.has(key(h)) && !used.has(key(mirror(h))) && key(h) !== key(mirror(h));
  const take = (h: Hex) => {
    used.add(key(h));
    used.add(key(mirror(h)));
  };
  const out: PlacementDef[] = [...keep];
  const redBase = placements.find((p) => p.kind === "BASE" && p.side === "RED")!;

  const redGarrisons = placements.filter((p) => p.kind === "GARRISON" && p.side === "RED");
  for (let i = 0; i < redGarrisons.length; i++) {
    const options = passable.filter((h) => free(h) && distance(h, redBase) >= 2 && distance(h, redBase) <= 4);
    if (!options.length) break;
    const h = pick(r, options);
    take(h);
    out.push({ kind: "GARRISON", side: "RED", q: h.q, r: h.r }, { kind: "GARRISON", side: "BLUE", q: -h.q, r: -h.r });
  }

  // Pickups come in mirrored pairs; place one of each pair, then its mirror.
  const pickups = placements.filter((p) => p.kind === "UPGRADE" || p.kind === "ENERGY");
  const pairs = new Map<string, PlacementDef>();
  const counts = new Map<string, number>();
  for (const p of pickups) {
    const k = p.kind === "UPGRADE" ? p.upgrade : "ENERGY";
    pairs.set(k, p);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  for (const [k, p] of pairs) {
    for (let i = 0; i < Math.floor(counts.get(k)! / 2); i++) {
      const options = passable.filter((h) => free(h) && bases.every((b) => distance(b, h) >= 2));
      if (!options.length) break;
      const h = pick(r, options);
      take(h);
      out.push({ ...p, q: h.q, r: h.r } as PlacementDef, { ...p, q: -h.q, r: -h.r } as PlacementDef);
    }
  }
  return out;
}

/** Short FNV-1a hash of the terrain, used to give each variant a unique map id. */
function terrainHash(hexes: MapHexDef[]): string {
  let h = 2166136261;
  for (const c of hexes) {
    const s = `${c.q},${c.r},${c.elevation},${c.terrain};`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(36);
}

/** True when every passable hex can be reached from `from`. */
function connected(cells: Map<string, MapHexDef>, from: Hex): boolean {
  const passable = [...cells.values()].filter((c) => c.terrain !== "IMPASSABLE");
  const seen = new Set([key(from)]);
  const queue = [from];
  while (queue.length) {
    const h = queue.shift()!;
    for (const n of neighbors(h)) {
      const c = cells.get(key(n));
      if (!c || c.terrain === "IMPASSABLE" || seen.has(key(n))) continue;
      seen.add(key(n));
      queue.push(n);
    }
  }
  return seen.size === passable.length;
}
