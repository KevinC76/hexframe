import { engagedWith, garrisonAt, unitAt, unitDef } from "./board";
import { aoeHexes, effectiveWeapon, responseOptions, type ResponseOption } from "./engine";
import { distance } from "./hex";
import { hasLos } from "./los";
import { reachable, type Reach } from "./movement";
import type { ContentPack, GameState, Hex, Side, WeaponDef } from "./types";

/** Legal destination hexes for the active unit's Advance or Dash. */
export function legalMoves(content: ContentPack, s: GameState, kind: "ADVANCE" | "DASH" | { move: number }): Reach[] {
  const act = s.activation;
  if (!act || s.pending) return [];
  const u = s.units[act.unitId];
  if (!u?.hex) return [];
  const distanceFor = kind === "ADVANCE" ? 3 + u.speed : kind === "DASH" ? 2 : kind.move;
  if (kind === "ADVANCE" && u.statuses.SLOW) return [];
  return [...reachable(content, s, u, { distance: distanceFor, ignoreEngagement: act.mods.ignoreEngagement }).values()];
}

export interface AttackOption {
  weapon: WeaponDef;
  source: { weaponId?: string; abilityId?: string; cardId?: string };
  tl: number;
  targetIds: string[]; // single-target candidates
  aoe?: { rotation: number; hexes: Hex[]; targetIds: string[] }[];
}

/** Every attack the active unit could declare right now, with valid targets. */
export function attackOptions(content: ContentPack, s: GameState): AttackOption[] {
  const act = s.activation;
  if (!act || s.pending) return [];
  const u = s.units[act.unitId];
  if (!u?.hex) return [];
  const d = unitDef(content, u);
  const engaged = act.mods.ignoreEngagement ? [] : engagedWith(s, u);
  const candidates: AttackOption["source"][] = [
    ...d.weapons.map((w) => ({ weaponId: w.id })),
    ...d.abilities.filter((a) => a.type === "ATTACK" && (a.energyCost ?? 0) <= u.energy).map((a) => ({ abilityId: a.id })),
    ...(act.tacticsPlayedBy.includes(u.side)
      ? []
      : s.players[u.side].hand
          .filter((c) => {
            const card = content.tactics[c];
            return card?.type === "ATTACK" && (!card.signatureTitle || card.signatureTitle === d.title);
          })
          .map((cardId) => ({ cardId }))),
  ];
  const out: AttackOption[] = [];
  for (const src of candidates) {
    const w = src.weaponId
      ? d.weapons.find((x) => x.id === src.weaponId)
      : src.abilityId
        ? d.abilities.find((a) => a.id === src.abilityId)?.weapon
        : content.tactics[src.cardId!]?.weapon;
    if (!w) continue;
    const eff = effectiveWeapon(s, w);
    const canPay = eff.tl === 0 || (act.extra.ATTACK ?? 0) > 0 || !act.primaryUsed;
    if (!canPay) continue;
    if (w.aoe) {
      const aoe = [0, 1, 2, 3, 4, 5].map((rotation) => {
        const hexes = aoeHexes(u.hex!, w.aoe!, rotation);
        const targetIds = hexes
          .map((h) => {
            const t = unitAt(s, h);
            const g = garrisonAt(s, h);
            return t && t.side !== u.side ? t.id : g && g.side !== u.side ? g.id : null;
          })
          .filter((x): x is string => !!x)
          .filter((id) => {
            const h = s.units[id]?.hex ?? s.garrisons[id]!.hex;
            return eff.ignoresLos || hasLos(s, u.side, u.hex!, h, { ignorePieces: true });
          });
        return { rotation, hexes, targetIds };
      });
      const valid = aoe.filter((a) => a.targetIds.length && (!engaged.length || a.targetIds.some((t) => engaged.includes(t))));
      if (valid.length) out.push({ weapon: w, source: src, tl: eff.tl, targetIds: [], aoe: valid });
      continue;
    }
    const enemies = [
      ...Object.values(s.units).filter((x) => x.side !== u.side && x.hex).map((x) => ({ id: x.id, hex: x.hex! })),
      ...Object.values(s.garrisons).filter((g) => g.side !== u.side).map((g) => ({ id: g.id, hex: g.hex })),
    ];
    const targetIds = enemies
      .filter((e) => distance(u.hex!, e.hex) <= eff.range)
      .filter((e) => eff.ignoresLos || hasLos(s, u.side, u.hex!, e.hex))
      .filter((e) => !engaged.length || engaged.includes(e.id))
      .map((e) => e.id);
    if (targetIds.length) out.push({ weapon: w, source: src, tl: eff.tl, targetIds });
  }
  return out;
}

export function pendingOptions(content: ContentPack, s: GameState, side: Side): ResponseOption[] {
  return responseOptions(content, s, side);
}

/**
 * Hide information a player must not see: the opponent's hand and both decks' order.
 * The server sends only this view to each client.
 */
export function redactFor(s: GameState, viewer: Side | null): GameState {
  const v = structuredClone(s);
  v.rng = 0;
  for (const side of ["RED", "BLUE"] as const) {
    const p = v.players[side];
    p.deck = p.deck.map(() => "hidden");
    if (side !== viewer) p.hand = p.hand.map(() => "hidden");
  }
  return v;
}
