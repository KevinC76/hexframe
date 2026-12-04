/**
 * HEXFRAME maps and scenarios. All layouts are original and point-symmetric
 * ((q,r) mirrors to (-q,-r)) so neither side has a positional advantage.
 */
import type { MapDef, MapHexDef, PlacementDef, ScenarioDef } from "@hexframe/engine";

type Cell = Partial<Pick<MapHexDef, "elevation" | "terrain">>;

/** Builds a hexagonal map of radius R; `paint` receives a symmetric setter. */
function buildMap(id: string, name: string, R: number, paint: (set: (q: number, r: number, v: Cell) => void) => void): MapDef {
  const special = new Map<string, Cell>();
  paint((q, r, v) => {
    special.set(`${q},${r}`, v);
    special.set(`${-q},${-r}`, v);
  });
  const hexes: MapHexDef[] = [];
  for (let q = -R; q <= R; q++) {
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) {
      const sp = special.get(`${q},${r}`) ?? {};
      hexes.push({ q, r, elevation: sp.elevation ?? 0, terrain: sp.terrain ?? "NONE" });
    }
  }
  return { id, name, radius: R, hexes };
}

/** Mirrors a RED-side placement list into the full symmetric list. */
function mirrored(red: PlacementDef[], neutral: PlacementDef[]): PlacementDef[] {
  const out: PlacementDef[] = [...neutral];
  for (const p of red) {
    out.push(p);
    const m = { ...p, q: -p.q, r: -p.r } as PlacementDef;
    if ("side" in m && m.side) (m as { side: string }).side = m.side === "RED" ? "BLUE" : "RED";
    out.push(m);
  }
  return out;
}

const STANDARD = { squadSize: 3, phases: 2, goals: [{ kind: "OBJECTIVE_CONTROL" as const, vpPerObjective: 3, phases: [1, 2] }] };

// ───────────── Proving Grounds (Three Beacons) ─────────────

const threeBeacons: ScenarioDef = {
  id: "three-beacons",
  name: "Proving Grounds",
  description:
    "A training range with three signal beacons. Control beacons at the end of each Phase, defeat enemies and rescue your Garrisons to score.",
  map: buildMap("three-beacons", "Proving Grounds", 6, (set) => {
    for (const [q, r] of [[0, 0], [1, 0], [0, 1], [-1, 1]] as const) set(q, r, { elevation: 1 });
    set(2, -1, { elevation: 2 });
    set(-3, 3, { elevation: 1 });
    set(1, 2, { elevation: 3, terrain: "IMPASSABLE" });
    set(-4, 1, { elevation: 3, terrain: "IMPASSABLE" });
    for (const [q, r] of [[-6, 3], [-5, 3], [-4, 3], [-3, 2], [-2, 2]] as const) set(q, r, { terrain: "WATER" });
    for (const [q, r] of [[3, 1], [4, 1], [3, 2]] as const) set(q, r, { terrain: "DEBRIS" });
    for (const [q, r] of [[4, -2], [5, -2], [4, -3], [3, -2]] as const) set(q, r, { terrain: "STATIC_FIELD" });
  }),
  ...STANDARD,
  terrainMix: { hills: 3, water: 1, debris: 1, staticField: 1, blockers: 2, waterSize: 5 },
  placements: [
    { kind: "BASE", side: "RED", q: 0, r: 6 },
    { kind: "BASE", side: "BLUE", q: 0, r: -6 },
    { kind: "OBJECTIVE", id: "beacon-center", q: 0, r: 0 },
    { kind: "OBJECTIVE", id: "beacon-east", q: 4, r: -2 },
    { kind: "OBJECTIVE", id: "beacon-west", q: -4, r: 2 },
    { kind: "GARRISON", side: "RED", q: -2, r: 4 },
    { kind: "GARRISON", side: "RED", q: 3, r: -1 },
    { kind: "GARRISON", side: "BLUE", q: 2, r: -4 },
    { kind: "GARRISON", side: "BLUE", q: -3, r: 1 },
    { kind: "UPGRADE", upgrade: "SHIELD", q: -2, r: 1 },
    { kind: "UPGRADE", upgrade: "SHIELD", q: 2, r: -1 },
    { kind: "UPGRADE", upgrade: "SPEED", q: 5, r: 0 },
    { kind: "UPGRADE", upgrade: "SPEED", q: -5, r: 0 },
    { kind: "UPGRADE", upgrade: "STRENGTH", q: 0, r: 3 },
    { kind: "UPGRADE", upgrade: "STRENGTH", q: 0, r: -3 },
    { kind: "ENERGY", q: -4, r: 5 },
    { kind: "ENERGY", q: 4, r: -5 },
  ],
};

// ───────────── Drift Field (deep space) ─────────────

const driftField: ScenarioDef = {
  id: "deep-space",
  name: "Drift Field",
  description:
    "Zero-gravity combat across a shattered asteroid belt. Rock plates give height, wreck clusters slow movement and nebula pockets scramble targeting.",
  map: buildMap("deep-space", "Drift Field", 6, (set) => {
    set(0, 0, { elevation: 2 });
    for (const [q, r] of [[1, 0], [0, 1], [1, -1]] as const) set(q, r, { elevation: 1 });
    set(3, 0, { elevation: 2 });
    set(-2, 4, { elevation: 1 });
    // Drifting boulders: impassable, block line of sight
    set(2, -2, { elevation: 3, terrain: "IMPASSABLE" });
    set(4, 0, { elevation: 3, terrain: "IMPASSABLE" });
    set(-1, 4, { elevation: 3, terrain: "IMPASSABLE" });
    // Wreck clusters
    for (const [q, r] of [[2, 1], [2, 2], [3, 2]] as const) set(q, r, { terrain: "DEBRIS" });
    // Nebula pockets around the flank beacons
    for (const [q, r] of [[-4, 3], [-5, 2], [-4, 2]] as const) set(q, r, { terrain: "STATIC_FIELD" });
  }),
  ...STANDARD,
  terrainMix: { hills: 4, water: 0, debris: 2, staticField: 2, blockers: 3 },
  placements: mirrored(
    [
      { kind: "BASE", side: "RED", q: 0, r: 6 },
      { kind: "GARRISON", side: "RED", q: -2, r: 5 },
      { kind: "GARRISON", side: "RED", q: 4, r: 1 },
      { kind: "UPGRADE", upgrade: "SHIELD", q: 1, r: 2 },
      { kind: "UPGRADE", upgrade: "SPEED", q: -5, r: 1 },
      { kind: "UPGRADE", upgrade: "STRENGTH", q: -3, r: 1 },
      { kind: "ENERGY", q: 3, r: 3 },
    ],
    [
      { kind: "OBJECTIVE", id: "beacon-center", q: 0, r: 0 },
      { kind: "OBJECTIVE", id: "beacon-east", q: 5, r: -3 },
      { kind: "OBJECTIVE", id: "beacon-west", q: -5, r: 3 },
    ],
  ),
};

// ───────────── Lumen Lake (glowing forest) ─────────────

const lumenLake: ScenarioDef = {
  id: "lumen-lake",
  name: "Lumen Lake",
  description:
    "A bioluminescent lake at night. The central beacon sits on an island ringed by water; ancient trees block movement and sight, mossy banks give height.",
  map: buildMap("lumen-lake", "Lumen Lake", 6, (set) => {
    set(0, 0, { elevation: 1 });
    for (const [q, r] of [[1, 0], [0, 1], [1, -1], [2, 0], [1, 1], [2, -1]] as const) set(q, r, { terrain: "WATER" });
    // Flank islands
    set(4, -2, { elevation: 1 });
    for (const [q, r] of [[3, -1], [4, -3]] as const) set(q, r, { terrain: "WATER" });
    // Ancient trees
    for (const [q, r] of [[-1, 4], [2, 3], [-4, 5]] as const) set(q, r, { elevation: 3, terrain: "IMPASSABLE" });
    set(3, 1, { elevation: 3, terrain: "IMPASSABLE" });
    // Mossy banks and hill
    for (const [q, r] of [[-2, 3], [-3, 3]] as const) set(q, r, { elevation: 1 });
    set(5, 1, { elevation: 2 });
    // Fallen logs and glowing spores
    set(-1, 3, { terrain: "DEBRIS" });
    set(-5, 4, { terrain: "STATIC_FIELD" });
    set(-4, 4, { terrain: "STATIC_FIELD" });
  }),
  ...STANDARD,
  terrainMix: { hills: 2, water: 2, debris: 1, staticField: 1, blockers: 4, waterSize: 5 },
  placements: mirrored(
    [
      { kind: "BASE", side: "RED", q: 0, r: 6 },
      { kind: "GARRISON", side: "RED", q: -3, r: 5 },
      { kind: "GARRISON", side: "RED", q: 5, r: 0 },
      { kind: "UPGRADE", upgrade: "SHIELD", q: 2, r: 2 },
      { kind: "UPGRADE", upgrade: "SPEED", q: -5, r: 2 },
      { kind: "UPGRADE", upgrade: "STRENGTH", q: 0, r: 3 },
      { kind: "ENERGY", q: -1, r: 5 },
    ],
    [
      { kind: "OBJECTIVE", id: "beacon-center", q: 0, r: 0 },
      { kind: "OBJECTIVE", id: "beacon-east", q: 4, r: -2 },
      { kind: "OBJECTIVE", id: "beacon-west", q: -4, r: 2 },
    ],
  ),
};

export const SCENARIOS: ScenarioDef[] = [threeBeacons, driftField, lumenLake];
