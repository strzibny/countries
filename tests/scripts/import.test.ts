// scripts/import-supabase-export.mjs on a database with the 007 guardrails in place
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, expect, test } from 'vitest'
import { DEFAULT_COLOR } from '@/types/database'

const dir = mkdtempSync(path.join(tmpdir(), 'mycountrylist-import-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const user = '11111111-1111-4111-8111-111111111111'
const list = '22222222-2222-4222-8222-222222222222'
const country = (n: number, country_code: string, group_id: string | null, color: string | null) => ({
  id: `33333333-3333-4333-8333-00000000000${n}`, list_id: list, country_code, country_name: country_code,
  notes: '', color, group_id, created_at: '2025-06-01T00:00:00+00:00',
})

test('imports groups and countries consistently, restoring deleted groups', () => {
  const dbPath = path.join(dir, 'import.sqlite3')
  const exportPath = path.join(dir, 'export.json')
  const env = { ...process.env, DATABASE_PATH: dbPath }
  execFileSync(process.execPath, ['scripts/db-migrate.mjs'], { env, stdio: 'pipe' })
  writeFileSync(exportPath, JSON.stringify({
    users: [{ id: user, email: 'Someone@Example.test', created_at: '2025-06-01T00:00:00+00:00' }],
    profiles: [],
    country_lists: [{
      id: list, user_id: user, name: 'Trips', is_public: false, created_at: '2025-06-01T00:00:00+00:00',
      groups: [{ id: 'a', name: 'Visited', color: '#22C55E' }, { id: 'b', name: 'Next', color: 'blue' }],
    }],
    list_countries: [
      country(1, 'FR', 'a', '#000000'),
      country(2, 'DE', null, '#3b82f6'), // the old default
      country(3, 'MN', 'deleted', '#A855F7'),
      country(4, 'US', null, null),
      country(5, 'US', 'deleted', '#A855F7'), // would collide with the ungrouped US if ungrouped
    ],
  }))

  const output = execFileSync(process.execPath, ['scripts/import-supabase-export.mjs', exportPath], {
    env, stdio: 'pipe', encoding: 'utf8',
  })
  expect(output).toContain('Imported into')

  const db = new Database(dbPath, { readonly: true })
  const groups = JSON.parse((db.prepare('SELECT groups FROM country_lists').get() as { groups: string }).groups)
  const rows = db.prepare('SELECT country_code, group_id, color FROM list_countries ORDER BY id').all()
  db.close()

  expect(groups).toEqual([
    { id: 'a', name: 'Visited', color: '#22c55e' },
    { id: 'b', name: 'Next', color: DEFAULT_COLOR },
    { id: 'deleted', name: 'Restored group', color: '#a855f7' },
  ])
  expect(rows).toEqual([
    { country_code: 'FR', group_id: 'a', color: '#22c55e' },
    { country_code: 'DE', group_id: null, color: DEFAULT_COLOR },
    { country_code: 'MN', group_id: 'deleted', color: '#a855f7' },
    { country_code: 'US', group_id: null, color: DEFAULT_COLOR },
    { country_code: 'US', group_id: 'deleted', color: '#a855f7' },
  ])
})
