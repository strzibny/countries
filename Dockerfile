# syntax=docker/dockerfile:1

# Same Node as local development (.tool-versions); bump both together.
# Debian slim (glibc) rather than Alpine: better-sqlite3 ships prebuilt binaries for it.
ARG NODE_VERSION=24.23.0
FROM node:${NODE_VERSION}-trixie-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- deps
FROM base AS deps
COPY package.json package-lock.json ./
# Exactly the lockfile; npm's download cache survives between builds.
# --ignore-scripts: no dependency runs code at install time (supply-chain safety), and
# none needs to here: better-sqlite3 ships prebuilt binaries for every platform (npm ci
# would otherwise try to compile it with node-gyp); the only install scripts in the
# tree are fsevents (macOS) and unrs-resolver (ESLint, dev only).
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund

# ---- build
FROM base AS build
# NEXT_PUBLIC_* values are inlined into the client bundle at build time.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
COPY --from=deps /app/node_modules ./node_modules
# .dockerignore keeps secrets and local data (.env*, .data, storage) out of this copy
COPY . .
RUN npm run build

# ---- runtime
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/app/storage/production.sqlite3

# Debian security updates published since the base image was built, and the sqlite3
# CLI for inspecting the production DB (`kamal db`) and taking backups
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends sqlite3 \
 && rm -rf /var/lib/apt/lists/*

# The app runs as an unprivileged user. Its code is owned by root, so a compromised
# process can't rewrite the server; it can write only the database and Next's cache.
# uid/gid 999 is pinned: the production volume's files are owned by it (it's what
# `useradd --system` gave on earlier images), so a new base image must not change it.
RUN groupadd --system --gid 999 app && useradd --system --uid 999 --gid app --no-create-home app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Migration runner + SQL files (better-sqlite3 is already in the standalone node_modules)
COPY --from=build /app/db ./db
COPY --from=build /app/scripts ./scripts
RUN mkdir -p /app/storage /app/.next/cache && chown app:app /app/storage /app/.next/cache

USER app
EXPOSE 3000
# /app/storage holds the SQLite file; Kamal mounts a named volume there (config/deploy.yml).
# No VOLUME directive: it would litter anonymous volumes for every `kamal app exec`.

# Apply pending DB migrations, then start the server.
CMD ["sh", "-c", "node scripts/db-migrate.mjs && exec node server.js"]
