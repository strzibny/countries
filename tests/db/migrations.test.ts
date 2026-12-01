// Existing data is brought in line with the rules when 006 and 007 run.
import { describe, expect, test } from 'vitest'
import { DEFAULT_COLOR } from '@/types/database'
import { memoryDb, migrate, migrationFiles } from '../helpers/migrate'
import { seeder } from '../helpers/seed'

const OLD = '2026-01-01T00:00:00.000Z'

/** A database migrated up to (not including) `version`, seeded, then migrated the rest of the way. */
function migrateAcross(version: string, seed: (s: ReturnType<typeof seeder>) => void) {
  const db = memoryDb((f) => f < version)
  const s = seeder(db)
  seed(s)
  migrate(db, (f) => f >= version)
  return { db, s }
}

test('every migration applies to an empty database', () => {
  expect(migrationFiles().length).toBeGreaterThanOrEqual(7)
  expect(() => memoryDb()).not.toThrow()
})

describe('007_country_colors', () => {
  test('gives countries their group’s color, or the default, without touching updated_at', () => {
    let ids: Record<string, string> = {}
    let list = ''
    const { s } = migrateAcross('007', (s) => {
      list = s.list([{ id: 'a', color: '#22c55e' }])
      ids = {
        grouped: s.country(list, { code: 'FR', group: 'a', color: '#000000', updatedAt: OLD }),
        ownColor: s.country(list, { code: 'ES', color: '#fb923c', updatedAt: OLD }),
        noColor: s.country(list, { code: 'PT', color: null, updatedAt: OLD }),
        oldBlue: s.country(list, { code: 'IT', color: '#3b82f6', updatedAt: OLD }),
      }
    })
    expect(s.row(ids.grouped)).toMatchObject({ color: '#22c55e', updated_at: OLD })
    for (const id of [ids.ownColor, ids.noColor, ids.oldBlue]) {
      expect(s.row(id)).toMatchObject({ color: DEFAULT_COLOR, group_id: null, updated_at: OLD })
    }
  })

  test('makes group colors 6-digit lowercase hex, defaulting anything else', () => {
    let list = ''
    let fr = ''
    const { s } = migrateAcross('007', (s) => {
      list = s.list([
        { id: 'upper', color: '#22C55E' },
        { id: 'named', color: 'green' },
        { id: 'short', color: '#0f0' },
        { id: 'missing', color: null },
      ])
      fr = s.country(list, { code: 'FR', group: 'named', color: 'green' })
    })
    expect(s.groups(list).map((g) => g.color)).toEqual(['#22c55e', DEFAULT_COLOR, DEFAULT_COLOR, DEFAULT_COLOR])
    expect(s.row(fr)?.color).toBe(DEFAULT_COLOR)
  })

  test('restores a deleted group its countries still point to, so the list stays editable', () => {
    let list = ''
    let ids: Record<string, string> = {}
    const { s } = migrateAcross('007', (s) => {
      list = s.list([{ id: 'a', color: '#22c55e' }])
      ids = {
        mn: s.country(list, { code: 'MN', group: 'gone', color: '#A855F7' }),
        // The US both ungrouped and in the deleted group: ungrouping would collide
        usUngrouped: s.country(list, { code: 'US' }),
        usGone: s.country(list, { code: 'US', group: 'gone2', color: null }),
        tx: s.country(list, { code: 'US', region: 'US-TX', group: 'gone2' }),
      }
    })
    expect(s.groups(list)).toEqual([
      { id: 'a', name: 'A', color: '#22c55e' },
      { id: 'gone', name: 'Restored group', color: '#a855f7' },
      { id: 'gone2', name: 'Restored group', color: DEFAULT_COLOR },
    ])
    expect(s.row(ids.mn)).toMatchObject({ group_id: 'gone', color: '#a855f7' })
    expect(s.row(ids.usGone)).toMatchObject({ group_id: 'gone2' })
    expect(s.row(ids.tx)).toMatchObject({ group_id: 'gone2' })
    // Editing the groups works again (removing an unused group, keeping the restored ones)
    s.setGroups(list, s.groups(list).filter((g) => g.id !== 'a'))
    expect(s.groups(list).map((g) => g.id)).toEqual(['gone', 'gone2'])
  })

  test('leaves lists that are already consistent as they are', () => {
    let list = ''
    let fr = ''
    const { s } = migrateAcross('007', (s) => {
      list = s.list([{ id: 'a', name: 'Team', color: '#22c55e' }])
      fr = s.country(list, { code: 'FR', group: 'a', color: '#22c55e', updatedAt: OLD })
    })
    expect(s.groups(list)).toEqual([{ id: 'a', name: 'Team', color: '#22c55e' }])
    expect(s.row(fr)).toMatchObject({ color: '#22c55e', updated_at: OLD })
  })
})

test('006_group_colors gives grouped countries their group’s color', () => {
  let list = ''
  let fr = ''
  const db = memoryDb((f) => f < '006')
  const s = seeder(db)
  list = s.list([{ id: 'a', color: '#22c55e' }])
  fr = s.country(list, { code: 'FR', group: 'a', color: DEFAULT_COLOR, updatedAt: OLD })
  migrate(db, (f) => f.startsWith('006'))
  expect(s.row(fr)).toMatchObject({ color: '#22c55e', updated_at: OLD })
})
