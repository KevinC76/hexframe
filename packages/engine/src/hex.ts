import type { Hex } from "./types";

// Axial coordinates (pointy-top). Cube: x = q, z = r, y = -q - r.

export const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const key = (h: Hex): string => `${h.q},${h.r}`;
export const eq = (a: Hex | null | undefined, b: Hex | null | undefined): boolean =>
  !!a && !!b && a.q === b.q && a.r === b.r;
export const add = (a: Hex, b: Hex): Hex => ({ q: a.q + b.q, r: a.r + b.r });

export function distance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export const neighbors = (h: Hex): Hex[] => DIRECTIONS.map((d) => add(h, d));
export const adjacent = (a: Hex, b: Hex): boolean => distance(a, b) === 1;

/** Rotate a hex offset 60° clockwise `times` times around the origin. */
export function rotate(h: Hex, times: number): Hex {
  let x = h.q;
  let z = h.r;
  let y = -x - z;
  const n = ((times % 6) + 6) % 6;
  for (let i = 0; i < n; i++) {
    const nx = -z;
    const ny = -x;
    const nz = -y;
    x = nx;
    y = ny;
    z = nz;
  }
  return { q: x + 0, r: z + 0 };
}

function cubeRound(x: number, y: number, z: number): Hex {
  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);
  const dx = Math.abs(rx - x);
  const dy = Math.abs(ry - y);
  const dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return { q: rx + 0, r: rz + 0 };
}

/**
 * Hexes crossed by the centre-to-centre line from a to b (inclusive),
 * nudged by `eps` so that lines running exactly along an edge resolve to
 * one side. Call with +eps and -eps to get both candidate paths.
 */
export function line(a: Hex, b: Hex, eps = 1e-6): Hex[] {
  const n = distance(a, b);
  if (n === 0) return [a];
  const ax = a.q + eps;
  const az = a.r + eps;
  const ay = -a.q - a.r - 2 * eps;
  const bx = b.q + eps;
  const bz = b.r + eps;
  const by = -b.q - b.r - 2 * eps;
  const out: Hex[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(cubeRound(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t));
  }
  return out;
}

/** Both candidate lines; identical when the line never runs along an edge. */
export function linePair(a: Hex, b: Hex): [Hex[], Hex[]] {
  return [line(a, b, 1e-6), line(a, b, -1e-6)];
}

export function hexesInRadius(radius: number): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      out.push({ q, r });
    }
  }
  return out;
}

/** Pixel centre of a hex for rendering (pointy-top, size = circumradius). */
export function toPixel(h: Hex, size = 1): { x: number; y: number } {
  return {
    x: size * Math.sqrt(3) * (h.q + h.r / 2),
    y: size * 1.5 * h.r,
  };
}
