# My Country List

Pick countries on a 3D globe, organise them into lists and groups, and share lists publicly.

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16 (App Router) |
| Database | SQLite (`better-sqlite3`, plain SQL, WAL mode) |
| Auth | Better Auth, Google sign-in |
| UI | Shadcn UI + Tailwind CSS v4 |
| Deploy | Kamal 2 (Docker + kamal-proxy), single server, DB on a Docker volume |

## Local development

```bash
cp .env.example .env          # fill in BETTER_AUTH_SECRET and Google credentials
npm install
npm run db:migrate            # creates storage/development.sqlite3
npm run dev
```

Google OAuth client: add `http://localhost:3000/api/auth/callback/google` as an
authorized redirect URI (and `https://mycountrylist.com/api/auth/callback/google` for production).

Inspect the DB: `sqlite3 storage/development.sqlite3`.

## Database

- Schema lives in `db/migrations/NNN_name.sql`. Add a new numbered file for every change;
  never edit one that has been deployed.
- `scripts/db-migrate.mjs` applies pending files. Containers run it on boot, so deploys migrate automatically.
- Conventions: UUID text ids, ISO-8601 UTC text timestamps, 0/1 booleans, JSON as text.
  Routes convert rows back to booleans/arrays (`toList()` in `lib/lists.ts`).
  Set `updated_at` explicitly in every `UPDATE`.
- `profiles` is Better Auth's user table (column mapping in `lib/auth.ts`).
- There is no row-level security: every API route checks ownership itself
  (`requireUser()` / `getCurrentUser()` from `lib/session.ts`, `userOwnsList()` from `lib/lists.ts`).

## API

Users create API keys in Settings → API keys (account menu, a dialog; `/?settings=api-keys` opens it) (Better Auth `api-key` plugin, table `api_keys`).
Send a key as `x-api-key: <key>` or `Authorization: Bearer <key>`. Keys work only on the
lists API below, not on `/api/auth/*`, and are rate limited to 100 requests a minute (429 with `Retry-After`).

| Method | Path | |
|--------|------|-|
| GET | `/api/lists` | your lists |
| POST | `/api/lists` | create (`name`, optional `description`, `groups`, `countries`) |
| GET | `/api/lists/:id` | one list with its countries |
| PATCH | `/api/lists/:id` | update `name`, `description`, `groups`, `is_public`, `is_discoverable` |
| DELETE | `/api/lists/:id` | delete |
| GET | `/api/lists/:id/countries` | countries in a list |
| POST | `/api/lists/:id/countries` | add (`country_code`, `country_name`, optional `region_code`, `notes`, `group_id`) |
| PATCH | `/api/lists/:id/countries/:countryId` | update a country |
| DELETE | `/api/lists/:id/countries/:countryId` | remove a country |

```bash
curl -H "x-api-key: $KEY" https://mycountrylist.com/api/lists
```

User-facing docs: `/docs/api` (`app/docs/api/page.tsx`); keep it in sync when routes change.
Routes authenticate with `requireUser()` from `lib/session.ts` (key or session) and parse bodies with
`readJson()` from `lib/api.ts` (400 on invalid JSON).

Countries have no color of their own: a country in a group has the group's color, any other
`DEFAULT_COLOR`. The API rejects other colors (`resolveGroup()` in `lib/lists.ts`), and triggers in
`db/migrations/007_country_colors.sql` enforce it in the database, along with: a country's `group_id`
must be one of its list's groups, and a group with countries can't be removed (the API returns 409).

## Tests

```bash
npm test             # once
npm run test:watch
```

Vitest (`tests/`). Each test file gets its own SQLite database, migrated with `scripts/db-migrate.mjs`,
and calls the route handlers directly with real API keys (only `next/headers` is stubbed,
in `tests/setup.ts`). `tests/db` checks the migrations and triggers on in-memory databases,
`tests/api` the lists API, `tests/lib` the shared helpers, `tests/scripts` the Supabase import.
Vitest is pinned to 4.x because 5 needs Node 22.12+ (local Node is 20.10; the image uses 24).

## Deploying with Kamal

1. Server: `178.104.25.112` (Ubuntu, amd64). It also hosts other apps behind the same
   kamal-proxy, so never run `kamal proxy reboot`/`remove` without checking them.
2. Secrets: create the gitignored `.env.production` with `BETTER_AUTH_SECRET` (production-only),
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. `.kamal/secrets` reads from it (`kamal secrets print` to check).
3. **Commit first**: Kamal builds the image from the latest git commit, not your working tree.
4. First time: `kamal setup` (installs Docker, starts kamal-proxy and the app).
   After that: `kamal deploy`.

No registry account is needed: Kamal pushes the image through a local registry over SSH.
TLS certificates are issued by Let's Encrypt on the first HTTPS request, once DNS points at the VPS.

The database is `/app/storage/production.sqlite3` on the `mycountrylist_storage` Docker volume.
This is a single-server setup: don't add a second web host without moving off SQLite.

Aliases: `kamal logs`, `kamal console` (bash in the app container), `kamal db` (sqlite3 shell).

### Cutover from Vercel

1. A day ahead: lower the TTL of the `mycountrylist.com` A record at Forpsi to 300s
   (`www` is a CNAME to it, so it follows).
2. Google Cloud Console: add `https://mycountrylist.com/api/auth/callback/google` as a redirect URI.
3. `kamal setup` — the app boots with an empty database.
4. Re-export from Supabase and import (see below) so no recent edits are lost.
5. Point the A record at the VPS. Check sign-in, lists, and `https://www.mycountrylist.com` -> apex.
6. After a quiet week: remove the Supabase redirect URI, pause Supabase, delete the Vercel project.

## Migrating data from Supabase (one-off)

```bash
# 1. Export everything (users, Google identities, lists, countries) to .data/ (gitignored)
npm run data:export

# 2a. Local: import into storage/development.sqlite3 (--dry-run to rehearse, --replace to redo)
npm run db:migrate
npm run data:import -- --dry-run
npm run data:import

# 2b. Production, after `kamal setup`: pipe the export into the running container
# (single quotes: the container lookup must run on the server, not locally)
ssh root@<SERVER_IP> 'docker exec -i $(docker ps -qf label=service=mycountrylist -f label=role=web | head -1) \
  node scripts/import-supabase-export.mjs -' < .data/supabase-export.json
```

All ids are preserved. Sessions are not copied, so everyone signs in with Google once.
Delete `.data/supabase-export.json` once the migration is done (it contains users' emails).
