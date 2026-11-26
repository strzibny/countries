# syntax=docker/dockerfile:1

# Debian slim (glibc) rather than Alpine: better-sqlite3 ships prebuilt binaries for it.
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- deps
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ---- build
FROM base AS build
# NEXT_PUBLIC_* values are inlined into the client bundle at build time.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- runtime
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/app/storage/production.sqlite3

# sqlite3 CLI for inspecting the production DB (`kamal db`) and taking backups
RUN apt-get update && apt-get install -y --no-install-recommends sqlite3 \
 && rm -rf /var/lib/apt/lists/*
RUN groupadd --system app && useradd --system --gid app app \
 && mkdir -p /app/storage && chown app:app /app/storage
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# Migration runner + SQL files (better-sqlite3 is already in the standalone node_modules)
COPY --from=build --chown=app:app /app/db ./db
COPY --from=build --chown=app:app /app/scripts ./scripts

USER app
EXPOSE 3000
# /app/storage holds the SQLite file; Kamal mounts a named volume there (config/deploy.yml).
# No VOLUME directive: it would litter anonymous volumes for every `kamal app exec`.

# Apply pending DB migrations, then start the server.
CMD ["sh", "-c", "node scripts/db-migrate.mjs && exec node server.js"]
