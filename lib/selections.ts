// Pure edits on a list of selections, shared by the unsaved selection (localStorage)
// and the list editor. Rows are identified by rowKey() ('FR', 'US@<group>',
// 'US-TX@<group>'); see lib/regions.ts for how countries with regions work per group.

import { CountryGroup, DEFAULT_COLOR, UnsavedCountrySelection } from '@/types/database'
import { removeSelection, rowKey, rowKeyOf } from '@/lib/regions'
import type { Palette } from '@/components/globe/globe-theme'

/** Something to add: a country, or a region of a country. */
export interface SelectionTarget {
  countryCode: string
  countryName: string
  region?: { code: string; name: string }
  /** Zoom into the country to pick its regions once the group is chosen. */
  focusAfter?: boolean
}

export const targetName = (t: SelectionTarget) => t.region?.name ?? t.countryName

export function hasSelection(list: UnsavedCountrySelection[], key: string) {
  return list.some((s) => rowKey(s) === key)
}

/** Add a country or region to a group. A region brings its country along into that group if missing. */
export function addSelection(
  list: UnsavedCountrySelection[],
  target: SelectionTarget,
  group: CountryGroup | null,
  notes: { country?: string; region?: string } = {},
): UnsavedCountrySelection[] {
  const groupId = group?.id ?? null
  const make = (region_code: string | null, country_name: string, rowNotes = ''): UnsavedCountrySelection => ({
    country_code: target.countryCode,
    region_code,
    country_name,
    notes: rowNotes,
    color: group?.color || DEFAULT_COLOR,
    group_id: groupId,
  })
  let next = list
  if (!hasSelection(next, rowKeyOf(target.countryCode, null, groupId))) {
    next = [...next, make(null, target.countryName, notes.country)]
  }
  if (target.region && !hasSelection(next, rowKeyOf(target.countryCode, target.region.code, groupId))) {
    next = [...next, make(target.region.code, target.region.name, notes.region)]
  }
  return next
}

export { removeSelection }

export function updateSelection(
  list: UnsavedCountrySelection[],
  key: string,
  change: Partial<Pick<UnsavedCountrySelection, 'notes' | 'group_id' | 'color'>>,
): UnsavedCountrySelection[] {
  return list.map((s) => (rowKey(s) === key ? { ...s, ...change } : s))
}

/**
 * Move a row to a group (or none), taking the group's color. Moving a country row moves
 * it with its regions of that group, and moving a region adds the country to the new
 * group. Rows already in the target group are kept as they are (the moved copy is dropped).
 */
export function setSelectionGroup(list: UnsavedCountrySelection[], key: string, group: CountryGroup | null) {
  const row = list.find((s) => rowKey(s) === key)
  if (!row) return list
  const sameGroup = (s: UnsavedCountrySelection) =>
    s.country_code === row.country_code && (s.group_id ?? null) === (row.group_id ?? null)
  const moving = row.region_code ? [row] : list.filter(sameGroup)
  const countryName = list.find((s) => sameGroup(s) && !s.region_code)?.country_name ?? row.country_code
  let next = list.filter((s) => !moving.includes(s))
  for (const s of moving) {
    next = addSelection(next, {
      countryCode: s.country_code,
      countryName,
      region: s.region_code ? { code: s.region_code, name: s.country_name } : undefined,
    }, group, s.region_code ? { region: s.notes } : { country: s.notes })
  }
  return next
}

/** Groups a country is in (null for its ungrouped row), in list order. */
export function groupsOfCountry(list: UnsavedCountrySelection[], countryCode: string): (string | null)[] {
  return list.filter((s) => s.country_code === countryCode && !s.region_code).map((s) => s.group_id ?? null)
}

/**
 * Put a country in a group, or take it out of that group (with its regions there).
 * "No group" and groups exclude each other: joining a group drops the ungrouped row,
 * and choosing no group takes the country out of all its groups. A new row keeps the
 * notes of the country's other row, if any.
 */
export function toggleCountryGroup(
  list: UnsavedCountrySelection[],
  target: { countryCode: string; countryName: string },
  group: CountryGroup | null,
): UnsavedCountrySelection[] {
  const key = rowKeyOf(target.countryCode, null, group?.id)
  if (hasSelection(list, key)) return removeSelection(list, key)
  const notes = list.find((s) => s.country_code === target.countryCode && !s.region_code)?.notes ?? ''
  let next = list
  for (const groupId of groupsOfCountry(list, target.countryCode)) {
    if (group ? groupId === null : groupId !== null) next = removeSelection(next, rowKeyOf(target.countryCode, null, groupId))
  }
  return addSelection(next, target, group, { country: notes })
}

/** Delete everything in a group (a country's regions in it go with it). */
export function removeGroupSelections(list: UnsavedCountrySelection[], groupId: string) {
  return list.filter((s) => s.group_id !== groupId)
}

/**
 * Regions saved without a country row in their group (from before states were picked
 * per group) get one, so every region has its country in the same group.
 */
export function ensureRegionParents(list: UnsavedCountrySelection[]) {
  let next = list
  for (const s of list) {
    if (!s.region_code || hasSelection(next, rowKeyOf(s.country_code, null, s.group_id))) continue
    const countryName = list.find((c) => !c.region_code && c.country_code === s.country_code)?.country_name ?? s.country_code
    next = [...next, { country_code: s.country_code, region_code: null, country_name: countryName, notes: '', color: s.color, group_id: s.group_id }]
  }
  return next
}

// ---------------------------------------------------------------- sections

interface GroupedRow {
  country_code: string
  region_code?: string | null
  country_name: string
  group_id: string | null
  color: string | null
}

/**
 * One section of a panel: top-level rows matching `match`, each with its regions of the
 * same group nested below. (A region whose country row is missing, which shouldn't
 * happen, is listed on its own so it can still be removed.)
 */
export function sectionOf<T extends GroupedRow>(list: T[], match: (row: T) => boolean) {
  const sameGroup = (a: T, b: T) => a.country_code === b.country_code && (a.group_id ?? null) === (b.group_id ?? null)
  return list.flatMap((s) => {
    if (!match(s)) return []
    if (s.region_code) {
      return list.some((c) => !c.region_code && sameGroup(c, s)) ? [] : [{ row: s, regions: [] as T[] }]
    }
    const regions = list.filter((r) => r.region_code && sameGroup(r, s) && match(r))
      .sort((a, b) => a.country_name.localeCompare(b.country_name))
    return [{ row: s, regions }]
  })
}

/** Panel section for a group (null = ungrouped). Its length is the group's country count. */
export function groupSection<T extends GroupedRow>(list: T[], groupId: string | null) {
  return sectionOf(list, (s) => (s.group_id ?? null) === groupId)
}

/**
 * Globe colors by area key ('FR', 'US', 'US-TX'): the colors of the groups the area
 * is in, in list order. An area in several groups (the US and its states can be) is
 * drawn striped in them; a selected US also stripes its unpicked states, lightly.
 */
export function globeColors<T extends GroupedRow>(rows: T[]): Record<string, Palette> {
  const colors: Record<string, Palette> = {}
  for (const s of rows) {
    const key = s.region_code || s.country_code
    const color = s.color || DEFAULT_COLOR
    const palette = (colors[key] ??= [])
    if (!palette.includes(color)) palette.push(color)
  }
  return colors
}

/** Rows to draw on the globe when filtered to one group. */
export function filterByGroup<T extends GroupedRow>(list: T[], groupId: string): T[] {
  return list.filter((s) => s.group_id === groupId)
}

/**
 * Give every selection the color it must have: its group's, or DEFAULT_COLOR outside
 * a group (countries have no color of their own; the API rejects any other). A
 * selection whose group no longer exists becomes ungrouped, unless that row is
 * already selected. For data saved by older versions of the app, which allowed both.
 */
export function withDerivedColors(list: UnsavedCountrySelection[], groups: CountryGroup[]): UnsavedCountrySelection[] {
  const seen = new Set<string>()
  const next: UnsavedCountrySelection[] = []
  for (const s of list) {
    const group = s.group_id ? groups.find((g) => g.id === s.group_id) : undefined
    const groupId = group ? group.id : null
    const color = group ? group.color : DEFAULT_COLOR
    const row = s.group_id === groupId && s.color === color ? s : { ...s, group_id: groupId, color }
    if (seen.has(rowKey(row))) continue
    seen.add(rowKey(row))
    next.push(row)
  }
  return next
}
