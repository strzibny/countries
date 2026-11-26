// Step 1 of the Supabase migration: download everything into one JSON file.
//
// Uses the Supabase HTTP APIs with the service role key (no DB password needed):
// auth users + Google identities, profiles, country_lists, list_countries.
//
//   node --env-file=.env scripts/export-supabase.mjs [out=.data/supabase-export.json]
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
// The output contains users' emails: it is written to the gitignored .data/ dir.
// Step 2: scripts/import-supabase-export.mjs

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set')
  process.exit(1)
}
const out = process.argv[2] || '.data/supabase-export.json'
const headers = { apikey: key, Authorization: `Bearer ${key}` }

async function get(pathAndQuery) {
  const res = await fetch(`${url}${pathAndQuery}`, { headers })
  if (!res.ok) throw new Error(`GET ${pathAndQuery} -> ${res.status} ${await res.text()}`)
  return res.json()
}

// PostgREST caps responses (1000 rows by default), so page through.
async function table(name) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const page = await get(`/rest/v1/${name}?select=*&order=created_at.asc&limit=1000&offset=${offset}`)
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}

async function authUsers() {
  const users = []
  for (let page = 1; ; page++) {
    const { users: batch } = await get(`/auth/v1/admin/users?page=${page}&per_page=1000`)
    users.push(...batch)
    if (batch.length < 1000) break
  }
  // The list endpoint omits identities; the per-user endpoint includes them.
  for (const u of users) {
    const full = await get(`/auth/v1/admin/users/${u.id}`)
    u.identities = full.identities ?? []
  }
  return users
}

const data = {
  exported_at: new Date().toISOString(),
  source: new URL(url).host,
  users: (await authUsers()).map((u) => ({
    id: u.id,
    email: u.email,
    email_confirmed_at: u.email_confirmed_at ?? null,
    created_at: u.created_at,
    updated_at: u.updated_at,
    user_metadata: u.user_metadata ?? {},
    app_metadata: u.app_metadata ?? {},
    identities: (u.identities ?? []).map((i) => ({
      provider: i.provider,
      // Google "sub": identity.id on current Supabase, identity_data.sub on older ones
      provider_account_id: i.identity_data?.sub ?? i.id ?? null,
      created_at: i.created_at,
      updated_at: i.updated_at,
    })),
  })),
  profiles: await table('profiles'),
  country_lists: await table('country_lists'),
  list_countries: await table('list_countries'),
}

await mkdir(path.dirname(out), { recursive: true })
await writeFile(out, JSON.stringify(data, null, 2), { mode: 0o600 })

console.log(`Wrote ${out}`)
console.table({
  users: data.users.length,
  identities: data.users.reduce((n, u) => n + u.identities.length, 0),
  profiles: data.profiles.length,
  country_lists: data.country_lists.length,
  list_countries: data.list_countries.length,
})
