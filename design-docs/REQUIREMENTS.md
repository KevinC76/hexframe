# HEXFRAME — POC requirements

## Goal
A browser-playable proof of concept of an **original** two-player hex-grid mech tactics game. It shows a faithful timeline-activation rules engine, online play without accounts, and a lively 3D presentation.

## Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| F1 | A player can create a room with a callsign and get a 6-character room code | Must |
| F2 | A second player can join with the code; no login, no email, no password | Must |
| F3 | A refreshed or reconnected browser regains its seat (token in localStorage) | Must |
| F4 | Each player builds a squad (scenario size) and a 9-card Tactics deck, with legality checks and presets | Must |
| F5 | The match runs entirely under the rules in `RULES.md`; illegal commands are rejected with a reason | Must |
| F6 | 3D hex board: elevation, terrain, Bases, Objectives, Garrisons, Upgrades and procedural mechs | Must |
| F7 | Legal moves, attack targets and area patterns are highlighted; one-click commands | Must |
| F8 | Timeline track, VP, phase/round, active-unit panel, hand, dice tray and battle log | Must |
| F9 | Response windows and Push/Pull choices are prompted to the right player | Must |
| F10 | Game-over screen with the winner and final VP | Must |
| F11 | Rules page and unit/card codex | Should |
| F12 | Matches persisted as an append-only event log + snapshots (Postgres) | Should |
| F13 | Carriers, Remote Weapon Systems, Reinforcements | Later (M4) |
| F14 | Spectators, replays, AI opponent | Later |

## Non-functional requirements
- **Authority:** the server owns game state and dice. Clients only send intent.
- **Fairness:** clients never receive the opponent's hand, deck order or RNG seed.
- **Security:** Zod validation on every message, rate limiting, payload size cap, CSP and security headers, hashed seat tokens, no PII, rooms expire after 24 h.
- **Determinism:** the engine is pure and seeded, so a match can be replayed from its seed + commands.
- **IP:** only original names, art and models. Automated `ip-guard` check.
- **Performance:** 60 fps on a laptop. The board has 127 hexes and ≤ 10 mechs, all low-poly primitives.

## Out of scope (POC)
Accounts, matchmaking, mobile layout polish, audio, localisation, monetisation.
