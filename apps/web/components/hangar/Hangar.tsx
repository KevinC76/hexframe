"use client";
/**
 * Squad selection: roster (filter by faction) · 3D preview with full unit details · squad slots.
 * Clicking a roster card inspects it; "Add to squad" (or double-click) adds it.
 */
import { CONTENT, PRESET_SQUADS, presetSquad } from "@hexframe/content";
import type { UnitDef, WeaponDef } from "@hexframe/engine";
import dynamic from "next/dynamic";
import { useState } from "react";

const UnitPreview = dynamic(() => import("./UnitPreview"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-xs opacity-50">Loading hangar…</div>,
});

const FACTIONS = [
  { id: "all", label: "All" },
  { id: "accord", label: "Accord" },
  { id: "dominion", label: "Dominion" },
] as const;
const FACTION_NAME: Record<string, string> = { accord: "Meridian Accord", dominion: "Ashen Dominion" };
const FACTION_TINT: Record<string, string> = { accord: "#3fb8ff", dominion: "#ff4d5e" };
const ABILITY_TINT: Record<string, string> = {
  ATTACK: "bg-red-500/20 text-red-200",
  COMMAND: "bg-blue-500/20 text-blue-200",
  RESPONSE: "bg-amber-500/20 text-amber-200",
  ONGOING: "bg-emerald-500/20 text-emerald-200",
  SETUP: "bg-slate-500/20 text-slate-200",
};
const MAX = { hp: Math.max(...Object.values(CONTENT.units).map((u) => u.hp)), vp: Math.max(...Object.values(CONTENT.units).map((u) => u.vp)) };

/** Why a unit cannot be added right now, or null if it can. */
export function addBlocker(units: string[], id: string, size: number): string | null {
  if (units.length >= size) return `Squad is full (${size}/${size}).`;
  const d = CONTENT.units[id]!;
  if (!d.massProduced && units.some((u) => CONTENT.units[u]!.cardNumber === d.cardNumber)) return "Unique unit: already in your squad.";
  return null;
}

function Bar({ label, value, max, color, hint }: { label: string; value: number; max: number; color: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs" title={hint}>
      <span className="w-14 opacity-60">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${Math.round((value / max) * 100)}%`, background: color }} />
      </div>
      <span className="w-6 text-right font-mono font-bold">{value}</span>
    </div>
  );
}

function WeaponRow({ w }: { w: WeaponDef }) {
  return (
    <tr className="border-t border-white/5">
      <td className="py-1 pr-2 font-semibold">{w.name}</td>
      <td className="px-1 text-center font-mono">{w.tlCost}</td>
      <td className="px-1 text-center font-mono">{w.aoe ? "AREA" : w.range}</td>
      <td className="px-1 text-center font-mono">{w.strength}</td>
      <td className="pl-1 text-right text-[10px] opacity-70">
        {w.range <= 1 && !w.aoe ? "Melee" : w.ignoresLos ? "Indirect" : w.aoe ? "Area" : "Ranged"}
      </td>
    </tr>
  );
}

function Details({ d }: { d: UnitDef }) {
  const tint = FACTION_TINT[d.factionId] ?? "#e8edf5";
  const pilot = d.traits.filter((t) => t !== d.title && t !== FACTION_NAME[d.factionId] && t !== "Mass Produced");
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-2xl font-black" style={{ color: tint }}>
            {d.name}
          </h3>
          <span className="font-mono text-xs opacity-60">{d.cardNumber}</span>
        </div>
        <div className="text-xs opacity-75">
          {d.title} · {FACTION_NAME[d.factionId]}
          {pilot.length ? ` · Pilot ${pilot.join(", ")}` : ""}
          {d.massProduced && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px]">MASS PRODUCED</span>}
        </div>
      </div>
      <div className="space-y-1">
        <Bar label="HP" value={d.hp} max={MAX.hp} color="#4ade80" />
        <Bar label="VP worth" value={d.vp} max={MAX.vp} color="#facc15" hint="VP the opponent scores for defeating it" />
        <Bar label="Start TL" value={d.startTl} max={4} color="#38bdf8" hint="Starting Timeline space: lower acts sooner" />
      </div>
      <div>
        <div className="mb-1 text-[10px] uppercase tracking-wider opacity-60">Weapons</div>
        <table className="w-full text-xs">
          <thead className="text-[10px] uppercase opacity-50">
            <tr>
              <th className="text-left font-normal">Name</th>
              <th className="font-normal">TL</th>
              <th className="font-normal">Rng</th>
              <th className="font-normal">Str</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {d.weapons.map((w) => (
              <WeaponRow key={w.id} w={w} />
            ))}
          </tbody>
        </table>
      </div>
      {d.abilities.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider opacity-60">Abilities</div>
          {d.abilities.map((a) => (
            <div key={a.id} className="rounded-md bg-white/[0.04] p-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{a.name}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${ABILITY_TINT[a.type] ?? ""}`}>
                  {a.type}
                  {a.energyCost ? ` · ⚡${a.energyCost}` : ""}
                </span>
              </div>
              <div className="mt-0.5 leading-snug opacity-80">{a.text}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Hangar({
  units,
  setUnits,
  setDeck,
  size,
}: {
  units: string[];
  setUnits: (u: string[]) => void;
  setDeck: (d: string[]) => void;
  size: number;
}) {
  const [faction, setFaction] = useState<(typeof FACTIONS)[number]["id"]>("all");
  const [focus, setFocus] = useState<string>(units[0] ?? Object.keys(CONTENT.units)[0]!);
  const roster = Object.values(CONTENT.units).filter((u) => faction === "all" || u.factionId === faction);
  const d = CONTENT.units[focus]!;
  const blocker = addBlocker(units, focus, size);
  const add = (id: string) => {
    if (!addBlocker(units, id, size)) setUnits([...units, id]);
  };

  return (
    <section className="panel space-y-4 p-4" data-testid="hangar">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-black">Hangar</h2>
        <div className="flex gap-1">
          {FACTIONS.map((f) => (
            <button
              key={f.id}
              className={`rounded-md px-3 py-1 text-xs font-bold ${faction === f.id ? "bg-white/15" : "bg-white/[0.03] opacity-70 hover:opacity-100"}`}
              onClick={() => setFaction(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs">
          <span className="opacity-60">Quick squad:</span>
          {(Object.keys(PRESET_SQUADS) as (keyof typeof PRESET_SQUADS)[]).map((k) => (
            <button
              key={k}
              className="btn"
              onClick={() => {
                const p = presetSquad(k, size);
                setUnits(p.unitIds);
                setDeck(p.deck);
                setFocus(p.unitIds[0]!);
              }}
            >
              {FACTION_NAME[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        {/* Roster */}
        <div className="grid content-start gap-2 sm:grid-cols-2">
          {roster.map((u) => {
            const count = units.filter((x) => x === u.id).length;
            const tint = FACTION_TINT[u.factionId];
            const blocked = addBlocker(units, u.id, size);
            return (
              <div
                key={u.id}
                role="button"
                tabIndex={0}
                aria-pressed={focus === u.id}
                onClick={() => setFocus(u.id)}
                onDoubleClick={() => add(u.id)}
                onKeyDown={(e) => e.key === "Enter" && setFocus(u.id)}
                className={`group relative cursor-pointer overflow-hidden rounded-lg border p-3 text-left transition ${
                  focus === u.id ? "border-white/50 bg-white/[0.08]" : "border-white/10 bg-white/[0.03] hover:border-white/30"
                }`}
              >
                <div className="absolute inset-y-0 left-0 w-1" style={{ background: tint }} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-black">{u.name}</div>
                    <div className="truncate text-[11px] opacity-60">{u.title}</div>
                  </div>
                  {count > 0 && (
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-black text-black" style={{ background: tint }}>
                      ×{count}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-3 font-mono text-[11px] opacity-80">
                  <span>♥{u.hp}</span>
                  <span>VP{u.vp}</span>
                  <span>TL{u.startTl}</span>
                  {u.massProduced && <span className="opacity-60">MP</span>}
                </div>
                <button
                  className="absolute bottom-2 right-2 rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold opacity-0 transition group-hover:opacity-100 disabled:opacity-0"
                  disabled={!!blocked}
                  title={blocked ?? "Add to squad"}
                  aria-label={`Add ${u.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    add(u.id);
                  }}
                >
                  ＋
                </button>
              </div>
            );
          })}
        </div>

        {/* Preview + details */}
        <div className="grid gap-3 rounded-xl border border-white/10 bg-black/20 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="relative h-72 overflow-hidden rounded-lg md:h-auto md:min-h-80">
            <UnitPreview unitId={focus} />
            <div className="pointer-events-none absolute bottom-2 left-2 text-[10px] opacity-50">Drag to rotate · scroll to zoom</div>
          </div>
          <div className="flex flex-col gap-3">
            <Details d={d} />
            <button className="btn btn-primary mt-auto" disabled={!!blocker} onClick={() => add(focus)} data-testid="add-unit">
              {blocker ?? `Add ${d.name} to squad`}
            </button>
          </div>
        </div>
      </div>

      {/* Squad slots */}
      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-sm font-bold">
            Squad {units.length}/{size}
          </span>
          <span className="text-[11px] opacity-50">Order matters: units on the same Timeline space act in slot order.</span>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }} data-testid="squad-slots">
          {Array.from({ length: size }, (_, i) => {
            const id = units[i];
            const u = id ? CONTENT.units[id]! : null;
            return u ? (
              <div
                key={i}
                className="group relative cursor-pointer rounded-lg border border-white/15 bg-white/[0.05] p-2"
                onClick={() => setFocus(id!)}
                style={{ boxShadow: `inset 3px 0 0 ${FACTION_TINT[u.factionId]}` }}
              >
                <div className="text-[10px] opacity-50">Slot {i + 1}</div>
                <div className="truncate text-sm font-black">{u.name}</div>
                <button
                  className="absolute right-1.5 top-1.5 rounded px-1 text-xs opacity-50 hover:bg-white/10 hover:opacity-100"
                  aria-label={`Remove ${u.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setUnits(units.filter((_, j) => j !== i));
                  }}
                >
                  ✕
                </button>
              </div>
            ) : (
              <div key={i} className="flex items-center justify-center rounded-lg border border-dashed border-white/15 p-2 text-xs opacity-40">
                Empty slot
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
