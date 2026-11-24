// One-off data migration: Supabase Postgres -> self-hosted Postgres.
//
// Copies users (auth.users + public.profiles), their Google identities
// (auth.identities -> accounts, so Google sign-in maps back to the same user),
// country_lists and list_countries. All ids are preserved.
//
// Usage:
//   SUPABASE_DB_URL=postgres://postgres.xxx:pw@aws-0-...pooler.supabase.com:5432/postgres \
//   DATABASE_URL=postgres://mycountrylist:pw@localhost:5432/mycountrylist \
//   node scripts/migrate-from-supabase.mjs [--dry-run] [--replace]
//
//   --dry-run  do everything inside a transaction, print the report, roll back
//   --replace  wipe the target's users/lists first (for re-running a rehearsal)
//
// Run `node scripts/db-migrate.mjs` against the target first so the schema exists.
// Sessions are not copied: everyone signs in with Google once after the switch.

import pg from 'pg'

const args = new Set(process.argv.slice(2))
const DRY_RUN = args.has('--dry-run')
const REPLACE = args.has('--replace')

const { SUPABASE_DB_URL, DATABASE_URL } = process.env
if (!SUPABASE_DB_URL || !DATABASE_URL) {
  console.error('Both SUPABASE_DB_URL and DATABASE_URL must be set')
  process.exit(1)
}

// Supabase requires TLS. node-postgres lets `sslmode` in the URL override the
// `ssl` option, so strip it and configure TLS here. Supabase's CA is not in the
// default trust store: pass SUPABASE_CA_CERT=/path/to/prod-ca-2021.crt (Dashboard
// -> Database settings -> SSL) to verify it, otherwise the cert is not verified.
const sourceUrl = new URL(SUPABASE_DB_URL)
sourceUrl.searchParams.delete('sslmode')
let ssl = { rejectUnauthorized: false }
if (process.env.SUPABASE_CA_CERT) {
  const { readFileSync } = await import('node:fs')
  ssl = { ca: readFileSync(process.env.SUPABASE_CA_CERT, 'utf8') }
} else {
  console.warn('! SUPABASE_CA_CERT not set: connecting to Supabase without certificate verification')
}

const source = new pg.Client({ connectionString: sourceUrl.toString(), ssl, connectionTimeoutMillis: 15_000 })
const target = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 15_000 })

const blankToNull = (v) => (v === undefined || v === null || v === '' ? null : v)

async function main() {
  await source.connect()
  await target.connect()

  // ---------------------------------------------------------------- read
  // Read whole rows (SELECT *) for app tables so columns added in the Supabase
  // dashboard after schema.sql was written (groups, group_id, ...) come along.
  const users = (await source.query(`
    SELECT u.id, u.email, u.email_confirmed_at, u.created_at, u.updated_at,
           u.raw_user_meta_data AS meta,
           p.full_name, p.avatar_url,
           p.created_at AS profile_created_at, p.updated_at AS profile_updated_at
      FROM auth.users u
      LEFT JOIN public.profiles p ON p.id = u.id
     ORDER BY u.created_at
  `)).rows

  const identities = (await source.query(`
    SELECT user_id, provider,
           COALESCE(provider_id, identity_data->>'sub') AS provider_account_id,
           created_at, updated_at
      FROM auth.identities
  `)).rows

  const lists = (await source.query('SELECT * FROM public.country_lists ORDER BY created_at')).rows
  const countries = (await source.query('SELECT * FROM public.list_countries ORDER BY created_at')).rows

  // ---------------------------------------------------------------- write
  await target.query('BEGIN')

  const { rows: [{ n: existing }] } = await target.query('SELECT count(*)::int AS n FROM profiles')
  if (existing > 0) {
    if (!REPLACE) {
      throw new Error(`Target already has ${existing} profile(s). Re-run with --replace to wipe and re-import.`)
    }
    // Cascades to sessions, accounts, country_lists, list_countries.
    await target.query('TRUNCATE profiles CASCADE')
  }

  const skipped = { usersWithoutEmail: [], identities: {}, orphanLists: 0, orphanCountries: 0 }
  const userIds = new Set()

  for (const u of users) {
    if (!u.email) {
      skipped.usersWithoutEmail.push(u.id)
      continue
    }
    const meta = u.meta || {}
    await target.query(
      `INSERT INTO profiles (id, email, email_verified, full_name, avatar_url, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        u.id,
        u.email.toLowerCase(),
        u.email_confirmed_at !== null,
        blankToNull(u.full_name) ?? blankToNull(meta.full_name) ?? blankToNull(meta.name) ?? '',
        blankToNull(u.avatar_url) ?? blankToNull(meta.avatar_url) ?? blankToNull(meta.picture),
        u.profile_created_at ?? u.created_at,
        u.profile_updated_at ?? u.updated_at ?? u.created_at,
      ],
    )
    userIds.add(u.id)
  }

  let accountCount = 0
  for (const i of identities) {
    if (i.provider !== 'google' || !userIds.has(i.user_id) || !i.provider_account_id) {
      skipped.identities[i.provider] = (skipped.identities[i.provider] || 0) + 1
      continue
    }
    await target.query(
      `INSERT INTO accounts (user_id, account_id, provider_id, created_at, updated_at)
       VALUES ($1, $2, 'google', $3, $4)`,
      [i.user_id, i.provider_account_id, i.created_at, i.updated_at ?? i.created_at],
    )
    accountCount++
  }

  const listIds = new Set()
  for (const l of lists) {
    if (!userIds.has(l.user_id)) {
      skipped.orphanLists++
      continue
    }
    await target.query(
      `INSERT INTO country_lists
         (id, user_id, name, description, groups, is_public, is_discoverable, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)`,
      [
        l.id,
        l.user_id,
        l.name,
        l.description ?? null,
        JSON.stringify(Array.isArray(l.groups) ? l.groups : []),
        l.is_public ?? false,
        (l.is_public ?? false) && (l.is_discoverable ?? false),
        l.created_at,
        l.updated_at ?? l.created_at,
      ],
    )
    listIds.add(l.id)
  }

  for (const c of countries) {
    if (!listIds.has(c.list_id)) {
      skipped.orphanCountries++
      continue
    }
    await target.query(
      `INSERT INTO list_countries
         (id, list_id, country_code, country_name, notes, color, group_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        c.id,
        c.list_id,
        c.country_code.trim(),
        c.country_name,
        blankToNull(c.notes),
        blankToNull(c.color),
        c.group_id == null ? null : String(c.group_id),
        c.created_at,
        c.updated_at ?? c.created_at,
      ],
    )
  }

  // ---------------------------------------------------------------- verify
  const counts = (await target.query(`
    SELECT (SELECT count(*)::int FROM profiles)       AS profiles,
           (SELECT count(*)::int FROM accounts)       AS accounts,
           (SELECT count(*)::int FROM country_lists)  AS lists,
           (SELECT count(*)::int FROM list_countries) AS countries
  `)).rows[0]

  const usersWithoutGoogle = (await target.query(`
    SELECT email FROM profiles p
     WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = p.id)
  `)).rows.map((r) => r.email)

  console.log('\nSource (Supabase)')
  console.table({ users: users.length, identities: identities.length, lists: lists.length, countries: countries.length })
  console.log('Target (new Postgres)')
  console.table(counts)

  if (skipped.usersWithoutEmail.length) console.warn(`! Skipped ${skipped.usersWithoutEmail.length} user(s) without email`, skipped.usersWithoutEmail)
  if (Object.keys(skipped.identities).length) console.warn('! Skipped non-Google/orphan identities by provider:', skipped.identities)
  if (skipped.orphanLists) console.warn(`! Skipped ${skipped.orphanLists} list(s) whose user was not migrated`)
  if (skipped.orphanCountries) console.warn(`! Skipped ${skipped.orphanCountries} country row(s) whose list was not migrated`)
  if (usersWithoutGoogle.length) {
    console.warn(`! ${usersWithoutGoogle.length} user(s) have no Google account link; they will be linked by email on first Google sign-in:`, usersWithoutGoogle)
  }

  if (DRY_RUN) {
    await target.query('ROLLBACK')
    console.log('\nDry run: rolled back, nothing was written.')
  } else {
    await target.query('COMMIT')
    console.log(`\nDone. Migrated ${counts.profiles} users (${accountCount} Google links), ${counts.lists} lists, ${counts.countries} countries.`)
  }
}

try {
  await main()
} catch (err) {
  await target.query('ROLLBACK').catch(() => {})
  console.error('\nMigration failed, nothing was written:', err.message)
  process.exitCode = 1
} finally {
  await source.end().catch(() => {})
  await target.end().catch(() => {})
}
