import type { ContentPack, ScenarioDef } from "./types";

export interface SquadInput {
  unitIds: string[]; // unit def ids, in timeline stacking preference order
  deck: string[]; // tactics card ids
}

/** Validate squad + deck building rules. Returns a list of problems (empty = legal). */
export function validateSquad(content: ContentPack, scenario: ScenarioDef, squad: SquadInput): string[] {
  const errors: string[] = [];
  const defs = squad.unitIds.map((id) => content.units[id]);
  if (defs.some((d) => !d)) errors.push("Squad contains an unknown unit.");
  if (squad.unitIds.length !== scenario.squadSize)
    errors.push(`Squad must contain exactly ${scenario.squadSize} units.`);

  const seen = new Set<string>();
  for (const d of defs) {
    if (!d) continue;
    if (seen.has(d.cardNumber) && !d.massProduced)
      errors.push(`Only Mass Produced units may be included more than once (${d.name}).`);
    seen.add(d.cardNumber);
  }

  const deckSize = 9 + Math.max(0, scenario.phases - 2) * 3;
  if (squad.deck.length !== deckSize) errors.push(`Tactics deck must contain exactly ${deckSize} cards.`);
  if (new Set(squad.deck).size !== squad.deck.length) errors.push("Only one copy of each Tactics card is allowed.");

  const titles = new Set(defs.filter(Boolean).map((d) => d!.title));
  const traits = new Set(defs.filter(Boolean).flatMap((d) => d!.traits));
  for (const cid of squad.deck) {
    const c = content.tactics[cid];
    if (!c) {
      errors.push(`Unknown Tactics card ${cid}.`);
      continue;
    }
    if (c.signatureTitle && !titles.has(c.signatureTitle))
      errors.push(`"${c.name}" requires a unit titled "${c.signatureTitle}".`);
    if (c.requiredTrait && !traits.has(c.requiredTrait))
      errors.push(`"${c.name}" requires a unit with trait "${c.requiredTrait}".`);
  }
  return errors;
}
