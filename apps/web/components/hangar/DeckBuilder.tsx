"use client";
/**
 * Tactics deck builder: filter by type, see every card (locked ones explain why),
 * inspect the hovered card at full size, and auto-fill the remaining slots.
 */
import { CONTENT } from "@hexframe/content";
import type { TacticsCardDef } from "@hexframe/engine";
import { useMemo, useState } from "react";
import { TacticsCard } from "../cards/TacticsCard";

export const DECK_SIZE = 9;
const TYPES = ["ALL", "ATTACK", "COMMAND", "RESPONSE"] as const;
const TYPE_LABEL: Record<(typeof TYPES)[number], string> = { ALL: "All", ATTACK: "Attack", COMMAND: "Command", RESPONSE: "Response" };

/** Why a card can't go in this squad's deck, or null. */
export function cardLock(card: TacticsCardDef, units: string[]): string | null {
  const defs = units.map((u) => CONTENT.units[u]!);
  if (card.signatureTitle && !defs.some((d) => d.title === card.signatureTitle)) return `Needs a unit titled “${card.signatureTitle}”`;
  if (card.requiredTrait && !defs.some((d) => d.traits.includes(card.requiredTrait!))) return `Needs a unit with “${card.requiredTrait}”`;
  return null;
}

export function DeckBuilder({ units, deck, setDeck }: { units: string[]; deck: string[]; setDeck: (d: string[]) => void }) {
  const [type, setType] = useState<(typeof TYPES)[number]>("ALL");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [inspect, setInspect] = useState<string | null>(null);
  const all = Object.values(CONTENT.tactics);
  const shown = all.filter((c) => (type === "ALL" || c.type === type) && (!availableOnly || !cardLock(c, units)));
  const full = deck.length >= DECK_SIZE;
  const counts = useMemo(
    () => Object.fromEntries(TYPES.slice(1).map((t) => [t, deck.filter((id) => CONTENT.tactics[id]!.type === t).length])),
    [deck],
  );
  const toggle = (id: string) => {
    if (deck.includes(id)) setDeck(deck.filter((c) => c !== id));
    else if (!full && !cardLock(CONTENT.tactics[id]!, units)) setDeck([...deck, id]);
  };
  // Signature and faction cards first: they are the reason to pick a squad.
  const autoFill = () => {
    const pool = all
      .filter((c) => !deck.includes(c.id) && !cardLock(c, units))
      .sort((a, b) => Number(!!b.signatureTitle) - Number(!!a.signatureTitle) || Number(!!b.requiredTrait) - Number(!!a.requiredTrait));
    setDeck([...deck, ...pool.slice(0, DECK_SIZE - deck.length).map((c) => c.id)]);
  };
  const focus = CONTENT.tactics[inspect ?? deck.at(-1) ?? shown[0]?.id ?? ""];

  return (
    <section className="panel space-y-3 p-4" data-testid="deck-builder">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-black">Tactics deck</h2>
        <div className="flex items-center gap-2">
          <div className="h-2 w-40 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${(deck.length / DECK_SIZE) * 100}%` }} />
          </div>
          <span className="font-mono text-sm font-bold" data-testid="deck-count">
            {deck.length}/{DECK_SIZE}
          </span>
          <span className="text-[11px] opacity-60">
            ATK {counts.ATTACK} · CMD {counts.COMMAND} · RSP {counts.RESPONSE}
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {TYPES.map((t) => (
            <button
              key={t}
              className={`rounded-md px-3 py-1 text-xs font-bold ${type === t ? "bg-white/15" : "bg-white/[0.03] opacity-70 hover:opacity-100"}`}
              onClick={() => setType(t)}
            >
              {TYPE_LABEL[t]}
            </button>
          ))}
          <label className="ml-2 flex items-center gap-1 text-xs opacity-80">
            <input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
            Available only
          </label>
          <button className="btn ml-2" disabled={full || units.length === 0} onClick={autoFill}>
            Auto-fill
          </button>
          <button className="btn" disabled={!deck.length} onClick={() => setDeck([])}>
            Clear
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="flex flex-wrap content-start gap-3">
          {shown.map((c) => {
            const lock = cardLock(c, units);
            const picked = deck.includes(c.id);
            return (
              <div key={c.id} className="relative" onMouseEnter={() => setInspect(c.id)} onFocus={() => setInspect(c.id)}>
                <TacticsCard
                  card={c}
                  size="sm"
                  selected={picked}
                  disabledReason={picked ? null : lock ?? (full ? `Deck is full (${DECK_SIZE}/${DECK_SIZE})` : null)}
                  onClick={() => toggle(c.id)}
                />
                {picked && (
                  <span className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400 text-sm font-black text-black shadow">
                    ✓
                  </span>
                )}
                {lock && !picked && (
                  <span className="pointer-events-none absolute inset-x-2 bottom-7 rounded bg-black/75 px-1.5 py-1 text-center text-[10px] leading-tight text-amber-200">
                    🔒 {lock}
                  </span>
                )}
              </div>
            );
          })}
          {!shown.length && <div className="text-sm opacity-60">No cards match this filter.</div>}
        </div>

        <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          {focus ? (
            <>
              <TacticsCard card={focus} size="lg" selected={deck.includes(focus.id)} disabledReason={cardLock(focus, units)} />
              <button
                className="btn btn-primary w-full"
                disabled={!deck.includes(focus.id) && (full || !!cardLock(focus, units))}
                onClick={() => toggle(focus.id)}
              >
                {deck.includes(focus.id) ? "Remove from deck" : (cardLock(focus, units) ?? (full ? "Deck is full" : "Add to deck"))}
              </button>
            </>
          ) : (
            <div className="text-sm opacity-60">Hover a card to inspect it.</div>
          )}
          {deck.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider opacity-60">In deck</div>
              <div className="flex flex-wrap gap-1">
                {deck.map((id) => (
                  <button key={id} className="rounded bg-white/[0.06] px-2 py-0.5 text-[11px] hover:bg-white/15" onClick={() => setInspect(id)}>
                    {CONTENT.tactics[id]!.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
