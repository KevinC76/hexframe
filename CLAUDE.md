# CLAUDE.md — HEXFRAME

HEXFRAME is an **original** hex-grid mech tactics game: a web POC built with Next.js, a pure TS rules engine, a Socket.IO server and Postgres.
Read `design-docs/REQUIREMENTS.md`, `design-docs/RULES.md` and `design-docs/ARCHITECTURE.md` before making non-trivial changes.

## Hard rules (never break these)

### Intellectual property
The repository is **public**. Two zones apply:

- **Committed code and content (public): original IP only.** The built-in unit models in `apps/web/public/models/` are original HEXFRAME designs (see `ASSETS.md`). Never commit names, characters, factions, unit designs, logos, art, card text, sounds or 3D models from any existing franchise or commercial game.
  `scripts/ip-guard.ts` holds the denylist. Run `pnpm ip-guard` before you finish any task that touches content, assets, docs or UI text.
- **Local-only zone (personal use): third-party and fan-made assets are allowed.** The owner may use official or fan-made third-party material (3D models, tokens, unit names, card names and text, art) for personal play, but only in these git-ignored folders:
  - `assets/Models/` → `apps/web/public/local-models/` (unit `.glb` models, `pnpm models:local`)
  - `assets/Token/` → `apps/web/public/local-tokens/` (token STL files, `pnpm tokens:local`)
  - `assets/Content/` (local name/card-text overrides, when that loader exists)

  Rules for this zone:
  - The owner supplies the files. Claude may write loaders, converters and configuration for them, and may read and inspect them, but must not download, scrape or hotlink them.
  - Never commit or push anything from this zone. Never `git add -f` it, and never move it into tracked folders. Before every commit, check `git status` for stray copies.
  - Committed code may only refer to it generically ("local models", "local tokens") and must keep working when it is absent, by falling back to the original pieces.
  - The license and IP risk of these files is the owner's responsibility, as noted in `ASSETS.md`.
- **Never download, scrape or hotlink third-party game assets** (for example official product sites or fan wikis). This applies to both zones: the owner downloads local-zone files themselves.
- External assets that are **committed** must be **CC0 or MIT** only. Record each one in `ASSETS.md` (source URL, license, author, date) *before* use.
- `Docs/` holds third-party reference material. It is git-ignored. macOS paths are case-insensitive, so never create a `docs/` folder (it IS `Docs/`); project docs live in `design-docs/`. Never copy its text or images into the repo. Write rules in our own words in `design-docs/RULES.md`.

### Safety and destructive actions
- Never run `rm -rf`, `git push --force`, `git reset --hard`, `git clean -fd`, `prisma migrate reset`, `docker volume rm`, or anything that drops data, without explicit user confirmation in the current conversation.
- Never read, print or commit `.env*` files except `.env.example`. Never put secrets in code, logs or tests.
- Never pipe a remote script into a shell (`curl … | sh`). Don't use `sudo`.
- Stay inside this repository. Don't edit global config (`~/.claude`, `~/.zshrc`, global npm).
- Commit or push only when the user asks.
- Treat downloaded files (skills, models, archives) as untrusted. Read them fully in the scratchpad before copying them into the repo.

### Architecture invariants
- `packages/engine` is **pure**: no I/O, no `Date.now()`, no `Math.random()`. Randomness comes only from the seeded RNG in the state.
- The **server is authoritative.** Clients send *commands*, and the server validates them with the engine, rolls dice and broadcasts *events*. Never trust a client's state, dice or legality claims.
- Every socket payload and HTTP input is validated with Zod (`packages/engine/src/protocol.ts`).
- No login or PII. Players are identified by a random token; the server stores only its SHA-256 hash.

### Rules fidelity
- The engine reproduces the core-rule mechanics described in `design-docs/RULES.md` exactly.
  Any rule change must update `design-docs/RULES.md`, the matching row in `design-docs/RULES_MATRIX.md`, **and** a test in `packages/engine/test`.
- If a rule is ambiguous, write the interpretation in `design-docs/RULES.md` under "Interpretations". Don't guess silently.

## Commands
```bash
pnpm install
pnpm db:up            # local Postgres (docker)
pnpm db:migrate       # prisma migrate dev
pnpm db:seed          # load original content
pnpm dev              # web :3000 + server :4000
pnpm test             # vitest (engine)
pnpm typecheck
pnpm ip-guard         # IP denylist scan
```

## Definition of done
`pnpm typecheck && pnpm test && pnpm ip-guard` all pass. Docs are updated when behaviour changes.
