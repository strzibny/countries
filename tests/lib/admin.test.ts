import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import * as publicLists from '@/app/api/lists/public/route'
import * as publicList from '@/app/api/lists/[id]/public/route'
import sitemap from '@/app/sitemap'
import { auth } from '@/lib/auth'
import { ADMIN_EMAIL, isAdmin } from '@/lib/admin'
import {
  deleteUser,
  getSignupsByMonth,
  getStats,
  isSuspended,
  searchUsers,
  suspendUser,
  unsuspendUser,
} from '@/lib/admin-data'
import { get, run } from '@/lib/db'
import { call, client, createList, createUser } from '../helpers/api'

const count = (table: string, column: string, id: string) =>
  get<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`, id)!.n

async function createSession(userId: string) {
  const ctx = await auth.$context
  return ctx.internalAdapter.createSession(userId)
}

describe('isAdmin', () => {
  test('only the verified admin email', () => {
    expect(isAdmin({ email: ADMIN_EMAIL, emailVerified: true })).toBe(true)
    expect(isAdmin({ email: ADMIN_EMAIL.toUpperCase(), emailVerified: true })).toBe(true)
    expect(isAdmin({ email: ADMIN_EMAIL, emailVerified: false })).toBe(false)
    expect(isAdmin({ email: `x${ADMIN_EMAIL}`, emailVerified: true })).toBe(false)
    expect(isAdmin(null)).toBe(false)
  })
})

describe('suspending', () => {
  test('signs the user out, blocks new sessions, and unsuspending lifts it', async () => {
    const user = await createUser()
    await createSession(user.id)
    expect(count('sessions', 'user_id', user.id)).toBe(1)

    expect(suspendUser(user.id)).toEqual({ ok: true })
    expect(isSuspended(user.id)).toBe(true)
    expect(count('sessions', 'user_id', user.id)).toBe(0)
    await expect(createSession(user.id)).rejects.toMatchObject({ body: { code: 'ACCOUNT_SUSPENDED' } })

    expect(unsuspendUser(user.id)).toEqual({ ok: true })
    expect(isSuspended(user.id)).toBe(false)
    await createSession(user.id)
    expect(count('sessions', 'user_id', user.id)).toBe(1)
  })

  test('refuses the user’s API keys with 403', async () => {
    const user = await createUser()
    const api = client(user.key)
    suspendUser(user.id)
    expect(await api.getLists()).toMatchObject({ status: 403, json: { error: 'Account suspended' } })
    unsuspendUser(user.id)
    expect((await api.getLists()).status).toBe(200)
  })

  test('hides the user’s public lists, and keeps them', async () => {
    const user = await createUser()
    const api = client(user.key)
    const list = await createList(api, { name: `Hidden ${user.id}` })
    await api.updateList(list.id, { is_public: true, is_discoverable: true })
    const inDirectory = async () =>
      (await call(publicLists.GET)).json.lists.some((l: { id: string }) => l.id === list.id)

    expect(await inDirectory()).toBe(true)
    suspendUser(user.id)
    expect(await inDirectory()).toBe(false)
    expect((await call(publicList.GET, { params: { id: list.id } })).status).toBe(404)
    unsuspendUser(user.id)
    expect((await call(publicList.GET, { params: { id: list.id } })).status).toBe(200)
  })

  test('drops the user’s lists from the sitemap', async () => {
    const user = await createUser()
    const api = client(user.key)
    const list = await createList(api, {})
    await api.updateList(list.id, { is_public: true, is_discoverable: true })
    const inSitemap = () => sitemap().some((e) => e.url.endsWith(`/directory/${list.id}`))

    expect(inSitemap()).toBe(true)
    suspendUser(user.id)
    expect(inSitemap()).toBe(false)
    unsuspendUser(user.id)
    expect(inSitemap()).toBe(true)
  })

  test('a share link that isn’t a list id is 404', async () => {
    expect(await call(publicList.GET, { params: { id: 'not-a-uuid' } })).toMatchObject({ status: 404, json: { error: 'List not found' } })
  })
})

describe('deleting', () => {
  test('removes the user and everything of theirs', async () => {
    const user = await createUser()
    const list = await createList(client(user.key), { countries: [{ country_code: 'FR', country_name: 'France' }] })
    await createSession(user.id)

    expect(deleteUser(user.id)).toEqual({ ok: true })
    expect(count('profiles', 'id', user.id)).toBe(0)
    expect(count('sessions', 'user_id', user.id)).toBe(0)
    expect(count('api_keys', 'reference_id', user.id)).toBe(0)
    expect(count('country_lists', 'user_id', user.id)).toBe(0)
    expect(count('list_countries', 'list_id', list.id)).toBe(0)
  })
})

describe('guards', () => {
  test('the admin account can’t be suspended or deleted', () => {
    const id = randomUUID()
    run('INSERT INTO profiles (id, email, email_verified) VALUES (?, ?, 1)', id, ADMIN_EMAIL)
    for (const action of [suspendUser, unsuspendUser, deleteUser]) {
      expect(action(id)).toMatchObject({ ok: false })
    }
    expect(count('profiles', 'id', id)).toBe(1)
    expect(isSuspended(id)).toBe(false)
    run('DELETE FROM profiles WHERE id = ?', id)
  })

  test('unknown or malformed ids', () => {
    expect(suspendUser(randomUUID())).toEqual({ ok: false, error: 'User not found' })
    expect(deleteUser('not-a-uuid')).toEqual({ ok: false, error: 'User not found' })
  })
})

describe('search and stats', () => {
  test('matches name or email, case-insensitively, with wildcards taken literally', async () => {
    const a = randomUUID()
    const b = randomUUID()
    run('INSERT INTO profiles (id, email, full_name) VALUES (?, ?, ?)', a, `zed_${a}@example.test`, 'Zelda Quokka')
    run('INSERT INTO profiles (id, email, full_name) VALUES (?, ?, ?)', b, `zedx${b}@example.test`, 'Someone')

    expect(searchUsers('quokka').users.map((u) => u.id)).toEqual([a])
    expect(searchUsers(a.toUpperCase()).users.map((u) => u.id)).toEqual([a])
    // `_` is a literal underscore, not "any character"
    expect(searchUsers('zed_').users.map((u) => u.id)).toEqual([a])
    expect(searchUsers('').total).toBeGreaterThanOrEqual(2)
  })

  test('counts users, lists and countries', async () => {
    const before = getStats()
    const user = await createUser()
    const api = client(user.key)
    const list = await createList(api, { countries: [{ country_code: 'FR', country_name: 'France' }] })
    await api.updateList(list.id, { is_public: true })
    suspendUser(user.id)
    const after = getStats()
    expect(after.users - before.users).toBe(1)
    expect(after.newUsers7d - before.newUsers7d).toBe(1)
    expect(after.suspendedUsers - before.suspendedUsers).toBe(1)
    expect(after.lists - before.lists).toBe(1)
    expect(after.publicLists - before.publicLists).toBe(1)
    expect(after.countries - before.countries).toBe(1)
    expect(after.apiKeys - before.apiKeys).toBe(1)
  })

  test('sign-ups per month cover the last 12 months, ending with this one', () => {
    const months = getSignupsByMonth(12)
    expect(months).toHaveLength(12)
    expect(months.at(-1)!.month).toBe(new Date().toISOString().slice(0, 7))
    expect(months.at(-1)!.count).toBeGreaterThan(0)
  })
})
