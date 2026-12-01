import { describe, expect, test } from 'vitest'
import * as lists from '@/app/api/lists/route'
import { call, client, createList, createUser } from '../helpers/api'

describe('API keys', () => {
  test('no key and no session is 401', async () => {
    const res = await call(lists.GET)
    expect(res.status).toBe(401)
  })

  test('an unknown key is 401, without falling back to a session', async () => {
    const res = await call(lists.GET, { headers: { 'x-api-key': 'mcl_not-a-real-key' } })
    expect(res).toMatchObject({ status: 401, json: { error: 'Invalid API key' } })
  })

  test('a key works as x-api-key or as a Bearer token', async () => {
    const user = await createUser()
    expect((await call(lists.GET, { headers: { 'x-api-key': user.key } })).status).toBe(200)
    expect((await call(lists.GET, { headers: { authorization: `Bearer ${user.key}` } })).status).toBe(200)
  })

  test('keys start with mcl_', async () => {
    expect((await createUser()).key).toMatch(/^mcl_/)
  })

  test('a key over its rate limit gets 429 with Retry-After', async () => {
    const user = await createUser({ rateLimitMax: 2 })
    const api = client(user.key)
    expect((await api.getLists()).status).toBe(200)
    expect((await api.getLists()).status).toBe(200)
    const limited = await api.getLists()
    expect(limited).toMatchObject({ status: 429, json: { error: 'Rate limit exceeded' } })
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  test('another user’s list is not found, for every operation', async () => {
    const owner = client((await createUser()).key)
    const list = await createList(owner, { countries: [{ country_code: 'FR', country_name: 'France' }] })
    const other = client((await createUser()).key)
    const countryId = list.countries[0].id
    for (const res of [
      await other.getList(list.id),
      await other.updateList(list.id, { name: 'Mine' }),
      await other.addCountry(list.id, { country_code: 'DE', country_name: 'Germany' }),
      await other.updateCountry(list.id, countryId, { notes: 'x' }),
      await other.deleteCountry(list.id, countryId),
    ]) {
      expect(res.status).toBe(404)
    }
    await other.deleteList(list.id)
    const unchanged = (await owner.getList(list.id)).json.list
    expect(unchanged).toMatchObject({ name: 'Test list', countries: [{ country_code: 'FR', notes: null }] })
  })
})

describe('request bodies', () => {
  test('invalid JSON or a non-object is 400', async () => {
    const api = client((await createUser()).key)
    expect((await api.createList('{not json')).json).toEqual({ error: 'Request body must be valid JSON' })
    expect((await api.createList('[1]')).json).toEqual({ error: 'Request body must be a JSON object' })
    expect((await api.createList('[1]')).status).toBe(400)
  })
})
