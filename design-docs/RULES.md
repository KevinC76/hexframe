HEXFRAME — CORE RULES (POC v0.1)
================================

HEXFRAME is a two-player tactics game. Each player commands a squad of mechs ("units") on a hex battlefield. You score Victory Points (VP) by defeating enemies, rescuing your Garrisons, destroying enemy Garrisons and holding Objectives. A game lasts 2 Phases of 10 rounds each. The player with the most VP at the end wins. If VP are tied, the player who acted last wins.

1. SETUP
--------
- Pick a scenario. It defines the map, the Bases, Objectives, Garrisons, Upgrades, Energy tokens and squad size.
- Build a squad (scenario size, usually 3) and a Tactics deck of exactly 9 different cards.
  - You can't repeat a unit card number unless that unit is Mass Produced.
  - A Signature card needs a unit in your squad with the matching title.
  - A Faction card needs a unit in your squad with the matching trait.
- Each unit starts in your Reserve, with its Timeline token on its starting Timeline (TL) value. When tokens share a space, stack them in your squad order.
- Shuffle your deck and draw 3 cards.
- The unit with the lowest starting TL acts first. If both players are tied on the lowest value, each rolls a d10 and the higher roll goes first.
- Setup abilities are resolved, starting with the first player.

2. THE TIMELINE
---------------
- The track has 10 spaces, one per round. Resolve the spaces in order and activate every unit on the current space.
- Within one player's stack, the top token acts first. If both players have units on a space, they alternate, and the player who acted most recently goes last.
- Most actions have a TL cost. Pay it right after declaring the action by moving the unit's token forward. Past space 10, the token continues into the next Phase.
- A token that lands on a space already holding allied tokens goes to the bottom of that stack.
- A Phase ends after round 10, or when no tokens are left in it. At the end of Phase 1, score the scenario goals for that Phase and each player draws 3 cards. At the end of Phase 2, score again and the game ends.

3. ACTIVATING A UNIT
--------------------
- Deploy: a unit in Reserve enters on your Base hex when it activates, and must move off the Base before its activation ends. If it has nowhere to go, it Energizes (2 TL) and stays in Reserve.
- Each activation, a unit must take exactly ONE Primary Action:
  - Attack: pay the weapon's TL and attack.
  - Dash: 2 TL, move up to 2 hexes.
  - Energize: 2 TL, gain 1 Energy.
  - Rescue: 2 TL, rescue an adjacent allied Garrison for +2 VP.
- It may also:
  - Advance once (free, up to 3 hexes + Speed).
  - Use each of its Command abilities once.
  - Play up to one Tactics card.
- Abilities can grant additional actions. An action whose TL cost is reduced to 0 also counts as an additional action and doesn't use up the Primary Action.
- No action can interrupt a move.

4. MOVEMENT
-----------
- Move hex by hex. You can stop early, but you can't end where you started, or on any occupied hex or a Base.
- You can pass through allies, but not through enemy units, enemy Garrisons or enemy structures.
- Engaged: a unit adjacent to an enemy unit or Garrison at the same elevation is Engaged. Moves started while Engaged get −1 hex. An Engaged unit's attacks must include at least one enemy it is Engaged with.
- Elevation: climbing costs +1 per level gained. Going down is free.
- Jump: a unit that starts a move on elevated ground uses that height as its reference for the whole move. It pays extra only to go above that height, and it may pass over enemies below it.
- Water and Debris: −1 hex to moves started there.
- Impassable: can't be entered (Hover units can pass through but not stop).
- Hover: ignores terrain and elevation movement penalties.
- Speed only affects Advance.

5. LINE OF SIGHT (LoS)
----------------------
- Trace from hex centre to hex centre. LoS is needed at range 2+ and for abilities "within Range X". It isn't needed for adjacent targets or for abilities "within X hexes".
- Blocked by:
  - terrain higher than both units;
  - enemy units, Garrisons or structures at the same elevation as both units.
- If the two units are at different elevations, LoS is also blocked by terrain or enemies at the higher unit's elevation.
- Allies never block.
- Area attacks ignore units and Garrisons for LoS.
- If the line runs exactly along a hex edge, the acting player picks the side.

6. ATTACKING
------------
Sequence:
1. Declare the weapon and target.
2. Check range and LoS.
3. Pay TL.
4. "Before Attack Roll" responses.
5. Roll one d10 per point of Strength.
6. "After Attack Roll" responses. Disarm resolves last.
7. Critical effect.
8. Damage.
9. "After Combat Damage" responses.

Responses always go attacker first, then defender.

- Hits: a die of 4+ hits. Accuracy modifiers add to or subtract from dice showing 2–8. A 1 always misses. A 9 or 10 is always a critical hit, and Accuracy never turns a die into a critical.
- Accuracy modifiers:
  - Target is higher: −1. Target is lower: +1.
  - Water or Debris: −1 for each side that stands in it.
  - Static Field: −2 for non-adjacent attacks if the attacker or the target is inside (not cumulative).
- Critical effect: applies once per attack, even if several dice are criticals.
- Damage: hits plus damage bonuses, minus damage reductions. Then each active Shield prevents 1 damage and is deactivated. Shields reactivate at the start of that unit's next activation.
- Area attacks: one roll; hits are computed separately for each target.
- Defeat: the opponent scores the unit's VP. The unit goes to Reserve, its token moves +2 TL, and HP and statuses reset. Energy and Upgrades are kept. A unit defeated during its own activation ends that activation.

7. STATUS EFFECTS & FORCED MOVEMENT
-----------------------------------
- Disarm: the next attack re-rolls its hit dice and can't trigger critical effects.
- Fracture: the next time the unit takes 3+ combat damage from one attack, it takes 3 more.
- Slow: the next Advance moves 0.
- Push / Pull N: move the enemy straight away from / toward the source.
  - It can't be moved up to higher ground.
  - Hitting terrain, a piece or a Base is a collision: everyone involved takes 2 damage.
  - An enemy adjacent at the same elevation can't be Pulled.

8. UPGRADES & ENERGY
--------------------
- End a move on an Upgrade or Energy token to collect it.
- Shield: blocks 1 damage, then deactivates.
- Speed: +1 Advance.
- Strength: +1 attack die.
- Energy pays for abilities; only the unit holding it can spend it.

9. ABILITIES & TACTICS CARDS
----------------------------
- Command: only during this unit's activation, once each.
- Response: when the trigger happens, by either player.
- Attack: replaces the normal Primary Attack.
- Ongoing: always active.
- Setup: resolves at game start.
- One Tactics card per player per activation.
- Abilities that say a unit "can't" do something beat abilities that say it can.

10. OBJECTIVES & GARRISONS
--------------------------
- Contest: when a unit ends its activation on or next to an Objective, compare allied and enemy units on or next to it. If you have more:
  - a neutral Objective becomes yours;
  - an enemy-held Objective becomes neutral.
  Control lasts until it is lost this way.
- Garrisons: 1 HP. They block movement and LoS and cause Engagement like enemies. Destroying an enemy Garrison scores 2 VP; Rescuing your own scores 2 VP.

11. MAPS (SCENARIOS)
-------------------
All maps: radius-6 hex board, 2 Phases. Squad size and scoring come from the match settings (section 12). Every layout is point-symmetric, so both sides get mirrored terrain, Garrisons and pickups. The room creator picks the map in the lobby until a squad is locked in.
- Proving Grounds (`three-beacons`): balanced range with a river, wreckage, a static field and rock spires.
- Drift Field (`deep-space`): asteroid plates (height), drifting boulders (Impassable), wreck clusters (Debris) and nebula pockets (Static Field) around the flank beacons.
- Lumen Lake (`lumen-lake`): the centre beacon stands on an island ringed by Water; ancient trees are Impassable; mossy banks give height; glowing spore patches act as Static Field.

12. MATCH SETTINGS (HEXFRAME variants)
--------------------------------------
The room creator sets these in the lobby; they lock as soon as either squad is ready. The engine applies them in `resolveScenario` (`packages/engine/src/setup.ts`).
- Squad size: 3v3, 4v4 or 5v5. Both squads must have exactly that many units. The Tactics deck stays at 9 cards. A 5v5 match adds one mirrored pair of objectives (5 instead of 3).
- Objective layout:
  - Map default: the map's own objective hexes (plus a seeded mirrored pair for 5v5).
  - Random: new objective hexes are drawn with the match seed. Layouts stay point-symmetric: the centre hex when the count is odd, then mirrored pairs (h, −h). Every objective sits on a passable, empty hex reachable from both Bases, at least 3 hexes from each Base and at least 2 hexes from any other objective.
- Terrain:
  - Original terrain: the map as designed.
  - Shuffle terrain (default for new rooms): a new board is generated from the match seed in the map's own style (`terrainMix` per map: hills, Water, Debris, Static Field, Impassable blockers). The board is point-symmetric; each Base and its neighbours stay plain ground; blockers are only kept if every passable hex stays reachable. Garrisons are re-placed 2–4 hexes from their own Base (mirrored for the other side) and pickups are re-placed in mirrored pairs at least 2 hexes from both Bases. With map-default objectives, those hexes are kept plain. Generator: `randomVariant` in `packages/engine/src/variants.ts`.
- Objective mode:
  - Beacon Control: section 10 contest rules; each beacon you control at the end of each Phase scores 3 VP.
  - Prime Beacon: as Beacon Control, but the centre-most beacon (the Prime beacon) scores 6 VP and every other beacon scores 2 VP.
  - Salvage Run: objectives are data cores. A unit moving onto a core picks it up (one core per unit); a carrier that is defeated or forced off drops it where it was. When a carrier ends its activation on or next to its own Base, the core is delivered: the player scores 4 VP and the core leaves the game. Cores are never captured by contest and don't score at the end of a Phase.
- Defeats, Garrisons and Rescue score as normal in every mode.
- Surrender: either player may concede at any time, on or off their turn (the client asks for confirmation first). The game ends at once and the opponent wins regardless of VP.

Interpretations (where the reference rules were ambiguous)
----------------------------------------------------------
- I1 Disarm re-rolls are judged against the first target's Accuracy.
- I2 Fracture checks the damage after reductions but before Shields.
- I3 Shields flip only as many as the damage they actually prevent.
- I4 A Push/Pull off the edge of the map isn't allowed; the path must stay on the board.
- I5 Edge-aligned LoS counts as clear if either side of the edge is clear (the acting player chooses).
- I6 "One Tactics card per activation" is per player: the defender may still play one Response card during the opponent's activation.
- I7 If a deployed unit can't move off its Base, it may end its activation there.
- I8 Push/Pull from an area attack affects only the first eligible target.
- I9 Damage bonuses ("+X damage") apply only if the attack scores at least one hit on that target.

Not yet implemented (milestone 4)
---------------------------------
Carriers, Remote Weapon Systems, Reinforcements, Swap, Reposition and Challenge.
