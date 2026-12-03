/**
 * Presentation-only theme per scenario (the rules engine never reads this).
 * Backdrop images live in apps/web/public/maps and are listed in ASSETS.md.
 */
import type { TerrainType as Terrain } from "@hexframe/engine";

export interface MapTheme {
  label: string;
  tagline: string;
  /** Public path of the backdrop image, or null for the procedural starfield. */
  backdrop: string | null;
  background: string;
  fog: [color: string, near: number, far: number];
  ambient: number;
  sun: string;
  tile: Record<Terrain, string>;
  /** Visual dressing for impassable hexes. */
  blocker: "spire" | "boulder" | "tree";
  particles: "none" | "dust" | "fireflies";
}

export const MAP_THEMES: Record<string, MapTheme> = {
  "three-beacons": {
    label: "Proving Grounds",
    tagline: "Balanced training range",
    backdrop: null,
    background: "#07090f",
    fog: ["#07090f", 26, 55],
    ambient: 0.8,
    sun: "#ffffff",
    tile: { NONE: "#56627a", WATER: "#1d6fb8", DEBRIS: "#7a6248", STATIC_FIELD: "#6a4fb0", IMPASSABLE: "#2a2a30" },
    blocker: "spire",
    particles: "none",
  },
  "deep-space": {
    label: "Drift Field",
    tagline: "Asteroid belt · nebula interference",
    backdrop: "/maps/deep-space.jpg",
    background: "#0b0a24",
    fog: ["#141039", 30, 70],
    ambient: 0.75,
    sun: "#cdd6ff",
    tile: { NONE: "#4d4f6e", WATER: "#2a5fa8", DEBRIS: "#6b5a54", STATIC_FIELD: "#9a4fc9", IMPASSABLE: "#3b3346" },
    blocker: "boulder",
    particles: "dust",
  },
  "lumen-lake": {
    label: "Lumen Lake",
    tagline: "Glowing forest · island beacons",
    backdrop: "/maps/lumen-lake.jpg",
    background: "#0a1430",
    fog: ["#1a2450", 28, 65],
    ambient: 0.7,
    sun: "#bfe3ff",
    tile: { NONE: "#3f6b5a", WATER: "#2b8fd6", DEBRIS: "#6b4f3a", STATIC_FIELD: "#4fd1c5", IMPASSABLE: "#2c3e36" },
    blocker: "tree",
    particles: "fireflies",
  },
};

export const themeFor = (scenarioId: string): MapTheme => MAP_THEMES[scenarioId] ?? MAP_THEMES["three-beacons"]!;

/** Short rules reminder for each terrain, shown on hover. */
export const TERRAIN_HELP: Record<Terrain, string> = {
  NONE: "Open ground",
  WATER: "Water: costs 1 extra hex of movement; −1 Accuracy if attacker or target stands in it",
  DEBRIS: "Debris: costs 1 extra hex of movement; −1 Accuracy if attacker or target stands in it",
  STATIC_FIELD: "Static Field: −2 Accuracy for non-adjacent attacks",
  IMPASSABLE: "Impassable: blocks movement and line of sight",
};
