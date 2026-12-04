# Rules traceability matrix

Each rule in `design-docs/RULES.md` maps to its engine code and at least one test. Status: ✅ implemented and tested · 🟡 implemented, needs a dedicated test · ⏳ not yet implemented.

| ID | Rule | Engine | Test (`packages/engine/test`) | Status |
|---|---|---|---|---|
| R-SETUP-1 | Draw 3; units start in Reserve; lowest TL first; roll-off on ties | `engine.ts#createGame` | rules `R-SETUP` | ✅ |
| R-SETUP-2 | Setup abilities resolve at game start | `createGame` (SETUP ops) | — | 🟡 |
| R-SQUAD | Squad size, Mass Produced duplicates, 9 unique cards, signature/trait requirements | `squad.ts` | rules `R-SQUAD` | ✅ |
| R-TL-1 | TL cost paid on declaration; wraps into next Phase | `payTl`, `declareAttack` | rules `R-TL` wrap | ✅ |
| R-TL-2 | Stack order; arrivals to bottom; alternate, last actor goes last | `nextActivatingUnit`, `payTl` | rules `R-TL` alternation | ✅ |
| R-TL-3 | Phase end: score goals, draw 3; game end; tie → last actor | `endPhase` | playthrough `R-FUZZ` | 🟡 |
| R-DEPLOY | Deploy on Base, must move off; blocked ⇒ Energize in Reserve | `deploy`, END guard | rules `R-SETUP` | 🟡 |
| R-ACT | One Primary Action; free Advance; Commands once; 1 card; 0-TL = additional | `consumeAction` + handlers | playthrough `R-FUZZ` | 🟡 |
| R-MOVE-1 | Climb +1/level, descend free | `movement.ts` | rules `R-MOVE` climb | ✅ |
| R-MOVE-2 | Engagement −1; Water/Debris −1; Hover | `moveBudget` | rules `R-MOVE` penalties | ✅ |
| R-MOVE-3 | Enemies block, allies pass; can't end occupied/start/impassable | `reachable` | rules `R-MOVE` | ✅ |
| R-MOVE-4 | Jump from elevation over lower enemies | `reachable` | rules `R-MOVE` jump | ✅ |
| R-MOVE-5 | Slow | `ADVANCE` handler | rules `R-MOVE` slow | ✅ |
| R-LOS | Terrain/enemy blocking (same + different elevation), allies never block, adjacent always clear, edge rule | `los.ts` | rules `R-LOS` | ✅ |
| R-ACC | Elevation ±1, Water/Debris, Static Field non-cumulative; 1 miss; 9–10 crit | `accuracyFor`, `isHit` | rules `R-ACC` | ✅ |
| R-ATK-1 | Attack sequence + response windows (attacker first) | `continueAttack`, `openWindow` | rules `R-ATK`, `R-FUZZ` | ✅ |
| R-ATK-2 | Engaged must target an engaged enemy | `declareAttack` | rules `R-ATK` | ✅ |
| R-ATK-3 | Shields prevent then deactivate; reactivate next activation | `dealDamage`, `startNextActivation` | rules `R-ATK` shields | ✅ |
| R-ATK-4 | Critical effect once per attack | `continueAttack` | rules `R-ATK` push | ✅ |
| R-ATK-5 | AoE single roll, per-target hits | `resolveDamage` | — | 🟡 |
| R-DEFEAT | VP, Reserve, +2 TL, reset HP/status, keep upgrades; ends own activation | `defeatUnit` | rules `R-ATK` defeat | ✅ |
| R-STATUS | Disarm, Fracture, Slow | engine | rules fracture/slow | 🟡 (Disarm) |
| R-FORCED | Push/Pull direction, collisions 2 dmg, no Pull adjacent same elevation | `resolveForcedMove` | rules push/pull | ✅ |
| R-UPG | Collect on move end; Shield/Speed/Strength; Energy owner-only | `collectAt` | — | 🟡 |
| R-OBJ | Contest by majority; neutralise; persistent control; carried objectives drop | `contestObjectives`, `dropCarried` | rules `R-OBJ` | 🟡 |
| R-GARRISON | 1 HP, block like enemies, defeat/Rescue +2 VP | `dealDamage`, `RESCUE` | rules `R-OBJ` rescue | ✅ |
| R-FUZZ | Random legal games terminate with a winner; invariants hold (all maps) | all | playthrough | ✅ |
| R-MATCH | 3v3/4v4/5v5 squad size; presets per size; wrong size rejected | `resolveScenario`, `validateSquad`, server `room:setOptions` | match-options `R-MATCH`, smoke | ✅ |
| R-LAYOUT | Fixed/Random objective layouts are symmetric, passable, reachable, spaced, away from Bases; seeded | `resolveScenario` (`setup.ts`) | match-options `R-LAYOUT` | ✅ |
| R-MODE | Beacon Control 3 VP; Prime Beacon 6/2 VP; Salvage Run carry + deliver 4 VP, cores never captured | `endPhase`, `deliverCarried`, `contestObjectives` | match-options `R-MODE`, `R-FUZZ match options` | ✅ |
| R-VARIANT | Shuffled terrain: symmetric, Bases clear, fully connected, same pieces, unique map id per board, seeded | `randomVariant` (`variants.ts`) | match-options `R-VARIANT`, fuzz, e2e `E2E_TERRAIN=random` | ✅ |
| R-SURRENDER | Either side may concede any time; opponent wins regardless of VP; no commands afterwards | `surrender` (`applyCommand`) | match-options `R-SURRENDER`, e2e | ✅ |
| R-SCEN | Every map is point-symmetric, placements on passable hexes, all placements reachable | `packages/content/src/maps.ts` | scenarios | ✅ |
| R-CARRIER | Carriers | — | — | ⏳ |
| R-MISC | Remote Weapon Systems, Reinforcements, Swap, Reposition, Challenge | — | — | ⏳ |
