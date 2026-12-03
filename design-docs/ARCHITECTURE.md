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

## Trust boundaries
| Boundary | Control |
|---|---|
| Client → server messages | Zod schemas, 16 KB cap, token bucket (20 burst / 10 per s) |
| Seat identity | Random UUID kept only in the client; the server stores SHA-256 |
| Hidden info | `redactFor()` strips the opponent's hand, deck order and RNG |
| Browser | CSP (`connect-src` limited to self + game server), `frame-ancestors 'none'` |
| AI agent working in the repo | `CLAUDE.md` rules, `.claude/settings.json` deny list, `guard-bash.mjs` hook, `ip-guard` |
