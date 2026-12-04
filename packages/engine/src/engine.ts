import {
  alliesWithin,
  baseOwnerAt,
  deployedUnits,
  elevationAt,
  engagedWith,
  garrisonAt,
  hasPassive,
  hexAt,
  onOrAdjacentToObjective,
  passives,
  pieceHex,
  terrainAt,
  unitAt,
  unitDef,
} from "./board";
import { add, adjacent, distance, eq, key, rotate } from "./hex";
import { hasLos } from "./los";
import { reachable } from "./movement";
import { rollD10, shuffle } from "./rng";
import { DEFAULT_OPTIONS, resolveScenario, type MatchOptions } from "./setup";
import { validateSquad, type SquadInput } from "./squad";
import {
  other,
  SIDES,
  type ActivationState,
  type ApplyError,
  type ApplyResult,
  type AttackContext,
  type Command,
  type ContentPack,
  type ExtraActionKind,
  type GameEvent,
  type GameState,
  type Hex,
  type Op,
  type OpTarget,
  type ResponseWindow,
  type Side,
  type TacticsCardDef,
  type UnitState,
  type WeaponDef,
} from "./types";

class RuleError extends Error {}
const fail = (msg: string): never => {
  throw new RuleError(msg);
};

interface Ctx {
  content: ContentPack;
  s: GameState;
  events: GameEvent[];
}

const emit = (ctx: Ctx, e: GameEvent) => {
  ctx.s.seq += 1;
  ctx.events.push({ ...e, seq: ctx.s.seq });
};

const MAX_ADVANCE = 3;
const DASH_DISTANCE = 2;
const TL_DASH = 2;
const TL_ENERGIZE = 2;
const TL_RESCUE = 2;
const DEFEAT_TL_PENALTY = 2;
const GARRISON_VP = 2;
const RESCUE_VP = 2;
const COLLISION_DAMAGE = 2;
const HAND_DRAW = 3;

// ═════════════════════════ Setup ═════════════════════════

export function createGame(
  content: ContentPack,
  scenarioId: string,
  squads: Record<Side, SquadInput>,
  seed: number,
  options: MatchOptions = DEFAULT_OPTIONS,
): { state: GameState; events: GameEvent[] } {
  const baseScenario = content.scenarios[scenarioId];
  if (!baseScenario) throw new Error(`Unknown scenario ${scenarioId}`);
  const scenario = resolveScenario(baseScenario, options, seed);
  for (const side of SIDES) {
    const errs = validateSquad(content, scenario, squads[side]);
    if (errs.length) throw new Error(`${side} squad illegal: ${errs.join(" ")}`);
  }
  const base = (side: Side): Hex => {
    const p = scenario.placements.find((p) => p.kind === "BASE" && p.side === side);
    if (!p) throw new Error(`Scenario missing ${side} base`);
    return { q: p.q, r: p.r };
  };

  const s: GameState = {
    version: 1,
    scenarioId,
    match: options,
    map: scenario.map,
    phases: scenario.phases,
    goals: scenario.goals,
    rng: seed | 0,
    status: "PLAYING",
    firstSide: "RED",
    lastActedSide: null,
    currentTick: 1,
    bases: { RED: base("RED"), BLUE: base("BLUE") },
    units: {},
    garrisons: {},
    objectives: {},
    pickups: {},
    players: {
      RED: { vp: 0, deck: [], hand: [], played: [], rescued: 0 },
      BLUE: { vp: 0, deck: [], hand: [], played: [], rescued: 0 },
    },
    activation: null,
    attack: null,
    pending: null,
    winner: null,
    seq: 0,
  };
  const ctx: Ctx = { content, s, events: [] };

  for (const side of SIDES) {
    squads[side].unitIds.forEach((defId, i) => {
      const d = content.units[defId]!;
      const id = `${side}-${i + 1}`;
      const stack = Object.values(s.units).filter((u) => u.side === side && u.tick === d.startTl).length;
      s.units[id] = {
        id,
        defId,
        side,
        hex: null,
        hp: d.hp,
        energy: 0,
        shields: [],
        speed: 0,
        strength: 0,
        statuses: { DISARM: false, FRACTURE: false, SLOW: false },
        tick: d.startTl,
        stack,
        deployedOnce: false,
        carrying: null,
      };
    });
    s.players[side].deck = shuffle(s, squads[side].deck);
  }

  let g = 0;
  let pk = 0;
  for (const p of scenario.placements) {
    if (p.kind === "GARRISON") s.garrisons[`G${++g}`] = { id: `G${g}`, side: p.side, hex: { q: p.q, r: p.r } };
    if (p.kind === "OBJECTIVE")
      s.objectives[p.id] = {
        id: p.id,
        hex: { q: p.q, r: p.r },
        controller: null,
        pickup: !!p.pickup,
        ...(p.vp !== undefined ? { vp: p.vp } : {}),
      };
    if (p.kind === "UPGRADE") s.pickups[`P${++pk}`] = { id: `P${pk}`, kind: p.upgrade, hex: { q: p.q, r: p.r } };
    if (p.kind === "ENERGY") s.pickups[`P${++pk}`] = { id: `P${pk}`, kind: "ENERGY", hex: { q: p.q, r: p.r } };
  }

  for (const side of SIDES) draw(ctx, side, HAND_DRAW);

  // First player: lowest starting TL; tie ⇒ each rolls a die, higher plays first.
  const minTl = (side: Side) => Math.min(...Object.values(s.units).filter((u) => u.side === side).map((u) => u.tick));
  if (minTl("RED") !== minTl("BLUE")) {
    s.firstSide = minTl("RED") < minTl("BLUE") ? "RED" : "BLUE";
  } else {
    let r = 0;
    let b = 0;
    while (r === b) {
      r = rollD10(s);
      b = rollD10(s);
    }
    s.firstSide = r > b ? "RED" : "BLUE";
    emit(ctx, { t: "ROLL_OFF", red: r, blue: b, first: s.firstSide });
  }
  s.lastActedSide = other(s.firstSide);
  emit(ctx, { t: "GAME_STARTED", first: s.firstSide });

  // Setup abilities, in activation order starting with the first player.
  for (const side of [s.firstSide, other(s.firstSide)]) {
    for (const u of Object.values(s.units).filter((x) => x.side === side)) {
      for (const a of unitDef(content, u).abilities) {
        if (a.type === "SETUP" && a.ops) {
          applyOps(ctx, a.ops, { unitId: u.id, side });
          emit(ctx, { t: "SETUP_ABILITY", unitId: u.id, abilityId: a.id });
        }
      }
    }
  }

  progress(ctx);
  return { state: s, events: ctx.events };
}

// ═════════════════════════ Public reducer ═════════════════════════

export function applyCommand(
  content: ContentPack,
  state: GameState,
  side: Side,
  command: Command,
): ApplyResult | ApplyError {
  const s = structuredClone(state);
  const ctx: Ctx = { content, s, events: [] };
  try {
    if (s.status === "ENDED") fail("The game is over.");
    if (command.type === "SURRENDER") {
      surrender(ctx, side);
      return { ok: true, state: s, events: ctx.events };
    }
    if (s.pending) {
      if (s.pending.awaiting !== side) fail("Waiting for the other player.");
      handlePending(ctx, side, command);
    } else {
      const act = s.activation;
      if (!act) fail("No unit is activating.");
      if (act!.side !== side) fail("It is not your activation.");
      handleActivationCommand(ctx, act!, command);
    }
    progress(ctx);
    return { ok: true, state: s, events: ctx.events };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
}

// ═════════════════════════ Flow control ═════════════════════════

/** Drive the game forward until a player decision is required. */
function progress(ctx: Ctx): void {
  const { s } = ctx;
  for (let guard = 0; guard < 500; guard++) {
    if (s.status === "ENDED") return;
    if (s.pending) {
      if (s.pending.kind === "RESPONSE_WINDOW") {
        if (responseOptions(ctx.content, s, s.pending.awaiting).length > 0) return;
        advanceWindow(ctx); // nothing to respond with: auto-pass
        continue;
      }
      return;
    }
    if (s.attack) {
      continueAttack(ctx);
      continue;
    }
    if (!s.activation) {
      startNextActivation(ctx);
      continue;
    }
    return;
  }
  throw new Error("progress(): exceeded iteration guard");
}

function nextActivatingUnit(s: GameState): UnitState | null {
  const last = s.phases * 10;
  const live = Object.values(s.units).filter((u) => u.tick <= last);
  if (!live.length) return null;
  const minTick = Math.min(...live.map((u) => u.tick));
  const phaseEnd = Math.ceil(s.currentTick / 10) * 10;
  if (minTick > phaseEnd) return null;
  const at = live.filter((u) => u.tick === minTick);
  // Alternate: the player who acted most recently acts last.
  const preferred = s.lastActedSide ? other(s.lastActedSide) : s.firstSide;
  const sideToAct = at.some((u) => u.side === preferred) ? preferred : other(preferred);
  return at.filter((u) => u.side === sideToAct).sort((a, b) => a.stack - b.stack)[0] ?? null;
}

function startNextActivation(ctx: Ctx): void {
  const { s, content } = ctx;
  const u = nextActivatingUnit(s);
  if (!u) {
    endPhase(ctx);
    return;
  }
  s.currentTick = u.tick;
  s.activation = {
    unitId: u.id,
    side: u.side,
    primaryUsed: false,
    advanceUsed: false,
    extra: {},
    commandsUsed: [],
    tacticsPlayedBy: [],
    mods: {
      strength: 0,
      accuracy: 0,
      weaponStrength: {},
      weaponAccuracy: {},
      weaponTl: {},
      weaponRange: {},
      ignoreEngagement: false,
    },
    deployedThisActivation: false,
  };
  // Shields flip face-up at the start of the unit's activation.
  u.shields = u.shields.map(() => true);
  emit(ctx, { t: "ACTIVATION_STARTED", unitId: u.id, side: u.side, tick: u.tick });

  if (!u.hex) deploy(ctx, u);
}

function deploy(ctx: Ctx, u: UnitState): void {
  const { s, content } = ctx;
  const base = s.bases[u.side];
  // A unit deploys onto the Base hex (treated as empty) and must move off it.
  u.hex = base;
  const canLeave =
    reachable(content, s, u, { distance: MAX_ADVANCE + u.speed }).size > 0 ||
    reachable(content, s, u, { distance: DASH_DISTANCE }).size > 0;
  if (!canLeave) {
    // Nowhere to go: spend 2 TL to Energize and remain in Reserve.
    u.hex = null;
    u.energy += 1;
    payTl(s, u, TL_ENERGIZE);
    emit(ctx, { t: "DEPLOY_BLOCKED", unitId: u.id });
    finishActivation(ctx, false);
    return;
  }
  const firstTime = !u.deployedOnce;
  u.deployedOnce = true;
  s.activation!.deployedThisActivation = true;
  if (hasPassive(content, u, "FUELED")) u.energy += 1;
  emit(ctx, { t: "DEPLOYED", unitId: u.id, hex: base, firstTime });
  openWindow(ctx, "AFTER_DEPLOY", [u.side], [u.id]);
}

function finishActivation(ctx: Ctx, contest: boolean): void {
  const { s } = ctx;
  const act = s.activation;
  if (!act) return;
  const u = s.units[act.unitId]!;
  if (contest && u.hex) contestObjectives(ctx, u);
  if (u.hex) deliverCarried(ctx, u);
  s.lastActedSide = act.side;
  s.activation = null;
  s.attack = null;
  s.pending = null;
  emit(ctx, { t: "ACTIVATION_ENDED", unitId: u.id });
}

/** A player concedes: the opponent wins immediately, whatever the VP. */
function surrender(ctx: Ctx, side: Side): void {
  const { s } = ctx;
  s.activation = null;
  s.attack = null;
  s.pending = null;
  s.status = "ENDED";
  s.winner = other(side);
  s.surrendered = side;
  emit(ctx, { t: "SURRENDERED", side });
  emit(ctx, { t: "GAME_ENDED", winner: s.winner, vp: { RED: s.players.RED.vp, BLUE: s.players.BLUE.vp }, surrendered: side });
}

function endPhase(ctx: Ctx): void {
  const { s } = ctx;
  const phase = Math.ceil(s.currentTick / 10);
  for (const goal of s.goals) {
    if (goal.kind === "OBJECTIVE_CONTROL" && goal.phases.includes(phase)) {
      for (const o of Object.values(s.objectives)) {
        if (o.controller && !o.pickup) {
          const amount = o.vp ?? goal.vpPerObjective;
          s.players[o.controller].vp += amount;
          emit(ctx, { t: "VP", side: o.controller, amount, reason: `Objective ${o.id}` });
        }
      }
    }
  }
  emit(ctx, { t: "PHASE_ENDED", phase });
  if (phase >= s.phases) {
    const r = s.players.RED.vp;
    const b = s.players.BLUE.vp;
    s.winner = r === b ? (s.lastActedSide ?? s.firstSide) : r > b ? "RED" : "BLUE";
    s.status = "ENDED";
    emit(ctx, { t: "GAME_ENDED", winner: s.winner, vp: { RED: r, BLUE: b } });
    return;
  }
  for (const side of SIDES) draw(ctx, side, HAND_DRAW);
  s.currentTick = phase * 10 + 1;
}

function draw(ctx: Ctx, side: Side, n: number): void {
  const p = ctx.s.players[side];
  const drawn = p.deck.splice(0, n);
  p.hand.push(...drawn);
  if (drawn.length) emit(ctx, { t: "DRAW", side, count: drawn.length });
}

// ═════════════════════════ Timeline ═════════════════════════

function payTl(s: GameState, u: UnitState, n: number): void {
  if (n <= 0) return;
  u.tick += n;
  // Arriving tokens go to the bottom of any allied stack already there.
  const stackHere = Object.values(s.units).filter((x) => x.id !== u.id && x.side === u.side && x.tick === u.tick);
  u.stack = stackHere.length ? Math.max(...stackHere.map((x) => x.stack)) + 1 : 0;
}

function consumeAction(act: ActivationState, kind: ExtraActionKind, tlCost: number): void {
  if (tlCost <= 0) return; // a 0-TL action is an additional action of its type
  if ((act.extra[kind] ?? 0) > 0) {
    act.extra[kind]! -= 1;
    return;
  }
  if (act.primaryUsed) fail("This unit has already taken its Primary Action.");
  act.primaryUsed = true;
}

// ═════════════════════════ Activation commands ═════════════════════════

function handleActivationCommand(ctx: Ctx, act: ActivationState, cmd: Command): void {
  const { s, content } = ctx;
  const u = s.units[act.unitId]!;
  switch (cmd.type) {
    case "ADVANCE": {
      const extra = (act.extra.ADVANCE ?? 0) > 0;
      if (act.advanceUsed && !extra) fail("This unit has already Advanced.");
      if (extra && act.advanceUsed) act.extra.ADVANCE! -= 1;
      else act.advanceUsed = true;
      if (u.statuses.SLOW) {
        u.statuses.SLOW = false;
        emit(ctx, { t: "SLOWED", unitId: u.id });
        return;
      }
      moveUnit(ctx, u, cmd.to, MAX_ADVANCE + u.speed, "ADVANCE");
      return;
    }
    case "DASH": {
      consumeAction(act, "DASH", TL_DASH);
      const from = u.hex!;
      // Validate before paying.
      const reach = reachable(content, s, u, { distance: DASH_DISTANCE, ignoreEngagement: act.mods.ignoreEngagement });
      if (!reach.has(key(cmd.to))) fail("That hex is not reachable with a Dash.");
      payTl(s, u, TL_DASH);
      dropCarried(ctx, u, from);
      moveUnit(ctx, u, cmd.to, DASH_DISTANCE, "DASH");
      return;
    }
    case "ENERGIZE": {
      consumeAction(act, "ENERGIZE", TL_ENERGIZE);
      payTl(s, u, TL_ENERGIZE);
      u.energy += 1;
      emit(ctx, { t: "ENERGIZED", unitId: u.id, energy: u.energy });
      return;
    }
    case "RESCUE": {
      const g = s.garrisons[cmd.garrisonId];
      if (!g || g.side !== u.side) fail("You can only Rescue an allied Garrison.");
      if (!u.hex || !adjacent(u.hex, g!.hex)) fail("The Garrison must be adjacent.");
      consumeAction(act, "RESCUE", TL_RESCUE);
      payTl(s, u, TL_RESCUE);
      delete s.garrisons[g!.id];
      s.players[u.side].vp += RESCUE_VP;
      s.players[u.side].rescued += 1;
      emit(ctx, { t: "RESCUED", unitId: u.id, garrisonId: g!.id });
      emit(ctx, { t: "VP", side: u.side, amount: RESCUE_VP, reason: "Rescue" });
      openWindow(ctx, "AFTER_RESCUE", [u.side], [u.id]);
      return;
    }
    case "ATTACK":
      declareAttack(ctx, act, u, cmd);
      return;
    case "USE_COMMAND": {
      const a = unitDef(content, u).abilities.find((x) => x.id === cmd.abilityId);
      if (!a || a.type !== "COMMAND") fail("Not a Command ability of the active unit.");
      if (act.commandsUsed.includes(a!.id)) fail("Each Command ability can be used once per activation.");
      spendEnergy(u, a!.energyCost ?? 0);
      act.commandsUsed.push(a!.id);
      emit(ctx, { t: "COMMAND_USED", unitId: u.id, abilityId: a!.id });
      applyOps(ctx, a!.ops ?? [], { unitId: u.id, side: u.side }, { moveTo: cmd.moveTo });
      return;
    }
    case "PLAY_TACTICS": {
      const card = takeCard(ctx, u.side, cmd.cardId, "COMMAND");
      checkCardSource(content, card, u);
      if (card.tlCost) payTl(s, u, card.tlCost);
      emit(ctx, { t: "TACTICS_PLAYED", side: u.side, cardId: card.id, unitId: u.id });
      applyOps(ctx, card.ops ?? [], { unitId: u.id, side: u.side }, { moveTo: cmd.moveTo });
      return;
    }
    case "END_ACTIVATION": {
      if (!act.primaryUsed) fail("A unit must take one Primary Action before ending its activation.");
      if (u.hex && baseOwnerAt(s, u.hex)) {
        const canStillMove =
          (!act.advanceUsed || (act.extra.ADVANCE ?? 0) > 0) &&
          reachable(content, s, u, { distance: MAX_ADVANCE + u.speed }).size > 0;
        if (canStillMove) fail("Units cannot end their activation on a Base; move off it first.");
      }
      finishActivation(ctx, true);
      return;
    }
    default:
      fail(`Command ${cmd.type} is not valid now.`);
  }
}

function moveUnit(ctx: Ctx, u: UnitState, to: Hex, dist: number, kind: string, ignoreEngagement = false): void {
  const { s, content } = ctx;
  const act = s.activation;
  const reach = reachable(content, s, u, {
    distance: dist,
    ignoreEngagement: ignoreEngagement || !!act?.mods.ignoreEngagement,
  });
  const r = reach.get(key(to));
  if (!r) fail("That hex is not reachable.");
  const from = u.hex!;
  u.hex = to;
  emit(ctx, { t: "MOVED", unitId: u.id, kind, from, to, path: r!.path });
  collectAt(ctx, u);
}

function collectAt(ctx: Ctx, u: UnitState): void {
  const { s } = ctx;
  if (!u.hex) return;
  for (const p of Object.values(s.pickups)) {
    if (!eq(p.hex, u.hex)) continue;
    if (p.kind === "ENERGY") u.energy += 1;
    else if (p.kind === "SHIELD") u.shields.push(true);
    else if (p.kind === "SPEED") u.speed += 1;
    else u.strength += 1;
    delete s.pickups[p.id];
    emit(ctx, { t: "COLLECTED", unitId: u.id, kind: p.kind });
  }
  for (const o of Object.values(s.objectives)) {
    if (o.pickup && o.hex && eq(o.hex, u.hex) && !u.carrying) {
      o.hex = null;
      u.carrying = o.id;
      emit(ctx, { t: "OBJECTIVE_PICKED_UP", unitId: u.id, objectiveId: o.id });
    }
  }
}

function dropCarried(ctx: Ctx, u: UnitState, at: Hex): void {
  if (!u.carrying) return;
  const o = ctx.s.objectives[u.carrying];
  if (o) o.hex = at;
  emit(ctx, { t: "OBJECTIVE_DROPPED", unitId: u.id, objectiveId: u.carrying, hex: at });
  u.carrying = null;
}

/** Salvage: a unit ending its activation on or next to its own Base delivers what it carries. */
function deliverCarried(ctx: Ctx, u: UnitState): void {
  const { s } = ctx;
  const goal = s.goals.find((g) => g.kind === "DELIVER");
  if (!goal || goal.kind !== "DELIVER" || !u.carrying || !u.hex) return;
  if (distance(u.hex, s.bases[u.side]) > 1) return;
  const id = u.carrying;
  delete s.objectives[id];
  u.carrying = null;
  s.players[u.side].vp += goal.vpPerDelivery;
  emit(ctx, { t: "OBJECTIVE_DELIVERED", unitId: u.id, objectiveId: id, side: u.side });
  emit(ctx, { t: "VP", side: u.side, amount: goal.vpPerDelivery, reason: `Delivered ${id}` });
}

function contestObjectives(ctx: Ctx, u: UnitState): void {
  const { s } = ctx;
  for (const o of Object.values(s.objectives)) {
    if (o.pickup || !o.hex || distance(o.hex, u.hex!) > 1) continue;
    const near = deployedUnits(s).filter((x) => x.hex && distance(x.hex, o.hex!) <= 1);
    const mine = near.filter((x) => x.side === u.side).length;
    const theirs = near.length - mine;
    if (mine <= theirs) continue;
    if (o.controller === null) {
      o.controller = u.side;
      emit(ctx, { t: "OBJECTIVE_CAPTURED", objectiveId: o.id, side: u.side });
    } else if (o.controller !== u.side) {
      o.controller = null;
      emit(ctx, { t: "OBJECTIVE_NEUTRALISED", objectiveId: o.id });
    }
  }
}

function spendEnergy(u: UnitState, n: number): void {
  if (n <= 0) return;
  if (u.energy < n) fail("Not enough Energy.");
  u.energy -= n;
}

function takeCard(ctx: Ctx, side: Side, cardId: string, type: TacticsCardDef["type"]): TacticsCardDef {
  const { s, content } = ctx;
  const act = s.activation;
  if (!act) fail("Tactics cards can only be played during an activation.");
  if (act!.tacticsPlayedBy.includes(side)) fail("Only one Tactics card may be played per activation.");
  const hand = s.players[side].hand;
  const i = hand.indexOf(cardId);
  if (i < 0) fail("That card is not in your hand.");
  const card = content.tactics[cardId];
  if (!card || card.type !== type) fail(`That is not a ${type} card.`);
  hand.splice(i, 1);
  s.players[side].played.push(cardId);
  act!.tacticsPlayedBy.push(side);
  return card!;
}

function checkCardSource(content: ContentPack, card: TacticsCardDef, u: UnitState): void {
  const d = unitDef(content, u);
  if (card.signatureTitle && d.title !== card.signatureTitle)
    fail(`"${card.name}" can only be used by the unit titled "${card.signatureTitle}".`);
  if (card.targetTrait && !d.traits.includes(card.targetTrait))
    fail(`"${card.name}" requires a unit with trait "${card.targetTrait}".`);
}

// ═════════════════════════ Attacks ═════════════════════════

export function effectiveWeapon(s: GameState, w: WeaponDef): { tl: number; range: number; ignoresLos: boolean } {
  const act = s.activation;
  const tlMod = act?.mods.weaponTl[w.id];
  const rMod = act?.mods.weaponRange[w.id];
  const tl = tlMod ? Math.max(tlMod.min, w.tlCost + tlMod.delta) : w.tlCost;
  return { tl, range: w.range + (rMod?.delta ?? 0), ignoresLos: !!w.ignoresLos || !!rMod?.ignoreLos };
}

export function aoeHexes(origin: Hex, pattern: Hex[], rotation: number): Hex[] {
  return pattern.map((p) => add(origin, rotate(p, rotation)));
}

function declareAttack(ctx: Ctx, act: ActivationState, u: UnitState, cmd: Extract<Command, { type: "ATTACK" }>): void {
  const { s, content } = ctx;
  if (!u.hex) fail("Unit is not on the battlefield.");
  const d = unitDef(content, u);
  let weapon: WeaponDef | undefined;
  let card: TacticsCardDef | undefined;
  if (cmd.weaponId) weapon = d.weapons.find((w) => w.id === cmd.weaponId);
  else if (cmd.abilityId) {
    const a = d.abilities.find((x) => x.id === cmd.abilityId && x.type === "ATTACK");
    if (a) {
      spendEnergy(u, a.energyCost ?? 0);
      weapon = a.weapon;
    }
  } else if (cmd.cardId) {
    const c = content.tactics[cmd.cardId];
    if (c?.type === "ATTACK") {
      checkCardSource(content, c, u);
      card = takeCard(ctx, u.side, cmd.cardId, "ATTACK");
      weapon = card.weapon;
    }
  }
  if (!weapon) fail("Choose a valid weapon.");
  const w = weapon!;
  const eff = effectiveWeapon(s, w);
  const engaged = act.mods.ignoreEngagement ? [] : engagedWith(s, u);

  let targets: string[] = [];
  if (w.aoe) {
    const area = aoeHexes(u.hex!, w.aoe, cmd.aoeRotation ?? 0);
    for (const h of area) {
      const t = unitAt(s, h);
      const g = garrisonAt(s, h);
      const id = t && t.side !== u.side ? t.id : g && g.side !== u.side ? g.id : null;
      if (!id) continue;
      if (!eff.ignoresLos && !hasLos(s, u.side, u.hex!, h, { ignorePieces: true })) continue;
      targets.push(id);
    }
    if (!targets.length) fail("No enemies inside the area of effect.");
  } else {
    const tid = cmd.targetIds?.[0];
    if (!tid) fail("Choose a target.");
    const th = pieceHex(s, tid!);
    const isEnemy = (s.units[tid!]?.side ?? s.garrisons[tid!]?.side) !== u.side;
    if (!th || !isEnemy) fail("Target must be an enemy on the battlefield.");
    if (distance(u.hex!, th!) > eff.range) fail("Target is out of range.");
    if (!eff.ignoresLos && !hasLos(s, u.side, u.hex!, th!)) fail("No Line of Sight to the target.");
    targets = [tid!];
  }
  if (engaged.length && !targets.some((t) => engaged.includes(t)))
    fail("An Engaged unit must target an enemy it is Engaged with.");

  consumeAction(act, "ATTACK", eff.tl);
  payTl(s, u, eff.tl);

  s.attack = {
    attackerId: u.id,
    weapon: w,
    ...(card ? { sourceCardId: card.id } : {}),
    targetIds: targets,
    stage: "BEFORE_ATTACK_ROLL",
    strengthMod: 0,
    accuracyMod: 0,
    damageMod: 0,
    damageReduction: {},
    extraCritDice: 0,
    dice: [],
    disarmed: false,
    critResolved: false,
    results: [],
    usedResponses: [],
  };
  emit(ctx, { t: "ATTACK_DECLARED", attackerId: u.id, weaponId: w.id, weaponName: w.name, targetIds: targets, tl: eff.tl });
  runWeaponEffects(ctx, "BEFORE_ATTACK_ROLL");
  openWindow(ctx, "BEFORE_ATTACK_ROLL", [u.side, other(u.side)], targets);
}

function runWeaponEffects(ctx: Ctx, window: AttackContext["stage"]): void {
  const atk = ctx.s.attack!;
  const attacker = ctx.s.units[atk.attackerId]!;
  for (const e of atk.weapon.effects ?? []) {
    if (e.window === window) applyOps(ctx, e.ops, { unitId: attacker.id, side: attacker.side });
  }
}

function critThreshold(content: ContentPack, u: UnitState): number {
  const p = passives(content, u).find((x) => x.kind === "CRIT_ON");
  return p && p.kind === "CRIT_ON" ? p.value : 9;
}

function rollDice(ctx: Ctx, n: number, attacker: UnitState): AttackContext["dice"] {
  const t = critThreshold(ctx.content, attacker);
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = rollD10(ctx.s);
    out.push({ value: v, crit: v >= t });
  }
  return out;
}

export function attackStrength(content: ContentPack, s: GameState, atk: AttackContext): number {
  const u = s.units[atk.attackerId]!;
  const act = s.activation;
  let n = atk.weapon.strength + u.strength + atk.strengthMod;
  if (act && act.unitId === u.id) n += act.mods.strength + (act.mods.weaponStrength[atk.weapon.id] ?? 0);
  for (const p of passives(content, u))
    if (p.kind === "STRENGTH_NEAR_OBJECTIVE" && u.hex && onOrAdjacentToObjective(s, u.hex)) n += p.n;
  return Math.max(0, n);
}

/** Accuracy modifier for one attacker→target pair (terrain, elevation, abilities). */
export function accuracyFor(content: ContentPack, s: GameState, atk: AttackContext, targetId: string): number {
  const u = s.units[atk.attackerId]!;
  const th = pieceHex(s, targetId)!;
  const ah = u.hex!;
  let acc = atk.accuracyMod;
  const act = s.activation;
  if (act && act.unitId === u.id) acc += act.mods.accuracy + (act.mods.weaponAccuracy[atk.weapon.id] ?? 0);
  const ea = elevationAt(s, ah);
  const et = elevationAt(s, th);
  if (et > ea) acc -= 1;
  if (et < ea) acc += 1;
  const ta = terrainAt(s, ah);
  const tt = terrainAt(s, th);
  if (tt === "WATER") acc -= 1;
  if (ta === "WATER") acc -= 1;
  if (tt === "DEBRIS") acc -= 1;
  if (ta === "DEBRIS") acc -= 1;
  if (distance(ah, th) > 1 && (ta === "STATIC_FIELD" || tt === "STATIC_FIELD")) acc -= 2;
  for (const p of passives(content, u))
    if (p.kind === "ACCURACY_VS_OBJECTIVE" && onOrAdjacentToObjective(s, th)) acc += p.n;
  return acc;
}

export function isHit(die: { value: number; crit: boolean }, acc: number): boolean {
  if (die.value === 1) return false;
  if (die.crit) return true;
  return die.value + acc >= 4;
}

function continueAttack(ctx: Ctx): void {
  const { s, content } = ctx;
  const atk = s.attack!;
  const attacker = s.units[atk.attackerId]!;

  if (atk.stage === "BEFORE_ATTACK_ROLL") {
    const n = attackStrength(content, s, atk);
    atk.dice = rollDice(ctx, n, attacker);
    emit(ctx, { t: "DICE_ROLLED", attackerId: attacker.id, dice: atk.dice.map((d) => d.value), strength: n });
    atk.stage = "AFTER_ATTACK_ROLL";
    runWeaponEffects(ctx, "AFTER_ATTACK_ROLL");
    openWindow(ctx, "AFTER_ATTACK_ROLL", [attacker.side, other(attacker.side)], atk.targetIds);
    return;
  }

  if (atk.stage === "AFTER_ATTACK_ROLL") {
    if (!atk.critResolved) {
      atk.critResolved = true;
      // Disarm resolves after the attacker's other After-Attack-Roll abilities.
      if (attacker.statuses.DISARM) {
        attacker.statuses.DISARM = false;
        atk.disarmed = true;
        const acc0 = atk.targetIds[0] ? accuracyFor(content, s, atk, atk.targetIds[0]) : 0;
        const t = critThreshold(content, attacker);
        atk.dice = atk.dice.map((d) => {
          if (!isHit(d, acc0)) return d;
          const v = rollD10(s);
          return { value: v, crit: v >= t };
        });
        emit(ctx, { t: "DISARM_REROLL", attackerId: attacker.id, dice: atk.dice.map((d) => d.value) });
      }
      // Critical hit effect: once per attack, regardless of how many crits.
      const crits = atk.dice.filter((d) => d.crit).length;
      const critDef = atk.weapon.crit;
      if (!atk.disarmed && crits >= Math.max(1, critDef.minCrits ?? 1)) {
        emit(ctx, { t: "CRITICAL", attackerId: attacker.id, crits });
        applyOps(ctx, critDef.ops, { unitId: attacker.id, side: attacker.side }, { crit: true, crits });
        if (atk.extraCritDice > 0) {
          const extra = rollDice(ctx, atk.extraCritDice, attacker);
          atk.dice.push(...extra);
          atk.extraCritDice = 0;
          emit(ctx, { t: "EXTRA_DICE", dice: extra.map((d) => d.value) });
        }
        // A Push/Pull needs the attacker's decision; damage resolves afterwards.
        if (s.pending) return;
      }
    }
    resolveDamage(ctx, atk, attacker);
    return;
  }

  // AFTER_COMBAT_DAMAGE window closed: the attack is over.
  emit(ctx, { t: "ATTACK_RESOLVED", attackerId: attacker.id });
  s.attack = null;
}

function resolveDamage(ctx: Ctx, atk: AttackContext, attacker: UnitState): void {
  const { s, content } = ctx;
  const crits = atk.dice.filter((d) => d.crit).length;
  const perCrit = atk.damagePerCrit ? Math.min(atk.damagePerCrit.max, atk.damagePerCrit.n * crits) : 0;
  // All targets take damage simultaneously: compute first, then apply.
  const planned = atk.targetIds.map((tid) => {
    const acc = accuracyFor(content, s, atk, tid);
    const hits = atk.dice.filter((d) => isHit(d, acc)).length;
    let dmg = hits > 0 ? hits + atk.damageMod + perCrit : 0;
    dmg = Math.max(0, dmg - (atk.damageReduction[tid] ?? 0));
    return { tid, acc, hits, dmg };
  });
  atk.results = planned.map(({ tid, acc, hits, dmg }) => {
    const isGarrison = !!s.garrisons[tid];
    const res = dealDamage(ctx, tid, dmg, attacker.side, true);
    return { targetId: tid, isGarrison, accuracy: acc, hits, damage: res.dealt, prevented: res.prevented, defeated: res.defeated };
  });
  emit(ctx, { t: "DAMAGE_RESOLVED", attackerId: attacker.id, results: atk.results });
  if (s.attack !== atk) return; // activation ended mid-attack
  atk.stage = "AFTER_COMBAT_DAMAGE";
  runWeaponEffects(ctx, "AFTER_COMBAT_DAMAGE");
  if (s.attack !== atk || s.pending) return;
  openWindow(ctx, "AFTER_COMBAT_DAMAGE", [attacker.side, other(attacker.side)], atk.targetIds);
}

/**
 * Deal damage to a unit or Garrison. Combat damage triggers Fracture.
 * Shields prevent one damage each (after all other reductions) and are then deactivated.
 */
function dealDamage(
  ctx: Ctx,
  targetId: string,
  amount: number,
  bySide: Side,
  combat: boolean,
): { dealt: number; prevented: number; defeated: boolean } {
  const { s } = ctx;
  const g = s.garrisons[targetId];
  if (g) {
    if (amount <= 0) return { dealt: 0, prevented: 0, defeated: false };
    delete s.garrisons[targetId];
    s.players[other(g.side)].vp += GARRISON_VP;
    emit(ctx, { t: "GARRISON_DEFEATED", garrisonId: g.id, by: other(g.side) });
    emit(ctx, { t: "VP", side: other(g.side), amount: GARRISON_VP, reason: "Garrison defeated" });
    return { dealt: 1, prevented: 0, defeated: true };
  }
  const u = s.units[targetId];
  if (!u || !u.hex) return { dealt: 0, prevented: 0, defeated: false };
  let dmg = amount;
  if (combat && u.statuses.FRACTURE && dmg >= 3) {
    dmg += 3;
    u.statuses.FRACTURE = false;
    emit(ctx, { t: "FRACTURE_TRIGGERED", unitId: u.id });
  }
  let prevented = 0;
  for (let i = 0; i < u.shields.length && prevented < dmg; i++) {
    if (u.shields[i]) {
      u.shields[i] = false;
      prevented += 1;
    }
  }
  const dealt = Math.max(0, dmg - prevented);
  u.hp -= dealt;
  emit(ctx, { t: "DAMAGE", unitId: u.id, amount: dealt, prevented, combat });
  if (u.hp <= 0) {
    defeatUnit(ctx, u, bySide);
    return { dealt, prevented, defeated: true };
  }
  return { dealt, prevented, defeated: false };
}

function defeatUnit(ctx: Ctx, u: UnitState, bySide: Side): void {
  const { s, content } = ctx;
  const d = unitDef(content, u);
  const scorer = other(u.side);
  s.players[scorer].vp += d.vp;
  if (u.hex) dropCarried(ctx, u, u.hex);
  emit(ctx, { t: "UNIT_DEFEATED", unitId: u.id, by: bySide, hex: u.hex });
  emit(ctx, { t: "VP", side: scorer, amount: d.vp, reason: `Defeated ${d.name}` });
  u.hex = null;
  u.hp = d.hp;
  u.statuses = { DISARM: false, FRACTURE: false, SLOW: false };
  payTl(s, u, DEFEAT_TL_PENALTY);
  // A unit defeated during its own activation ends that activation immediately.
  if (s.activation?.unitId === u.id) {
    finishActivation(ctx, false);
  }
}

// ═════════════════════════ Response windows ═════════════════════════

function openWindow(ctx: Ctx, window: ResponseWindow, order: Side[], triggerUnitIds: string[]): void {
  const [first, ...rest] = order;
  ctx.s.pending = { kind: "RESPONSE_WINDOW", window, awaiting: first!, queue: rest, triggerUnitIds };
}

function advanceWindow(ctx: Ctx): void {
  const p = ctx.s.pending;
  if (!p || p.kind !== "RESPONSE_WINDOW") return;
  const [next, ...rest] = p.queue;
  if (next) {
    ctx.s.pending = { ...p, awaiting: next, queue: rest };
  } else {
    ctx.s.pending = null;
  }
}

export interface ResponseOption {
  sourceUnitId: string;
  abilityId?: string;
  cardId?: string;
  name: string;
}

function roleMatches(s: GameState, role: string, src: UnitState, triggerIds: string[]): boolean {
  const atk = s.attack;
  switch (role) {
    case "SELF":
      return triggerIds.includes(src.id);
    case "SELF_ATTACKING":
      return !!atk && atk.attackerId === src.id;
    case "SELF_DEFENDING":
      return !!atk && atk.targetIds.includes(src.id);
    case "ALLY_DEFENDING":
      return !!atk && atk.targetIds.some((t) => t !== src.id && s.units[t]?.side === src.side);
    case "ALLY_ATTACKING": {
      const a = atk ? s.units[atk.attackerId] : undefined;
      return !!a && a.id !== src.id && a.side === src.side;
    }
    default:
      return false;
  }
}

function rangeOk(s: GameState, src: UnitState, within: number | undefined): boolean {
  if (within === undefined) return true;
  const atk = s.attack;
  if (!atk || !src.hex) return false;
  return atk.targetIds.some((t) => {
    const h = pieceHex(s, t);
    return !!h && distance(src.hex!, h) <= within && hasLos(s, src.side, src.hex!, h);
  });
}

/** All Response abilities/cards `side` may use in the current window. */
export function responseOptions(content: ContentPack, s: GameState, side: Side): ResponseOption[] {
  const p = s.pending;
  if (!p || p.kind !== "RESPONSE_WINDOW") return [];
  const out: ResponseOption[] = [];
  const used = s.attack?.usedResponses ?? [];
  const mine = deployedUnits(s).filter((u) => u.side === side);
  for (const u of mine) {
    for (const a of unitDef(content, u).abilities) {
      if (a.type !== "RESPONSE" || !a.trigger || a.trigger.window !== p.window) continue;
      if (used.includes(`${a.id}@${u.id}`)) continue;
      if ((a.energyCost ?? 0) > u.energy) continue;
      if (!roleMatches(s, a.trigger.role, u, p.triggerUnitIds)) continue;
      if (!rangeOk(s, u, a.trigger.defenderWithinRange)) continue;
      out.push({ sourceUnitId: u.id, abilityId: a.id, name: a.name });
    }
  }
  const act = s.activation;
  if (act && !act.tacticsPlayedBy.includes(side)) {
    for (const cid of s.players[side].hand) {
      const c = content.tactics[cid];
      if (!c || c.type !== "RESPONSE" || !c.trigger || c.trigger.window !== p.window) continue;
      if (used.includes(`${c.id}@*`)) continue;
      for (const u of mine) {
        const d = unitDef(content, u);
        if (c.signatureTitle && d.title !== c.signatureTitle) continue;
        if (c.targetTrait && !d.traits.includes(c.targetTrait)) continue;
        if (!roleMatches(s, c.trigger.role, u, p.triggerUnitIds)) continue;
        if (!rangeOk(s, u, c.trigger.defenderWithinRange)) continue;
        out.push({ sourceUnitId: u.id, cardId: c.id, name: c.name });
      }
    }
  }
  return out;
}

function handlePending(ctx: Ctx, side: Side, cmd: Command): void {
  const { s, content } = ctx;
  const p = s.pending!;
  if (p.kind === "FORCED_MOVE") {
    if (cmd.type !== "FORCED_MOVE") fail("Choose where to move the unit.");
    resolveForcedMove(ctx, p, (cmd as Extract<Command, { type: "FORCED_MOVE" }>).path);
    return;
  }
  if (cmd.type === "PASS") {
    emit(ctx, { t: "PASSED", side, window: p.window });
    advanceWindow(ctx);
    return;
  }
  if (cmd.type !== "RESPOND") fail("Respond or pass.");
  const c = cmd as Extract<Command, { type: "RESPOND" }>;
  const opt = responseOptions(content, s, side).find(
    (o) => o.sourceUnitId === c.sourceUnitId && o.abilityId === c.abilityId && o.cardId === c.cardId,
  );
  if (!opt) fail("That response is not available.");
  const src = s.units[opt!.sourceUnitId]!;
  let ops: Op[] = [];
  if (opt!.abilityId) {
    const a = unitDef(content, src).abilities.find((x) => x.id === opt!.abilityId)!;
    spendEnergy(src, a.energyCost ?? 0);
    ops = a.ops ?? [];
    s.attack?.usedResponses.push(`${a.id}@${src.id}`);
  } else if (opt!.cardId) {
    const card = takeCard(ctx, side, opt!.cardId, "RESPONSE");
    ops = card.ops ?? [];
    s.attack?.usedResponses.push(`${card.id}@*`);
  }
  emit(ctx, { t: "RESPONSE_USED", side, sourceUnitId: src.id, abilityId: opt!.abilityId, cardId: opt!.cardId, name: opt!.name });
  applyOps(ctx, ops, { unitId: src.id, side });
  // The same player may respond again with another source, then PASS.
}

// ═════════════════════════ Push / Pull ═════════════════════════

function resolveForcedMove(ctx: Ctx, p: Extract<GameState["pending"], { kind: "FORCED_MOVE" }>, path: Hex[]): void {
  const { s } = ctx;
  const u = s.units[p.targetId];
  s.pending = p.resumeWindow ?? null;
  if (!u || !u.hex) return;
  if (path.length > p.n) fail(`Move at most ${p.n} hexes.`);
  const start = u.hex;
  let cur = u.hex;
  let collided = false;
  for (let i = 0; i < path.length; i++) {
    const nxt = path[i]!;
    if (!adjacent(cur, nxt)) fail("Each step must be to an adjacent hex.");
    const dPrev = distance(p.sourceHex, cur);
    const dNext = distance(p.sourceHex, nxt);
    if (p.mode === "PUSH" ? dNext <= dPrev : dNext >= dPrev)
      fail(p.mode === "PUSH" ? "Each step must move further away." : "Each step must move closer.");
    const cell = hexAt(s, nxt);
    if (!cell) fail("Cannot move off the battlefield.");
    const blockerUnit = unitAt(s, nxt);
    const blockerGarrison = garrisonAt(s, nxt);
    const blocked =
      cell!.terrain === "IMPASSABLE" ||
      cell!.elevation > elevationAt(s, cur) ||
      !!blockerUnit ||
      !!blockerGarrison ||
      !!baseOwnerAt(s, nxt);
    if (blocked) {
      if (i !== path.length - 1) fail("A collision ends the forced move.");
      collided = true;
      emit(ctx, { t: "COLLISION", unitId: u.id, at: nxt });
      const victims = [u.id, ...(blockerUnit ? [blockerUnit.id] : []), ...(blockerGarrison ? [blockerGarrison.id] : [])];
      for (const v of victims) dealDamage(ctx, v, COLLISION_DAMAGE, other(u.side), false);
      break;
    }
    cur = nxt;
  }
  if (u.hex && !eq(cur, start)) {
    dropCarried(ctx, u, start);
    u.hex = cur;
    emit(ctx, { t: "FORCED_MOVED", unitId: u.id, mode: p.mode, from: start, to: cur, collided });
    collectAt(ctx, u);
  }
}

// ═════════════════════════ Effects DSL ═════════════════════════

interface OpSource {
  unitId: string;
  side: Side;
}

function resolveTargets(s: GameState, src: OpSource, t: OpTarget | undefined): string[] {
  const atk = s.attack;
  switch (t ?? "SELF") {
    case "SELF":
      return [src.unitId];
    case "TARGET":
      return atk ? atk.targetIds : [];
    case "ATTACKER":
      return atk ? [atk.attackerId] : [];
    case "DEFENDER_ALLY":
      return atk ? atk.targetIds.filter((id) => s.units[id]?.side === src.side) : [];
  }
}

function applyOps(
  ctx: Ctx,
  ops: Op[],
  src: OpSource,
  opts: { moveTo?: Hex | undefined; crit?: boolean; crits?: number } = {},
): void {
  const { s, content } = ctx;
  const act = s.activation;
  const atk = s.attack;
  const self = s.units[src.unitId]!;
  for (const op of ops) {
    switch (op.op) {
      case "GAIN_ENERGY":
        for (const id of resolveTargets(s, src, op.target)) if (s.units[id]) s.units[id]!.energy += op.n;
        break;
      case "MOVE":
        if (opts.moveTo && self.hex) moveUnit(ctx, self, opts.moveTo, op.n, "MOVE", !!op.ignoreEngagement);
        break;
      case "MOD_STRENGTH": {
        let mult = 1;
        if (op.perAllyWithin !== undefined) mult = alliesWithin(s, self, op.perAllyWithin).length;
        if (op.perRescue) mult = s.players[src.side].rescued;
        const n = op.n * mult;
        if (op.scope === "ATTACK" && atk) atk.strengthMod += n;
        else if (act) {
          if (op.weaponId) act.mods.weaponStrength[op.weaponId] = (act.mods.weaponStrength[op.weaponId] ?? 0) + n;
          else act.mods.strength += n;
        }
        break;
      }
      case "MOD_ACCURACY":
        if (op.scope === "ATTACK" && atk) atk.accuracyMod += op.n;
        else if (act) {
          if (op.weaponId) act.mods.weaponAccuracy[op.weaponId] = (act.mods.weaponAccuracy[op.weaponId] ?? 0) + op.n;
          else act.mods.accuracy += op.n;
        }
        break;
      case "MOD_DAMAGE":
        if (atk) atk.damageMod += op.n;
        break;
      case "REDUCE_DAMAGE":
        if (atk) for (const id of resolveTargets(s, src, "DEFENDER_ALLY")) atk.damageReduction[id] = (atk.damageReduction[id] ?? 0) + op.n;
        break;
      case "ADD_STATUS":
        for (const id of resolveTargets(s, src, op.target)) {
          const u = s.units[id];
          if (u && u.hex) {
            u.statuses[op.status] = true;
            emit(ctx, { t: "STATUS", unitId: id, status: op.status });
          }
        }
        break;
      case "PUSH":
      case "PULL": {
        const tid = resolveTargets(s, src, op.target).find((id) => s.units[id]?.hex);
        const t = tid ? s.units[tid] : undefined;
        if (!t || !t.hex || !self.hex) break;
        if (op.op === "PULL" && adjacent(t.hex, self.hex) && elevationAt(s, t.hex) === elevationAt(s, self.hex)) break;
        const resumeWindow = s.pending?.kind === "RESPONSE_WINDOW" ? s.pending : undefined;
        s.pending = {
          kind: "FORCED_MOVE",
          ...(resumeWindow ? { resumeWindow } : {}),
          awaiting: src.side,
          mode: op.op,
          sourceHex: self.hex,
          targetId: t.id,
          n: op.n,
          resume: atk ? "ATTACK" : "NONE",
        };
        break;
      }
      case "DEAL_DAMAGE":
        for (const id of resolveTargets(s, src, op.target)) {
          const h = pieceHex(s, id);
          if (!h) continue;
          if (op.withinRange !== undefined) {
            if (!self.hex || distance(self.hex, h) > op.withinRange) continue;
            if (!hasLos(s, src.side, self.hex, h)) continue;
          }
          dealDamage(ctx, id, op.n, src.side, false);
        }
        break;
      case "REPAIR":
        for (const id of resolveTargets(s, src, op.target)) {
          const u = s.units[id];
          if (u) u.hp = Math.min(unitDef(content, u).hp, u.hp + op.n);
        }
        break;
      case "DEACTIVATE_SHIELDS":
        for (const id of resolveTargets(s, src, op.target)) {
          const u = s.units[id];
          if (u) u.shields = u.shields.map(() => false);
        }
        break;
      case "ADD_UPGRADE":
        for (const id of resolveTargets(s, src, op.target)) {
          const u = s.units[id];
          if (!u) continue;
          if (op.kind === "SHIELD") u.shields.push(true);
          else if (op.kind === "SPEED") u.speed += 1;
          else u.strength += 1;
        }
        break;
      case "EXTRA_ACTION":
        if (act) act.extra[op.action] = (act.extra[op.action] ?? 0) + 1;
        break;
      case "WEAPON_TL_MOD":
        if (act) act.mods.weaponTl[op.weaponId] = { delta: op.delta, min: op.min };
        break;
      case "WEAPON_RANGE_MOD":
        if (act) act.mods.weaponRange[op.weaponId] = { delta: op.delta, ignoreLos: !!op.ignoreLos };
        break;
      case "DRAW":
        draw(ctx, src.side, op.n);
        break;
      case "CRIT_EXTRA_DICE":
        if (atk) atk.extraCritDice += op.n;
        break;
      case "DAMAGE_PER_CRIT":
        if (atk) atk.damagePerCrit = { n: op.n, max: op.max };
        break;
      case "IGNORE_ENGAGEMENT":
        if (act) act.mods.ignoreEngagement = true;
        break;
    }
  }
}
