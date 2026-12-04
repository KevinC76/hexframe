import type { MatchOptions } from "./setup";
import type { TerrainMix } from "./variants";
// ─────────────────────────────────────────────────────────────
// HEXFRAME engine types. Pure data: everything is JSON-serialisable.
// ─────────────────────────────────────────────────────────────

export type Side = "RED" | "BLUE";
export const SIDES: readonly Side[] = ["RED", "BLUE"] as const;
export const other = (s: Side): Side => (s === "RED" ? "BLUE" : "RED");

export interface Hex {
  q: number;
  r: number;
}

export type TerrainType = "NONE" | "WATER" | "DEBRIS" | "STATIC_FIELD" | "IMPASSABLE";

export interface MapHexDef extends Hex {
  elevation: number;
  terrain: TerrainType;
}

export interface MapDef {
  id: string;
  name: string;
  radius: number;
  hexes: MapHexDef[];
}

// ───────────── Effects DSL ─────────────

export type StatusKind = "DISARM" | "FRACTURE" | "SLOW";
export type UpgradeKind = "SHIELD" | "SPEED" | "STRENGTH";
export type ExtraActionKind = "ATTACK" | "DASH" | "ADVANCE" | "RESCUE" | "ENERGIZE";

/** Who an op applies to, relative to the source of the effect. */
export type OpTarget =
  | "SELF" // the unit that owns the ability / plays the card
  | "TARGET" // the defender of the current attack (or each defender)
  | "ATTACKER" // the attacker of the current attack
  | "DEFENDER_ALLY"; // allied defender (response cards that protect an ally)

export type Op =
  | { op: "GAIN_ENERGY"; n: number; target?: OpTarget }
  | { op: "MOVE"; n: number; ignoreEngagement?: boolean }
  | {
      op: "MOD_STRENGTH";
      n: number;
      scope: "ATTACK" | "ACTIVATION";
      weaponId?: string;
      perAllyWithin?: number;
      perRescue?: boolean;
    }
  | { op: "MOD_ACCURACY"; n: number; scope: "ATTACK" | "ACTIVATION"; weaponId?: string }
  | { op: "MOD_DAMAGE"; n: number }
  | { op: "REDUCE_DAMAGE"; n: number }
  | { op: "ADD_STATUS"; status: StatusKind; target: OpTarget }
  | { op: "PUSH"; n: number; target: OpTarget }
  | { op: "PULL"; n: number; target: OpTarget }
  | { op: "DEAL_DAMAGE"; n: number; target: OpTarget; withinRange?: number }
  | { op: "REPAIR"; n: number; target?: OpTarget }
  | { op: "DEACTIVATE_SHIELDS"; target: OpTarget }
  | { op: "ADD_UPGRADE"; kind: UpgradeKind; target: OpTarget }
  | { op: "EXTRA_ACTION"; action: ExtraActionKind }
  | { op: "WEAPON_TL_MOD"; weaponId: string; delta: number; min: number }
  | { op: "WEAPON_RANGE_MOD"; weaponId: string; delta: number; ignoreLos?: boolean }
  | { op: "DRAW"; n: number }
  | { op: "CRIT_EXTRA_DICE"; n: number }
  | { op: "DAMAGE_PER_CRIT"; n: number; max: number }
  | { op: "IGNORE_ENGAGEMENT" };

export type Passive =
  | { kind: "HOVER" }
  | { kind: "CRIT_ON"; value: number }
  | { kind: "ACCURACY_VS_OBJECTIVE"; n: number }
  | { kind: "STRENGTH_NEAR_OBJECTIVE"; n: number; unmovable?: boolean }
  | { kind: "FUELED" };

export type ResponseWindow =
  | "BEFORE_ATTACK_ROLL"
  | "AFTER_ATTACK_ROLL"
  | "AFTER_COMBAT_DAMAGE"
  | "AFTER_RESCUE"
  | "AFTER_DEPLOY";

/** Which role the response source must hold relative to the current attack. */
export type ResponseRole =
  | "SELF_ATTACKING"
  | "SELF_DEFENDING"
  | "ALLY_DEFENDING" // an ally (not self) is defending
  | "ALLY_ATTACKING" // an ally (not self) is attacking
  | "SELF"; // non-attack triggers (rescue/deploy) on this unit

export interface ResponseTrigger {
  window: ResponseWindow;
  role: ResponseRole;
  /** Source must be within this range (with LoS) of the defender. */
  defenderWithinRange?: number;
}

// ───────────── Content definitions ─────────────

export interface CritDef {
  minCrits?: number;
  ops: Op[];
}

export interface WeaponDef {
  id: string;
  name: string;
  tlCost: number;
  /** Max range in hexes. Ignored for area patterns (range "SP"). */
  range: number;
  strength: number;
  /** Area pattern relative to the attacker at (0,0), facing direction 0. */
  aoe?: Hex[];
  ignoresLos?: boolean;
  /** Persistent effects on every use, keyed by timing window. */
  effects?: { window: "BEFORE_ATTACK_ROLL" | "AFTER_ATTACK_ROLL" | "AFTER_COMBAT_DAMAGE"; ops: Op[] }[];
  crit: CritDef;
}

export type AbilityType = "COMMAND" | "RESPONSE" | "ATTACK" | "ONGOING" | "SETUP";

export interface AbilityDef {
  id: string;
  name: string;
  type: AbilityType;
  energyCost?: number;
  text: string;
  ops?: Op[];
  trigger?: ResponseTrigger;
  passives?: Passive[];
  weapon?: WeaponDef; // for ATTACK abilities
}

export interface UnitDef {
  id: string;
  cardNumber: string;
  name: string;
  title: string;
  factionId: string;
  traits: string[];
  hp: number;
  vp: number;
  startTl: number;
  massProduced?: boolean;
  modelKey: string;
  weapons: WeaponDef[];
  abilities: AbilityDef[];
}

export type TacticsType = "ATTACK" | "COMMAND" | "RESPONSE";

export interface TacticsCardDef {
  id: string;
  name: string;
  type: TacticsType;
  tlCost?: number;
  signatureTitle?: string;
  requiredTrait?: string;
  /** Restricts which unit may be the source/beneficiary (by trait). */
  targetTrait?: string;
  text: string;
  ops?: Op[];
  trigger?: ResponseTrigger;
  weapon?: WeaponDef; // ATTACK cards
}

export type GoalDef =
  | { kind: "OBJECTIVE_CONTROL"; vpPerObjective: number; phases: number[] }
  /** Salvage: a carried objective delivered next to the carrier's own Base scores once. */
  | { kind: "DELIVER"; vpPerDelivery: number };

export type PlacementDef =
  | { kind: "BASE"; side: Side; q: number; r: number }
  | { kind: "GARRISON"; side: Side; q: number; r: number }
  | { kind: "OBJECTIVE"; id: string; q: number; r: number; pickup?: boolean; vp?: number }
  | { kind: "UPGRADE"; upgrade: UpgradeKind; q: number; r: number }
  | { kind: "ENERGY"; q: number; r: number };

export interface ScenarioDef {
  id: string;
  name: string;
  description: string;
  map: MapDef;
  squadSize: number;
  phases: number;
  goals: GoalDef[];
  placements: PlacementDef[];
  /** Feature mix for random map variants (see variants.ts). */
  terrainMix?: TerrainMix;
}

export interface ContentPack {
  units: Record<string, UnitDef>;
  tactics: Record<string, TacticsCardDef>;
  scenarios: Record<string, ScenarioDef>;
}

// ───────────── Runtime state ─────────────

export interface UnitState {
  id: string; // instance id (e.g. "RED-1")
  defId: string;
  side: Side;
  hex: Hex | null; // null ⇒ in Reserve
  hp: number;
  energy: number;
  shields: boolean[]; // one entry per Shield upgrade: true = active
  speed: number;
  strength: number;
  statuses: { DISARM: boolean; FRACTURE: boolean; SLOW: boolean };
  /** Absolute timeline tick: (phase-1)*10 + space. */
  tick: number;
  /** Position within a timeline stack; lower acts first. */
  stack: number;
  deployedOnce: boolean;
  carrying: string | null;
}

export interface GarrisonState {
  id: string;
  side: Side;
  hex: Hex;
}

export interface ObjectiveState {
  id: string;
  hex: Hex | null; // null ⇒ being carried
  controller: Side | null;
  pickup: boolean;
  /** VP when scored, overriding the goal's default (Prime beacon). */
  vp?: number;
}

export interface PickupState {
  id: string;
  kind: UpgradeKind | "ENERGY";
  hex: Hex;
}

export interface PlayerState {
  vp: number;
  deck: string[];
  hand: string[];
  played: string[];
  rescued: number;
}

export interface ActivationMods {
  strength: number;
  accuracy: number;
  weaponStrength: Record<string, number>;
  weaponAccuracy: Record<string, number>;
  weaponTl: Record<string, { delta: number; min: number }>;
  weaponRange: Record<string, { delta: number; ignoreLos: boolean }>;
  ignoreEngagement: boolean;
}

export interface ActivationState {
  unitId: string;
  side: Side;
  primaryUsed: boolean;
  advanceUsed: boolean;
  extra: Partial<Record<ExtraActionKind, number>>;
  commandsUsed: string[];
  /** Sides that already played a Tactics card during this activation. */
  tacticsPlayedBy: Side[];
  mods: ActivationMods;
  deployedThisActivation: boolean;
}

export interface DieResult {
  value: number;
  crit: boolean;
}

export interface AttackTargetResult {
  targetId: string; // unit id or garrison id
  isGarrison: boolean;
  accuracy: number;
  hits: number;
  damage: number;
  prevented: number;
  defeated: boolean;
}

export interface AttackContext {
  attackerId: string;
  weapon: WeaponDef;
  sourceCardId?: string;
  targetIds: string[];
  stage: "BEFORE_ATTACK_ROLL" | "AFTER_ATTACK_ROLL" | "AFTER_COMBAT_DAMAGE";
  strengthMod: number;
  accuracyMod: number;
  damageMod: number;
  damageReduction: Record<string, number>;
  extraCritDice: number;
  damagePerCrit?: { n: number; max: number };
  dice: DieResult[];
  disarmed: boolean;
  critResolved: boolean;
  results: AttackTargetResult[];
  /** Response sources already used per stage (ability/card ids). */
  usedResponses: string[];
}

export type Pending =
  | {
      kind: "RESPONSE_WINDOW";
      window: ResponseWindow;
      awaiting: Side;
      /** Remaining sides to ask after `awaiting` passes. */
      queue: Side[];
      /** Unit ids that act as triggers for this window (each defender, etc.). */
      triggerUnitIds: string[];
    }
  | {
      kind: "FORCED_MOVE";
      awaiting: Side;
      mode: "PUSH" | "PULL";
      sourceHex: Hex;
      targetId: string;
      n: number;
      resume: "ATTACK" | "NONE";
      /** Response window to return to once the forced move resolves. */
      resumeWindow?: Extract<Pending, { kind: "RESPONSE_WINDOW" }>;
    };

export interface GameEvent {
  t: string;
  [k: string]: unknown;
}

export interface GameState {
  version: 1;
  scenarioId: string;
  /** Lobby options this match was created with (absent in older saves ⇒ defaults). */
  match?: MatchOptions;
  map: MapDef;
  phases: number;
  goals: GoalDef[];
  rng: number;
  status: "PLAYING" | "ENDED";
  firstSide: Side;
  lastActedSide: Side | null;
  currentTick: number;
  bases: Record<Side, Hex>;
  units: Record<string, UnitState>;
  garrisons: Record<string, GarrisonState>;
  objectives: Record<string, ObjectiveState>;
  pickups: Record<string, PickupState>;
  players: Record<Side, PlayerState>;
  activation: ActivationState | null;
  attack: AttackContext | null;
  pending: Pending | null;
  winner: Side | null;
  /** Set when the game ended because this side surrendered. */
  surrendered?: Side;
  seq: number;
}

// ───────────── Commands ─────────────

export type Command =
  | { type: "ADVANCE"; to: Hex }
  | { type: "DASH"; to: Hex }
  | { type: "ENERGIZE" }
  | { type: "RESCUE"; garrisonId: string }
  | {
      type: "ATTACK";
      weaponId?: string;
      abilityId?: string;
      cardId?: string;
      targetIds?: string[];
      aoeRotation?: number;
    }
  | { type: "USE_COMMAND"; abilityId: string; moveTo?: Hex }
  | { type: "PLAY_TACTICS"; cardId: string; moveTo?: Hex }
  | { type: "RESPOND"; sourceUnitId: string; abilityId?: string; cardId?: string }
  | { type: "PASS" }
  /** Concede the match. Allowed for either player at any time while the game is running. */
  | { type: "SURRENDER" }
  | { type: "FORCED_MOVE"; path: Hex[] }
  | { type: "END_ACTIVATION" };

export interface SeatedCommand {
  side: Side;
  command: Command;
}

export interface ApplyResult {
  ok: true;
  state: GameState;
  events: GameEvent[];
}
export interface ApplyError {
  ok: false;
  error: string;
}
