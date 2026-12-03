import { describe, expect, it } from "vitest";
import { MAP_THEMES } from "../../content/src/index";
import { key, neighbors } from "../src/hex";
import { content } from "./util";

describe("R-SCEN every scenario map is fair and well-formed", () => {
  for (const sc of Object.values(content.scenarios)) {
    describe(sc.id, () => {
      const cells = new Map(sc.map.hexes.map((h) => [key(h), h]));

      it("has a presentation theme", () => {
        expect(MAP_THEMES[sc.id]).toBeDefined();
      });

      it("is point-symmetric in terrain and elevation", () => {
        for (const h of sc.map.hexes) {
          const m = cells.get(key({ q: -h.q, r: -h.r }));
          expect(m, `mirror of ${key(h)}`).toBeDefined();
          expect([m!.terrain, m!.elevation]).toEqual([h.terrain, h.elevation]);
        }
      });

      it("places every piece on its own passable, in-bounds hex", () => {
        const used = new Set<string>();
        for (const p of sc.placements) {
          const k = key(p);
          const cell = cells.get(k);
          expect(cell, `${p.kind} at ${k} is on the map`).toBeDefined();
          expect(cell!.terrain, `${p.kind} at ${k}`).not.toBe("IMPASSABLE");
          expect(used.has(k), `two placements on ${k}`).toBe(false);
          used.add(k);
        }
      });

      it("mirrors placements with swapped sides", () => {
        for (const p of sc.placements) {
          const twin = sc.placements.find((o) => o.kind === p.kind && o.q === -p.q && o.r === -p.r);
          expect(twin, `${p.kind} at ${key(p)} has a mirror`).toBeDefined();
          if ("side" in p && p.side && !(p.q === 0 && p.r === 0)) expect((twin as { side: string }).side).not.toBe(p.side);
        }
      });

      it("connects the two Bases and every objective by passable ground", () => {
        const base = sc.placements.find((p) => p.kind === "BASE")!;
        const seen = new Set([key(base)]);
        const queue = [{ q: base.q, r: base.r }];
        while (queue.length) {
          const h = queue.shift()!;
          for (const n of neighbors(h)) {
            const c = cells.get(key(n));
            if (!c || c.terrain === "IMPASSABLE" || seen.has(key(n))) continue;
            seen.add(key(n));
            queue.push(n);
          }
        }
        for (const p of sc.placements) expect(seen.has(key(p)), `${p.kind} at ${key(p)} reachable`).toBe(true);
      });
    });
  }
});
