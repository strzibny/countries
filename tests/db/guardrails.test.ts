// The rules db/migrations/007_country_colors.sql enforces in the database itself,
// whatever code writes the rows. The API checks the same rules first (tests/api).
import { beforeEach, describe, expect, test } from 'vitest'
import type Database from 'better-sqlite3'
import { DEFAULT_COLOR } from '@/types/database'
import { memoryDb } from '../helpers/migrate'
import { seeder } from '../helpers/seed'

const GREEN = '#22c55e'
const BLUE = '#3b82f6'

let db: Database.Database
let seed: ReturnType<typeof seeder>
let listId: string

beforeEach(() => {
  db = memoryDb()
  seed = seeder(db)
  listId = seed.list([{ id: 'a', color: GREEN }, { id: 'b', color: BLUE }])
})

describe('group_id must be one of the list’s groups', () => {
  test('inserting a country into an unknown group fails', () => {
    expect(() => seed.country(listId, { code: 'FR', group: 'nope' })).toThrow(/not a group of the list/)
  })

  test('a group of another list does not count', () => {
    const other = seed.list([{ id: 'other', color: GREEN }])
    expect(() => seed.country(listId, { code: 'FR', group: 'other' })).toThrow(/not a group of the list/)
    expect(() => seed.country(other, { code: 'FR', group: 'other' })).not.toThrow()
  })

  test('moving a country into an unknown group fails', () => {
    const fr = seed.country(listId, { code: 'FR', group: 'a' })
    expect(() => db.prepare("UPDATE list_countries SET group_id = 'nope' WHERE id = ?").run(fr))
      .toThrow(/not a group of the list/)
    expect(seed.row(fr)?.group_id).toBe('a')
  })

  test('moving a country to another list whose groups lack its group fails', () => {
    const other = seed.list([])
    const fr = seed.country(listId, { code: 'FR', group: 'a' })
    expect(() => db.prepare('UPDATE list_countries SET list_id = ? WHERE id = ?').run(other, fr))
      .toThrow(/not a group of the list/)
  })
})

describe('countries have no color of their own', () => {
  test('a country in a group gets the group’s color, whatever color is inserted', () => {
    expect(seed.row(seed.country(listId, { code: 'FR', group: 'a', color: '#000000' }))?.color).toBe(GREEN)
    expect(seed.row(seed.country(listId, { code: 'DE', group: 'a', color: null }))?.color).toBe(GREEN)
  })

  test('a country outside a group gets the default color, whatever color is inserted', () => {
    expect(seed.row(seed.country(listId, { code: 'FR', color: '#123456' }))?.color).toBe(DEFAULT_COLOR)
    expect(seed.row(seed.country(listId, { code: 'DE', color: null }))?.color).toBe(DEFAULT_COLOR)
  })

  test('changing a country’s color is undone', () => {
    const grouped = seed.country(listId, { code: 'FR', group: 'a' })
    const ungrouped = seed.country(listId, { code: 'DE' })
    db.prepare("UPDATE list_countries SET color = '#000000'").run()
    db.prepare('UPDATE list_countries SET color = NULL').run()
    expect(seed.row(grouped)?.color).toBe(GREEN)
    expect(seed.row(ungrouped)?.color).toBe(DEFAULT_COLOR)
  })

  test('moving a country between groups, or out of one, changes its color', () => {
    const fr = seed.country(listId, { code: 'FR', group: 'a' })
    db.prepare("UPDATE list_countries SET group_id = 'b' WHERE id = ?").run(fr)
    expect(seed.row(fr)?.color).toBe(BLUE)
    db.prepare('UPDATE list_countries SET group_id = NULL WHERE id = ?').run(fr)
    expect(seed.row(fr)?.color).toBe(DEFAULT_COLOR)
  })

  test('recoloring a group recolors its countries, states included, and only those', () => {
    const fr = seed.country(listId, { code: 'FR', group: 'a' })
    const us = seed.country(listId, { code: 'US', group: 'a' })
    const tx = seed.country(listId, { code: 'US', region: 'US-TX', group: 'a' })
    const de = seed.country(listId, { code: 'DE', group: 'b' })
    const it = seed.country(listId, { code: 'IT' })
    seed.setGroups(listId, [{ id: 'a', color: '#14B8A6' }, { id: 'b', color: BLUE }])
    for (const id of [fr, us, tx]) expect(seed.row(id)?.color).toBe('#14b8a6')
    expect(seed.row(de)?.color).toBe(BLUE)
    expect(seed.row(it)?.color).toBe(DEFAULT_COLOR)
  })

  test('a group color in uppercase is stored lowercase on its countries', () => {
    const list = seed.list([{ id: 'a', color: '#22C55E' }])
    expect(seed.row(seed.country(list, { code: 'FR', group: 'a' }))?.color).toBe(GREEN)
  })
})

describe('a group with countries can’t be removed', () => {
  test('removing it fails and leaves the groups as they were', () => {
    seed.country(listId, { code: 'FR', group: 'a' })
    expect(() => seed.setGroups(listId, [{ id: 'b', color: BLUE }])).toThrow(/still has countries/)
    expect(seed.groups(listId).map((g) => g.id)).toEqual(['a', 'b'])
  })

  test('an empty group can be removed, and groups can be renamed or reordered', () => {
    seed.country(listId, { code: 'FR', group: 'a' })
    seed.setGroups(listId, [{ id: 'a', name: 'Renamed', color: GREEN }])
    expect(seed.groups(listId)).toEqual([{ id: 'a', name: 'Renamed', color: GREEN }])
  })

  test('after its countries are moved out, it can be removed', () => {
    const fr = seed.country(listId, { code: 'FR', group: 'a' })
    db.prepare("UPDATE list_countries SET group_id = 'b' WHERE id = ?").run(fr)
    seed.setGroups(listId, [{ id: 'b', color: BLUE }])
    expect(seed.groups(listId).map((g) => g.id)).toEqual(['b'])
  })

  test('deleting the list still deletes its countries', () => {
    seed.country(listId, { code: 'FR', group: 'a' })
    seed.country(listId, { code: 'DE' })
    db.prepare('DELETE FROM country_lists WHERE id = ?').run(listId)
    expect(db.prepare('SELECT count(*) AS n FROM list_countries').get()).toEqual({ n: 0 })
  })
})
