import { describe, expect, it } from "vitest";
import { PRESET_SQUADS } from "../../content/src/index";
import { accuracyFor, applyCommand, createGame, isHit } from "../src/engine";
import { distance, key, line, rotate } from "../src/hex";
import { hasLos } from "../src/los";
import { reachable } from "../src/movement";
import { validateSquad } from "../src/squad";
import type { AttackContext, GameState } from "../src/types";
import { activate, content, place, sandbox, seedFor } from "./util";

const ok = (r: ReturnType<typeof applyCommand>): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe("R-HEX hex math", () => {
  it("distance, rotation and lines", () => {
    expect(distance({ q: 0, r: 0 }, { q: 3, r: -1 })).toBe(3);
    expect(rotate({ q: 1, r: 0 }, 6)).toEqual({ q: 1, r: 0 });
    expect(line({ q: 0, r: 0 }, { q: 3, r: 0 }).length).toBe(4);
  });
});

describe("R-SETUP game setup", () => {
  it("draws 3 Tactics cards each, units start in Reserve, lowest Timeline acts first", () => {
    const { state } = createGame(content, "three-beacons", { RED: PRESET_SQUADS.accord, BLUE: PRESET_SQUADS.dominion }, 42);
    expect(state.players.RED.hand).toHaveLength(3);
    expect(state.players.BLUE.deck).toHaveLength(6);
    // Both sides have a TL-1 unit ⇒ roll-off; the activating unit is a TL-1 unit, deployed on its Base.
    const act = state.activation!;
    const u = state.units[act.unitId]!;
    expect(u.tick).toBe(1);
    expect(u.hex).toEqual(state.bases[u.side]);
  });

  it("rejects ending an activation without a Primary Action, or on a Base", () => {
    const { state } = createGame(content, "three-beacons", { RED: PRESET_SQUADS.accord, BLUE: PRESET_SQUADS.dominion }, 42);
    const side = state.activation!.side;
    const r1 = applyCommand(content, state, side, { type: "END_ACTIVATION" });
    expect(r1.ok).toBe(false);
    const s2 = ok(applyCommand(content, state, side, { type: "ENERGIZE" }));
    const r2 = applyCommand(content, s2, side, { type: "END_ACTIVATION" });
    expect(r2.ok).toBe(false); // still on the Base
  });
});

describe("R-SQUAD squad & deck building", () => {
  const sc = content.scenarios["three-beacons"]!;
  it("accepts the presets", () => {
    expect(validateSquad(content, sc, PRESET_SQUADS.accord)).toEqual([]);
  });
  it("rejects duplicate non-Mass-Produced units but allows Mass Produced", () => {
    expect(validateSquad(content, sc, { ...PRESET_SQUADS.accord, unitIds: ["ma-lancer", "ma-lancer", "ma-strider"] }).length).toBeGreaterThan(0);
    const mp = validateSquad(content, sc, { unitIds: ["ma-strider", "ma-strider", "ma-lancer"], deck: PRESET_SQUADS.accord.deck.filter((c) => c !== "t-holdtheline").concat("t-supply") });
    expect(mp).toEqual([]);
  });
  it("requires exactly 9 unique cards and matching signature titles", () => {
    expect(validateSquad(content, sc, { ...PRESET_SQUADS.accord, deck: PRESET_SQUADS.accord.deck.slice(0, 8) }).length).toBeGreaterThan(0);
    const wrongSig = PRESET_SQUADS.accord.deck.slice(0, 8).concat("t-bloodfrenzy");
    expect(validateSquad(content, sc, { ...PRESET_SQUADS.accord, deck: wrongSig }).join()).toMatch(/Crimson Fang/);
  });
});

describe("R-TL timeline", () => {
  it("TL costs wrap past space 10 into the next Phase (8 + 4 → phase 2, space 2)", () => {
    const s = sandbox();
    place(s, "BLUE-3", { q: 0, r: 0 }, 8); // mauler
    place(s, "RED-3", { q: 0, r: 4 }, 9);
    activate(s, "BLUE-3");
    const s2 = ok(applyCommand(content, s, "BLUE", { type: "ATTACK", weaponId: "ad-mauler-mortar", targetIds: ["RED-3"] }));
    expect(s2.units["BLUE-3"]!.tick).toBe(12);
  });

  it("alternates when both players have units on the same space; most recent actor goes last", () => {
    const s = sandbox();
    place(s, "RED-1", { q: 0, r: 2 }, 3);
    place(s, "RED-2", { q: 1, r: 2 }, 3);
    place(s, "BLUE-1", { q: 0, r: -2 }, 3);
    for (const id of ["RED-3", "BLUE-2", "BLUE-3"]) s.units[id]!.tick = 9;
    s.currentTick = 3;
    s.lastActedSide = "BLUE";
    activate(s, "RED-1");
    let st = ok(applyCommand(content, s, "RED", { type: "ENERGIZE" }));
    st = ok(applyCommand(content, st, "RED", { type: "END_ACTIVATION" }));
    expect(st.activation!.unitId).toBe("BLUE-1");
  });
});

describe("R-MOVE movement", () => {
  it("climbing costs +1 per level; ground → height 2 directly costs 3", () => {
    const s = sandbox({ "1,0": { elevation: 1 }, "0,1": { elevation: 2 }, "2,0": { elevation: 2 } });
    place(s, "RED-2", { q: 0, r: 0 });
    const u = s.units["RED-2"]!;
    const reach = reachable(content, s, u, { distance: 3 });
    expect(reach.get(key({ q: 1, r: 0 }))!.cost).toBe(2);
    expect(reach.get(key({ q: 0, r: 1 }))!.cost).toBe(3);
    expect(reach.get(key({ q: 2, r: 0 }))).toBeUndefined(); // 2 + 2 = 4 > 3
  });

  it("Engagement gives -1 movement and Water at the start gives -1", () => {
    const s = sandbox({ "0,0": { terrain: "WATER" } });
    place(s, "RED-2", { q: 0, r: 0 });
    place(s, "BLUE-1", { q: 1, r: 0 });
    const reach = reachable(content, s, s.units["RED-2"]!, { distance: 3 });
    expect(Math.max(...[...reach.values()].map((r) => r.cost))).toBe(1);
  });

  it("enemies block movement; jumping from elevation passes over lower enemies", () => {
    const s = sandbox({ "0,0": { elevation: 1 }, "2,0": { elevation: 1 } });
    place(s, "BLUE-1", { q: 1, r: 0 });
    place(s, "RED-2", { q: 0, r: 0 });
    const jump = reachable(content, s, s.units["RED-2"]!, { distance: 2, ignoreEngagement: true });
    expect(jump.get(key({ q: 2, r: 0 }))?.cost).toBe(2);
    const s2 = sandbox();
    place(s2, "BLUE-1", { q: 1, r: 0 });
    place(s2, "BLUE-2", { q: 1, r: -1 });
    place(s2, "BLUE-3", { q: 0, r: 1 });
    place(s2, "RED-2", { q: 0, r: 0 });
    const walk = reachable(content, s2, s2.units["RED-2"]!, { distance: 2, ignoreEngagement: true });
    expect(walk.get(key({ q: 2, r: 0 }))).toBeUndefined();
  });

  it("Impassable terrain cannot be entered; can't end on start hex or an occupied hex", () => {
    const s = sandbox({ "1,0": { terrain: "IMPASSABLE", elevation: 3 } });
    place(s, "RED-2", { q: 0, r: 0 });
    place(s, "RED-1", { q: 0, r: 1 });
    const reach = reachable(content, s, s.units["RED-2"]!, { distance: 3 });
    expect(reach.has("1,0")).toBe(false);
    expect(reach.has("0,0")).toBe(false);
    expect(reach.has("0,1")).toBe(false);
    expect(reach.has("0,2")).toBe(true); // passing through an ally is fine
  });

  it("Slow: the next Advance moves 0 hexes and removes Slow", () => {
    const s = sandbox();
    place(s, "RED-2", { q: 0, r: 0 });
    s.units["RED-2"]!.statuses.SLOW = true;
    activate(s, "RED-2");
    const s2 = ok(applyCommand(content, s, "RED", { type: "ADVANCE", to: { q: 1, r: 0 } }));
    expect(s2.units["RED-2"]!.hex).toEqual({ q: 0, r: 0 });
    expect(s2.units["RED-2"]!.statuses.SLOW).toBe(false);
  });
});

describe("R-LOS line of sight", () => {
  it("terrain higher than both units blocks", () => {
    const s = sandbox({ "1,0": { elevation: 2 } });
    expect(hasLos(s, "RED", { q: 0, r: 0 }, { q: 2, r: 0 })).toBe(false);
  });
  it("enemies at the same elevation block; allies never block", () => {
    const s = sandbox();
    place(s, "BLUE-2", { q: 1, r: 0 });
    expect(hasLos(s, "RED", { q: 0, r: 0 }, { q: 2, r: 0 })).toBe(false);
    expect(hasLos(s, "BLUE", { q: 0, r: 0 }, { q: 2, r: 0 })).toBe(true);
  });
  it("an elevated shooter sees over lower enemies; terrain equal to the higher end blocks", () => {
    const s = sandbox({ "0,0": { elevation: 1 } });
    place(s, "BLUE-2", { q: 1, r: 0 });
    expect(hasLos(s, "RED", { q: 0, r: 0 }, { q: 2, r: 0 })).toBe(true);
    const s2 = sandbox({ "0,0": { elevation: 1 }, "1,0": { elevation: 1 } });
    expect(hasLos(s2, "RED", { q: 0, r: 0 }, { q: 2, r: 0 })).toBe(false);
  });
  it("adjacent targets never need LoS", () => {
    const s = sandbox({ "1,0": { elevation: 3 } });
    expect(hasLos(s, "RED", { q: 0, r: 0 }, { q: 1, r: 0 })).toBe(true);
  });
});

describe("R-ACC accuracy, hits and crits", () => {
  const atk = (s: GameState, attackerId: string): AttackContext => ({
    attackerId,
    weapon: content.units[s.units[attackerId]!.defId]!.weapons[0]!,
    targetIds: [],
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
  });
  it("elevation ±1, water on both sides -2, Static Field -2 non-cumulative and only at range", () => {
    const s = sandbox({ "0,0": { elevation: 1 }, "3,0": { terrain: "WATER" } });
    place(s, "RED-1", { q: 0, r: 0 });
    place(s, "BLUE-2", { q: 3, r: 0 });
    expect(accuracyFor(content, s, atk(s, "RED-1"), "BLUE-2")).toBe(0); // +1 higher, -1 water
    const s2 = sandbox({ "0,0": { terrain: "STATIC_FIELD" }, "2,0": { terrain: "STATIC_FIELD" }, "1,1": {} });
    place(s2, "RED-1", { q: 0, r: 0 });
    place(s2, "BLUE-2", { q: 2, r: 0 });
    expect(accuracyFor(content, s2, atk(s2, "RED-1"), "BLUE-2")).toBe(-2);
    place(s2, "BLUE-2", { q: 1, r: 0 });
    expect(accuracyFor(content, s2, atk(s2, "RED-1"), "BLUE-2")).toBe(0);
  });
  it("1 always misses, 9/10 always hit as crits, accuracy never creates crits", () => {
    expect(isHit({ value: 1, crit: false }, 5)).toBe(false);
    expect(isHit({ value: 9, crit: true }, -5)).toBe(true);
    expect(isHit({ value: 3, crit: false }, 1)).toBe(true);
    expect(isHit({ value: 3, crit: false }, 0)).toBe(false);
  });
});

describe("R-ATK attack pipeline", () => {
  it("rolls Strength dice, applies hits, shields, and defeat (VP, Reserve, +2 TL)", () => {
    const s = sandbox();
    place(s, "RED-2", { q: 0, r: 0 }, 3); // lancer, Arc Blade S6
    place(s, "BLUE-2", { q: 1, r: 0 }, 6); // husk 9hp
    s.units["BLUE-2"]!.hp = 3;
    s.units["BLUE-2"]!.shields = [true];
    s.units["BLUE-2"]!.speed = 1;
    activate(s, "RED-2");
    s.rng = seedFor([5, 5, 5, 5, 2, 2]); // 4 hits, no crits
    const s2 = ok(applyCommand(content, s, "RED", { type: "ATTACK", weaponId: "ma-lancer-blade", targetIds: ["BLUE-2"] }));
    const husk = s2.units["BLUE-2"]!;
    // Arc Blade deactivates shields After Attack Roll ⇒ 4 damage ≥ 3 hp ⇒ defeated.
    expect(husk.hex).toBeNull();
    expect(husk.hp).toBe(9);
    expect(husk.tick).toBe(8);
    expect(husk.speed).toBe(1); // upgrades are kept
    expect(s2.players.RED.vp).toBe(4);
    expect(s2.units["RED-2"]!.tick).toBe(6);
  });

  it("an Engaged unit must target an enemy it is Engaged with", () => {
    const s = sandbox();
    place(s, "RED-1", { q: 0, r: 0 });
    place(s, "BLUE-1", { q: 1, r: 0 });
    place(s, "BLUE-2", { q: -2, r: 0 });
    activate(s, "RED-1");
    const r = applyCommand(content, s, "RED", { type: "ATTACK", weaponId: "ma-strider-rifle", targetIds: ["BLUE-2"] });
    expect(r.ok).toBe(false);
  });

  it("Fracture adds 3 damage when an attack deals 3+ combat damage", () => {
    const s = sandbox();
    place(s, "RED-2", { q: 0, r: 0 });
    place(s, "BLUE-3", { q: 1, r: 0 }); // mauler 15hp
    s.units["BLUE-3"]!.statuses.FRACTURE = true;
    activate(s, "RED-2");
    s.rng = seedFor([5, 5, 5, 2, 2, 2]);
    const s2 = ok(applyCommand(content, s, "RED", { type: "ATTACK", weaponId: "ma-lancer-blade", targetIds: ["BLUE-3"] }));
    expect(s2.units["BLUE-3"]!.hp).toBe(15 - 6);
    expect(s2.units["BLUE-3"]!.statuses.FRACTURE).toBe(false);
  });

  it("Shields prevent 1 damage each and reactivate at the unit's next activation", () => {
    const s = sandbox();
    place(s, "RED-1", { q: 0, r: 0 });
    place(s, "BLUE-3", { q: 2, r: 0 });
    s.units["BLUE-3"]!.shields = [true, true];
    activate(s, "RED-1");
    s.rng = seedFor([6, 6, 6]); // 3 hits
    const s2 = ok(applyCommand(content, s, "RED", { type: "ATTACK", weaponId: "ma-strider-rifle", targetIds: ["BLUE-3"] }));
    expect(s2.units["BLUE-3"]!.hp).toBe(14);
    expect(s2.units["BLUE-3"]!.shields).toEqual([false, false]);
  });

  it("critical effect fires once; Push collision deals 2 to both pieces", () => {
    const s = sandbox();
    place(s, "RED-3", { q: 0, r: 0 }); // bastion, Shield Bash crit Push 2
    place(s, "BLUE-2", { q: 1, r: 0 });
    place(s, "BLUE-1", { q: 2, r: 0 });
    activate(s, "RED-3");
    s.rng = seedFor([10, 2, 2]);
    let st = ok(applyCommand(content, s, "RED", { type: "ATTACK", weaponId: "ma-bastion-bash", targetIds: ["BLUE-2"] }));
    expect(st.pending?.kind).toBe("FORCED_MOVE");
    st = ok(applyCommand(content, st, "RED", { type: "FORCED_MOVE", path: [{ q: 2, r: 0 }] }));
    // Husk: 2 collision + 1 combat hit = 3; Ravager: 2 collision.
    expect(st.units["BLUE-2"]!.hp).toBe(9 - 3);
    expect(st.units["BLUE-1"]!.hp).toBe(13 - 2);
  });

  it("Pull cannot move an enemy already adjacent at the same elevation", () => {
    const s = sandbox();
    place(s, "BLUE-3", { q: 0, r: 0 });
    place(s, "RED-2", { q: 1, r: 0 });
    activate(s, "BLUE-3");
    s.rng = seedFor([6, 2, 2]);
    const st = ok(applyCommand(content, s, "BLUE", { type: "ATTACK", weaponId: "ad-mauler-hook", targetIds: ["RED-2"] }));
    expect(st.pending).toBeNull();
    expect(st.units["RED-2"]!.hex).toEqual({ q: 1, r: 0 });
  });
});

describe("R-OBJ objectives & garrisons", () => {
  it("a unit ending its activation adjacent with a majority captures a neutral Objective", () => {
    const s = sandbox();
    s.objectives = { o1: { id: "o1", hex: { q: 0, r: 0 }, controller: null, pickup: false } };
    place(s, "RED-1", { q: 0, r: 1 });
    activate(s, "RED-1");
    let st = ok(applyCommand(content, s, "RED", { type: "ENERGIZE" }));
    st = ok(applyCommand(content, st, "RED", { type: "END_ACTIVATION" }));
    expect(st.objectives.o1!.controller).toBe("RED");
  });
  it("Rescue: 2 TL, +2 VP, adjacent allied Garrison", () => {
    const s = sandbox();
    s.garrisons = { G1: { id: "G1", side: "RED", hex: { q: 0, r: 1 } } };
    place(s, "RED-2", { q: 0, r: 0 });
    activate(s, "RED-2");
    const st = ok(applyCommand(content, s, "RED", { type: "RESCUE", garrisonId: "G1" }));
    expect(st.players.RED.vp).toBe(2);
    expect(st.garrisons.G1).toBeUndefined();
  });
});
