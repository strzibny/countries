import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import * as profile from '@/app/api/auth/profile/route'
import * as publicList from '@/app/api/lists/[id]/public/route'
import { confirmsDeletion } from '@/lib/account'
import { get, run } from '@/lib/db'
import { call, client, createList, createUser } from '../helpers/api'
import { requestHeaders } from '../helpers/request'
import { signIn } from '../helpers/session'

const emailOf = (id: string) => `${id}@example.test`

/** Everything of a user's in the database, table by table. */
function rowsOf(userId: string) {
  const count = (sql: string) => get<{ n: number }>(sql, userId)!.n
  return {
    profiles: count('SELECT count(*) AS n FROM profiles WHERE id = ?'),
    sessions: count('SELECT count(*) AS n FROM sessions WHERE user_id = ?'),
    accounts: count('SELECT count(*) AS n FROM accounts WHERE user_id = ?'),
    api_keys: count('SELECT count(*) AS n FROM api_keys WHERE reference_id = ?'),
    country_lists: count('SELECT count(*) AS n FROM country_lists WHERE user_id = ?'),
    list_countries: count(
      'SELECT count(*) AS n FROM list_countries WHERE list_id IN (SELECT id FROM country_lists WHERE user_id = ?)',
    ),
  }
}
const countriesOfList = (listId: string) =>
  get<{ n: number }>('SELECT count(*) AS n FROM list_countries WHERE list_id = ?', listId)!.n

/**
 * A user with all kinds of data: an API key, a Google sign-in account, a session, and a
 * public list with a group, countries, a US state and notes. Returns the session cookie.
 */
async function userWithEverything() {
  const user = await createUser()
  const api = client(user.key)
  const list = await createList(api, {
    groups: [{ id: 'g1', name: 'Visited', color: '#22c55e' }],
    countries: [
      { country_code: 'FR', country_name: 'France', notes: 'Paris', group_id: 'g1' },
      { country_code: 'US', country_name: 'United States of America' },
      { country_code: 'US', country_name: 'Texas', region_code: 'US-TX' },
    ],
  })
  await api.updateList(list.id, { is_public: true })
  run(
    'INSERT INTO accounts (id, user_id, account_id, provider_id) VALUES (?, ?, ?, ?)',
    randomUUID(), user.id, `google-${user.id}`, 'google',
  )
  await signIn(user.id)
  const cookie = requestHeaders.current.get('cookie')!
  return { ...user, api, list, cookie }
}

const deleteAccount = (cookie: string | null, body?: unknown) =>
  call(profile.DELETE, { method: 'DELETE', body, headers: cookie ? { cookie } : {} })

describe('DELETE /api/auth/profile', () => {
  test('deletes the account and everything in it', async () => {
    const user = await userWithEverything()
    expect(rowsOf(user.id)).toEqual({
      profiles: 1, sessions: 1, accounts: 1, api_keys: 1, country_lists: 1, list_countries: 3,
    })

    const res = await deleteAccount(user.cookie, { confirm: emailOf(user.id) })

    expect(res).toMatchObject({ status: 200, json: { deleted: true } })
    expect(rowsOf(user.id)).toEqual({
      profiles: 0, sessions: 0, accounts: 0, api_keys: 0, country_lists: 0, list_countries: 0,
    })
    expect(countriesOfList(user.list.id)).toBe(0)
  })

  test('clears the session cookie', async () => {
    const user = await userWithEverything()
    const res = await deleteAccount(user.cookie, { confirm: emailOf(user.id) })
    const cleared = res.headers.getSetCookie().find(c => c.startsWith('better-auth.session_token='))
    expect(cleared).toMatch(/Max-Age=0/i)
  })

  test('its public links stop working, and its API key with them', async () => {
    const user = await userWithEverything()
    const before = await call(publicList.GET, { params: { id: user.list.id } })
    expect(before.status).toBe(200)

    await deleteAccount(user.cookie, { confirm: emailOf(user.id) })

    expect((await call(publicList.GET, { params: { id: user.list.id } })).status).toBe(404)
    expect((await user.api.getLists())).toMatchObject({ status: 401, json: { error: 'Invalid API key' } })
  })

  test('the session is gone: deleting again is 401', async () => {
    const user = await userWithEverything()
    await deleteAccount(user.cookie, { confirm: emailOf(user.id) })
    expect((await deleteAccount(user.cookie, { confirm: emailOf(user.id) })).status).toBe(401)
  })

  test('other users and their lists are untouched', async () => {
    const other = await userWithEverything()
    const user = await userWithEverything()
    await deleteAccount(user.cookie, { confirm: emailOf(user.id) })
    expect(rowsOf(other.id)).toEqual({
      profiles: 1, sessions: 1, accounts: 1, api_keys: 1, country_lists: 1, list_countries: 3,
    })
  })

  test('the confirmation ignores case and surrounding spaces', async () => {
    const user = await userWithEverything()
    const res = await deleteAccount(user.cookie, { confirm: `  ${emailOf(user.id).toUpperCase()} ` })
    expect(res.status).toBe(200)
    expect(rowsOf(user.id).profiles).toBe(0)
  })

  test.each([
    ['no confirmation', {}],
    ['an empty one', { confirm: '' }],
    ['another email', { confirm: 'someone@example.test' }],
    ['a near miss', { confirm: 'x' }],
    ['not a string', { confirm: true }],
  ])('%s is 400 and deletes nothing', async (_, body) => {
    const user = await userWithEverything()
    if ('confirm' in body && body.confirm === 'x') body.confirm = emailOf(user.id).slice(0, -1)
    const res = await deleteAccount(user.cookie, body)
    expect(res).toMatchObject({ status: 400, json: { error: 'Type your email address to confirm' } })
    expect(rowsOf(user.id).profiles).toBe(1)
    expect(rowsOf(user.id).list_countries).toBe(3)
  })

  test('a body that is not JSON is 400', async () => {
    const user = await userWithEverything()
    expect((await deleteAccount(user.cookie, '{nope')).status).toBe(400)
    expect(rowsOf(user.id).profiles).toBe(1)
  })

  test('without a session it is 401', async () => {
    const user = await userWithEverything()
    expect((await deleteAccount(null, { confirm: emailOf(user.id) })).status).toBe(401)
    expect(rowsOf(user.id).profiles).toBe(1)
  })

  test('an API key cannot delete the account, with or without the confirmation', async () => {
    const user = await userWithEverything()
    for (const headers of [{ 'x-api-key': user.key }, { authorization: `Bearer ${user.key}` }] as Record<string, string>[]) {
      const res = await call(profile.DELETE, { method: 'DELETE', body: { confirm: emailOf(user.id) }, headers })
      expect(res.status).toBe(401)
    }
    expect(rowsOf(user.id).profiles).toBe(1)
  })
})

describe('confirmsDeletion', () => {
  test('matches the email, ignoring case and outer spaces', () => {
    expect(confirmsDeletion('Pat@Example.com', 'pat@example.com')).toBe(true)
    expect(confirmsDeletion('pat@example.com', ' PAT@EXAMPLE.COM\n')).toBe(true)
  })

  test('anything else does not', () => {
    for (const typed of ['', 'pat@example.co', 'pat @example.com', 'DELETE', null, undefined, 42, {}]) {
      expect(confirmsDeletion('pat@example.com', typed)).toBe(false)
    }
  })
})
