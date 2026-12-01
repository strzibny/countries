import { describe, expect, test } from 'vitest'
import { DEFAULT_COLOR, type UnsavedCountrySelection } from '@/types/database'
import { addSelection, setSelectionGroup, toggleCountryGroup, withDerivedColors } from '@/lib/selections'

const a = { id: 'a', name: 'A', color: '#22c55e' }
const b = { id: 'b', name: 'B', color: '#3b82f6' }
const row = (country_code: string, group_id: string | null, color: string, region_code: string | null = null):
  UnsavedCountrySelection => ({ country_code, region_code, country_name: country_code, notes: '', color, group_id })

describe('the editor gives countries their group’s color', () => {
  test('adding to a group, or to none', () => {
    expect(addSelection([], { countryCode: 'FR', countryName: 'France' }, a)[0].color).toBe(a.color)
    expect(addSelection([], { countryCode: 'FR', countryName: 'France' }, null)[0].color).toBe(DEFAULT_COLOR)
  })
  test('moving between groups, or out of one', () => {
    const list = [row('FR', 'a', a.color)]
    expect(setSelectionGroup(list, 'FR@a', b)[0]).toMatchObject({ group_id: 'b', color: b.color })
    expect(setSelectionGroup(list, 'FR@a', null)[0]).toMatchObject({ group_id: null, color: DEFAULT_COLOR })
  })
  test('moving the US moves its states, recolored', () => {
    const list = [row('US', 'a', a.color), row('US', 'a', a.color, 'US-TX')]
    expect(setSelectionGroup(list, 'US@a', b).map((s) => [s.region_code, s.group_id, s.color]))
      .toEqual([[null, 'b', b.color], ['US-TX', 'b', b.color]])
  })
})

describe('withDerivedColors (selections saved by older versions)', () => {
  test('replaces colors of their own with the group’s or the default', () => {
    const fixed = withDerivedColors([row('FR', 'a', '#000000'), row('DE', null, '#3b82f6'), row('IT', null, '#fb923c')], [a])
    expect(fixed.map((s) => s.color)).toEqual([a.color, DEFAULT_COLOR, DEFAULT_COLOR])
  })
  test('ungroups selections whose group is gone, dropping one that is then a duplicate', () => {
    const fixed = withDerivedColors([row('FR', 'gone', '#000000'), row('US', null, DEFAULT_COLOR), row('US', 'gone', a.color)], [a])
    expect(fixed).toEqual([row('FR', null, DEFAULT_COLOR), row('US', null, DEFAULT_COLOR)])
  })
  test('keeps selections that are already right as they are', () => {
    const list = [row('FR', 'a', a.color)]
    expect(withDerivedColors(list, [a])[0]).toBe(list[0])
  })
})

describe('globeColors (what the globe draws)', () => {
  test('one color per area, or each of its groups’ colors in list order for stripes', async () => {
    const { globeColors } = await import('@/lib/selections')
    const colors = globeColors([
      row('FR', 'a', a.color),
      row('US', 'b', b.color), row('US', 'a', a.color), row('US', 'b', b.color, 'US-TX'), row('US', 'a', a.color, 'US-TX'),
      row('DE', null, DEFAULT_COLOR),
    ])
    expect(colors).toEqual({ FR: [a.color], US: [b.color, a.color], 'US-TX': [b.color, a.color], DE: [DEFAULT_COLOR] })
  })
})

describe('colorForEntry', () => {
  test('unpicked states of a striped US get a light tint of each stripe color', async () => {
    const { colorForEntry, GLOBE } = await import('@/components/globe/globe-theme')
    const colors = { US: [a.color, b.color], 'US-TX': [a.color] }
    const selected = new Set(['US', 'US-TX'])
    const withRegions = new Set(['US'])
    expect(colorForEntry({ key: 'US-TX', code: 'US', region: {} }, selected, colors, withRegions)).toEqual([a.color])
    const unpicked = colorForEntry({ key: 'US-CA', code: 'US', region: {} }, selected, colors, withRegions)
    expect(unpicked).toHaveLength(2)
    expect(unpicked).not.toContain(a.color)
    expect(colorForEntry({ key: 'FR', code: 'FR', region: null }, selected, colors, withRegions)).toEqual([GLOBE.land])
  })
})

describe('toggleCountryGroup (clicking a country)', () => {
  const fr = { countryCode: 'FR', countryName: 'FR' }
  const groupsOf = (list: UnsavedCountrySelection[]) => list.map((s) => [s.group_id, s.color])

  test('adds the country to a group, and to more groups, each in its color', () => {
    let list = toggleCountryGroup([], fr, a)
    list = toggleCountryGroup(list, fr, b)
    expect(groupsOf(list)).toEqual([['a', a.color], ['b', b.color]])
  })
  test('takes it out of only that group; out of its last group, it’s gone', () => {
    let list = [row('FR', 'a', a.color), row('FR', 'b', b.color)]
    list = toggleCountryGroup(list, fr, a)
    expect(groupsOf(list)).toEqual([['b', b.color]])
    expect(toggleCountryGroup(list, fr, b)).toEqual([])
  })
  test('“No group” and groups exclude each other', () => {
    const ungrouped = [row('FR', null, DEFAULT_COLOR)]
    expect(groupsOf(toggleCountryGroup(ungrouped, fr, a))).toEqual([['a', a.color]])
    const grouped = [row('FR', 'a', a.color), row('FR', 'b', b.color)]
    expect(groupsOf(toggleCountryGroup(grouped, fr, null))).toEqual([[null, DEFAULT_COLOR]])
  })
  test('a new row keeps the country’s notes; other countries are untouched', () => {
    const list = [{ ...row('FR', 'a', a.color), notes: 'Paris' }, row('DE', 'a', a.color)]
    const next = toggleCountryGroup(list, fr, b)
    expect(next.find((s) => s.group_id === 'b' && s.country_code === 'FR')?.notes).toBe('Paris')
    expect(next.filter((s) => s.country_code === 'DE')).toEqual([row('DE', 'a', a.color)])
  })
  test('taking the US out of a group takes its states there along', () => {
    const us = { countryCode: 'US', countryName: 'US' }
    const list = [row('US', 'a', a.color), row('US', 'a', a.color, 'US-TX'), row('US', 'b', b.color)]
    expect(toggleCountryGroup(list, us, a)).toEqual([row('US', 'b', b.color)])
  })
})
