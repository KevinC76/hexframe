import { describe, expect, it } from "vitest";
import { presetSquad } from "../../content/src/index";
import { applyCommand, createGame } from "../src/engine";
import { distance, key, neighbors } from "../src/hex";
import { OBJECTIVE_LAYOUTS, OBJECTIVE_MODES, resolveScenario, SQUAD_SIZES, VP, type MatchOptions } from "../src/setup";
import { validateSquad } from "../src/squad";
import type { GameState, PlacementDef, ScenarioDef } from "../src/types";
import { activate, content, place, sandbox } from "./util";

const ok = (r: ReturnType<typeof applyCommand>): GameState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

const SCENARIOS = Object.values(content.scenarios);
const objectivesOf = (sc: ReturnType<typeof resolveScenario>) => sc.placements.filter((p) => p.kind === "OBJECTIVE");

describe("R-MATCH squad size", () => {
  for (const size of SQUAD_SIZES) {
    it(`${size}v${size}: presets are legal and every unit is created`, () => {
      const options: MatchOptions = { squadSize: size, mode: "CONTROL", layout: "FIXED" };
      const RED = presetSquad("accord", size);
      const BLUE = presetSquad("dominion", size);
      const sc = resolveScenario(content.scenarios["three-beacons"]!, options, 1);
      expect(validateSquad(content, sc, RED)).toEqual([]);
      expect(validateSquad(content, sc, BLUE)).toEqual([]);
      const { state } = createGame(content, "three-beacons", { RED, BLUE }, 1, options);
      expect(Object.values(state.units).filter((u) => u.side === "RED")).toHaveLength(size);
      expect(Object.values(state.units).filter((u) => u.side === "BLUE")).toHaveLength(size);
      expect(state.match).toEqual(options);
    });
  }
  it("a squad of the wrong size is rejected", () => {
    const sc = resolveScenario(content.scenarios["three-beacons"]!, { squadSize: 4, mode: "CONTROL", layout: "FIXED" }, 1);
    expect(validateSquad(content, sc, presetSquad("accord", 3)).join(" ")).toMatch(/exactly 4 units/);
  });
});

describe("R-LAYOUT objective layouts", () => {
  for (const base of SCENARIOS)
    for (const size of SQUAD_SIZES)
      for (const layout of OBJECTIVE_LAYOUTS)
        it(`${base.id} ${size}v${size} ${layout}: objectives are fair and reachable`, () => {
          for (const seed of [1, 2, 3, 99, 12345]) {
            const sc = resolveScenario(base, { squadSize: size, mode: "CONTROL", layout }, seed);
            const objs = objectivesOf(sc);
            expect(objs).toHaveLength(size === 5 ? 5 : 3);
            const at = new Set(objs.map((o) => key(o)));
            const passable = new Set(sc.map.hexes.filter((h) => h.terrain !== "IMPASSABLE").map((h) => key(h)));
            const others = sc.placements.filter((p) => p.kind !== "OBJECTIVE");
            for (const o of objs) {
              expect(at.has(key({ q: -o.q, r: -o.r }))).toBe(true); // point-symmetric
              expect(passable.has(key(o))).toBe(true);
              expect(others.some((p) => p.q === o.q && p.r === o.r)).toBe(false);
              if (layout === "RANDOM")
                for (const b of others.filter((p) => p.kind === "BASE")) expect(distance(b, o)).toBeGreaterThanOrEqual(3);
            }
          }
        });

  it("RANDOM is deterministic per seed and varies between seeds", () => {
    const base = content.scenarios["lumen-lake"]!;
    const opts: MatchOptions = { squadSize: 3, mode: "CONTROL", layout: "RANDOM" };
    const sig = (seed: number) => JSON.stringify(objectivesOf(resolveScenario(base, opts, seed)));
    expect(sig(42)).toBe(sig(42));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(sig)).size).toBeGreaterThan(1);
  });

  it("FIXED keeps the map's own objective hexes", () => {
    const base = content.scenarios["three-beacons"]!;
    const sc = resolveScenario(base, { squadSize: 3, mode: "CONTROL", layout: "FIXED" }, 5);
    const want = base.placements.filter((p) => p.kind === "OBJECTIVE").map((p) => key(p)).sort();
    expect(objectivesOf(sc).map((p) => key(p)).sort()).toEqual(want);
  });
});

describe("R-MODE objective modes", () => {
  it("PRIORITY: the centre-most beacon is the Prime beacon", () => {
    for (const base of SCENARIOS) {
      const objs = objectivesOf(resolveScenario(base, { squadSize: 3, mode: "PRIORITY", layout: "FIXED" }, 1));
      const prime = objs.filter((o) => o.kind === "OBJECTIVE" && o.vp === VP.prime);
      expect(prime).toHaveLength(1);
      const d = (o: { q: number; r: number }) => distance(o, { q: 0, r: 0 });
      for (const o of objs) expect(d(o)).toBeGreaterThanOrEqual(d(prime[0]!));
      expect(objs.filter((o) => o.kind === "OBJECTIVE" && o.vp === VP.secondary)).toHaveLength(2);
    }
  });

  it("SALVAGE: objectives are carryable cores and the goal is delivery", () => {
    const sc = resolveScenario(content.scenarios["deep-space"]!, { squadSize: 3, mode: "SALVAGE", layout: "RANDOM" }, 9);
    expect(objectivesOf(sc).every((o) => o.kind === "OBJECTIVE" && o.pickup)).toBe(true);
    expect(sc.goals).toEqual([{ kind: "DELIVER", vpPerDelivery: VP.delivery }]);
  });

  it("SALVAGE: ending an activation next to your own Base delivers the core for VP", () => {
    const s = sandbox();
    s.goals = [{ kind: "DELIVER", vpPerDelivery: VP.delivery }];
    s.objectives = { "core-1": { id: "core-1", hex: null, controller: null, pickup: true } };
    place(s, "RED-1", { q: 0, r: 4 }); // RED base is (0,5)
    s.units["RED-1"]!.carrying = "core-1";
    activate(s, "RED-1");
    let st = ok(applyCommand(content, s, "RED", { type: "ENERGIZE" }));
    st = ok(applyCommand(content, st, "RED", { type: "END_ACTIVATION" }));
    expect(st.players.RED.vp).toBe(VP.delivery);
    expect(st.objectives["core-1"]).toBeUndefined();
    expect(st.units["RED-1"]!.carrying).toBeNull();
  });

  it("SALVAGE: a carrier far from its Base keeps the core, and cores are never captured", () => {
    const s = sandbox();
    s.goals = [{ kind: "DELIVER", vpPerDelivery: VP.delivery }];
    s.objectives = {
      "core-1": { id: "core-1", hex: null, controller: null, pickup: true },
      "core-2": { id: "core-2", hex: { q: 0, r: 0 }, controller: null, pickup: true },
    };
    place(s, "RED-1", { q: 0, r: 1 });
    s.units["RED-1"]!.carrying = "core-1";
    activate(s, "RED-1");
    let st = ok(applyCommand(content, s, "RED", { type: "ENERGIZE" }));
    st = ok(applyCommand(content, st, "RED", { type: "END_ACTIVATION" }));
    expect(st.players.RED.vp).toBe(0);
    expect(st.units["RED-1"]!.carrying).toBe("core-1");
    expect(st.objectives["core-2"]!.controller).toBeNull();
  });
});

describe("R-FUZZ match options", () => {
  const combos: [string, MatchOptions, number][] = [];
  let seed = 100;
  for (const base of SCENARIOS)
    for (const mode of OBJECTIVE_MODES)
      combos.push([base.id, { squadSize: SQUAD_SIZES[seed % 3]!, mode, layout: seed % 2 ? "RANDOM" : "FIXED" }, seed++]);
  combos.push(["lumen-lake", { squadSize: 5, mode: "SALVAGE", layout: "RANDOM", terrain: "RANDOM" }, 777]);
  for (const base of SCENARIOS)
    for (const sd of [31, 32, 33]) combos.push([base.id, { squadSize: 3, mode: "CONTROL", layout: "RANDOM", terrain: "RANDOM" }, sd]);
  combos.push(["deep-space", { squadSize: 5, mode: "PRIORITY", layout: "RANDOM" }, 778]);
  for (const [id, opts, sd] of combos)
    it(`${id} ${opts.squadSize}v${opts.squadSize} ${opts.mode} ${opts.layout}: a full game finishes`, async () => {
      const { playToEnd } = await import("./playthrough.util");
      const state = playToEnd(id, sd, opts);
      expect(state.status).toBe("ENDED");
      expect(state.winner).not.toBeNull();
    });
});

describe("R-VARIANT random map variants", () => {
  const cellAt = (sc: ScenarioDef, h: { q: number; r: number }) => sc.map.hexes.find((c) => c.q === h.q && c.r === h.r)!;
  const count = (ps: PlacementDef[]) => {
    const m: Record<string, number> = {};
    for (const p of ps) {
      const k = p.kind === "UPGRADE" ? p.upgrade : p.kind === "GARRISON" ? `G-${p.side}` : p.kind;
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  };
  for (const base of SCENARIOS)
    for (const layout of OBJECTIVE_LAYOUTS)
      it(`${base.id} (${layout} objectives): variants are fair, connected and complete`, () => {
        for (const seed of [1, 7, 42, 2024, 99991]) {
          const sc = resolveScenario(base, { squadSize: seed % 2 ? 5 : 3, mode: "CONTROL", layout, terrain: "RANDOM" }, seed);
          // Point-symmetric terrain.
          for (const c of sc.map.hexes) {
            const m = cellAt(sc, { q: -c.q, r: -c.r });
            expect([m.terrain, m.elevation]).toEqual([c.terrain, c.elevation]);
          }
          // Bases and their neighbours stay clear.
          const bases = sc.placements.filter((p) => p.kind === "BASE");
          for (const c of sc.map.hexes)
            if (bases.some((b) => distance(b, c) <= 1)) expect(c.terrain === "IMPASSABLE" || c.terrain === "WATER").toBe(false);
          // Every passable hex is reachable from the RED base.
          const passable = new Set(sc.map.hexes.filter((h) => h.terrain !== "IMPASSABLE").map((h) => key(h)));
          const seen = new Set([key(bases[0]!)]);
          const q: { q: number; r: number }[] = [bases[0]!];
          while (q.length) {
            const h = q.shift()!;
            for (const n of neighbors(h)) if (passable.has(key(n)) && !seen.has(key(n))) (seen.add(key(n)), q.push({ ...n }));
          }
          expect(seen.size).toBe(passable.size);
          // Same pieces as the map, each on its own passable hex.
          const nonObj = (ps: PlacementDef[]) => ps.filter((p) => p.kind !== "OBJECTIVE");
          expect(count(nonObj(sc.placements))).toEqual(count(nonObj(base.placements)));
          const spots = sc.placements.map((p) => key(p));
          expect(new Set(spots).size).toBe(spots.length);
          for (const p of sc.placements) expect(passable.has(key(p))).toBe(true);
        }
      });

  it("variants are deterministic per seed and differ between seeds", () => {
    const base = content.scenarios["three-beacons"]!;
    const sig = (seed: number) =>
      JSON.stringify(resolveScenario(base, { squadSize: 3, mode: "CONTROL", layout: "RANDOM", terrain: "RANDOM" }, seed).map.hexes);
    expect(sig(5)).toBe(sig(5));
    expect(new Set([1, 2, 3, 4, 5, 6].map(sig)).size).toBe(6);
    expect(sig(5)).not.toBe(JSON.stringify(base.map.hexes));
    // Distinct boards get distinct ids (the engine caches map lookups by id).
    const id = (seed: number) => resolveScenario(base, { squadSize: 3, mode: "CONTROL", layout: "RANDOM", terrain: "RANDOM" }, seed).map.id;
    expect(new Set([1, 2, 3, 4, 5, 6].map(id)).size).toBe(6);
    expect(id(1)).not.toBe(base.map.id);
  });

  it("a variant with map-default objectives keeps those hexes clear", () => {
    const base = content.scenarios["lumen-lake"]!;
    for (const seed of [3, 4, 5]) {
      const sc = resolveScenario(base, { squadSize: 3, mode: "CONTROL", layout: "FIXED", terrain: "RANDOM" }, seed);
      for (const o of objectivesOf(sc)) expect(cellAt(sc, o).terrain).toBe("NONE");
    }
  });
});

describe("R-SURRENDER conceding", () => {
  const fresh = () => createGame(content, "three-beacons", { RED: presetSquad("accord", 3), BLUE: presetSquad("dominion", 3) }, 11).state;
  for (const side of ["RED", "BLUE"] as const)
    it(`${side} may surrender at any time, even off-turn; the opponent wins`, () => {
      const s = fresh();
      s.players[side].vp = 50; // VP lead does not matter
      const res = applyCommand(content, s, side, { type: "SURRENDER" });
      const st = ok(res);
      expect(st.status).toBe("ENDED");
      expect(st.winner).toBe(side === "RED" ? "BLUE" : "RED");
      expect(st.surrendered).toBe(side);
      expect(st.activation).toBeNull();
      if (res.ok) expect(res.events.map((e) => e.t)).toEqual(["SURRENDERED", "GAME_ENDED"]);
    });
  it("no commands are accepted after a surrender", () => {
    const st = ok(applyCommand(content, fresh(), "RED", { type: "SURRENDER" }));
    expect(applyCommand(content, st, "BLUE", { type: "SURRENDER" }).ok).toBe(false);
    expect(applyCommand(content, st, "BLUE", { type: "END_ACTIVATION" }).ok).toBe(false);
  });
});
