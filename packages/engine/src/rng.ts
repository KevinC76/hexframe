import type { GameState } from "./types";

/** mulberry32 step: returns [value in [0,1), nextState]. Pure. */
export function nextRandom(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** Roll one d10 (1..10) using and advancing the state's RNG. Mutates state.rng. */
export function rollD10(state: GameState): number {
  const [v, next] = nextRandom(state.rng);
  state.rng = next;
  return 1 + Math.floor(v * 10);
}

/** Fisher–Yates shuffle with the state's RNG. Mutates state.rng, returns a new array. */
export function shuffle<T>(state: GameState, items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const [v, next] = nextRandom(state.rng);
    state.rng = next;
    const j = Math.floor(v * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
