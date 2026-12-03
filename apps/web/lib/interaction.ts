"use client";
import { CONTENT } from "@hexframe/content";
import {
  adjacent,
  attackOptions,
  distance,
  eq,
  key,
  legalMoves,
  type AttackOption,
  type Command,
  type GameState,
  type Hex,
  type Side,
} from "@hexframe/engine";
import { useMemo } from "react";
import { emitAck } from "./socket";
import { useGame, type Mode } from "./store";

export async function sendCommand(cmd: Command) {
  const res = await emitAck("game:command", cmd);
  if (!res.ok) useGame.getState().setError(res.error);
  else useGame.getState().setError(null);
}

export interface Highlights {
  moves: Map<string, Hex[]>; // end hex key → path (Advance, or the explicit mode's move)
  dash: Map<string, Hex[]>; // Dash-only destinations shown alongside Advance in the default mode
  attackable: Map<string, number[]>; // piece id → indices of single-target options that can hit it
  targets: Set<string>; // piece ids
  aoe: Set<string>; // hex keys
  path: Hex[];
  options: AttackOption[];
}

export function isMyTurn(s: GameState | null, you: Side | null): boolean {
  if (!s || !you || s.status === "ENDED") return false;
  if (s.pending) return s.pending.awaiting === you;
  return s.activation?.side === you;
}

export function computeHighlights(s: GameState | null, you: Side | null, mode: Mode): Highlights {
  const empty: Highlights = { moves: new Map(), dash: new Map(), attackable: new Map(), targets: new Set(), aoe: new Set(), path: [], options: [] };
  if (!s || !isMyTurn(s, you)) return empty;
  const options = s.pending ? [] : attackOptions(CONTENT, s);
  const h: Highlights = { ...empty, moves: new Map(), dash: new Map(), attackable: new Map(), targets: new Set(), aoe: new Set(), options };
  options.forEach((o, i) => {
    if (o.aoe) return;
    for (const t of o.targetIds) h.attackable.set(t, [...(h.attackable.get(t) ?? []), i]);
  });
  // Default mode: show everything the unit can do with one click.
  if (mode.kind === "NONE" && s.activation && !s.pending) {
    const act = s.activation;
    if (!act.advanceUsed || (act.extra.ADVANCE ?? 0) > 0) for (const r of legalMoves(CONTENT, s, "ADVANCE")) h.moves.set(key(r.hex), r.path);
    if (!act.primaryUsed || (act.extra.DASH ?? 0) > 0)
      for (const r of legalMoves(CONTENT, s, "DASH")) if (!h.moves.has(key(r.hex))) h.dash.set(key(r.hex), r.path);
    for (const id of h.attackable.keys()) h.targets.add(id);
  }
  if (mode.kind === "ADVANCE" || mode.kind === "DASH" || mode.kind === "MOVE_ABILITY") {
    const reach = legalMoves(CONTENT, s, mode.kind === "MOVE_ABILITY" ? { move: mode.distance } : mode.kind);
    for (const r of reach) h.moves.set(key(r.hex), r.path);
  }
  if (mode.kind === "ATTACK") {
    const opt = options[mode.optionIndex];
    if (opt?.aoe) {
      const a = opt.aoe.find((x) => x.rotation === mode.rotation) ?? opt.aoe[0];
      a?.hexes.forEach((x) => h.aoe.add(key(x)));
      a?.targetIds.forEach((t) => h.targets.add(t));
    } else opt?.targetIds.forEach((t) => h.targets.add(t));
  }
  if (mode.kind === "FORCED_MOVE") h.path = mode.path;
  return h;
}

export function useHighlights(): Highlights {
  const s = useGame((x) => x.state);
  const you = useGame((x) => x.you);
  const mode = useGame((x) => x.mode);
  return useMemo(() => computeHighlights(s, you, mode), [s, you, mode]);
}

function pieceAt(s: GameState, h: Hex): string | undefined {
  return (
    Object.values(s.units).find((u) => eq(u.hex, h))?.id ?? Object.values(s.garrisons).find((g) => eq(g.hex, h))?.id
  );
}

/** Last pointer position in screen pixels, used to place the weapon picker next to the click. */
let lastPointer = { x: 0, y: 0 };
if (typeof window !== "undefined") window.addEventListener("pointerdown", (e) => (lastPointer = { x: e.clientX, y: e.clientY }), true);

/** What a click on this hex would do, for the cursor hint. */
export function clickHint(s: GameState, hl: Highlights, h: Hex): { text: string; tone: "move" | "dash" | "attack" } | null {
  if (hl.moves.has(key(h))) return { text: "Advance", tone: "move" };
  if (hl.dash.has(key(h))) return { text: "Dash · 2 TL", tone: "dash" };
  const target = pieceAt(s, h);
  const idx = target ? hl.attackable.get(target) : undefined;
  if (idx?.length) {
    const names = idx.map((i) => hl.options[i]!.weapon.name);
    return { text: idx.length === 1 ? `Attack · ${names[0]} · TL ${hl.options[idx[0]!]!.tl}` : `Attack · choose weapon (${names.length})`, tone: "attack" };
  }
  return null;
}

/** Translate a click on a hex into a command, depending on the current mode. */
export function onHexClick(h: Hex) {
  const { state: s, you, mode, setMode } = useGame.getState();
  if (!s || !isMyTurn(s, you)) return;
  const hl = computeHighlights(s, you, mode);
  switch (mode.kind) {
    case "NONE":
    case "PICK_WEAPON": {
      if (hl.moves.has(key(h))) return void sendCommand({ type: "ADVANCE", to: h });
      if (hl.dash.has(key(h))) return void sendCommand({ type: "DASH", to: h });
      const target = pieceAt(s, h);
      const idx = target ? hl.attackable.get(target) : undefined;
      if (!target || !idx?.length) return setMode({ kind: "NONE" });
      if (idx.length === 1) return void sendCommand({ type: "ATTACK", ...hl.options[idx[0]!]!.source, targetIds: [target] });
      setMode({ kind: "PICK_WEAPON", targetId: target, optionIndices: idx, at: lastPointer });
      return;
    }
    case "ADVANCE":
    case "DASH":
      if (hl.moves.has(key(h))) void sendCommand({ type: mode.kind, to: h });
      return;
    case "MOVE_ABILITY":
      if (!hl.moves.has(key(h))) return;
      if (mode.abilityId) void sendCommand({ type: "USE_COMMAND", abilityId: mode.abilityId, moveTo: h });
      else if (mode.cardId) void sendCommand({ type: "PLAY_TACTICS", cardId: mode.cardId, moveTo: h });
      return;
    case "ATTACK": {
      const opt = hl.options[mode.optionIndex];
      if (!opt) return;
      if (opt.aoe) {
        if (hl.aoe.has(key(h))) void sendCommand({ type: "ATTACK", ...opt.source, aoeRotation: mode.rotation });
        return;
      }
      const target = pieceAt(s, h);
      if (target && hl.targets.has(target)) void sendCommand({ type: "ATTACK", ...opt.source, targetIds: [target] });
      return;
    }
    case "FORCED_MOVE": {
      const p = s.pending;
      if (p?.kind !== "FORCED_MOVE") return;
      const target = s.units[p.targetId];
      const last = mode.path[mode.path.length - 1] ?? target?.hex;
      if (!last || mode.path.length >= p.n || !adjacent(last, h)) return;
      const further = distance(p.sourceHex, h) > distance(p.sourceHex, last);
      if (p.mode === "PUSH" ? !further : further || distance(p.sourceHex, h) === distance(p.sourceHex, last)) return;
      setMode({ kind: "FORCED_MOVE", path: [...mode.path, h] });
      return;
    }
  }
}
