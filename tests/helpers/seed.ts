import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface SeedGroup { id: string; name?: string; color?: string | null }

/** Raw rows, bypassing the API, for testing what the database itself allows. */
export function seeder(db: Database.Database) {
  const userId = randomUUID()
  db.prepare('INSERT INTO profiles (id, email) VALUES (?, ?)').run(userId, `${userId}@example.test`)

  return {
    list(groups: SeedGroup[] = []) {
      const id = randomUUID()
      db.prepare('INSERT INTO country_lists (id, user_id, name, groups) VALUES (?, ?, ?, ?)')
        .run(id, userId, 'List', JSON.stringify(groups.map((g) => ({ name: g.id.toUpperCase(), ...g }))))
      return id
    },
    country(listId: string, row: { code: string; group?: string | null; color?: string | null; region?: string; updatedAt?: string }) {
      const id = randomUUID()
      db.prepare(`INSERT INTO list_countries (id, list_id, country_code, region_code, country_name, color, group_id, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, coalesce(?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`)
        .run(id, listId, row.code, row.region ?? null, row.code, row.color ?? null, row.group ?? null, row.updatedAt ?? null)
      return id
    },
    setGroups(listId: string, groups: SeedGroup[]) {
      db.prepare('UPDATE country_lists SET groups = ? WHERE id = ?')
        .run(JSON.stringify(groups.map((g) => ({ name: g.id.toUpperCase(), ...g }))), listId)
    },
    row(countryId: string) {
      return db.prepare('SELECT * FROM list_countries WHERE id = ?').get(countryId) as
        { color: string | null; group_id: string | null; updated_at: string } | undefined
    },
    groups(listId: string) {
      const row = db.prepare('SELECT groups FROM country_lists WHERE id = ?').get(listId) as { groups: string }
      return JSON.parse(row.groups) as { id: string; name: string; color: string }[]
    },
  }
}
