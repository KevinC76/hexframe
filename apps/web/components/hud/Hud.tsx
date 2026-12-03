"use client";
import { CONTENT, TERRAIN_HELP } from "@hexframe/content";
import { adjacent, eq as eqHex, pendingOptions, type GameState, type Side, type TacticsCardDef, type UnitState } from "@hexframe/engine";
import { useEffect, useRef } from "react";
import { describeEvent, pieceName } from "@/lib/describe";
import { isMyTurn, sendCommand, useHighlights } from "@/lib/interaction";
import { useGame } from "@/lib/store";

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
    <div className="panel w-80 space-y-3 p-3 text-sm">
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
          <div className="text-[11px] uppercase tracking-wider opacity-60">
            Primary action {canPrimary ? "available" : "used"}
            {Object.entries(act.extra).some(([, v]) => v) && " · extra: " + Object.entries(act.extra).filter(([, v]) => v).map(([k, v]) => `${k}×${v}`).join(", ")}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={`btn ${mode.kind === "ADVANCE" ? "btn-active" : ""}`} disabled={!advanceAvailable} onClick={() => setMode({ kind: "ADVANCE" })}>
              Advance {u.statuses.SLOW ? "(Slowed)" : `(${3 + u.speed})`}
            </button>
            {u.statuses.SLOW && advanceAvailable && (
              <button className="btn" onClick={() => sendCommand({ type: "ADVANCE", to: u.hex! })}>
                Spend Slowed Advance
              </button>
            )}
            <button className={`btn ${mode.kind === "DASH" ? "btn-active" : ""}`} disabled={!canPrimary && !(act.extra.DASH ?? 0)} onClick={() => setMode({ kind: "DASH" })}>
              Dash (TL 2)
            </button>
            <button className="btn" disabled={!canPrimary && !(act.extra.ENERGIZE ?? 0)} onClick={() => sendCommand({ type: "ENERGIZE" })}>
              Energize (TL 2)
            </button>
            {rescuable.map((g) => (
              <button key={g.id} className="btn" disabled={!canPrimary && !(act.extra.RESCUE ?? 0)} onClick={() => sendCommand({ type: "RESCUE", garrisonId: g.id })}>
                Rescue {g.id} (TL 2)
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="text-[11px] uppercase tracking-wider opacity-60">Attacks</div>
            {hl.options.length === 0 && <div className="text-xs opacity-60">No legal targets.</div>}
            {hl.options.map((o, i) => (
              <div key={i}>
                <button
                  className={`btn w-full text-left ${mode.kind === "ATTACK" && mode.optionIndex === i ? "btn-active" : ""}`}
                  onClick={() => setMode({ kind: "ATTACK", optionIndex: i, rotation: o.aoe?.[0]?.rotation ?? 0 })}
                >
                  {o.weapon.name} {o.source.cardId ? "🂠" : ""}
                  <span className="float-right opacity-80">
                    TL {o.tl} · {o.weapon.aoe ? "SP" : `R ${o.weapon.range}`} · S {o.weapon.strength}
                  </span>
                </button>
                {mode.kind === "ATTACK" && mode.optionIndex === i && o.aoe && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {o.aoe.map((a) => (
                      <button key={a.rotation} className={`btn px-2 ${mode.rotation === a.rotation ? "btn-active" : ""}`} onClick={() => setMode({ ...mode, rotation: a.rotation })}>
                        ↻{a.rotation} ({a.targetIds.length})
                      </button>
                    ))}
                    <button className="btn btn-primary" onClick={() => sendCommand({ type: "ATTACK", ...o.source, aoeRotation: mode.rotation })}>
                      Fire
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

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
                  {a.type === "COMMAND" && (
                    <button
                      className="btn mt-1"
                      disabled={used || u.energy < (a.energyCost ?? 0)}
                      onClick={() => (move ? setMode({ kind: "MOVE_ABILITY", abilityId: a.id, distance: move.n }) : sendCommand({ type: "USE_COMMAND", abilityId: a.id }))}
                    >
                      {used ? "Used" : move ? "Use — pick a hex" : "Use"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {u.hex && (eqHex(u.hex, s.bases.RED) || eqHex(u.hex, s.bases.BLUE)) && (
            <div className="text-xs text-amber-300">This unit is on its Base: move off it before ending the activation.</div>
          )}
          <button className="btn btn-primary w-full" disabled={!act.primaryUsed} onClick={() => sendCommand({ type: "END_ACTIVATION" })}>
            End activation
          </button>
          {mode.kind !== "NONE" && (
            <button className="btn w-full" onClick={() => setMode({ kind: "NONE" })}>
              Cancel selection
            </button>
          )}
        </>
      ) : (
        <div className="text-xs opacity-70">{act.side === you ? "Resolve the prompt…" : "Opponent is activating…"}</div>
      )}
    </div>
  );
}

function Card({ card, onPlay, disabled }: { card: TacticsCardDef; onPlay?: () => void; disabled?: boolean }) {
  const color = card.type === "ATTACK" ? "from-red-700/80" : card.type === "COMMAND" ? "from-blue-700/80" : "from-amber-600/80";
  return (
    <div className={`card3d panel w-40 bg-gradient-to-b ${color} to-black/60 p-2 text-xs`} style={{ perspective: 600 }}>
      <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
        {card.type}
        {card.tlCost ? ` · TL ${card.tlCost}` : ""}
      </div>
      <div className="font-black">{card.name}</div>
      <div className="mt-1 min-h-12 opacity-85">{card.text}</div>
      <div className="mt-1 text-[10px] opacity-60">{card.signatureTitle ?? card.requiredTrait ?? "Any squad"}</div>
      {onPlay && (
        <button className="btn mt-1 w-full" disabled={disabled} onClick={onPlay}>
          Play
        </button>
      )}
    </div>
  );
}

export function Hand() {
  const s = useGame((x) => x.state)!;
  const you = useGame((x) => x.you)!;
  const setMode = useGame((x) => x.setMode);
  const hand = s.players[you].hand.filter((c) => c !== "hidden");
  const act = s.activation;
  const canCommand = !!act && act.side === you && !s.pending && !act.tacticsPlayedBy.includes(you);
  const activeDef = act ? CONTENT.units[s.units[act.unitId]!.defId] : undefined;
  return (
    <div className="flex items-end gap-2">
      {hand.map((cid) => {
        const card = CONTENT.tactics[cid]!;
        const sigOk = !card.signatureTitle || card.signatureTitle === activeDef?.title;
        const traitOk = !card.targetTrait || !!activeDef?.traits.includes(card.targetTrait);
        const move = hasMoveOp(card.ops);
        return (
          <Card
            key={cid}
            card={card}
            {...(card.type === "COMMAND"
              ? {
                  disabled: !canCommand || !sigOk || !traitOk,
                  onPlay: () => (move ? setMode({ kind: "MOVE_ABILITY", cardId: cid, distance: move.n }) : sendCommand({ type: "PLAY_TACTICS", cardId: cid })),
                }
              : {})}
          />
        );
      })}
      <div className="panel px-2 py-1 text-[11px] opacity-70">
        Deck {s.players[you].deck.length}
        <br />
        Opp. hand {s.players[you === "RED" ? "BLUE" : "RED"].hand.length}
      </div>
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

export function DiceTray() {
  const dice = useGame((x) => x.lastDice);
  if (!dice) return null;
  return (
    <div className="panel px-3 py-2">
      <div className="mb-1 text-[11px] uppercase tracking-wider opacity-60">{dice.label}</div>
      <div className="flex flex-wrap gap-1">
        {dice.values.map((v, i) => (
          <span
            key={`${i}-${v}-${dice.values.join()}`}
            className={`die ${v >= 9 ? "bg-yellow-300 text-black" : v === 1 ? "bg-zinc-700 text-zinc-400" : v >= 4 ? "bg-emerald-500 text-black" : "bg-zinc-500 text-black"}`}
          >
            {v}
          </span>
        ))}
      </div>
      <div className="mt-1 text-[10px] opacity-60">≥4 hits (before Accuracy) · 9–10 crit · 1 always misses</div>
    </div>
  );
}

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
