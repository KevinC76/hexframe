"use client";
import { CONTENT, findWeapon } from "@hexframe/content";
import type { Command, GameEvent, GameState, Hex, MatchOptions, Side } from "@hexframe/engine";
import { create } from "zustand";

export interface LobbyView {
  code: string;
  scenarioId: string;
  options: MatchOptions;
  seats: Record<Side, { name: string; connected: boolean } | null>;
  squadsReady: Record<Side, boolean>;
  started: boolean;
}

export type Mode =
  | { kind: "NONE" }
  | { kind: "ADVANCE" }
  | { kind: "DASH" }
  | { kind: "ATTACK"; optionIndex: number; rotation: number }
  | { kind: "MOVE_ABILITY"; abilityId?: string; cardId?: string; distance: number }
  | { kind: "FORCED_MOVE"; path: Hex[] }
  | { kind: "PICK_WEAPON"; targetId: string; optionIndices: number[]; at: { x: number; y: number } };

/** A unit walking along a path; positions are interpolated by the board. */
export interface MoveAnim {
  path: Hex[];
  born: number;
}
export const STEP_MS = 170;

/** How an attack looks, derived from the weapon profile. */
export type AttackKind = "MELEE" | "RANGED" | "BEAM" | "ARTILLERY" | "AOE";
export interface AttackAnim {
  id: number;
  kind: AttackKind;
  /** The weapon used, for weapon-specific effect styles (see components/three/AttackFx.tsx). */
  weaponId?: string;
  attackerId: string;
  from: Hex;
  to: Hex[];
  color: string;
  shots: number;
  born: number; // start time (may be in the future while the dice are still rolling)
}
/** Time from the start of an attack animation to the moment it hits. */
export const IMPACT_MS: Record<AttackKind, number> = { MELEE: 380, RANGED: 480, BEAM: 300, ARTILLERY: 800, AOE: 760 };
export const ATTACK_TOTAL_MS = 1500;
/** Delay before the attack animation starts, leaving time for the 3D dice to land. */
export const DICE_MS = 1150;

export interface DiceRoll {
  values: number[];
  label: string;
  born: number;
  seed: number;
  /** Accuracy of the (first) target once known; decides which dice count as hits. */
  accuracy?: number;
  summary?: string;
  kind: "ATTACK" | "ROLL_OFF";
}

export function attackKind(weaponId: string | undefined): AttackKind {
  const w = weaponId ? findWeapon(weaponId) : undefined;
  if (!w) return "RANGED";
  if (w.aoe) return "AOE";
  if (w.ignoresLos) return "ARTILLERY";
  if (w.range <= 1) return "MELEE";
  if (w.strength >= 6 && w.range >= 4) return "BEAM";
  return "RANGED";
}
const FACTION_FX: Record<string, string> = { accord: "#7fe8ff", dominion: "#ff8f3d" };
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export interface FxItem {
  id: number;
  kind: "BEAM" | "DAMAGE" | "BOOM" | "TEXT" | "SPLASH";
  from?: Hex;
  to?: Hex;
  text?: string;
  color?: string;
  born: number; // may be in the future: the effect waits until then
}

interface GameStore {
  lobby: LobbyView | null;
  you: Side | null;
  state: GameState | null;
  log: GameEvent[];
  lastDice: DiceRoll | null;
  skipDice: () => void;
  mode: Mode;
  hover: Hex | null;
  error: string | null;
  fx: FxItem[];
  attacks: AttackAnim[];
  /** HP to keep showing until the hit visually lands. */
  hpLag: Record<string, { hp: number; until: number }>;
  moving: Record<string, MoveAnim>;
  setUpdate: (u: { lobby: LobbyView; you: Side; state: GameState | null; events: GameEvent[] }) => void;
  setMode: (m: Mode) => void;
  setHover: (h: Hex | null) => void;
  setError: (e: string | null) => void;
  pushFx: (f: Omit<FxItem, "id" | "born">, delay?: number) => void;
  pruneFx: () => void;
  pendingCommand: Command | null;
}

let fxId = 0;
let lastImpactAt = 0;
let declared: { attackerId: string; weaponId: string; targetIds: string[] } | null = null;

export const useGame = create<GameStore>((set, get) => ({
  lobby: null,
  you: null,
  state: null,
  log: [],
  lastDice: null,
  mode: { kind: "NONE" },
  hover: null,
  error: null,
  fx: [],
  attacks: [],
  hpLag: {},
  moving: {},
  pendingCommand: null,
  setUpdate: ({ lobby, you, state, events }) => {
    const prev = get().state;
    let lastDice = get().lastDice;
    const rollStart = performance.now();
    for (const e of events) {
      if (e.t === "DICE_ROLLED" || e.t === "DISARM_REROLL" || e.t === "EXTRA_DICE") {
        const values = e.t === "EXTRA_DICE" && lastDice ? [...lastDice.values, ...(e.dice as number[])] : (e.dice as number[]);
        lastDice = {
          values,
          label: e.t === "DICE_ROLLED" ? `Attack roll · Strength ${values.length}` : e.t === "EXTRA_DICE" ? "Extra dice" : "Disarm re-roll",
          born: rollStart,
          seed: ++fxId,
          kind: "ATTACK",
        };
      }
      if (e.t === "ROLL_OFF") {
        lastDice = {
          values: [e.red as number, e.blue as number],
          label: "Roll-off · RED vs BLUE",
          born: rollStart,
          seed: ++fxId,
          kind: "ROLL_OFF",
          summary: `${e.first} acts first`,
        };
      }
      if (e.t === "DAMAGE_RESOLVED" && lastDice?.kind === "ATTACK") {
        const res = (e.results as { targetId: string; accuracy: number; hits: number; damage: number; prevented: number }[]) ?? [];
        const s0 = state ?? prev;
        const name = (id: string) => (s0?.units[id] ? CONTENT.units[s0.units[id]!.defId]?.name : "Garrison") ?? id;
        lastDice = {
          ...lastDice,
          accuracy: res[0]?.accuracy,
          summary: res
            .map((r) => `${name(r.targetId)}: ${r.hits} hit${r.hits === 1 ? "" : "s"}${r.accuracy ? ` (Acc ${r.accuracy > 0 ? "+" : ""}${r.accuracy})` : ""} → ${r.damage} dmg${r.prevented ? `, ${r.prevented} blocked` : ""}`)
            .join(" · "),
        };
      }
    }
    // Visual effects derived from events, timed so that damage lands when the shot does.
    const now = performance.now();
    let impactAt = Math.max(now, lastImpactAt);
    const attacks = get().attacks.filter((a) => now - a.born < ATTACK_TOTAL_MS);
    const hpLag = Object.fromEntries(Object.entries(get().hpLag).filter(([, v]) => v.until > now));
    for (const e of events) {
      const at = (id: unknown) => {
        const s = state ?? prev;
        if (!s || typeof id !== "string") return undefined;
        return s.units[id]?.hex ?? prev?.units[id]?.hex ?? s.garrisons[id]?.hex ?? prev?.garrisons[id]?.hex ?? undefined;
      };
      if (e.t === "ATTACK_DECLARED") {
        declared = { attackerId: e.attackerId as string, weaponId: e.weaponId as string, targetIds: e.targetIds as string[] };
        for (const t of declared.targetIds) {
          const from = at(e.attackerId);
          const to = at(t);
          if (from && to) get().pushFx({ kind: "BEAM", from, to, color: "#ffd35a" }); // aim line
        }
      }
      if (e.t === "DICE_ROLLED" && declared) {
        const from = at(declared.attackerId);
        const to = declared.targetIds.map(at).filter((h): h is Hex => !!h);
        const kind = attackKind(declared.weaponId);
        const attacker = (state ?? prev)?.units[declared.attackerId];
        const faction = attacker ? CONTENT.units[attacker.defId]?.factionId : undefined;
        if (from && to.length) {
          const born = now + DICE_MS;
          attacks.push({
            id: ++fxId,
            kind,
            weaponId: declared.weaponId,
            attackerId: declared.attackerId,
            from,
            to,
            color: FACTION_FX[faction ?? ""] ?? "#ffd35a",
            shots: Math.max(1, Math.min(5, (e.dice as number[]).length)),
            born,
          });
          impactAt = born + IMPACT_MS[kind];
          lastImpactAt = impactAt;
        }
      }
      const delay = Math.max(0, impactAt - now);
      if (e.t === "DAMAGE" && (e.amount as number) > 0) {
        const id = e.unitId as string;
        const shown = hpLag[id]?.hp ?? prev?.units[id]?.hp;
        if (shown !== undefined && delay > 0) hpLag[id] = { hp: shown, until: now + delay + 60 };
        const to = at(e.unitId);
        if (to) get().pushFx({ kind: "DAMAGE", to, text: `-${e.amount}`, color: "#ff6b6b" }, delay + 60);
      }
      if (e.t === "DAMAGE" && (e.amount as number) === 0 && ((e.prevented as number) ?? 0) > 0) {
        const to = at(e.unitId);
        if (to) get().pushFx({ kind: "DAMAGE", to, text: "BLOCKED", color: "#9fd7ff" }, delay + 60);
      }
      if (e.t === "MOVED" && e.to) {
        const cell = (state ?? prev)?.map.hexes.find((c) => c.q === (e.to as Hex).q && c.r === (e.to as Hex).r);
        if (cell?.terrain === "WATER") get().pushFx({ kind: "SPLASH", to: e.to as Hex }, ((e.path as Hex[] | undefined)?.length ?? 1) * STEP_MS);
      }
      if (e.t === "UNIT_DEFEATED" && e.hex) get().pushFx({ kind: "BOOM", to: e.hex as Hex }, delay + 150);
      if (e.t === "GARRISON_DEFEATED") {
        const to = prev?.garrisons[e.garrisonId as string]?.hex;
        if (to) get().pushFx({ kind: "BOOM", to }, delay + 150);
      }
    }
    const moving = { ...get().moving };
    for (const e of events) {
      if (e.t !== "MOVED" || reducedMotion()) continue;
      const from = e.from as Hex;
      const path = (e.path as Hex[] | undefined) ?? [e.to as Hex];
      const full = path[0] && path[0].q === from.q && path[0].r === from.r ? path : [from, ...path];
      moving[e.unitId as string] = { path: full, born: performance.now() };
    }
    const keepMode = state?.pending?.kind === "FORCED_MOVE" && state.pending.awaiting === you;
    set({
      lobby,
      you,
      state,
      lastDice,
      moving,
      attacks,
      hpLag,
      log: [...get().log, ...events].slice(-200),
      mode: keepMode ? { kind: "FORCED_MOVE", path: [] } : events.length ? { kind: "NONE" } : get().mode,
    });
  },
  setMode: (mode) => set({ mode }),
  skipDice: () => {
    const d = get().lastDice;
    if (d) set({ lastDice: { ...d, born: performance.now() - 5000 } });
  },
  setHover: (hover) => set({ hover }),
  setError: (error) => set({ error }),
  pushFx: (f, delay = 0) => set({ fx: [...get().fx, { ...f, id: ++fxId, born: performance.now() + delay }] }),
  pruneFx: () => {
    const now = performance.now();
    const fx = get().fx.filter((f) => now - f.born < 1600);
    const attacks = get().attacks.filter((a) => now - a.born < ATTACK_TOTAL_MS);
    if (fx.length !== get().fx.length || attacks.length !== get().attacks.length) set({ fx, attacks });
  },
}));
