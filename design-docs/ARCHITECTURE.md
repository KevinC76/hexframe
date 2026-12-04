# HEXFRAME — architecture

```
 Browser A ─┐                       ┌──────────────── apps/server (Node) ───────────────┐
            │  socket.io (ws)       │  rooms (memory) ──► engine.applyCommand()          │
 Browser B ─┼──────────────────────►│  Zod validation · rate limit · token hashing       │
            │  room:update (views)  │  redactFor(side) ──► per-seat broadcast            │
            │◄──────────────────────│  persistence.ts ──► Postgres (optional)            │
            │                       └────────────────────────────────────────────────────┘
 apps/web (Next.js 15)                         packages/engine (pure TS, seeded RNG)
  ├ app/page.tsx          create / join        ├ types.ts      state, commands, effect DSL
  ├ app/room/[code]       lobby → builder →    ├ hex.ts        axial math, lines, rotation
  │                       3D match             ├ movement.ts   Dijkstra with elevation/jump
  ├ components/three      R3F board + mechs    ├ los.ts        line of sight
  ├ components/hud        timeline, panels     ├ engine.ts     timeline, actions, attacks,
  └ lib/                  socket, store,       │               response windows, effects
                          interaction          ├ queries.ts    legal moves/attacks, redaction
                                               └ protocol.ts   Zod schemas
 packages/content   original units, cards, map, scenario
 packages/db        Prisma schema + seed
```

## Engine model
- `applyCommand(content, state, side, command) → { state, events } | { error }`. It clones the state, so a failed command never changes anything.
- After every command, `progress()` drives the game forward until a player decision is needed:
  - an open response window (automatically skipped when the awaiting player has no options);
  - a forced-move choice;
  - the next activation.
- The timeline uses absolute ticks: `tick = (phase − 1) × 10 + space`. This makes wraparound and "spend more than 10" fall out naturally.
- Effects are data (`Op[]`) interpreted by `applyOps`. New cards and abilities are mostly content, not code.

## Database (Prisma, `packages/db/prisma/schema.prisma`)
- **Content:** `Faction`, `Trait`, `Unit` (+ `UnitTrait`), `Weapon`, `Ability`, `TacticsCard`, `Map`, `MapHex`, `Scenario`, `ScenarioPlacement`.
- **Gameplay:** `Room`, `RoomSeat` (hashed token), `SquadSelection`, `Match`, `MatchEvent` (append-only, `(matchId, seq)`), `MatchSnapshot`.
- Runtime content is read from `packages/content` (typed, version-controlled). The DB copy exists for queries, analytics and tooling, and is filled by `pnpm db:seed`.
- Without `DATABASE_URL`, the server runs in memory-only mode.

## Client presentation pipeline
The server sends the new (redacted) state **and** the events that produced it. The client store (`apps/web/lib/store.ts`) turns events into timed visuals; the rules never depend on them.
- `MOVED` → `moving[unitId]`: the unit walks the path hex by hex (`STEP_MS`), hopping on climbs.
- `DICE_ROLLED` / `EXTRA_DICE` / `DISARM_REROLL` / `ROLL_OFF` → `lastDice`: the 3D D10 tray (`components/three/Dice.tsx`) animates to the server's values. `DAMAGE_RESOLVED` adds the real Accuracy and a per-target summary.
- `ATTACK_DECLARED` + `DICE_ROLLED` → an `AttackAnim` that starts after the dice land (`DICE_MS`). The style comes from the weapon (`attackKind`: melee, ranged, beam, artillery, area). `AttackFx.tsx` draws it, and `UnitPiece` adds lunge, recoil and target shake.
- `DAMAGE`, `UNIT_DEFEATED`, `GARRISON_DEFEATED` → effects scheduled for the impact time. `hpLag` keeps the old HP on the label until then.
- Map look (backdrop, palette, blockers, particles) comes from `MAP_THEMES` in `packages/content/src/themes.ts`. It is presentation only.
- `prefers-reduced-motion` skips walking animations and the card pulse.
- `lib/devtools.ts` exposes `window.__hexframe` in development only, so Playwright can drive turns.

## Trust boundaries
| Boundary | Control |
|---|---|
| Client → server messages | Zod schemas, 16 KB cap, token bucket (20 burst / 10 per s) |
| Seat identity | Random UUID kept only in the client; the server stores SHA-256 |
| Hidden info | `redactFor()` strips the opponent's hand, deck order and RNG |
| Browser | CSP (`connect-src` limited to self + game server), `frame-ancestors 'none'` |
| AI agent working in the repo | `CLAUDE.md` rules, `.claude/settings.json` deny list, `guard-bash.mjs` hook, `ip-guard` |
