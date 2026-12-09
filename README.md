# HEXFRAME

An **original** two-player hex-grid mech tactics game, built as a web proof of concept.
Squads of 3D mechs fight over beacons, data cores and Garrisons on one of three battlefields: Proving Grounds, Drift Field (deep space) and Lumen Lake (glowing forest). A shared Timeline decides who acts next: every action costs time.

## Features
- **Online play by room code**: no login, no accounts. The room creator picks the map and the match settings:
  - **3v3, 4v4 or 5v5** squads;
  - objective mode: **Beacon Control**, **Prime Beacon** (centre beacon worth 6 VP) or **Salvage Run** (carry data cores home for 4 VP);
  - objective layout: the map's own, or **random** (seeded, always mirrored for both sides);
  - terrain: the original board, or **shuffled** (default): every match generates a new board in the map's style (hills, water, debris, static fields, blockers, Garrisons and upgrades), always mirrored and fully connected.
- **Hangar**: pick units from a roster with a rotating 3D preview of each model (drag to rotate, scroll to zoom; your local model if installed), stat bars, a weapon table, abilities and numbered squad slots.
- **Deck builder**: every Tactics card shown with type filters, a large card inspector, lock reasons ("Needs a unit titled …"), a 9-card progress bar, Auto-fill and Clear.
- **Authoritative rules engine** (pure TypeScript, seeded dice, 117 tests including full randomized games on every map, mode and squad size).
- **3D battlefield** with React Three Fiber: themed maps with backdrops, animated water and static fields, trees and drifting boulders, beacons, Garrisons and upgrades.
- **Animated combat**: melee lunges and blade arcs, ranged tracers, beams, artillery and missile salvos; damage lands on impact. Every weapon has its own signature effect (e.g. a lock-on reticle before a rail shot, a missile swarm with smoke trails, a chain hook, phase-dash after-images), and a shield unit throws up a hex barrier when hit.
- **3D ten-sided dice** that tumble and settle on the server's result; Tactics cards with an original holo card design.
- **Minimal HUD**: collapsible Timeline, minimisable battle log, and **Surrender** with confirmation.
- **Relational persistence** (PostgreSQL + Prisma): an append-only match event log with snapshots. Optional: without a database the server runs in memory.
- **Docker Compose** for the whole stack in one command.

## Quick start

Pick one of the two ways below.

### A. Docker (everything in containers, easiest)
Requirements: Docker with Compose v2. No Node or pnpm needed.
```bash
git clone <this-repo-url> hexframe
cd hexframe
docker compose up --build      # Postgres + schema/seed + game server + web
```
Open http://localhost:3000, create a room, and open the room code in a second browser (or a private window) to join. The first build takes a few minutes; later starts are fast.

| Service | What it does | Port |
|---|---|---|
| `db` | Postgres 16 (data in the `hexframe-db` volume) | 127.0.0.1:5432 |
| `setup` | One-shot: creates/updates the schema (`prisma db push`) and loads the original content, then exits | – |
| `server` | Authoritative Socket.IO game server, persistence on | 127.0.0.1:4000 |
| `web` | Next.js production build | 127.0.0.1:3000 |

Settings (shell env or a `.env` next to `docker-compose.yml`):
- `HEXFRAME_BIND=0.0.0.0` publishes the web and server ports on your network (default: this machine only).
- `PUBLIC_WEB_URL` / `PUBLIC_SERVER_URL`: the URLs players' browsers use. For LAN play set both to your machine's address, e.g. `http://192.168.1.20:3000` and `http://192.168.1.20:4000`, then run `docker compose up --build` again (the server URL is baked into the web build).
- `POSTGRES_PASSWORD`: change it for anything beyond local play.

Useful commands:
```bash
docker compose up -d --build   # run in the background
docker compose logs -f server  # follow the game server log
docker compose down            # stop; matches stay in the volume
docker compose down -v         # stop AND delete the database volume (all saved matches)
```
Local-only models and tokens (see below) are included in an image you build yourself if you ran `pnpm models:local` / `pnpm tokens:local` before building. They are never part of the repository.

### B. Local Node (for development)
Requirements: Node 20+, pnpm 10. Docker only if you want Postgres.
```bash
pnpm install
cp .env.example .env          # local defaults, no secrets needed for the POC
pnpm dev                      # web on :3000, game server on :4000 (memory mode)
```

With Postgres persistence:
```bash
pnpm db:up                    # starts only the postgres:16 container on 127.0.0.1:5432
pnpm db:migrate               # creates the schema
pnpm db:seed                  # loads the original units, cards and scenarios
pnpm dev
```

## Optional: your own token models (local only)
You can swap the procedural pickups, beacons, Garrisons and base for your own **binary STL** tokens:
1. Put the files in `assets/Token/` with these names: `shield-up`, `speed-up`, `strength-up`, `energy`, `objective-1..4`, `garrison`, `launch-zone` (and optionally `back-side`), all `.stl`.
2. Run `pnpm tokens:local`. It checks the files, copies them to `apps/web/public/local-tokens/` and creates `assets/Token/colors.json`.
3. Edit `assets/Token/colors.json` to set the colour of each print layer (keyed by layer height in mm; `$side` = team colour, `$controller` = objective controller). Run `pnpm tokens:local` again after editing.

Both folders are git-ignored: third-party models stay on your machine and are never committed or pushed. Without them the game uses its built-in pieces.

## Unit models
Every unit ships with an **original 3D model** (`apps/web/public/models/`, made in Blender for HEXFRAME): an idle stance, an attack pose that plays when the unit attacks, and a themed hex terrain base under it, like a miniature's base. The procedural mechs remain as the fallback.

## Optional: your own unit models (local only)
You can override the built-in models with your own **glTF** models, on the board and in the Hangar preview:
1. Put each model in `assets/Models/`, named after the unit id. Either:
   - a single `.glb` file, e.g. `assets/Models/ma-lancer.glb`; or
   - an unzipped glTF folder (e.g. a "glTF" download), e.g. `assets/Models/ma-lancer/scene.gltf` with its `scene.bin` and `textures/`.

   Run `pnpm models:local` once to see the unit ids and create `assets/Models/models.json`.
2. In `models.json`, set per unit: `file`, `height` (world units, default 1.9), `rotationY` (degrees, to face forward), `yOffset`, `tint` (team-colour glow, 0–1) and an optional looping `animation` clip. Optional extras:
   - `attackAnimation`: a clip played once each time the unit attacks (default: the first clip whose name contains "attack"); the hangar also plays it every few seconds;
   - `base` + `baseRadius`: a terrain base `.glb` (top at y=0, centred, `baseRadius` in its own units) shown under the unit, like a miniature's base, on the board and in the hangar.
3. Run `pnpm models:local` again. It validates each file (binary glTF header, or a `.gltf` whose resources stay inside its folder) and copies it to `apps/web/public/local-models/`.

Both folders are git-ignored: downloaded or fan-made models stay on your machine and are never committed or pushed. Units without a local model keep the built-in model. Movement, lunge, recoil and hit shake still work because they animate the piece, not the model.

## Project layout
| Path | What |
|---|---|
| `apps/web` | Next.js 15 client: home, lobby (match settings, Hangar, deck builder), 3D match, `/rules`, `/codex` |
| `apps/server` | Socket.IO game host (validation, rate limits, redaction, persistence) |
| `packages/engine` | Pure rules engine, match setup, terrain variants, and tests |
| `packages/content` | Original factions, units, Tactics cards, maps and scenarios |
| `packages/db` | Prisma schema and seed script |
| `design-docs/` | Requirements, rules, rules matrix, architecture |
| `scripts/` | `ip-guard.ts` (original-IP check), `local-models.ts`, `local-tokens.ts` |
| `Dockerfile`, `docker-compose.yml` | Container images (`server`, `web`) and the full stack |
| `assets/` | Map backdrop sources; `Models/`, `Token/`, `Content/` are local-only and git-ignored |

## Scripts
```bash
pnpm dev             # web :3000 + server :4000
pnpm test            # engine test suite
pnpm typecheck       # all packages
pnpm ip-guard        # original-IP check (also fails if a local-only folder is tracked)
pnpm build           # production build
pnpm models:local    # install your local unit models
pnpm tokens:local    # install your local STL tokens
pnpm db:up | db:migrate | db:seed
pnpm --filter @hexframe/server smoke   # 2-client socket test against a running server (SMOKE_SIZE, SMOKE_MODE)
pnpm --filter @hexframe/web e2e        # Playwright: settings, Hangar + deck, click-to-move, cards, combat + dice, surrender
```
The e2e tests drive the game through dev-only helpers, so run them against `pnpm dev`, not the Docker (production) build.

## How to play (short)
1. In the lobby, the room creator picks the map, squad size, objective mode, layout and terrain.
2. Each player builds a squad in the **Hangar** (3, 4 or 5 units, matching the room) and a **9-card Tactics deck**, or uses a quick squad, then locks in.
3. Units activate in Timeline order. Each activation takes one Primary Action (Attack, Dash, Energize or Rescue), plus a free Advance, Command abilities and up to one card.
4. Every action pushes the unit's token along the Timeline, so cheap actions mean acting again sooner.
5. Score VP by defeating units (their VP value), destroying enemy Garrisons (2), rescuing your own Garrisons (2), and the objective mode: holding beacons at the end of each Phase (3 each, the Prime Beacon 6) or delivering data cores to your base (4).
6. After 2 Phases, the most VP wins. A player can also surrender at any time.

### Controls
- Your active unit's moves are shown automatically: **teal** hexes = Advance (free), **amber** = Dash (2 TL). Click one to move.
- Click a **ringed enemy** to attack. If several weapons can reach it, a small picker opens next to the cursor.
- Area weapons, Energize, Rescue and Command abilities are in the action dock at the bottom.
- Keys: `Esc` cancels, `E` ends the activation, `R` rotates an area pattern.
- Minimal HUD: the Timeline collapses to a "who acts next" strip (click **▸ Timeline** to expand), and the battle log sits bottom-right and minimises to its last line. Both choices are remembered.
- **🏳 Surrender** (top bar) concedes after a confirmation; the opponent wins immediately.

Full rules: [`design-docs/RULES.md`](design-docs/RULES.md), also shown in-game at `/rules`.

## Status
POC. Carriers, Remote Weapon Systems and Reinforcements are designed but not built yet (see `design-docs/RULES_MATRIX.md`).

## Working with AI agents
This repo ships a harness for coding agents: `CLAUDE.md` (hard rules, including the local-only asset zone), `.claude/settings.json` (deny list), and `.claude/hooks/guard-bash.mjs` (blocks destructive or secret-reading shell commands). Keep them in place.

## Legal
All committed game content (names, factions, units, cards, maps, 3D models) is original to this project. The mechanics follow the common hex-and-timeline tactics genre. Third-party and owner-supplied assets are listed in `ASSETS.md`. Anything you put in the local-only folders stays on your machine; its license is your responsibility.
