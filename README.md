# My Country List

Pick countries on a 3D globe, organise them into lists and groups, and share lists publicly.

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16 (App Router) |
| Database | PostgreSQL 17 (`pg`, plain SQL) |
| Auth | Better Auth, Google sign-in |
| UI | Shadcn UI + Tailwind CSS v4 |
| Deploy | Kamal 2 (Docker + kamal-proxy, Postgres as an accessory) |

## Local development

```bash
docker compose up -d          # Postgres on localhost:5432
cp .env.example .env          # then fill in BETTER_AUTH_SECRET and Google credentials
npm install
npm run db:migrate            # apply db/migrations/*.sql
npm run dev
```

Google OAuth client: add `http://localhost:3000/api/auth/callback/google` as an
authorized redirect URI (and `https://mycountrylist.com/api/auth/callback/google` for production).

## Database

- Schema lives in `db/migrations/NNN_name.sql`. Add a new numbered file for every change;
  never edit one that has been deployed.
- `scripts/db-migrate.mjs` applies pending files. Containers run it on boot, so deploys migrate automatically.
- `profiles` is Better Auth's user table (column mapping in `lib/auth.ts`).
- There is no row-level security: every API route checks ownership itself
  (`getCurrentUser()` from `lib/session.ts`, `userOwnsList()` from `lib/lists.ts`).

## Deploying with Kamal

1. Fill in the `<PLACEHOLDERS>` in `config/deploy.yml` (server IP, registry user).
2. Export the secrets referenced in `.kamal/secrets`:
   `KAMAL_REGISTRY_PASSWORD`, `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
3. First time: `kamal setup` (installs Docker, boots Postgres and the app, gets a TLS cert).
   After that: `kamal deploy`.

Handy aliases: `kamal logs`, `kamal console`, `kamal dbc` (psql).

## Migrating data from Supabase (one-off)

`scripts/migrate-from-supabase.mjs` copies users, Google identities, lists and countries,
keeping every id. Sessions are not copied, so everyone signs in with Google once.

```bash
# 1. Tunnel to the production Postgres (bound to the server's loopback)
ssh -N -L 5433:127.0.0.1:5432 root@<SERVER_IP> &

# 2. Rehearse: runs in a transaction, prints counts, rolls back
SUPABASE_DB_URL='postgres://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
DATABASE_URL='postgres://mycountrylist:<pw>@localhost:5433/mycountrylist' \
node scripts/migrate-from-supabase.mjs --dry-run

# 3. For real (add --replace to wipe and re-import after an earlier run)
... node scripts/migrate-from-supabase.mjs
```

Optionally set `SUPABASE_CA_CERT=/path/to/prod-ca-2021.crt` (Supabase dashboard → Database
settings → SSL) to verify Supabase's TLS certificate.
