import { describe, expect, it } from "vitest";
import { playToEnd } from "./playthrough.util";

describe("R-FUZZ random legal playthroughs", () => {
  const runs: [string, number][] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): [string, number] => ["three-beacons", n]),
    ...[11, 12, 13, 14].map((n): [string, number] => ["deep-space", n]),
    ...[21, 22, 23, 24].map((n): [string, number] => ["lumen-lake", n]),
  ];
  for (const [scenarioId, seed] of runs) {
    it(`${scenarioId} seed ${seed}: game reaches the end with a winner and invariants hold`, () => {
      const state = playToEnd(scenarioId, seed);
      expect(state.status).toBe("ENDED");
      expect(state.winner).not.toBeNull();
      expect(state.players.RED.vp + state.players.BLUE.vp).toBeGreaterThan(0);
      console.log(`${scenarioId} seed ${seed}: VP RED ${state.players.RED.vp} BLUE ${state.players.BLUE.vp}`);
    });
  }
});
