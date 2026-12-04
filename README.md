# HEXFRAME

An **original** two-player hex-grid mech tactics game, built as a web proof of concept.
Squads of procedurally built 3D mechs fight over three signal beacons on one of three battlefields: Proving Grounds, Drift Field (deep space) and Lumen Lake (glowing forest). A shared Timeline decides who acts next: every action costs time.

- **Hangar & deck builder**: pick units from a roster with a rotating 3D preview of each model (your local model if installed), full stats, weapons and abilities, and numbered squad slots; build the Tactics deck with type filters, a large card inspector, lock reasons and Auto-fill.
- **Online play by room code**: no login, no accounts. The room creator picks the map and the match settings:
  - **3v3, 4v4 or 5v5** squads;
  - objective mode: **Beacon Control**, **Prime Beacon** (centre beacon worth 6 VP) or **Salvage Run** (carry data cores home for 4 VP);
  - objective layout: the map's own, or **random** (seeded, always mirrored for both sides);
  - terrain: the original board, or **shuffled** (default): every match generates a new board in the map's style (hills, water, debris, static fields, blockers, Garrisons and upgrades), always mirrored and fully connected.
- **Authoritative rules engine** (pure TypeScript, seeded dice, 117 tests including full randomized games on every map, mode and squad size).
- **3D battlefield** with React Three Fiber: themed maps with backdrops, animated water and static fields, trees and drifting boulders, beacons, garrisons and upgrades.
- **Animated combat**: melee lunges and blade arcs, ranged tracers, beams, artillery and missile salvos; damage lands on impact.
- **3D ten-sided dice** that tumble and settle on the server's result; tactics cards with an original holo card design.
- **Relational persistence** (PostgreSQL + Prisma): an append-only match event log with snapshots.

## Quick start

Requirements: Node 20+, pnpm 10, Docker (optional, for Postgres).

```bash
pnpm install
cp .env.example .env          # local defaults, no secrets needed for the POC
pnpm dev                      # web on :3000, game server on :4000 (memory mode)
```

Open http://localhost:3000, create a room, and open the room code in a second browser (or a private window) to join.

### Run with Docker (everything in containers)
Requirements: Docker with Compose v2. No Node or pnpm needed.
```bash
docker compose up --build      # Postgres + schema/seed + game server + web
```
Open http://localhost:3000. The services:

| Service | What it does | Port |
|---|---|---|
| `db` | Postgres 16 (data in the `hexframe-db` volume) | 127.0.0.1:5432 |
| `setup` | One-shot: creates/updates the schema (`prisma db push`) and loads the original content, then exits | – |
| `server` | Authoritative Socket.IO game server, persistence on | 127.0.0.1:4000 |
| `web` | Next.js production build | 127.0.0.1:3000 |

Settings (shell env or a `.env` next to `docker-compose.yml`):
- `HEXFRAME_BIND=0.0.0.0` publishes the web and server ports on your network (default: this machine only).
- `PUBLIC_WEB_URL` / `PUBLIC_SERVER_URL`: the URLs players' browsers use. For LAN play set both to your machine's address, e.g. `http://192.168.1.20:3000` and `http://192.168.1.20:4000`, then `docker compose up --build` again (the server URL is baked into the web build).
- `POSTGRES_PASSWORD`: change it for anything beyond local play.

Stop with `docker compose down`; your matches stay in the volume. Local-only models and tokens are included in the image if you ran `pnpm models:local` / `pnpm tokens:local` before building.

### With Postgres persistence (local Node)
```bash
pnpm db:up                    # starts postgres:16 on 127.0.0.1:5432
pnpm db:migrate               # creates the schema
pnpm db:seed                  # loads the original units, cards and scenario
pnpm dev
```

## Optional: your own token models (local only)
You can swap the procedural pickups, beacons, garrisons and base for your own **binary STL** tokens:
1. Put the files in `assets/Token/` with these names: `shield-up`, `speed-up`, `strength-up`, `energy`, `objective-1..4`, `garrison`, `launch-zone` (and optionally `back-side`), all `.stl`.
2. Run `pnpm tokens:local`. It checks the files, copies them to `apps/web/public/local-tokens/` and creates `assets/Token/colors.json`.
3. Edit `assets/Token/colors.json` to set the colour of each print layer (keyed by layer height in mm; `$side` = team colour, `$controller` = objective controller). Run `pnpm tokens:local` again after editing.

Both folders are git-ignored: third-party models stay on your machine and are never committed or pushed. Without them the game uses its built-in pieces.

## Optional: your own unit models (local only)
You can replace the built-in procedural mechs with your own **.glb** models:
1. Put each model in `assets/Models/`, named after the unit id. Either:
   - a single `.glb` file, e.g. `assets/Models/ma-lancer.glb`; or
   - an unzipped glTF folder (a Sketchfab "glTF" download), e.g. `assets/Models/ma-lancer/scene.gltf` with its `scene.bin` and `textures/`.

   Run `pnpm models:local` once to see the unit ids and create `assets/Models/models.json`.
2. In `models.json`, set per unit: `file`, `height` (world units, default 1.9), `rotationY` (degrees, to face forward), `yOffset`, `tint` (team-colour glow, 0–1) and an optional looping `animation` clip.
3. Run `pnpm models:local` again. It checks each file is a valid binary glTF and copies it to `apps/web/public/local-models/`.

Both folders are git-ignored: downloaded or fan-made models stay on your machine and are never committed or pushed. Units without a model keep the original procedural mech. Movement, lunge, recoil and hit shake still work because they animate the piece, not the model.

## Project layout
| Path | What |
|---|---|
| `apps/web` | Next.js 15 client: lobby, squad builder, 3D match, rules, codex |
| `apps/server` | Socket.IO game host (validation, rate limits, redaction, persistence) |
| `packages/engine` | Pure rules engine and tests |
| `packages/content` | Original factions, units, Tactics cards, map and scenario |
| `packages/db` | Prisma schema and seed script |
| `design-docs/` | Requirements, rules, rules matrix, architecture |
| `scripts/ip-guard.ts` | Fails the build if franchise terms slip into the repo |

## Scripts
```bash
pnpm test        # engine test suite
pnpm typecheck   # all packages
pnpm ip-guard    # original-IP check
pnpm build       # production build
pnpm --filter @hexframe/server smoke   # 2-client socket test (server must be running)
pnpm --filter @hexframe/web e2e        # Playwright: map + match settings, click-to-move, cards, combat + dice (web + server running)
```

## How to play (short)
1. Each player picks 3 units and 9 Tactics cards (or a preset).
2. Units activate in Timeline order. Each activation takes one Primary Action (Attack, Dash, Energize or Rescue), plus a free Advance, Command abilities and up to one card.
3. Every action pushes the unit's token along the Timeline, so cheap actions mean acting again sooner.
4. Score VP by defeating units (their VP value), destroying enemy Garrisons (2), rescuing your own Garrisons (2) and holding beacons at the end of each Phase (3 each).
5. After 2 Phases, the most VP wins.

### Controls
- Your active unit's moves are shown automatically: **teal** hexes = Advance (free), **amber** = Dash (2 TL). Click one to move.
- Click a **ringed enemy** to attack. If several weapons can reach it, a small picker opens next to the cursor.
- Area weapons, Energize, Rescue and Command abilities are in the action dock at the bottom.
- Keys: `Esc` cancels, `E` ends the activation, `R` rotates an area pattern.
- Minimal HUD: the timeline collapses to a "who acts next" strip (click **▸ Timeline** to expand), and the battle log sits bottom-right and minimises to its last line. Both choices are remembered.
- **🏳 Surrender** (top bar) concedes after a confirmation; the opponent wins immediately.

Full rules: [`design-docs/RULES.md`](design-docs/RULES.md), also shown in-game at `/rules`.

## Status
POC. Carriers, Remote Weapon Systems and Reinforcements are designed but not built yet (see `design-docs/RULES_MATRIX.md`).

## Working with AI agents
This repo ships a harness for coding agents: `CLAUDE.md` (hard rules), `.claude/settings.json` (deny list), and `.claude/hooks/guard-bash.mjs` (blocks destructive or secret-reading shell commands). Keep them in place.

## Legal
All game content (names, factions, units, cards, map, 3D models) is original to this project. The mechanics follow the common hex-and-timeline tactics genre. See `ASSETS.md` for third-party assets (currently none).
