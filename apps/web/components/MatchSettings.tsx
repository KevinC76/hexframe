"use client";
/** Lobby match settings: squad size, objective mode and objective layout. Read-only without `onChange`. */
import { MODE_INFO, OBJECTIVE_MODES, SQUAD_SIZES, type MatchOptions } from "@hexframe/engine";

const MODE_ICON: Record<MatchOptions["mode"], string> = { CONTROL: "◈", PRIORITY: "✦", SALVAGE: "⬢" };

/** `onChange` receives only the changed fields, so quick successive clicks never overwrite each other. */
export function MatchSettings({ value, onChange }: { value: MatchOptions; onChange?: (patch: Partial<MatchOptions>) => void }) {
  const set = (patch: Partial<MatchOptions>) => onChange?.(patch);
  const pill = (active: boolean) =>
    `rounded-md border px-3 py-1.5 text-sm font-bold transition ${
      active ? "border-cyan-300 bg-cyan-300/15 text-cyan-100" : "border-white/10 bg-white/[0.03] text-slate-300"
    } ${onChange ? "hover:border-white/40" : "cursor-default opacity-90"}`;
  return (
    <div className="space-y-3" data-testid="match-settings">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase opacity-60">Squad size</span>
          {SQUAD_SIZES.map((n) => (
            <button
              key={n}
              type="button"
              className={pill(value.squadSize === n)}
              aria-pressed={value.squadSize === n}
              disabled={!onChange}
              onClick={() => set({ squadSize: n })}
            >
              {n}v{n}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase opacity-60">Objective layout</span>
          {(["FIXED", "RANDOM"] as const).map((l) => (
            <button
              key={l}
              type="button"
              className={pill(value.layout === l)}
              aria-pressed={value.layout === l}
              disabled={!onChange}
              onClick={() => set({ layout: l })}
            >
              {l === "FIXED" ? "Map default" : "🎲 Random"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs uppercase opacity-60">Terrain</span>
        {(["FIXED", "RANDOM"] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={pill((value.terrain ?? "FIXED") === t)}
            aria-pressed={(value.terrain ?? "FIXED") === t}
            disabled={!onChange}
            onClick={() => set({ terrain: t })}
          >
            {t === "FIXED" ? "Original terrain" : "🗺️ Shuffle terrain"}
          </button>
        ))}
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {OBJECTIVE_MODES.map((m) => (
          <button
            key={m}
            type="button"
            disabled={!onChange}
            aria-pressed={value.mode === m}
            onClick={() => set({ mode: m })}
            className={`rounded-lg border p-3 text-left transition ${
              value.mode === m ? "border-amber-300 bg-amber-300/10" : "border-white/10 bg-white/[0.03]"
            } ${onChange ? "hover:border-white/40" : "cursor-default"}`}
          >
            <div className="flex items-center gap-2 font-black">
              <span className="text-amber-300">{MODE_ICON[m]}</span>
              {MODE_INFO[m].label}
            </div>
            <div className="mt-1 text-xs leading-snug opacity-75">{MODE_INFO[m].summary}</div>
          </button>
        ))}
      </div>
      <p className="text-xs opacity-60">
        {value.squadSize === 5 ? "5v5 adds a second pair of objectives. " : ""}
        {value.layout === "RANDOM"
          ? "Objectives are placed at random when the match starts: always mirrored for both sides, reachable and away from the Bases."
          : "Objectives use the map's own positions."}
        {value.terrain === "RANDOM"
          ? " Shuffle terrain builds a new board every match (hills, water, debris, static fields, blockers, Garrisons and upgrades) in this map's style, mirrored for both sides."
          : ""}
      </p>
    </div>
  );
}
