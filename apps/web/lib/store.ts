"use client";
import type { Command, GameEvent, GameState, Hex, Side } from "@hexframe/engine";
import { create } from "zustand";

export interface LobbyView {
  code: string;
  scenarioId: string;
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
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export interface FxItem {
  id: number;
  kind: "BEAM" | "DAMAGE" | "BOOM" | "TEXT" | "SPLASH";
  from?: Hex;
  to?: Hex;
  text?: string;
  color?: string;
  born: number;
}

interface GameStore {
  lobby: LobbyView | null;
  you: Side | null;
  state: GameState | null;
  log: GameEvent[];
  lastDice: { values: number[]; label: string } | null;
  mode: Mode;
  hover: Hex | null;
  error: string | null;
  fx: FxItem[];
  moving: Record<string, MoveAnim>;
  setUpdate: (u: { lobby: LobbyView; you: Side; state: GameState | null; events: GameEvent[] }) => void;
  setMode: (m: Mode) => void;
  setHover: (h: Hex | null) => void;
  setError: (e: string | null) => void;
  pushFx: (f: Omit<FxItem, "id" | "born">) => void;
  pruneFx: () => void;
  pendingCommand: Command | null;
}

let fxId = 0;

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
  moving: {},
  pendingCommand: null,
  setUpdate: ({ lobby, you, state, events }) => {
    const prev = get().state;
    let lastDice = get().lastDice;
    for (const e of events) {
      if (e.t === "DICE_ROLLED" || e.t === "DISARM_REROLL" || e.t === "EXTRA_DICE") {
        lastDice = { values: e.dice as number[], label: e.t === "DICE_ROLLED" ? "Attack roll" : e.t === "EXTRA_DICE" ? "Extra dice" : "Disarm re-roll" };
      }
    }
    // Visual effects derived from events.
    for (const e of events) {
      const at = (id: unknown) => {
        const s = state ?? prev;
        if (!s || typeof id !== "string") return undefined;
        return s.units[id]?.hex ?? prev?.units[id]?.hex ?? s.garrisons[id]?.hex ?? prev?.garrisons[id]?.hex ?? undefined;
      };
      if (e.t === "ATTACK_DECLARED") {
        for (const t of e.targetIds as string[]) {
          const from = at(e.attackerId);
          const to = at(t);
          if (from && to) get().pushFx({ kind: "BEAM", from, to, color: "#ffd35a" });
        }
      }
      if (e.t === "DAMAGE" && (e.amount as number) > 0) {
        const to = at(e.unitId);
        if (to) get().pushFx({ kind: "DAMAGE", to, text: `-${e.amount}`, color: "#ff6b6b" });
      }
      if (e.t === "MOVED" && e.to) {
        const cell = (state ?? prev)?.map.hexes.find((c) => c.q === (e.to as Hex).q && c.r === (e.to as Hex).r);
        if (cell?.terrain === "WATER") get().pushFx({ kind: "SPLASH", to: e.to as Hex });
      }
      if (e.t === "UNIT_DEFEATED" && e.hex) get().pushFx({ kind: "BOOM", to: e.hex as Hex });
      if (e.t === "GARRISON_DEFEATED") {
        const to = prev?.garrisons[e.garrisonId as string]?.hex;
        if (to) get().pushFx({ kind: "BOOM", to });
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
      log: [...get().log, ...events].slice(-200),
      mode: keepMode ? { kind: "FORCED_MOVE", path: [] } : events.length ? { kind: "NONE" } : get().mode,
    });
  },
  setMode: (mode) => set({ mode }),
  setHover: (hover) => set({ hover }),
  setError: (error) => set({ error }),
  pushFx: (f) => set({ fx: [...get().fx, { ...f, id: ++fxId, born: performance.now() }] }),
  pruneFx: () => {
    const now = performance.now();
    const fx = get().fx.filter((f) => now - f.born < 1600);
    if (fx.length !== get().fx.length) set({ fx });
  },
}));
