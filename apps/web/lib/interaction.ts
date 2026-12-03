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
  moves: Map<string, Hex[]>; // end hex key → path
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
  const empty: Highlights = { moves: new Map(), targets: new Set(), aoe: new Set(), path: [], options: [] };
  if (!s || !isMyTurn(s, you)) return empty;
  const options = s.pending ? [] : attackOptions(CONTENT, s);
  const h: Highlights = { ...empty, options };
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

/** Translate a click on a hex into a command, depending on the current mode. */
export function onHexClick(h: Hex) {
  const { state: s, you, mode, setMode } = useGame.getState();
  if (!s || !isMyTurn(s, you)) return;
  const hl = computeHighlights(s, you, mode);
  switch (mode.kind) {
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
