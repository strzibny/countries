// End to end: edit a saved list the way the editor does, then save it through the real
// API in the order app/page.tsx follows (planListSave), and check what got stored.
import { expect, test } from 'vitest'
import type { CountryGroup, UnsavedCountrySelection } from '@/types/database'
import {
  addCountryToGroup, planListSave, removeGroupSelections, setSelectionGroup, toggleCountryGroup,
} from '@/lib/selections'
import { client, createList, createUser, type Client } from '../helpers/api'

const eng = { id: 'eng', name: 'Engineering', color: '#f97316' }
const sales = { id: 'sales', name: 'Sales', color: '#3b82f6' }
const ops = { id: 'ops', name: 'Ops', color: '#a855f7' }

type Saved = UnsavedCountrySelection & { id: string; region_code: string | null; notes: string | null; color: string; group_id: string | null }

/** The editor's state for a saved list (as app/page.tsx loads it). */
const editable = (countries: Saved[]): UnsavedCountrySelection[] => countries.map((c) => ({
  country_code: c.country_code, region_code: c.region_code, country_name: c.country_name,
  notes: c.notes || '', color: c.color, group_id: c.group_id,
}))

async function save(api: Client, listId: string, saved: Saved[], savedGroups: CountryGroup[], edited: UnsavedCountrySelection[], groups: CountryGroup[]) {
  const plan = planListSave(saved, edited, savedGroups, groups)
  const ok = (res: { status: number; json: unknown }) => {
    if (res.status >= 400) throw new Error(`${res.status} ${JSON.stringify(res.json)}`)
  }
  for (const c of plan.toRemove) ok(await api.deleteCountry(listId, c.id))
  ok(await api.updateList(listId, { groups: plan.groupsDuring }))
  for (const c of plan.addCountries) ok(await api.addCountry(listId, c))
  for (const c of plan.addRegions) ok(await api.addCountry(listId, c))
  for (const u of plan.updates) ok(await api.updateCountry(listId, u.id, u.body))
  if (plan.groupsAfter) ok(await api.updateList(listId, { groups: plan.groupsAfter }))
  return (await api.getList(listId)).json.list
}

const summary = (countries: Saved[]) =>
  countries.map((c) => `${c.region_code ?? c.country_code}@${c.group_id ?? '-'}:${c.color}${c.notes ? `:${c.notes}` : ''}`).sort()

test('multi-group edits from clicks, the group picker and search save as shown', async () => {
  const api = client((await createUser()).key)
  const list = await createList(api, {
    groups: [eng, sales, ops],
    countries: [
      { country_code: 'CZ', country_name: 'Czechia', group_id: 'eng', notes: 'Prague' },
      { country_code: 'IN', country_name: 'India', group_id: 'ops' },
      { country_code: 'US', country_name: 'United States', group_id: 'sales' },
      { country_code: 'US', region_code: 'US-TX', country_name: 'Texas', group_id: 'sales' },
      { country_code: 'DE', country_name: 'Germany' },
    ],
  })

  let edited = editable(list.countries)
  let groups: CountryGroup[] = [eng, sales, ops]
  const gh = { countryCode: 'GH', countryName: 'Ghana' }
  // "All": the group picker puts Ghana in Engineering and Sales
  edited = toggleCountryGroup(edited, gh, eng)
  edited = toggleCountryGroup(edited, gh, sales)
  // Sales picked on the left: clicking Czechia adds it there too (keeping its notes)
  edited = toggleCountryGroup(edited, { countryCode: 'CZ', countryName: 'Czechia' }, sales)
  // Search with Ops picked: Germany joins Ops, so it's no longer ungrouped
  edited = addCountryToGroup(edited, { countryCode: 'DE', countryName: 'Germany' }, ops)
  // India moves from Ops to Engineering with the row's group picker
  edited = setSelectionGroup(edited, 'IN@ops', eng)
  // Ops is recolored teal, then Sales deleted (its countries go with it)
  groups = groups.map((g) => (g.id === 'ops' ? { ...g, color: '#14b8a6' } : g))
  edited = edited.map((s) => (s.group_id === 'ops' ? { ...s, color: '#14b8a6' } : s))
  groups = groups.filter((g) => g.id !== 'sales')
  edited = removeGroupSelections(edited, 'sales')

  const after = await save(api, list.id, list.countries, list.groups, edited, groups)
  expect(after.groups).toEqual([eng, { ...ops, color: '#14b8a6' }])
  expect(summary(after.countries)).toEqual([
    'CZ@eng:#f97316:Prague',
    'DE@ops:#14b8a6',
    'GH@eng:#f97316',
    'IN@eng:#f97316',
  ])
  // Saving again changes nothing
  expect(planListSave(after.countries, edited, after.groups, groups)).toMatchObject({
    toRemove: [], addCountries: [], addRegions: [], updates: [], groupsAfter: null,
  })
})

test('the US in several groups, each with its own states, saves and moves', async () => {
  const api = client((await createUser()).key)
  const list = await createList(api, { groups: [eng, sales] })
  let edited: UnsavedCountrySelection[] = []
  edited = toggleCountryGroup(edited, { countryCode: 'US', countryName: 'United States' }, eng)
  edited = toggleCountryGroup(edited, { countryCode: 'US', countryName: 'United States' }, sales)
  edited = [...edited, { country_code: 'US', region_code: 'US-CA', country_name: 'California', notes: '', color: sales.color, group_id: 'sales' }]

  let after = await save(api, list.id, [], list.groups, edited, [eng, sales])
  expect(summary(after.countries)).toEqual(['US-CA@sales:#3b82f6', 'US@eng:#f97316', 'US@sales:#3b82f6'])

  // Taking the US out of Sales takes California along
  const before = after.countries
  edited = toggleCountryGroup(editable(before), { countryCode: 'US', countryName: 'United States' }, sales)
  after = await save(api, list.id, before, after.groups, edited, [eng, sales])
  expect(summary(after.countries)).toEqual(['US@eng:#f97316'])
})
