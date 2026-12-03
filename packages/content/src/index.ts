/**
 * HEXFRAME original content set (POC).
 * Every name, faction, pilot and card in this file is original to HEXFRAME.
 */
import type { ContentPack, MapDef, MapHexDef, ScenarioDef, TacticsCardDef, UnitDef } from "@hexframe/engine";

export const FACTIONS = {
  ACCORD: { id: "accord", name: "Meridian Accord" },
  DOMINION: { id: "dominion", name: "Ashen Dominion" },
} as const;

const CONE = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 2, r: -1 },
];
const BLAST = [
  { q: 1, r: 0 },
  { q: 2, r: 0 },
  { q: 1, r: -1 },
  { q: 2, r: -1 },
  { q: 2, r: -2 },
];

// ───────────── Meridian Accord ─────────────

const lancer: UnitDef = {
  id: "ma-lancer",
  cardNumber: "HF1-001",
  name: "Lancer Vex",
  title: "Dawn Breaker",
  factionId: "accord",
  traits: ["Dawn Breaker", "Ilsa Moreau", "Meridian Accord"],
  hp: 14,
  vp: 8,
  startTl: 2,
  modelKey: "lancer",
  weapons: [
    { id: "ma-lancer-carbine", name: "Pulse Carbine", tlCost: 2, range: 3, strength: 4, crit: { ops: [{ op: "MOD_DAMAGE", n: 1 }] } },
    {
      id: "ma-lancer-blade",
      name: "Arc Blade",
      tlCost: 3,
      range: 1,
      strength: 6,
      effects: [{ window: "AFTER_ATTACK_ROLL", ops: [{ op: "DEACTIVATE_SHIELDS", target: "TARGET" }] }],
      crit: { ops: [{ op: "MOD_DAMAGE", n: 2 }] },
    },
  ],
  abilities: [
    {
      id: "ma-lancer-overdrive",
      name: "Overdrive",
      type: "COMMAND",
      energyCost: 1,
      text: "Move 2. Arc Blade gains +1 Strength this activation for each Garrison you have Rescued.",
      ops: [
        { op: "MOVE", n: 2 },
        { op: "MOD_STRENGTH", n: 1, scope: "ACTIVATION", weaponId: "ma-lancer-blade", perRescue: true },
      ],
    },
    {
      id: "ma-lancer-secondwind",
      name: "Second Wind",
      type: "RESPONSE",
      text: "After this unit Rescues a Garrison: gain 1 Energy.",
      trigger: { window: "AFTER_RESCUE", role: "SELF" },
      ops: [{ op: "GAIN_ENERGY", n: 1 }],
    },
  ],
};

const bastion: UnitDef = {
  id: "ma-bastion",
  cardNumber: "HF1-002",
  name: "Bastion Mk.II",
  title: "Iron Wall",
  factionId: "accord",
  traits: ["Iron Wall", "Dov Krane", "Meridian Accord"],
  hp: 16,
  vp: 7,
  startTl: 3,
  modelKey: "bastion",
  weapons: [
    { id: "ma-bastion-cannon", name: "Heavy Cannon", tlCost: 4, range: 4, strength: 7, crit: { ops: [{ op: "ADD_STATUS", status: "SLOW", target: "TARGET" }] } },
    { id: "ma-bastion-bash", name: "Shield Bash", tlCost: 2, range: 1, strength: 3, crit: { ops: [{ op: "PUSH", n: 2, target: "TARGET" }] } },
  ],
  abilities: [
    {
      id: "ma-bastion-bulwark",
      name: "Bulwark",
      type: "RESPONSE",
      energyCost: 1,
      text: "Before Attack Roll: an allied defender within Range 2 of this unit takes 1 less damage from this attack.",
      trigger: { window: "BEFORE_ATTACK_ROLL", role: "ALLY_DEFENDING", defenderWithinRange: 2 },
      ops: [{ op: "REDUCE_DAMAGE", n: 1 }],
    },
    {
      id: "ma-bastion-entrench",
      name: "Entrench",
      type: "ONGOING",
      text: "While on or adjacent to an Objective, this unit's attacks gain +2 Strength.",
      passives: [{ kind: "STRENGTH_NEAR_OBJECTIVE", n: 2 }],
    },
  ],
};

const strider: UnitDef = {
  id: "ma-strider",
  cardNumber: "HF1-003",
  name: "Strider",
  title: "Line Trooper",
  factionId: "accord",
  traits: ["Line Trooper", "Meridian Accord", "Mass Produced"],
  hp: 9,
  vp: 4,
  startTl: 1,
  massProduced: true,
  modelKey: "strider",
  weapons: [
    { id: "ma-strider-rifle", name: "Autorifle", tlCost: 2, range: 3, strength: 3, crit: { ops: [{ op: "ADD_STATUS", status: "DISARM", target: "TARGET" }] } },
  ],
  abilities: [
    {
      id: "ma-strider-cover",
      name: "Covering Fire",
      type: "RESPONSE",
      text: "After Combat Damage: deal 1 damage to each enemy within Range 3 that was attacked by another ally.",
      trigger: { window: "AFTER_COMBAT_DAMAGE", role: "ALLY_ATTACKING", defenderWithinRange: 3 },
      ops: [{ op: "DEAL_DAMAGE", n: 1, target: "TARGET", withinRange: 3 }],
    },
  ],
};

const seraph: UnitDef = {
  id: "ma-seraph",
  cardNumber: "HF1-004",
  name: "Seraph Array",
  title: "Skyline Oracle",
  factionId: "accord",
  traits: ["Skyline Oracle", "Tamsin Rook", "Meridian Accord"],
  hp: 11,
  vp: 7,
  startTl: 3,
  modelKey: "seraph",
  weapons: [
    { id: "ma-seraph-missiles", name: "Scatter Missiles", tlCost: 2, range: 0, strength: 3, aoe: CONE, crit: { ops: [{ op: "MOD_DAMAGE", n: 1 }] } },
    { id: "ma-seraph-rail", name: "Rail Lance", tlCost: 4, range: 5, strength: 6, crit: { ops: [{ op: "ADD_STATUS", status: "FRACTURE", target: "TARGET" }] } },
  ],
  abilities: [
    { id: "ma-seraph-hover", name: "Hover", type: "ONGOING", text: "This unit ignores terrain movement penalties.", passives: [{ kind: "HOVER" }] },
    {
      id: "ma-seraph-longsight",
      name: "Long Sight",
      type: "COMMAND",
      energyCost: 1,
      text: "Rail Lance gains +2 Range and ignores Line of Sight this activation.",
      ops: [{ op: "WEAPON_RANGE_MOD", weaponId: "ma-seraph-rail", delta: 2, ignoreLos: true }],
    },
  ],
};

// ───────────── Ashen Dominion ─────────────

const ravager: UnitDef = {
  id: "ad-ravager",
  cardNumber: "HF1-101",
  name: "Ravager",
  title: "Crimson Fang",
  factionId: "dominion",
  traits: ["Crimson Fang", "Kael Sorrow", "Ashen Dominion"],
  hp: 13,
  vp: 8,
  startTl: 1,
  modelKey: "ravager",
  weapons: [
    { id: "ad-ravager-smg", name: "Shredder SMG", tlCost: 2, range: 2, strength: 4, crit: { ops: [{ op: "CRIT_EXTRA_DICE", n: 2 }] } },
    { id: "ad-ravager-axe", name: "Heat Axe", tlCost: 3, range: 1, strength: 6, crit: { ops: [{ op: "ADD_STATUS", status: "FRACTURE", target: "TARGET" }] } },
  ],
  abilities: [
    { id: "ad-ravager-bloodrush", name: "Bloodrush", type: "ONGOING", text: "This unit's attacks count rolls of 8 as critical hits.", passives: [{ kind: "CRIT_ON", value: 8 }] },
    {
      id: "ad-ravager-pounce",
      name: "Pounce",
      type: "COMMAND",
      energyCost: 1,
      text: "Move 2, ignoring Engagement.",
      ops: [{ op: "MOVE", n: 2, ignoreEngagement: true }],
    },
  ],
};

const husk: UnitDef = {
  id: "ad-husk",
  cardNumber: "HF1-102",
  name: "Husk",
  title: "Ash Legion",
  factionId: "dominion",
  traits: ["Ash Legion", "Ashen Dominion", "Mass Produced"],
  hp: 9,
  vp: 4,
  startTl: 2,
  massProduced: true,
  modelKey: "husk",
  weapons: [
    { id: "ad-husk-rifle", name: "Slug Rifle", tlCost: 2, range: 3, strength: 3, crit: { ops: [{ op: "ADD_STATUS", status: "DISARM", target: "TARGET" }] } },
  ],
  abilities: [
    { id: "ad-husk-fueled", name: "Fueled", type: "ONGOING", text: "Each time this unit deploys, it gains 1 Energy.", passives: [{ kind: "FUELED" }] },
    {
      id: "ad-husk-pindown",
      name: "Pin Down",
      type: "RESPONSE",
      energyCost: 1,
      text: "After Attack Roll (this unit attacking): the attack deals +1 damage.",
      trigger: { window: "AFTER_ATTACK_ROLL", role: "SELF_ATTACKING" },
      ops: [{ op: "MOD_DAMAGE", n: 1 }],
    },
  ],
};

const mauler: UnitDef = {
  id: "ad-mauler",
  cardNumber: "HF1-103",
  name: "Mauler",
  title: "Grave Anchor",
  factionId: "dominion",
  traits: ["Grave Anchor", "Brannoc Hale", "Ashen Dominion"],
  hp: 15,
  vp: 7,
  startTl: 3,
  modelKey: "mauler",
  weapons: [
    {
      id: "ad-mauler-hook",
      name: "Chain Hook",
      tlCost: 2,
      range: 3,
      strength: 3,
      effects: [{ window: "AFTER_COMBAT_DAMAGE", ops: [{ op: "PULL", n: 2, target: "TARGET" }] }],
      crit: { ops: [{ op: "MOD_DAMAGE", n: 1 }] },
    },
    { id: "ad-mauler-mortar", name: "Siege Mortar", tlCost: 4, range: 6, strength: 6, ignoresLos: true, crit: { ops: [{ op: "ADD_STATUS", status: "SLOW", target: "TARGET" }] } },
  ],
  abilities: [
    {
      id: "ad-mauler-plating",
      name: "Reactive Plating",
      type: "SETUP",
      text: "This unit starts the game with a Shield Upgrade.",
      ops: [{ op: "ADD_UPGRADE", kind: "SHIELD", target: "SELF" }],
    },
  ],
};

const wraith: UnitDef = {
  id: "ad-wraith",
  cardNumber: "HF1-104",
  name: "Wraith",
  title: "Veil Walker",
  factionId: "dominion",
  traits: ["Veil Walker", "Nyx Arden", "Ashen Dominion"],
  hp: 10,
  vp: 6,
  startTl: 2,
  modelKey: "wraith",
  weapons: [
    { id: "ad-wraith-needle", name: "Needle Pistol", tlCost: 1, range: 2, strength: 2, crit: { ops: [{ op: "ADD_STATUS", status: "DISARM", target: "TARGET" }] } },
    { id: "ad-wraith-phase", name: "Phase Blade", tlCost: 3, range: 1, strength: 5, crit: { ops: [{ op: "DAMAGE_PER_CRIT", n: 1, max: 3 }] } },
  ],
  abilities: [
    { id: "ad-wraith-hover", name: "Hover", type: "ONGOING", text: "This unit ignores terrain movement penalties.", passives: [{ kind: "HOVER" }] },
    { id: "ad-wraith-ghost", name: "Ghost Step", type: "COMMAND", energyCost: 1, text: "This unit may make an additional Dash.", ops: [{ op: "EXTRA_ACTION", action: "DASH" }] },
  ],
};

export const UNITS: UnitDef[] = [lancer, bastion, strider, seraph, ravager, husk, mauler, wraith];

// ───────────── Tactics cards ─────────────

export const TACTICS: TacticsCardDef[] = [
  // Signature cards
  {
    id: "t-dawnstrike",
    name: "Dawnstrike",
    type: "ATTACK",
    signatureTitle: "Dawn Breaker",
    text: "Sunlance attack. +1 Strength for each other allied unit within 3 hexes. Critical: Damage +2.",
    weapon: {
      id: "t-dawnstrike-sunlance",
      name: "Sunlance",
      tlCost: 3,
      range: 4,
      strength: 5,
      effects: [{ window: "BEFORE_ATTACK_ROLL", ops: [{ op: "MOD_STRENGTH", n: 1, scope: "ATTACK", perAllyWithin: 3 }] }],
      crit: { ops: [{ op: "MOD_DAMAGE", n: 2 }] },
    },
  },
  { id: "t-holdtheline", name: "Hold the Line", type: "COMMAND", signatureTitle: "Iron Wall", text: "This unit gains a Shield Upgrade.", ops: [{ op: "ADD_UPGRADE", kind: "SHIELD", target: "SELF" }] },
  { id: "t-drill", name: "Drill Formation", type: "COMMAND", signatureTitle: "Line Trooper", text: "This unit's attacks gain +1 Accuracy this activation.", ops: [{ op: "MOD_ACCURACY", n: 1, scope: "ACTIVATION" }] },
  { id: "t-oraclemark", name: "Oracle's Mark", type: "COMMAND", tlCost: 1, signatureTitle: "Skyline Oracle", text: "Timeline 1. This unit's attacks gain +2 Strength this activation.", ops: [{ op: "MOD_STRENGTH", n: 2, scope: "ACTIVATION" }] },
  { id: "t-bloodfrenzy", name: "Blood Frenzy", type: "COMMAND", tlCost: 1, signatureTitle: "Crimson Fang", text: "Timeline 1. This unit may make an additional attack.", ops: [{ op: "EXTRA_ACTION", action: "ATTACK" }] },
  {
    id: "t-ashwall",
    name: "Ash Wall",
    type: "RESPONSE",
    signatureTitle: "Ash Legion",
    text: "Before Attack Roll (this unit defending): this unit takes 1 less damage from the attack.",
    trigger: { window: "BEFORE_ATTACK_ROLL", role: "SELF_DEFENDING" },
    ops: [{ op: "REDUCE_DAMAGE", n: 1 }],
  },
  {
    id: "t-anchordrop",
    name: "Anchor Drop",
    type: "ATTACK",
    signatureTitle: "Grave Anchor",
    text: "Gravity Harpoon attack. Critical: Pull 2.",
    weapon: { id: "t-anchordrop-harpoon", name: "Gravity Harpoon", tlCost: 3, range: 4, strength: 5, crit: { ops: [{ op: "PULL", n: 2, target: "TARGET" }] } },
  },
  { id: "t-fade", name: "Fade", type: "COMMAND", signatureTitle: "Veil Walker", text: "Ignore Engagement this activation. This unit may Advance an additional time.", ops: [{ op: "IGNORE_ENGAGEMENT" }, { op: "EXTRA_ACTION", action: "ADVANCE" }] },
  // Faction cards
  {
    id: "t-aegis",
    name: "Accord Aegis",
    type: "RESPONSE",
    requiredTrait: "Meridian Accord",
    targetTrait: "Meridian Accord",
    text: "After Attack Roll (an Accord unit defending): it takes 2 less damage and gains a Shield Upgrade.",
    trigger: { window: "AFTER_ATTACK_ROLL", role: "SELF_DEFENDING" },
    ops: [
      { op: "REDUCE_DAMAGE", n: 2 },
      { op: "ADD_UPGRADE", kind: "SHIELD", target: "SELF" },
    ],
  },
  { id: "t-volley", name: "Coordinated Volley", type: "COMMAND", requiredTrait: "Meridian Accord", text: "+1 Strength this activation for each allied unit within 2 hexes.", ops: [{ op: "MOD_STRENGTH", n: 1, scope: "ACTIVATION", perAllyWithin: 2 }] },
  {
    id: "t-scorched",
    name: "Scorched Earth",
    type: "ATTACK",
    requiredTrait: "Ashen Dominion",
    text: "Incendiary Burst area attack. Critical: Slow each target.",
    weapon: { id: "t-scorched-burst", name: "Incendiary Burst", tlCost: 2, range: 0, strength: 4, aoe: BLAST, crit: { ops: [{ op: "ADD_STATUS", status: "SLOW", target: "TARGET" }] } },
  },
  { id: "t-fury", name: "Dominion Fury", type: "COMMAND", tlCost: 1, requiredTrait: "Ashen Dominion", text: "Timeline 1. +2 Strength this activation.", ops: [{ op: "MOD_STRENGTH", n: 2, scope: "ACTIVATION" }] },
  // Neutral cards
  { id: "t-repairs", name: "Field Repairs", type: "COMMAND", text: "This unit Repairs 3.", ops: [{ op: "REPAIR", n: 3, target: "SELF" }] },
  { id: "t-overclock", name: "Overclock", type: "COMMAND", text: "This unit gains 1 Energy.", ops: [{ op: "GAIN_ENERGY", n: 1 }] },
  {
    id: "t-evasive",
    name: "Evasive Maneuvers",
    type: "RESPONSE",
    text: "Before Attack Roll (this unit defending): the attack gets -1 Accuracy.",
    trigger: { window: "BEFORE_ATTACK_ROLL", role: "SELF_DEFENDING" },
    ops: [{ op: "MOD_ACCURACY", n: -1, scope: "ATTACK" }],
  },
  { id: "t-supply", name: "Supply Drop", type: "COMMAND", text: "This unit gains a Speed Upgrade.", ops: [{ op: "ADD_UPGRADE", kind: "SPEED", target: "SELF" }] },
  { id: "t-targetlock", name: "Target Lock", type: "COMMAND", tlCost: 1, text: "Timeline 1. +2 Accuracy this activation.", ops: [{ op: "MOD_ACCURACY", n: 2, scope: "ACTIVATION" }] },
  { id: "t-redeploy", name: "Rapid Redeploy", type: "COMMAND", text: "This unit may make an additional Dash.", ops: [{ op: "EXTRA_ACTION", action: "DASH" }] },
];

// ───────────── Map & scenario: Three Beacons ─────────────

function buildThreeBeaconsMap(): MapDef {
  const R = 6;
  const special = new Map<string, Partial<MapHexDef>>();
  const set = (q: number, r: number, v: Partial<MapHexDef>) => {
    // Point-symmetric layout so neither side has an advantage.
    special.set(`${q},${r}`, v);
    special.set(`${-q},${-r}`, v);
  };
  // Central plateau
  set(0, 0, { elevation: 1 });
  set(1, 0, { elevation: 1 });
  set(0, 1, { elevation: 1 });
  set(-1, 1, { elevation: 1 });
  // Watch towers
  set(2, -1, { elevation: 2 });
  set(-3, 3, { elevation: 1 });
  // Rock spires (impassable, block sight)
  set(1, 2, { elevation: 3, terrain: "IMPASSABLE" });
  set(-4, 1, { elevation: 3, terrain: "IMPASSABLE" });
  // River
  for (const [q, r] of [[-6, 3], [-5, 3], [-4, 3], [-3, 2], [-2, 2]] as const) set(q, r, { terrain: "WATER" });
  // Wreckage
  for (const [q, r] of [[3, 1], [4, 1], [3, 2]] as const) set(q, r, { terrain: "DEBRIS" });
  // Static field around the flank beacons
  for (const [q, r] of [[4, -2], [5, -2], [4, -3], [3, -2]] as const) set(q, r, { terrain: "STATIC_FIELD" });

  const hexes: MapHexDef[] = [];
  for (let q = -R; q <= R; q++) {
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) {
      const sp = special.get(`${q},${r}`) ?? {};
      hexes.push({ q, r, elevation: sp.elevation ?? 0, terrain: sp.terrain ?? "NONE" });
    }
  }
  return { id: "three-beacons", name: "Three Beacons", radius: R, hexes };
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: "three-beacons",
    name: "Three Beacons",
    description:
      "Two strike teams race to light three signal beacons. Control beacons at the end of each Phase, defeat enemies and rescue your Garrisons to score.",
    map: buildThreeBeaconsMap(),
    squadSize: 3,
    phases: 2,
    goals: [{ kind: "OBJECTIVE_CONTROL", vpPerObjective: 3, phases: [1, 2] }],
    placements: [
      { kind: "BASE", side: "RED", q: 0, r: 6 },
      { kind: "BASE", side: "BLUE", q: 0, r: -6 },
      { kind: "OBJECTIVE", id: "beacon-center", q: 0, r: 0 },
      { kind: "OBJECTIVE", id: "beacon-east", q: 4, r: -2 },
      { kind: "OBJECTIVE", id: "beacon-west", q: -4, r: 2 },
      { kind: "GARRISON", side: "RED", q: -2, r: 4 },
      { kind: "GARRISON", side: "RED", q: 3, r: -1 },
      { kind: "GARRISON", side: "BLUE", q: 2, r: -4 },
      { kind: "GARRISON", side: "BLUE", q: -3, r: 1 },
      { kind: "UPGRADE", upgrade: "SHIELD", q: -2, r: 1 },
      { kind: "UPGRADE", upgrade: "SHIELD", q: 2, r: -1 },
      { kind: "UPGRADE", upgrade: "SPEED", q: 5, r: 0 },
      { kind: "UPGRADE", upgrade: "SPEED", q: -5, r: 0 },
      { kind: "UPGRADE", upgrade: "STRENGTH", q: 0, r: 3 },
      { kind: "UPGRADE", upgrade: "STRENGTH", q: 0, r: -3 },
      { kind: "ENERGY", q: -4, r: 5 },
      { kind: "ENERGY", q: 4, r: -5 },
    ],
  },
];

export const CONTENT: ContentPack = {
  units: Object.fromEntries(UNITS.map((u) => [u.id, u])),
  tactics: Object.fromEntries(TACTICS.map((t) => [t.id, t])),
  scenarios: Object.fromEntries(SCENARIOS.map((s) => [s.id, s])),
};

/** A ready-made legal squad + deck per faction, used for quick play and tests. */
export const PRESET_SQUADS = {
  accord: {
    unitIds: ["ma-strider", "ma-lancer", "ma-bastion"],
    deck: ["t-dawnstrike", "t-holdtheline", "t-drill", "t-aegis", "t-volley", "t-repairs", "t-overclock", "t-evasive", "t-targetlock"],
  },
  dominion: {
    unitIds: ["ad-ravager", "ad-husk", "ad-mauler"],
    deck: ["t-bloodfrenzy", "t-ashwall", "t-anchordrop", "t-scorched", "t-fury", "t-repairs", "t-overclock", "t-evasive", "t-supply"],
  },
};
