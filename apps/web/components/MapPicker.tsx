"use client";
import { CONTENT, MAP_THEMES } from "@hexframe/content";

const thumb = (backdrop: string | null) => (backdrop ? backdrop.replace(/\.jpg$/, "-thumb.jpg") : null);

/** Map cards. Read-only when `onPick` is missing (the joining player sees the creator's choice). */
export function MapPicker({ value, onPick, compact }: { value: string; onPick?: (id: string) => void; compact?: boolean }) {
  return (
    <div className={`grid gap-3 ${compact ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-3"}`} role="radiogroup" aria-label="Map">
      {Object.values(CONTENT.scenarios).map((sc) => {
        const t = MAP_THEMES[sc.id]!;
        const img = thumb(t.backdrop);
        const selected = sc.id === value;
        return (
          <button
            key={sc.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={t.label}
            disabled={!onPick && !selected}
            onClick={() => onPick?.(sc.id)}
            className={`group relative overflow-hidden rounded-xl text-left ring-2 transition ${
              selected ? "ring-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.35)]" : "ring-white/10 hover:ring-white/40"
            } ${!onPick && !selected ? "opacity-40" : ""} ${onPick ? "cursor-pointer" : "cursor-default"}`}
          >
            <div
              className={`${compact ? "h-20" : "h-28"} w-full bg-cover bg-center transition duration-500 group-hover:scale-105`}
              style={{
                backgroundImage: img ? `url(${img})` : "radial-gradient(circle at 50% 60%, #3b4a6b, #0b0f1a 70%)",
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
            <div className="absolute bottom-0 p-2">
              <div className="text-sm font-black">{t.label}</div>
              {!compact && <div className="text-[11px] opacity-75">{t.tagline}</div>}
            </div>
            {selected && <div className="absolute right-2 top-2 rounded bg-sky-500 px-1.5 text-[10px] font-bold text-black">SELECTED</div>}
          </button>
        );
      })}
    </div>
  );
}
