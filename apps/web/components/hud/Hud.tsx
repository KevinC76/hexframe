"use client";
import { CONTENT, TERRAIN_HELP } from "@hexframe/content";
import { adjacent, DEFAULT_OPTIONS, eq as eqHex, MODE_INFO, pendingOptions, type GameState, type Side, type TacticsCardDef, type UnitState } from "@hexframe/engine";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DieTone } from "@/components/three/Dice";
import { describeEvent, pieceName } from "@/lib/describe";
import { isMyTurn, sendCommand, useHighlights } from "@/lib/interaction";
import { TacticsCard } from "@/components/cards/TacticsCard";
import { useGame, type DiceRoll } from "@/lib/store";

const SIDE_TXT: Record<Side, string> = { RED: "text-[var(--red)]", BLUE: "text-[var(--blue)]" };
const SIDE_BG: Record<Side, string> = { RED: "bg-[var(--red)]", BLUE: "bg-[var(--blue)]" };

/** A boolean UI preference remembered in localStorage (collapsed panels, etc.). */
function usePref(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(initial);
  useEffect(() => {
    const saved = localStorage.getItem(`hexframe:${key}`);
    if (saved !== null) setV(saved === "1");
  }, [key]);
  return [
    v,
    (next: boolean) => {
      setV(next);
      localStorage.setItem(`hexframe:${key}`, next ? "1" : "0");
    },
  ];
}

export function TopBar() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you);
  const lobby = useGame((x) => x.lobby);
  const [confirming, setConfirming] = useState(false);
  const phase = Math.min(s.phases, Math.ceil(s.currentTick / 10));
  const round = ((s.currentTick - 1) % 10) + 1;
  const match = s.match ?? DEFAULT_OPTIONS;
  const away = (["RED", "BLUE"] as const).some((x) => lobby?.seats[x] && !lobby.seats[x]!.connected);
  return (
    <div className="panel flex h-9 items-center gap-3 px-3 text-xs" data-testid="top-bar">
      <span className="font-black tracking-[0.25em] opacity-80">HEXFRAME</span>
      <span className="rounded bg-white/5 px-2 py-0.5 font-mono" title="Phase · Round">
        P{phase} · R{round}
      </span>
      <span className="flex items-center gap-1.5 rounded bg-white/5 px-2 py-0.5 font-bold" title={`${lobby?.seats.RED?.name ?? "RED"} vs ${lobby?.seats.BLUE?.name ?? "BLUE"}`}>
        <span className={SIDE_TXT.RED}>{s.players.RED.vp}</span>
        <span className="opacity-40">:</span>
        <span className={SIDE_TXT.BLUE}>{s.players.BLUE.vp}</span>
        <span className="font-normal opacity-50">VP</span>
      </span>
      <span className="text-amber-200/90" title={MODE_INFO[match.mode].summary} data-testid="mode-badge">
        {match.squadSize}v{match.squadSize} · {MODE_INFO[match.mode].label}
      </span>
      {away && <span className="text-amber-300">opponent disconnected…</span>}
      <span className="ml-auto flex items-center gap-2 opacity-80">
        <span className={`h-2 w-2 rounded-full ${you ? SIDE_BG[you] : ""}`} />
        <span>
          {you ? lobby?.seats[you]?.name : ""} · <span className="font-mono">{lobby?.code}</span>
        </span>
      </span>
      {you && s.status === "PLAYING" && (
        <button className="rounded border border-red-400/40 px-2 py-0.5 text-red-300 hover:bg-red-500/15" onClick={() => setConfirming(true)}>
          🏳 Surrender
        </button>
      )}
      {confirming && <SurrenderDialog onClose={() => setConfirming(false)} />}
    </div>
  );
}

/** Asks twice before conceding: the match ends immediately and cannot be undone. */
function SurrenderDialog({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Portal to <body>: the top bar's backdrop blur would otherwise trap a fixed overlay inside it.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="surrender-title" className="panel w-80 space-y-3 p-5 text-sm" onClick={(e) => e.stopPropagation()}>
        <h2 id="surrender-title" className="text-lg font-black">
          Surrender this match?
        </h2>
        <p className="opacity-80">Your opponent wins immediately, whatever the score. This cannot be undone.</p>
        <div className="flex justify-end gap-2">
          <button className="btn" autoFocus onClick={onClose}>
            Keep fighting
          </button>
          <button
            className="btn border-red-400/60 bg-red-600/80 text-white hover:bg-red-600"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await sendCommand({ type: "SURRENDER" });
              onClose();
            }}
          >
            Yes, surrender
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function TimelineTrack() {
  const s = useGame((x) => x.state)!;
  const phase = Math.ceil(s.currentTick / 10);
  const lo = (phase - 1) * 10;
  const token = (u: UnitState) => (
    <div
      key={u.id}
      title={pieceName(s, u.id)}
      className={`${SIDE_BG[u.side]} flex h-5 w-5 items-center justify-center rounded-full text-[8px] font-black text-black ${s.activation?.unitId === u.id ? "ring-2 ring-yellow-300" : ""} ${u.hex ? "" : "opacity-60"}`}
    >
      {CONTENT.units[u.defId]!.name.slice(0, 2).toUpperCase()}
    </div>
  );
  const at = (tick: number, side: Side) =>
    Object.values(s.units)
      .filter((u) => u.side === side && u.tick === tick)
      .sort((a, b) => a.stack - b.stack);
  const later = Object.values(s.units).filter((u) => u.tick > lo + 10);
  const [open, setOpen] = usePref("timeline-open", false);
  const queue = Object.values(s.units)
    .filter((u) => u.tick >= s.currentTick)
    .sort((a, b) => a.tick - b.tick || a.stack - b.stack)
    .slice(0, 6);
  return (
    <div className="panel px-2 py-1.5" data-testid="timeline">
      <div className="flex items-center gap-2">
        <button
          className="text-[10px] uppercase tracking-wider opacity-60 hover:opacity-100"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          title={open ? "Collapse timeline" : "Expand timeline"}
        >
          {open ? "▾" : "▸"} Timeline
        </button>
        {!open && (
          <div className="flex items-center gap-1" data-testid="timeline-compact">
            {queue.map((u) => (
              <div key={u.id} className="flex items-center gap-0.5">
                {token(u)}
                <span className="text-[9px] opacity-50">{((u.tick - 1) % 10) + 1}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div className="mt-1 flex gap-0.5">
          {Array.from({ length: 10 }, (_, i) => lo + i + 1).map((tick) => (
            <div key={tick} className={`flex w-8 flex-col items-center gap-0.5 rounded py-0.5 ${tick === s.currentTick ? "bg-yellow-300/15 ring-1 ring-yellow-300/50" : "bg-white/[0.04]"}`}>
              <div className="flex min-h-5 flex-col gap-0.5">{at(tick, "RED").map(token)}</div>
              <div className="text-[10px] font-bold opacity-60">{tick - lo}</div>
              <div className="flex min-h-5 flex-col gap-0.5">{at(tick, "BLUE").map(token)}</div>
            </div>
          ))}
          <div className="flex w-10 flex-col items-center justify-center gap-0.5 rounded bg-white/[0.04] py-0.5 text-[9px]">
            <span className="opacity-50">later</span>
            <div className="flex flex-wrap justify-center gap-0.5">{later.map(token)}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function hasMoveOp(ops: { op: string }[] | undefined) {
  return (ops ?? []).find((o) => o.op === "MOVE") as { op: "MOVE"; n: number } | undefined;
}

export function ActivePanel() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you);
  const mode = useGame((x) => x.mode);
  const setMode = useGame((x) => x.setMode);
  const hl = useHighlights();
  const act = s.activation;
  if (!act) return null;
  const u = s.units[act.unitId]!;
  const def = CONTENT.units[u.defId]!;
  const mine = act.side === you && !s.pending;
  const canPrimary = !act.primaryUsed;
  const advanceAvailable = !act.advanceUsed || (act.extra.ADVANCE ?? 0) > 0;
  const rescuable = Object.values(s.garrisons).filter((g) => g.side === u.side && u.hex && adjacent(g.hex, u.hex));

  return (
    <div className="panel w-72 space-y-2 p-3 text-sm">
      <div>
        <div className="flex items-baseline justify-between">
          <span className={`text-lg font-black ${SIDE_TXT[u.side]}`}>{def.name}</span>
          <span className="text-xs opacity-70">{def.cardNumber}</span>
        </div>
        <div className="text-xs opacity-70">
          {def.title} · {def.traits.filter((t) => t !== def.title).join(" · ")}
        </div>
        <div className="mt-1 flex flex-wrap gap-3 text-xs">
          <span>
            ♥ {u.hp}/{def.hp}
          </span>
          <span>VP {def.vp}</span>
          <span className="text-yellow-300">⚡ {u.energy}</span>
          <span className="text-sky-300">⛨ {u.shields.filter(Boolean).length}/{u.shields.length}</span>
          <span>Spd +{u.speed}</span>
          <span>Str +{u.strength}</span>
          {Object.entries(u.statuses)
            .filter(([, v]) => v)
            .map(([k]) => (
              <span key={k} className="rounded bg-fuchsia-500/30 px-1">
                {k}
              </span>
            ))}
        </div>
      </div>

      {mine ? (
        <>
          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-wider opacity-60">Abilities</div>
            {def.abilities.map((a) => {
              const used = act.commandsUsed.includes(a.id);
              const move = hasMoveOp(a.ops);
              return (
                <div key={a.id} className="rounded bg-white/5 p-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <b>{a.name}</b>
                    <span className="opacity-60">
                      {a.type}
                      {a.energyCost ? ` · ⚡${a.energyCost}` : ""}
                    </span>
                  </div>
                  <div className="opacity-75">{a.text}</div>
                </div>
              );
            })}
          </div>

        </>
      ) : (
        <div className="text-xs opacity-70">{act.side === you ? "Resolve the prompt…" : "Opponent is activating…"}</div>
      )}
    </div>
  );
}

/** Why a card can't be played right now (null = playable), plus how to play it. */
function cardPlay(s: GameState, you: Side, cid: string, attackOpts: ReturnType<typeof useHighlights>["options"]) {
  const card = CONTENT.tactics[cid]!;
  const act = s.activation;
  if (card.type === "RESPONSE") return { reason: "Response: offered automatically when its trigger happens", play: null };
  if (!act || act.side !== you || s.pending) return { reason: "Play during your own activation", play: null };
  if (act.tacticsPlayedBy.includes(you)) return { reason: "Only one Tactics card per activation", play: null };
  const def = CONTENT.units[s.units[act.unitId]!.defId]!;
  if (card.signatureTitle && card.signatureTitle !== def.title) return { reason: `Only ${card.signatureTitle} can use this`, play: null };
  if (card.targetTrait && !def.traits.includes(card.targetTrait)) return { reason: `Active unit needs the ${card.targetTrait} trait`, play: null };
  if (card.type === "ATTACK") {
    const idx = attackOpts.findIndex((o) => o.source.cardId === cid);
    if (idx < 0) return { reason: act.primaryUsed ? "Primary action already used" : "No target in range", play: null };
    const o = attackOpts[idx]!;
    return { reason: null, play: { kind: "ATTACK" as const, idx, rotation: o.aoe?.[0]?.rotation ?? 0 } };
  }
  const move = hasMoveOp(card.ops);
  return { reason: null, play: move ? { kind: "MOVE" as const, n: move.n } : { kind: "NOW" as const } };
}

export function Hand() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you)!;
  const setMode = useGame((x) => x.setMode);
  const hl = useHighlights();
  const [open, setOpen] = useState<string | null>(null);
  const hand = s.players[you].hand.filter((c) => c !== "hidden");
  const n = hand.length;
  const play = (cid: string) => {
    const p = cardPlay(s, you, cid, hl.options).play;
    setOpen(null);
    if (!p) return;
    if (p.kind === "ATTACK") setMode({ kind: "ATTACK", optionIndex: p.idx, rotation: p.rotation });
    else if (p.kind === "MOVE") setMode({ kind: "MOVE_ABILITY", cardId: cid, distance: p.n });
    else void sendCommand({ type: "PLAY_TACTICS", cardId: cid });
  };
  const openCard = open ? CONTENT.tactics[open] : undefined;
  const openState = open ? cardPlay(s, you, open, hl.options) : null;
  return (
    <div className="flex items-end gap-3">
      <div className="hf-fan" style={{ width: 70 + n * 78 }} data-testid="hand">
        {hand.map((cid, i) => {
          const { reason } = cardPlay(s, you, cid, hl.options);
          const off = i - (n - 1) / 2;
          return (
            <div key={cid} className="hf-fan-slot" style={{ left: i * 78, transform: `rotate(${off * 5}deg) translateY(${Math.abs(off) * 6}px) scale(0.8)` }}>
              <TacticsCard card={CONTENT.tactics[cid]!} size="md" playable={!reason} disabledReason={reason} onClick={() => setOpen(cid)} />
            </div>
          );
        })}
      </div>
      <div className="panel mb-1 px-2 py-1 text-[11px] opacity-80">
        Deck {s.players[you].deck.length}
        <br />
        Opp. hand {s.players[you === "RED" ? "BLUE" : "RED"].hand.length}
      </div>
      {openCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setOpen(null)}>
          <div className="flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <TacticsCard card={openCard} size="lg" playable={!openState?.reason} disabledReason={openState?.reason} />
            <div className="flex gap-2">
              <button className="btn btn-primary px-6" disabled={!!openState?.reason} onClick={() => play(open!)}>
                {openCard.type === "ATTACK" ? "Choose target" : hasMoveOp(openCard.ops) ? "Choose hex" : "Play card"}
              </button>
              <button className="btn" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PendingPrompt() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you)!;
  const mode = useGame((x) => x.mode);
  const setMode = useGame((x) => x.setMode);
  const p = s.pending;
  if (!p) return null;
  if (p.awaiting !== you)
    return <div className="panel px-4 py-2 text-sm">Waiting for opponent to {p.kind === "FORCED_MOVE" ? "move a unit" : "respond"}…</div>;
  if (p.kind === "FORCED_MOVE") {
    const path = mode.kind === "FORCED_MOVE" ? mode.path : [];
    return (
      <div className="panel space-y-2 px-4 py-3 text-sm">
        <div>
          <b>{p.mode === "PUSH" ? "Push" : "Pull"}</b> {pieceName(s, p.targetId)} up to {p.n} hex(es). Click hexes to build the path ({path.length}/{p.n}). Moving into
          terrain or a piece causes a collision.
        </div>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => sendCommand({ type: "FORCED_MOVE", path })}>
            Confirm
          </button>
          <button className="btn" onClick={() => setMode({ kind: "FORCED_MOVE", path: [] })}>
            Reset
          </button>
          <button className="btn" onClick={() => sendCommand({ type: "FORCED_MOVE", path: [] })}>
            Don't move
          </button>
        </div>
      </div>
    );
  }
  const opts = pendingOptions(CONTENT, s, you);
  const label = p.window.replaceAll("_", " ").toLowerCase();
  return (
    <div className="panel space-y-2 px-4 py-3 text-sm">
      <div>
        Response window: <b className="capitalize">{label}</b>
      </div>
      <div className="flex flex-wrap gap-2">
        {opts.map((o, i) => (
          <button key={i} className="btn" onClick={() => sendCommand({ type: "RESPOND", sourceUnitId: o.sourceUnitId, abilityId: o.abilityId, cardId: o.cardId })}>
            {o.name} <span className="opacity-60">({pieceName(s, o.sourceUnitId)})</span>
          </button>
        ))}
        <button className="btn btn-primary" onClick={() => sendCommand({ type: "PASS" })}>
          Pass
        </button>
      </div>
    </div>
  );
}

const DiceCanvas = dynamic(() => import("@/components/three/Dice"), { ssr: false });
const ROLL_MS = 1100;
const STAGGER_MS = 70;

function toneFor(d: DiceRoll, v: number, i: number): DieTone {
  if (d.kind === "ROLL_OFF") {
    const other = d.values[1 - i]!;
    return v > other ? "crit" : v < other ? "miss" : "neutral";
  }
  if (v === 1) return "fail";
  if (v >= 9) return "crit";
  return v + (d.accuracy ?? 0) >= 4 ? "hit" : "miss";
}

export function DiceTray() {
  const dice = useGame((x) => x.lastDice);
  const skip = useGame((x) => x.skipDice);
  const [, tick] = useState(0);
  const settleAt = dice ? dice.born + ROLL_MS + dice.values.length * STAGGER_MS : 0;
  useEffect(() => {
    if (!dice) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, settleAt - performance.now()) + 20);
    return () => clearTimeout(t);
  }, [dice, settleAt]);
  if (!dice) return null;
  const settled = performance.now() >= settleAt;
  const tones = dice.values.map((v, i) => toneFor(dice, v, i));
  const hits = tones.filter((t) => t === "hit" || t === "crit").length;
  const crits = tones.filter((t) => t === "crit").length;
  const rows = Math.ceil(dice.values.length / 5);
  return (
    <div className="panel w-80 px-3 py-2" data-testid="dice-tray">
      <div className="flex items-center justify-between">
        <div className="text-[11px] uppercase tracking-wider opacity-60">{dice.label}</div>
        {!settled && (
          <button className="text-[11px] underline opacity-70" onClick={skip}>
            skip
          </button>
        )}
      </div>
      <div className="relative -mx-1" style={{ height: 130 + (rows - 1) * 60 }} onClick={skip}>
        <DiceCanvas values={dice.values} tones={tones} born={dice.born} seed={dice.seed} />
      </div>
      <div className={`flex flex-wrap gap-1 transition-opacity ${settled ? "opacity-100" : "opacity-0"}`} data-testid="dice-values">
        {dice.values.map((v, i) => (
          <span key={`${dice.seed}-${i}`} className={`die ${DIE_CLASS[tones[i]!]}`}>
            {v}
          </span>
        ))}
      </div>
      {settled && (
        <div className="mt-1 text-xs">
          {dice.kind === "ATTACK" ? (
            <>
              <b className="text-emerald-300">{hits} hit{hits === 1 ? "" : "s"}</b>
              {crits > 0 && <b className="ml-2 text-yellow-300">{crits} critical</b>}
              {dice.accuracy === undefined && <span className="ml-2 opacity-60">(before Accuracy)</span>}
            </>
          ) : null}
          {dice.summary && <div className="opacity-75">{dice.summary}</div>}
        </div>
      )}
      <div className="mt-1 text-[10px] opacity-50">Hit on 4+ after Accuracy · 9–10 always hit &amp; crit · 1 always misses</div>
    </div>
  );
}

const DIE_CLASS: Record<DieTone, string> = {
  crit: "bg-yellow-300 text-black",
  hit: "bg-emerald-500 text-black",
  miss: "bg-zinc-500 text-black",
  fail: "bg-red-900 text-red-200",
  neutral: "bg-zinc-300 text-black",
};

export function BattleLog() {
  const log = useGame((x) => x.log);
  const s = useGame((x) => x.state);
  const [open, setOpen] = usePref("log-open", true);
  const ref = useRef<HTMLDivElement>(null);
  const lines = log.map((e) => describeEvent(s, e)).filter((l): l is string => !!l);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [lines.length, open]);
  return (
    <div className="panel w-80 overflow-hidden font-mono text-[11px] leading-snug" data-testid="battle-log">
      <button
        className="flex w-full items-center gap-2 px-2 py-1 text-left font-sans text-[10px] uppercase tracking-wider opacity-70 hover:opacity-100"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>{open ? "▾" : "▸"} Battle log</span>
        {!open && <span className="truncate font-mono normal-case tracking-normal opacity-80">{lines.at(-1)}</span>}
      </button>
      {open && (
        <div ref={ref} className="h-40 overflow-y-auto px-2 pb-2">
          {lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorToast() {
  const error = useGame((x) => x.error);
  const setError = useGame((x) => x.setError);
  if (!error) return null;
  return (
    <button className="panel border-red-500/60 px-4 py-2 text-sm text-red-300" onClick={() => setError(null)}>
      ⚠ {error}
    </button>
  );
}

export function GameOver({ s }: { s: GameState }) {
  if (s.status !== "ENDED") return null;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="panel space-y-3 p-8 text-center">
        <div className="text-4xl font-black">
          <span className={SIDE_TXT[s.winner!]}>{s.winner}</span> wins
        </div>
        {s.surrendered && <div className="text-amber-300">{s.surrendered} surrendered.</div>}
        <div>
          RED {s.players.RED.vp} VP · BLUE {s.players.BLUE.vp} VP
        </div>
        <a className="btn btn-primary inline-block" href="/">
          New battle
        </a>
      </div>
    </div>
  );
}

export function TurnBanner() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you);
  const mine = isMyTurn(s, you);
  return (
    <div className={`panel px-4 py-1.5 text-sm font-bold ${mine ? "text-emerald-300" : "opacity-70"}`}>
      {mine ? "Your move" : "Opponent's move"}
    </div>
  );
}

/** Hover info for the hex under the cursor: terrain, height, and who stands there. */
export function TerrainChip() {
  const s = useGame((x) => x.state);
  const hover = useGame((x) => x.hover);
  if (!s || !hover) return null;
  const cell = s.map.hexes.find((c) => c.q === hover.q && c.r === hover.r);
  if (!cell) return null;
  const unit = Object.values(s.units).find((u) => u.hex && eqHex(u.hex, hover));
  const obj = Object.values(s.objectives).find((o) => o.hex && eqHex(o.hex, hover));
  const pickup = Object.values(s.pickups).find((p) => eqHex(p.hex, hover));
  return (
    <div className="panel pointer-events-none px-3 py-1.5 text-xs" data-testid="terrain-chip">
      <div className="font-bold">
        {TERRAIN_HELP[cell.terrain].split(":")[0]} · Elevation {cell.elevation}
        {unit && <span className={`ml-2 ${SIDE_TXT[unit.side]}`}>{CONTENT.units[unit.defId]!.name}</span>}
        {obj && <span className="ml-2 text-yellow-200">Beacon{obj.controller ? ` (${obj.controller})` : ""}</span>}
        {pickup && <span className="ml-2 text-sky-200">{pickup.kind.toLowerCase()} pickup</span>}
      </div>
      {cell.terrain !== "NONE" && <div className="opacity-75">{TERRAIN_HELP[cell.terrain].split(": ")[1]}</div>}
    </div>
  );
}
