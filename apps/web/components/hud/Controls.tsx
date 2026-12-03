"use client";
/**
 * Simplified controls: the board does most of the work (click teal = Advance, amber = Dash,
 * enemy = attack). The dock holds only actions that have no hex to click.
 */
import { CONTENT } from "@hexframe/content";
import { adjacent, attackOptions, eq, type GameState } from "@hexframe/engine";
import { useEffect, useRef } from "react";
import { clickHint, isMyTurn, sendCommand, useHighlights } from "@/lib/interaction";
import { useGame } from "@/lib/store";

const moveOp = (ops: { op: string }[] | undefined) => (ops ?? []).find((o) => o.op === "MOVE") as { op: "MOVE"; n: number } | undefined;

function myActivation(s: GameState, you: string | null) {
  return !!s.activation && s.activation.side === you && !s.pending && s.status === "PLAYING";
}

export function ActionDock() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you);
  const mode = useGame((x) => x.mode);
  const setMode = useGame((x) => x.setMode);
  const hl = useHighlights();
  if (!myActivation(s, you)) return null;
  const act = s.activation!;
  const u = s.units[act.unitId]!;
  const def = CONTENT.units[u.defId]!;
  const canPrimary = !act.primaryUsed;
  const onBase = !!u.hex && (eq(u.hex, s.bases.RED) || eq(u.hex, s.bases.BLUE));
  const rescuable = Object.values(s.garrisons).filter((g) => g.side === u.side && u.hex && adjacent(g.hex, u.hex));
  const aoe = hl.options.map((o, i) => ({ o, i })).filter(({ o }) => o.aoe);
  const advanceLeft = !act.advanceUsed || (act.extra.ADVANCE ?? 0) > 0;

  const hint =
    mode.kind === "ATTACK"
      ? "Click a red hex to fire · R rotates the pattern · Esc cancels"
      : mode.kind === "MOVE_ABILITY"
        ? "Click a highlighted hex · Esc cancels"
        : [
            advanceLeft && hl.moves.size ? "teal = Advance" : null,
            hl.dash.size ? "amber = Dash (2 TL)" : null,
            hl.attackable.size ? "ringed enemy = Attack" : null,
          ]
            .filter(Boolean)
            .join(" · ") || (act.primaryUsed ? "Done? End the activation (E)" : "Choose an action");

  return (
    <div className="panel mx-auto flex max-w-3xl flex-col items-center gap-2 px-3 py-2" data-testid="action-dock">
      <div className="text-xs opacity-75">
        <b className="text-white">{def.name}</b> · {hint}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {u.statuses.SLOW && advanceLeft && (
          <button className="btn" onClick={() => sendCommand({ type: "ADVANCE", to: u.hex! })}>
            Shake off Slow
          </button>
        )}
        <button className="btn" disabled={!canPrimary && !(act.extra.ENERGIZE ?? 0)} onClick={() => sendCommand({ type: "ENERGIZE" })}>
          ⚡ Energize <span className="opacity-60">2 TL</span>
        </button>
        {rescuable.map((g) => (
          <button key={g.id} className="btn" disabled={!canPrimary && !(act.extra.RESCUE ?? 0)} onClick={() => sendCommand({ type: "RESCUE", garrisonId: g.id })}>
            ⛑ Rescue <span className="opacity-60">2 TL</span>
          </button>
        ))}
        {aoe.map(({ o, i }) => (
          <button
            key={i}
            className={`btn ${mode.kind === "ATTACK" && mode.optionIndex === i ? "btn-active" : ""}`}
            onClick={() => setMode({ kind: "ATTACK", optionIndex: i, rotation: o.aoe![0]!.rotation })}
          >
            ✸ {o.weapon.name} <span className="opacity-60">{o.tl} TL</span>
          </button>
        ))}
        {def.abilities
          .filter((a) => a.type === "COMMAND")
          .map((a) => {
            const used = act.commandsUsed.includes(a.id);
            const move = moveOp(a.ops);
            return (
              <button
                key={a.id}
                className={`btn ${mode.kind === "MOVE_ABILITY" && mode.abilityId === a.id ? "btn-active" : ""}`}
                title={a.text}
                disabled={used || u.energy < (a.energyCost ?? 0)}
                onClick={() => (move ? setMode({ kind: "MOVE_ABILITY", abilityId: a.id, distance: move.n }) : sendCommand({ type: "USE_COMMAND", abilityId: a.id }))}
              >
                ◆ {a.name}
                {a.energyCost ? <span className="opacity-60"> ⚡{a.energyCost}</span> : null}
              </button>
            );
          })}
        {mode.kind !== "NONE" && (
          <button className="btn" onClick={() => setMode({ kind: "NONE" })}>
            Cancel
          </button>
        )}
        <button
          className="btn btn-primary"
          disabled={!act.primaryUsed}
          title={onBase ? "Move off your Base first" : "Shortcut: E"}
          onClick={() => sendCommand({ type: "END_ACTIVATION" })}
        >
          End activation
        </button>
      </div>
      {onBase && <div className="text-[11px] text-amber-300">Deploying: move off your Base this activation.</div>}
    </div>
  );
}

/** Small menu next to the click when an enemy can be hit by more than one weapon. */
export function WeaponPicker() {
  const mode = useGame((x) => x.mode);
  const setMode = useGame((x) => x.setMode);
  const hl = useHighlights();
  if (mode.kind !== "PICK_WEAPON") return null;
  return (
    <div
      className="panel fixed z-30 w-60 space-y-1 p-2 text-sm"
      style={{ left: Math.min(mode.at.x + 12, window.innerWidth - 260), top: Math.min(mode.at.y - 20, window.innerHeight - 200) }}
      data-testid="weapon-picker"
    >
      <div className="text-[11px] uppercase tracking-wider opacity-60">Attack with…</div>
      {mode.optionIndices.map((i) => {
        const o = hl.options[i];
        if (!o) return null;
        return (
          <button key={i} className="btn w-full text-left" onClick={() => sendCommand({ type: "ATTACK", ...o.source, targetIds: [mode.targetId] })}>
            {o.weapon.name}
            <span className="float-right opacity-70">
              {o.tl} TL · R{o.weapon.range} · S{o.weapon.strength}
            </span>
          </button>
        );
      })}
      <button className="btn w-full" onClick={() => setMode({ kind: "NONE" })}>
        Cancel
      </button>
    </div>
  );
}

/** A label that follows the cursor and says what a click will do. */
export function CursorHint() {
  const s = useGame((x) => x.state);
  const you = useGame((x) => x.you);
  const hover = useGame((x) => x.hover);
  const hl = useHighlights();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`;
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  const hint = s && hover && isMyTurn(s, you) ? clickHint(s, hl, hover) : null;
  const tone = hint?.tone === "attack" ? "bg-red-500/90" : hint?.tone === "dash" ? "bg-amber-400/90 text-black" : "bg-teal-400/90 text-black";
  return (
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-40">
      {hint && <div className={`rounded px-2 py-0.5 text-xs font-bold shadow ${tone}`}>{hint.text}</div>}
    </div>
  );
}

/** Esc cancels, E ends the activation, R rotates an area pattern. */
export function useKeyboardControls() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const { state: s, you, mode, setMode } = useGame.getState();
      if (!s) return;
      if (e.key === "Escape") setMode({ kind: "NONE" });
      if ((e.key === "e" || e.key === "E") && myActivation(s, you) && s.activation!.primaryUsed) void sendCommand({ type: "END_ACTIVATION" });
      if ((e.key === "r" || e.key === "R") && mode.kind === "ATTACK") {
        const opt = attackOptions(CONTENT, s)[mode.optionIndex];
        if (!opt?.aoe?.length) return;
        const i = opt.aoe.findIndex((a) => a.rotation === mode.rotation);
        setMode({ ...mode, rotation: opt.aoe[(i + 1) % opt.aoe.length]!.rotation });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
