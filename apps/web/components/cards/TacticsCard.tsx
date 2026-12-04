"use client";
/**
 * HEXFRAME Tactics card: an original frame design.
 * Layout: type band + hex TL gem, procedural SVG emblem art (seeded by card id),
 * name plate, rules box, weapon stats, and a signature/trait ribbon.
 */
import { CONTENT } from "@hexframe/content";
import type { TacticsCardDef } from "@hexframe/engine";
import { useMemo, type ReactNode } from "react";

type Palette = { band: string; glow: string; deep: string; ink: string };
const TYPE: Record<TacticsCardDef["type"], Palette & { label: string }> = {
  ATTACK: { label: "Attack", band: "#e0384b", glow: "#ff7a7a", deep: "#3a0a12", ink: "#ffd0d0" },
  COMMAND: { label: "Command", band: "#2f6df0", glow: "#7fb2ff", deep: "#0a1838", ink: "#d6e6ff" },
  RESPONSE: { label: "Response", band: "#e59a1a", glow: "#ffd27a", deep: "#33210a", ink: "#ffeccc" },
};
const FACTION_TINT: Record<string, string> = { accord: "#5fe1ff", dominion: "#ff7a3d", neutral: "#c9d2e3" };

/** Which faction a card belongs to (via its signature title or required trait). */
function factionOf(card: TacticsCardDef): string {
  const units = Object.values(CONTENT.units);
  const match = card.signatureTitle
    ? units.filter((u) => u.title === card.signatureTitle)
    : card.requiredTrait
      ? units.filter((u) => u.traits.includes(card.requiredTrait!))
      : [];
  const f = new Set(match.map((u) => u.factionId));
  return f.size === 1 ? [...f][0]! : "neutral";
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

/** Rounded numbers keep server and client SVG output identical (no hydration mismatch). */
const f2 = (n: number) => Math.round(n * 100) / 100;

const hexPoints = (cx: number, cy: number, r: number, rot = 0) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + rot;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

/** Procedural emblem: hex lattice backdrop + layered rotating polygons + type motif. */
function Emblem({ card, pal, tint }: { card: TacticsCardDef; pal: Palette; tint: string }) {
  const art = useMemo(() => {
    const r = hash(card.id);
    const sides = 3 + Math.floor(r() * 4);
    const layers = Array.from({ length: 3 + Math.floor(r() * 2) }, (_, i) => ({
      rad: 30 - i * 6 - r() * 3,
      rot: r() * Math.PI,
      w: 1 + r() * 1.5,
      dash: r() > 0.5 ? `${f2(2 + r() * 6)} ${f2(2 + r() * 4)}` : undefined,
    }));
    const rays = Array.from({ length: 4 + Math.floor(r() * 6) }, () => ({ a: r() * Math.PI * 2, len: 36 + r() * 22 }));
    const sparks = Array.from({ length: 10 }, () => ({ x: r() * 160, y: r() * 90, s: 0.6 + r() * 1.4 }));
    return { sides, layers, rays, sparks };
  }, [card.id]);
  const poly = (rad: number, rot: number) =>
    Array.from({ length: art.sides }, (_, i) => {
      const a = ((Math.PI * 2) / art.sides) * i + rot;
      return `${(80 + rad * Math.cos(a)).toFixed(1)},${(45 + rad * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
  const id = `g-${card.id}`;
  return (
    <svg viewBox="0 0 160 90" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id={`${id}-bg`} cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor={pal.band} stopOpacity="0.55" />
          <stop offset="60%" stopColor={pal.deep} />
          <stop offset="100%" stopColor="#05070c" />
        </radialGradient>
        <pattern id={`${id}-hex`} width="12" height="10.4" patternUnits="userSpaceOnUse">
          <polygon points={hexPoints(6, 5.2, 5.6)} fill="none" stroke={tint} strokeOpacity="0.12" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width="160" height="90" fill={`url(#${id}-bg)`} />
      <rect width="160" height="90" fill={`url(#${id}-hex)`} />
      {art.sparks.map((p, i) => (
        <circle key={i} cx={f2(p.x)} cy={f2(p.y)} r={f2(p.s * 0.6)} fill={pal.glow} opacity={0.5} />
      ))}
      {art.rays.map((ray, i) => (
        <line
          key={i}
          x1={80}
          y1={45}
          x2={f2(80 + Math.cos(ray.a) * ray.len)}
          y2={f2(45 + Math.sin(ray.a) * ray.len)}
          stroke={tint}
          strokeOpacity="0.35"
          strokeWidth="0.8"
        />
      ))}
      {art.layers.map((l, i) => (
        <polygon
          key={i}
          points={poly(l.rad, l.rot)}
          fill={i === art.layers.length - 1 ? pal.band : "none"}
          fillOpacity={0.35}
          stroke={i % 2 ? tint : pal.glow}
          strokeWidth={f2(l.w)}
          strokeDasharray={l.dash}
          strokeLinejoin="round"
        />
      ))}
      <g transform="translate(80 45)" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.95">
        {card.type === "ATTACK" && (
          <>
            <circle r="7" />
            <path d="M0 -12 V-4 M0 4 V12 M-12 0 H-4 M4 0 H12" />
          </>
        )}
        {card.type === "COMMAND" && <path d="M-9 4 L0 -6 L9 4 M-9 10 L0 0 L9 10" />}
        {card.type === "RESPONSE" && <path d="M0 -10 L8 -6 V2 C8 7 4 10 0 12 C-4 10 -8 7 -8 2 V-6 Z" />}
      </g>
    </svg>
  );
}

function TypeIcon({ type }: { type: TacticsCardDef["type"] }) {
  return (
    <svg viewBox="-12 -12 24 24" className="h-4 w-4" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round">
      {type === "ATTACK" && <path d="M-7 7 L7 -7 M2 -7 H7 V-2 M-7 2 L-2 7" />}
      {type === "COMMAND" && <path d="M-8 3 L0 -6 L8 3" />}
      {type === "RESPONSE" && <path d="M0 -8 L7 -5 V1 C7 5 4 7 0 9 C-4 7 -7 5 -7 1 V-5 Z" />}
    </svg>
  );
}

export interface TacticsCardProps {
  card: TacticsCardDef;
  /** Grey the card out and say why (tooltip + footer). */
  disabledReason?: string | null;
  playable?: boolean;
  selected?: boolean;
  onClick?: () => void;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}

const SIZE = { sm: "w-36 text-[10px]", md: "w-44 text-[11px]", lg: "w-72 text-sm" };

export function TacticsCard({ card, disabledReason, playable, selected, onClick, footer, size = "md" }: TacticsCardProps) {
  const pal = TYPE[card.type];
  const faction = factionOf(card);
  const tint = FACTION_TINT[faction]!;
  const w = card.weapon;
  const ribbon = card.signatureTitle ? `Signature · ${card.signatureTitle}` : card.requiredTrait ? `Requires · ${card.requiredTrait}` : "Any squad";
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`${card.name} (${pal.label} card)`}
      title={disabledReason ?? undefined}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick?.()}
      className={`hf-card holo relative select-none overflow-hidden rounded-xl p-[3px] ${SIZE[size]} ${onClick ? "cursor-pointer" : ""} ${
        disabledReason ? "saturate-[0.35] brightness-75" : ""
      } ${playable ? "hf-card-playable" : ""} ${selected ? "ring-2 ring-yellow-300" : ""}`}
      style={{ background: `linear-gradient(145deg, ${pal.glow}, ${pal.band} 35%, #0b0f18 60%, ${tint} 100%)`, aspectRatio: "5 / 7.9" }}
    >
      <div className="flex h-full flex-col rounded-[10px] bg-[#0b0f18]" style={{ boxShadow: `inset 0 0 0 1px ${pal.band}55` }}>
        {/* Header band */}
        <div className="flex items-center gap-1.5 rounded-t-[10px] px-1.5 py-1" style={{ background: `linear-gradient(90deg, ${pal.band}, ${pal.deep})`, color: pal.ink }}>
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center text-sm font-black text-black"
            style={{ clipPath: "polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0 50%)", background: `linear-gradient(160deg, #fff, ${pal.glow})` }}
            title="Timeline cost"
          >
            {card.tlCost ?? "–"}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`font-black uppercase leading-tight tracking-wide text-white ${size === "sm" ? "line-clamp-2 text-[0.95em]" : "truncate"}`}>{card.name}</div>
            <div className="text-[0.8em] uppercase tracking-[0.18em] opacity-80">{pal.label}</div>
          </div>
          <TypeIcon type={card.type} />
        </div>
        {/* Art */}
        <div className="relative mx-1.5 mt-1.5 overflow-hidden rounded-md" style={{ aspectRatio: "16 / 9", boxShadow: `0 0 0 1px ${tint}66` }}>
          <Emblem card={card} pal={pal} tint={tint} />
          <div className="absolute bottom-0.5 right-1 text-[0.75em] font-mono opacity-60" style={{ color: tint }}>
            HF-T{(Object.keys(CONTENT.tactics).indexOf(card.id) + 1).toString().padStart(2, "0")}
          </div>
        </div>
        {/* Weapon stats for Attack cards */}
        {w && (
          <div className="mx-1.5 mt-1 flex justify-between rounded px-1.5 py-0.5 font-mono font-bold" style={{ background: `${pal.band}33`, color: pal.ink }}>
            <span>{w.aoe ? "AREA" : `RNG ${w.range}`}</span>
            <span>STR {w.strength}</span>
            <span>TL {w.tlCost}</span>
          </div>
        )}
        {/* Rules text */}
        <div className="mx-1.5 mt-1 flex-1 overflow-hidden rounded-md bg-white/[0.06] p-1.5 leading-snug text-slate-100">{card.text}</div>
        {/* Ribbon */}
        <div className="mt-1 flex items-center justify-between rounded-b-[10px] px-1.5 py-1 text-[0.8em] font-semibold" style={{ background: `${tint}22`, color: tint }}>
          <span className="truncate">{ribbon}</span>
          <span className="ml-1 h-2 w-2 shrink-0 rotate-45" style={{ background: tint }} />
        </div>
        {footer}
        {disabledReason && size !== "sm" && <div className="px-1.5 pb-1 text-[0.8em] text-amber-300">{disabledReason}</div>}
      </div>
    </div>
  );
}
