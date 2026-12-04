"use client";
import { CONTENT, TERRAIN_HELP } from "@hexframe/content";
import { adjacent, DEFAULT_OPTIONS, eq as eqHex, MODE_INFO, pendingOptions, type GameState, type Side, type TacticsCardDef, type UnitState } from "@hexframe/engine";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { DieTone } from "@/components/three/Dice";
import { describeEvent, pieceName } from "@/lib/describe";
import { isMyTurn, sendCommand, useHighlights } from "@/lib/interaction";
import { TacticsCard } from "@/components/cards/TacticsCard";
import { useGame, type DiceRoll } from "@/lib/store";

const SIDE_TXT: Record<Side, string> = { RED: "text-[var(--red)]", BLUE: "text-[var(--blue)]" };
const SIDE_BG: Record<Side, string> = { RED: "bg-[var(--red)]", BLUE: "bg-[var(--blue)]" };

export function TopBar() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you);
  const lobby = useGame((x) => x.lobby);
  const phase = Math.min(s.phases, Math.ceil(s.currentTick / 10));
  const round = ((s.currentTick - 1) % 10) + 1;
  return (
    <div className="panel flex items-center gap-6 px-4 py-2 text-sm">
      <span className="font-black tracking-widest">HEXFRAME</span>
      <span>
        Room <b className="font-mono">{lobby?.code}</b>
      </span>
      <span>
        Phase <b>{phase}</b>/{s.phases} · Round <b>{round}</b>
      </span>
      <span className="rounded bg-amber-300/10 px-2 py-0.5 text-xs text-amber-200" title={MODE_INFO[(s.match ?? DEFAULT_OPTIONS).mode].summary} data-testid="mode-badge">
        {(s.match ?? DEFAULT_OPTIONS).squadSize}v{(s.match ?? DEFAULT_OPTIONS).squadSize} · {MODE_INFO[(s.match ?? DEFAULT_OPTIONS).mode].label}
      </span>
      <span className={SIDE_TXT.RED}>
        RED {lobby?.seats.RED?.name} <b className="text-lg">{s.players.RED.vp}</b> VP
      </span>
      <span className={SIDE_TXT.BLUE}>
        BLUE {lobby?.seats.BLUE?.name} <b className="text-lg">{s.players.BLUE.vp}</b> VP
      </span>
      <span className="ml-auto opacity-80">
        You are <b className={you ? SIDE_TXT[you] : ""}>{you}</b>
        {(["RED", "BLUE"] as const).some((x) => lobby?.seats[x] && !lobby.seats[x]!.connected) && (
          <span className="ml-3 text-amber-300">opponent disconnected…</span>
        )}
      </span>
    </div>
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
      className={`${SIDE_BG[u.side]} flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-black text-black ${s.activation?.unitId === u.id ? "ring-2 ring-yellow-300" : ""} ${u.hex ? "" : "opacity-60"}`}
    >
      {CONTENT.units[u.defId]!.name.slice(0, 2).toUpperCase()}
    </div>
  );
  const at = (tick: number, side: Side) =>
    Object.values(s.units)
      .filter((u) => u.side === side && u.tick === tick)
      .sort((a, b) => a.stack - b.stack);
  const later = Object.values(s.units).filter((u) => u.tick > lo + 10);
  return (
    <div className="panel px-3 py-2">
      <div className="mb-1 text-[11px] uppercase tracking-wider opacity-60">Timeline — Phase {Math.min(phase, s.phases)}</div>
      <div className="flex gap-1">
        {Array.from({ length: 10 }, (_, i) => lo + i + 1).map((tick) => (
          <div key={tick} className={`flex w-12 flex-col items-center gap-1 rounded-md py-1 ${tick === s.currentTick ? "bg-yellow-300/15 ring-1 ring-yellow-300/50" : "bg-white/5"}`}>
            <div className="flex min-h-6 flex-col gap-0.5">{at(tick, "RED").map(token)}</div>
            <div className="text-xs font-bold opacity-70">{tick - lo}</div>
            <div className="flex min-h-6 flex-col gap-0.5">{at(tick, "BLUE").map(token)}</div>
          </div>
        ))}
        <div className="flex w-16 flex-col items-center justify-center gap-0.5 rounded-md bg-white/5 py-1 text-[10px]">
          <span className="opacity-60">later</span>
          <div className="flex flex-wrap justify-center gap-0.5">{later.map(token)}</div>
        </div>
      </div>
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
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [log.length]);
  return (
    <div ref={ref} className="panel h-48 w-80 overflow-y-auto p-2 font-mono text-[11px] leading-snug">
      {log.map((e, i) => {
        const line = describeEvent(s, e);
        return line ? <div key={i}>{line}</div> : null;
      })}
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
