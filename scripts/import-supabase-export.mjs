// Step 2 of the Supabase migration: load the JSON from export-supabase.mjs into SQLite.
//
// Copies users (auth users + profiles), their Google identities (-> accounts, so
// Google sign-in maps back to the same user), lists and countries. All ids are kept.
// Sessions are not copied: everyone signs in with Google once after the switch.
//
//   DATABASE_PATH=storage/development.sqlite3 \
//   node scripts/import-supabase-export.mjs [.data/supabase-export.json | -] [--dry-run] [--replace]
//
//   Pass `-` to read the export from stdin, e.g. into the production container:
//   ssh <server> docker exec -i <app-container> node scripts/import-supabase-export.mjs - < .data/supabase-export.json
//
//   --dry-run  import inside a transaction, print the report, roll back
//   --replace  wipe existing users/lists first (to re-import a fresh export)
//
// Run scripts/db-migrate.mjs first so the schema exists.

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const REPLACE = args.includes('--replace')
const file = args.find((a) => !a.startsWith('--')) || '.data/supabase-export.json'
const dbPath = process.env.DATABASE_PATH || 'storage/development.sqlite3'

const data = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'))

const blankToNull = (v) => (v === undefined || v === null || v === '' ? null : v)
// Supabase timestamps look like 2026-01-09T12:34:56.123456+00:00; store them the
// way Better Auth does (Date#toISOString) so every table uses one format.
const iso = (v, fallback = null) => (v ? new Date(v).toISOString() : fallback)
const now = new Date().toISOString()

const db = new Database(dbPath, { fileMustExist: true })
db.pragma('foreign_keys = ON')
db.pragma('busy_timeout = 10000')

const insertProfile = db.prepare(`
  INSERT INTO profiles (id, email, email_verified, full_name, avatar_url, created_at, updated_at)
  VALUES (@id, @email, @email_verified, @full_name, @avatar_url, @created_at, @updated_at)`)
const insertAccount = db.prepare(`
  INSERT INTO accounts (id, user_id, account_id, provider_id, created_at, updated_at)
  VALUES (@id, @user_id, @account_id, 'google', @created_at, @updated_at)`)
const insertList = db.prepare(`
  INSERT INTO country_lists (id, user_id, name, description, groups, is_public, is_discoverable, created_at, updated_at)
  VALUES (@id, @user_id, @name, @description, @groups, @is_public, @is_discoverable, @created_at, @updated_at)`)
const insertCountry = db.prepare(`
  INSERT INTO list_countries (id, list_id, country_code, country_name, notes, color, group_id, created_at, updated_at)
  VALUES (@id, @list_id, @country_code, @country_name, @notes, @color, @group_id, @created_at, @updated_at)`)

const report = { skipped: [], restoredGroups: [], usersWithoutGoogle: [] }

const run = db.transaction(() => {
  const existing = db.prepare('SELECT count(*) FROM profiles').pluck().get()
  if (existing > 0) {
    if (!REPLACE) throw new Error(`${dbPath} already has ${existing} profile(s). Re-run with --replace to wipe and re-import.`)
    db.exec('DELETE FROM profiles') // cascades to sessions, accounts, lists, countries
  }

  const profilesById = new Map(data.profiles.map((p) => [p.id, p]))
  const userIds = new Set()

  for (const u of data.users) {
    if (!u.email) {
      report.skipped.push(`user ${u.id}: no email`)
      continue
    }
    const p = profilesById.get(u.id) ?? {}
    const meta = u.user_metadata ?? {}
    insertProfile.run({
      id: u.id,
      email: u.email.toLowerCase(),
      email_verified: u.email_confirmed_at ? 1 : 0,
      full_name: blankToNull(p.full_name) ?? blankToNull(meta.full_name) ?? blankToNull(meta.name) ?? '',
      avatar_url: blankToNull(p.avatar_url) ?? blankToNull(meta.avatar_url) ?? blankToNull(meta.picture),
      created_at: iso(p.created_at ?? u.created_at, now),
      updated_at: iso(p.updated_at ?? u.updated_at ?? u.created_at, now),
    })
    userIds.add(u.id)

    // Prefer the identity record; fall back to the Google sub kept in user_metadata.
    const google = u.identities?.find((i) => i.provider === 'google' && i.provider_account_id)
    const sub = google?.provider_account_id ?? (u.app_metadata?.providers?.includes('google') ? blankToNull(meta.sub ?? meta.provider_id) : null)
    if (sub) {
      insertAccount.run({
        id: randomUUID(),
        user_id: u.id,
        account_id: String(sub),
        created_at: iso(google?.created_at ?? u.created_at, now),
        updated_at: iso(google?.updated_at ?? u.updated_at, now),
      })
    } else {
      report.usersWithoutGoogle.push(u.email)
    }
  }

  // Groups as db/migrations/007_country_colors.sql keeps them: 6-digit hex colors, and
  // a group for every group_id a country uses. A group deleted in Supabase while
  // countries were still in it comes back as "Restored group" (ungrouping could
  // collide with the country's ungrouped row).
  const hexOrDefault = (color) =>
    typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : '#ef4444'
  const groupsOf = (l) => {
    const groups = (Array.isArray(l.groups) ? l.groups : [])
      .map((g) => ({ ...g, id: String(g?.id), color: hexOrDefault(g?.color) }))
    for (const c of data.list_countries) {
      const groupId = c.group_id == null ? null : String(c.group_id)
      if (c.list_id !== l.id || !groupId || groups.some((g) => g.id === groupId)) continue
      groups.push({ id: groupId, name: 'Restored group', color: hexOrDefault(c.color) })
      report.restoredGroups.push(`list ${l.id}: group ${groupId}`)
    }
    return groups
  }

  const listIds = new Set()
  for (const l of data.country_lists) {
    if (!userIds.has(l.user_id)) {
      report.skipped.push(`list ${l.id}: owner not migrated`)
      continue
    }
    const isPublic = l.is_public ? 1 : 0
    insertList.run({
      id: l.id,
      user_id: l.user_id,
      name: l.name,
      description: blankToNull(l.description),
      groups: JSON.stringify(groupsOf(l)),
      is_public: isPublic,
      is_discoverable: isPublic && l.is_discoverable ? 1 : 0,
      created_at: iso(l.created_at, now),
      updated_at: iso(l.updated_at ?? l.created_at, now),
    })
    listIds.add(l.id)
  }

  for (const c of data.list_countries) {
    if (!listIds.has(c.list_id)) {
      report.skipped.push(`country ${c.id}: list not migrated`)
      continue
    }
    insertCountry.run({
      id: c.id,
      list_id: c.list_id,
      country_code: String(c.country_code).trim().toUpperCase(),
      country_name: c.country_name,
      notes: blankToNull(c.notes),
      // Triggers in 007 set the color from the group (or the default) whatever is passed
      color: null,
      group_id: c.group_id == null ? null : String(c.group_id),
      created_at: iso(c.created_at, now),
      updated_at: iso(c.updated_at ?? c.created_at, now),
    })
  }

  const counts = db.prepare(`
    SELECT (SELECT count(*) FROM profiles)       AS profiles,
           (SELECT count(*) FROM accounts)       AS google_accounts,
           (SELECT count(*) FROM country_lists)  AS lists,
           (SELECT count(*) FROM list_countries) AS countries`).get()

  console.log(`Export from ${data.source} at ${data.exported_at}`)
  console.table({
    users: { exported: data.users.length, imported: counts.profiles },
    lists: { exported: data.country_lists.length, imported: counts.lists },
    countries: { exported: data.list_countries.length, imported: counts.countries },
  })
  console.log(`Google accounts linked: ${counts.google_accounts}`)
  if (report.skipped.length) console.warn('! Skipped:', report.skipped)
  if (report.restoredGroups.length) {
    console.warn('! Groups deleted while countries were still in them, restored as "Restored group":', report.restoredGroups)
  }
  if (report.usersWithoutGoogle.length) {
    console.warn('! No Google id found; these users get linked by email on first sign-in:', report.usersWithoutGoogle)
  }

  if (DRY_RUN) throw Object.assign(new Error('dry run'), { dryRun: true })
})

try {
  run()
  console.log(`\nImported into ${dbPath}`)
} catch (err) {
  if (err.dryRun) {
    console.log('\nDry run: rolled back, nothing was written.')
  } else {
    console.error(`\nImport failed, nothing was written: ${err.message}`)
    process.exitCode = 1
  }
} finally {
  db.close()
}
