import { beforeEach, describe, expect, test } from 'vitest'
import { DEFAULT_COLOR } from '@/types/database'
import { client, createList, createUser, type Client } from '../helpers/api'

const GREEN = '#22c55e'
const BLUE = '#3b82f6'
const groups = [{ id: 'a', name: 'A', color: GREEN }, { id: 'b', name: 'B', color: BLUE }]
const OWN_COLOR = /^Countries can't have their own color/

let api: Client
let listId: string
beforeEach(async () => {
  api = client((await createUser()).key)
  listId = (await createList(api, { groups })).id
})

const add = (body: Record<string, unknown>) => api.addCountry(listId, { country_name: 'Name', ...body })
const addOk = async (body: Record<string, unknown>) => {
  const res = await add(body)
  if (res.status !== 201) throw new Error(`add: ${res.status} ${JSON.stringify(res.json)}`)
  return res.json.country
}
const stored = async (countryId: string) =>
  (await api.getList(listId)).json.list.countries.find((c: { id: string }) => c.id === countryId)

describe('POST /api/lists/:id/countries', () => {
  test('a country in a group gets the group’s color; any other the default', async () => {
    expect(await addOk({ country_code: 'FR', group_id: 'a' })).toMatchObject({ group_id: 'a', color: GREEN })
    expect(await addOk({ country_code: 'IT', group_id: 'a', color: '#22C55E' })).toMatchObject({ color: GREEN })
    expect(await addOk({ country_code: 'DE' })).toMatchObject({ group_id: null, color: DEFAULT_COLOR })
    expect(await addOk({ country_code: 'ES', color: DEFAULT_COLOR })).toMatchObject({ color: DEFAULT_COLOR })
  })

  test.each([
    [{ country_code: 'FR', color: '#123456' }],
    [{ country_code: 'FR', color: 'red' }],
    [{ country_code: 'FR', color: 12 }],
    [{ country_code: 'FR', group_id: 'a', color: BLUE }],
  ])('rejects a color of its own: %j', async (body) => {
    const res = await add(body)
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(OWN_COLOR)
  })

  test('rejects an unknown group', async () => {
    expect(await add({ country_code: 'FR', group_id: 'nope' }))
      .toMatchObject({ status: 400, json: { error: 'Unknown group "nope"' } })
  })

  test('a country can be in several groups, once in each', async () => {
    expect(await addOk({ country_code: 'FR', group_id: 'a' })).toMatchObject({ color: GREEN })
    expect(await addOk({ country_code: 'FR', group_id: 'b' })).toMatchObject({ color: BLUE })
    expect(await add({ country_code: 'FR', group_id: 'a' }))
      .toMatchObject({ status: 409, json: { error: 'Country already in this group' } })
    await addOk({ country_code: 'DE' })
    expect((await add({ country_code: 'DE' })).status).toBe(409)
    await addOk({ country_code: 'US', group_id: 'a' })
    expect(await addOk({ country_code: 'US', group_id: 'b' })).toMatchObject({ color: BLUE })
  })

  test('moving a country into a group it is already in is 409', async () => {
    const frA = await addOk({ country_code: 'FR', group_id: 'a' })
    await addOk({ country_code: 'FR', group_id: 'b' })
    expect((await api.updateCountry(listId, frA.id, { group_id: 'b' })).status).toBe(409)
    expect(await stored(frA.id)).toMatchObject({ group_id: 'a', color: GREEN })
  })

  test('a state needs its country in the same group, and takes the group’s color', async () => {
    expect((await add({ country_code: 'US', region_code: 'US-TX', group_id: 'a' })).status).toBe(400)
    await addOk({ country_code: 'US', group_id: 'a' })
    expect(await addOk({ country_code: 'US', region_code: 'US-TX', group_id: 'a' }))
      .toMatchObject({ country_name: 'Texas', color: GREEN })
  })
})

describe('PATCH /api/lists/:id/countries/:countryId', () => {
  test('moving a country to another group, or out of one, changes its color', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    expect((await api.updateCountry(listId, fr.id, { group_id: 'b' })).json.country)
      .toMatchObject({ group_id: 'b', color: BLUE })
    expect((await api.updateCountry(listId, fr.id, { group_id: null })).json.country)
      .toMatchObject({ group_id: null, color: DEFAULT_COLOR })
  })

  test('changing only the color is rejected, for grouped and ungrouped countries', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    const de = await addOk({ country_code: 'DE' })
    for (const [id, color] of [[fr.id, BLUE], [de.id, GREEN], [de.id, 'not-a-color']]) {
      const res = await api.updateCountry(listId, id, { color })
      expect(res.status).toBe(400)
      expect(res.json.error).toMatch(OWN_COLOR)
    }
    expect(await stored(fr.id)).toMatchObject({ color: GREEN })
    expect(await stored(de.id)).toMatchObject({ color: DEFAULT_COLOR })
  })

  test('sending the color it already has is fine (the app always sends it)', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    expect((await api.updateCountry(listId, fr.id, { notes: 'Paris', color: GREEN })).json.country)
      .toMatchObject({ notes: 'Paris', color: GREEN })
  })

  test('a color that doesn’t match the new group is rejected', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    const res = await api.updateCountry(listId, fr.id, { group_id: 'b', color: GREEN })
    expect(res.status).toBe(400)
    expect(await stored(fr.id)).toMatchObject({ group_id: 'a', color: GREEN })
  })

  test('notes alone leave the group and color alone', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    expect((await api.updateCountry(listId, fr.id, { notes: 'Lyon' })).json.country)
      .toMatchObject({ notes: 'Lyon', group_id: 'a', color: GREEN })
  })

  test('rejects an unknown group, and moving a US row between groups', async () => {
    const fr = await addOk({ country_code: 'FR', group_id: 'a' })
    expect((await api.updateCountry(listId, fr.id, { group_id: 'nope' })).json.error).toBe('Unknown group "nope"')
    const us = await addOk({ country_code: 'US', group_id: 'a' })
    expect((await api.updateCountry(listId, us.id, { group_id: 'b' })).json.error)
      .toBe('Change the group by removing and adding the row')
  })

  test('an unknown country is 404', async () => {
    const res = await api.updateCountry(listId, '00000000-0000-4000-8000-000000000000', { notes: 'x' })
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/lists/:id/countries/:countryId', () => {
  test('removing the US in a group removes its states in that group only', async () => {
    const usA = await addOk({ country_code: 'US', group_id: 'a' })
    await addOk({ country_code: 'US', region_code: 'US-TX', group_id: 'a' })
    await addOk({ country_code: 'US', group_id: 'b' })
    await addOk({ country_code: 'US', region_code: 'US-CA', group_id: 'b' })
    expect((await api.deleteCountry(listId, usA.id)).status).toBe(200)
    const left = (await api.getList(listId)).json.list.countries
    expect(left.map((c: { region_code: string | null; group_id: string }) => `${c.region_code ?? 'US'}@${c.group_id}`))
      .toEqual(['US@b', 'US-CA@b'])
  })
})
