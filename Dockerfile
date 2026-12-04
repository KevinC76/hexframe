# HEXFRAME: one multi-stage image definition for the whole monorepo.
# Targets: `server` (Socket.IO game server, also runs DB setup) and `web` (Next.js production build).
# Used by docker-compose.yml; see the README "Run with Docker" section.

FROM node:22-bookworm-slim AS base
# Prisma's query engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH npm_config_store_dir=/pnpm/store COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
# pnpm is only used at build time; containers start their binaries directly.
RUN corepack enable
WORKDIR /app

# ---- dependencies (cached until a manifest or the lockfile changes) ----
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/engine/package.json packages/engine/
COPY packages/content/package.json packages/content/
COPY packages/db/package.json packages/db/
COPY packages/db/prisma packages/db/prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---- sources + generated Prisma client ----
FROM deps AS build
COPY . .
RUN pnpm --filter @hexframe/db generate

# ---- game server (also used by the one-shot `setup` service) ----
FROM build AS server
ENV NODE_ENV=production SERVER_PORT=4000
WORKDIR /app/apps/server
EXPOSE 4000
USER node
CMD ["./node_modules/.bin/tsx", "src/index.ts"]

# ---- web client ----
FROM build AS web
# Baked into the browser bundle and the CSP at build time: the URL the *browser* uses to reach the server.
ARG NEXT_PUBLIC_SERVER_URL=http://localhost:4000
ENV NEXT_PUBLIC_SERVER_URL=$NEXT_PUBLIC_SERVER_URL NODE_ENV=production
RUN pnpm --filter @hexframe/web build && chown -R node:node apps/web/.next
WORKDIR /app/apps/web
EXPOSE 3000
USER node
CMD ["./node_modules/.bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
