import { CONTENT, PRESET_SQUADS } from "../../content/src/index";
import { createGame } from "../src/engine";
import { hexesInRadius, key } from "../src/hex";
import { nextRandom } from "../src/rng";
import type { ActivationState, GameState, Hex, MapHexDef, Side, TerrainType } from "../src/types";

export const content = CONTENT;

let mapCounter = 0;
/** Flat radius-5 map with optional overrides: { "q,r": { elevation, terrain } }. */
export function flatMap(over: Record<string, { elevation?: number; terrain?: TerrainType }> = {}) {
  const hexes: MapHexDef[] = hexesInRadius(5).map((h) => ({
    ...h,
    elevation: over[key(h)]?.elevation ?? 0,
    terrain: over[key(h)]?.terrain ?? "NONE",
  }));
  return { id: `test-map-${++mapCounter}`, name: "test", radius: 5, hexes };
}

/** A game with an empty flat board and no activation; place units manually. */
export function sandbox(over: Parameters<typeof flatMap>[0] = {}): GameState {
  const { state } = createGame(content, "three-beacons", { RED: PRESET_SQUADS.accord, BLUE: PRESET_SQUADS.dominion }, 7);
  state.map = flatMap(over);
  state.garrisons = {};
  state.objectives = {};
  state.pickups = {};
  state.bases = { RED: { q: 0, r: 5 }, BLUE: { q: 0, r: -5 } };
  state.pending = null;
  state.attack = null;
  state.activation = null;
  for (const u of Object.values(state.units)) {
    u.hex = null;
    u.tick = 5;
    u.energy = 0;
    u.shields = [];
    u.statuses = { DISARM: false, FRACTURE: false, SLOW: false };
  }
  for (const side of ["RED", "BLUE"] as const) state.players[side].hand = [];
  return state;
}

// RED: RED-1 strider, RED-2 lancer, RED-3 bastion. BLUE: BLUE-1 ravager, BLUE-2 husk, BLUE-3 mauler.
export function place(s: GameState, id: string, h: Hex, tick = s.currentTick): void {
  const u = s.units[id]!;
  u.hex = h;
  u.deployedOnce = true;
  u.tick = tick;
}

export function activate(s: GameState, id: string): void {
  const u = s.units[id]!;
  s.currentTick = u.tick;
  const a: ActivationState = {
    unitId: id,
    side: u.side as Side,
    primaryUsed: false,
    advanceUsed: false,
    extra: {},
    commandsUsed: [],
    tacticsPlayedBy: [],
    mods: { strength: 0, accuracy: 0, weaponStrength: {}, weaponAccuracy: {}, weaponTl: {}, weaponRange: {}, ignoreEngagement: false },
    deployedThisActivation: false,
  };
  s.activation = a;
}

/** Find an RNG seed whose first d10 rolls are exactly `values`. */
export function seedFor(values: number[]): number {
  for (let seed = 1; seed < 5_000_000; seed++) {
    let st = seed;
    let ok = true;
    for (const want of values) {
      const [v, next] = nextRandom(st);
      st = next;
      if (1 + Math.floor(v * 10) !== want) {
        ok = false;
        break;
      }
    }
    if (ok) return seed;
  }
  throw new Error("no seed");
}
