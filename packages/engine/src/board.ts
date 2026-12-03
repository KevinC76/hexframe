import { adjacent, distance, eq, key } from "./hex";
import type {
  ContentPack,
  GameState,
  Hex,
  MapDef,
  MapHexDef,
  Passive,
  Side,
  UnitDef,
  UnitState,
} from "./types";

const mapIndexCache = new Map<string, Map<string, MapHexDef>>();

export function mapIndex(map: MapDef): Map<string, MapHexDef> {
  let idx = mapIndexCache.get(map.id);
  if (!idx || idx.size !== map.hexes.length) {
    idx = new Map(map.hexes.map((h) => [key(h), h]));
    mapIndexCache.set(map.id, idx);
  }
  return idx;
}

export const hexAt = (state: GameState, h: Hex): MapHexDef | undefined => mapIndex(state.map).get(key(h));
export const onMap = (state: GameState, h: Hex): boolean => hexAt(state, h) !== undefined;
export const elevationAt = (state: GameState, h: Hex): number => hexAt(state, h)?.elevation ?? 0;
export const terrainAt = (state: GameState, h: Hex) => hexAt(state, h)?.terrain ?? "NONE";

export function unitDef(content: ContentPack, u: UnitState): UnitDef {
  const d = content.units[u.defId];
  if (!d) throw new Error(`Unknown unit def ${u.defId}`);
  return d;
}

export function passives(content: ContentPack, u: UnitState): Passive[] {
  return unitDef(content, u).abilities.flatMap((a) => (a.type === "ONGOING" ? (a.passives ?? []) : []));
}

export const hasPassive = (content: ContentPack, u: UnitState, kind: Passive["kind"]): boolean =>
  passives(content, u).some((p) => p.kind === kind);

export const deployedUnits = (state: GameState): UnitState[] =>
  Object.values(state.units).filter((u) => u.hex !== null);

export function unitAt(state: GameState, h: Hex): UnitState | undefined {
  return deployedUnits(state).find((u) => eq(u.hex, h));
}

export function garrisonAt(state: GameState, h: Hex) {
  return Object.values(state.garrisons).find((g) => eq(g.hex, h));
}

export function baseOwnerAt(state: GameState, h: Hex): Side | undefined {
  if (eq(state.bases.RED, h)) return "RED";
  if (eq(state.bases.BLUE, h)) return "BLUE";
  return undefined;
}

/** Something a unit cannot end its movement on. */
export function isOccupiedForEnding(state: GameState, h: Hex, ignoreUnitId?: string): boolean {
  const u = unitAt(state, h);
  if (u && u.id !== ignoreUnitId) return true;
  if (garrisonAt(state, h)) return true;
  if (baseOwnerAt(state, h)) return true;
  return false;
}

/** Enemy pieces that block movement / LoS for `side` at hex h (units, garrisons, structures). */
export function enemyBlockerAt(state: GameState, side: Side, h: Hex): boolean {
  const u = unitAt(state, h);
  if (u && u.side !== side) return true;
  const g = garrisonAt(state, h);
  if (g && g.side !== side) return true;
  const b = baseOwnerAt(state, h);
  if (b && b !== side) return true;
  return false;
}

/** Engaged: adjacent to an enemy unit or enemy Garrison at the same elevation. */
export function engagedWith(state: GameState, u: UnitState): string[] {
  if (!u.hex) return [];
  const myElev = elevationAt(state, u.hex);
  const out: string[] = [];
  for (const e of deployedUnits(state)) {
    if (e.side === u.side || !e.hex) continue;
    if (adjacent(e.hex, u.hex) && elevationAt(state, e.hex) === myElev) out.push(e.id);
  }
  for (const g of Object.values(state.garrisons)) {
    if (g.side === u.side) continue;
    if (adjacent(g.hex, u.hex) && elevationAt(state, g.hex) === myElev) out.push(g.id);
  }
  return out;
}

export function alliesWithin(state: GameState, u: UnitState, n: number): UnitState[] {
  if (!u.hex) return [];
  return deployedUnits(state).filter(
    (a) => a.id !== u.id && a.side === u.side && a.hex && distance(a.hex, u.hex!) <= n,
  );
}

export function onOrAdjacentToObjective(state: GameState, h: Hex): boolean {
  return Object.values(state.objectives).some((o) => o.hex && distance(o.hex, h) <= 1);
}

/** Look up any targetable piece (unit or garrison) by id. */
export function pieceHex(state: GameState, id: string): Hex | null {
  return state.units[id]?.hex ?? state.garrisons[id]?.hex ?? null;
}
