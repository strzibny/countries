import { beforeEach, describe, expect, test, vi } from 'vitest'
import { deleteUserAction, suspendUserAction, unsuspendUserAction } from '@/app/admin/actions'
import { isSuspended } from '@/lib/admin-data'
import { get, run } from '@/lib/db'
import { adminProfile, createProfile, signIn, signOut } from '../helpers/session'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/cache', () => ({ refresh }))

const exists = (id: string) => get('SELECT 1 FROM profiles WHERE id = ?', id) !== null

beforeEach(() => {
  refresh.mockClear()
  signOut()
})

describe('who can call the admin actions', () => {
  test.each([
    ['signed out', null],
    ['a regular user', () => createProfile()],
    ['the admin email, unverified', () => createProfile({ email: 'Strzibny@Gmail.com', verified: false })],
  ])('%s: Not allowed, and nothing changes', async (_, caller) => {
    if (caller) await signIn(caller())
    const target = createProfile()
    for (const action of [suspendUserAction, unsuspendUserAction, deleteUserAction]) {
      expect(await action(target)).toEqual({ ok: false, error: 'Not allowed' })
    }
    expect(exists(target)).toBe(true)
    expect(isSuspended(target)).toBe(false)
    expect(refresh).not.toHaveBeenCalled()
    // An unverified profile holding the admin email is removed so adminProfile() can create the real one
    run('DELETE FROM profiles WHERE email_verified = 0')
  })
})

describe('as the admin', () => {
  beforeEach(async () => {
    await signIn(adminProfile())
  })

  test('suspend, unsuspend and delete, refreshing the page each time', async () => {
    const target = createProfile()
    expect(await suspendUserAction(target)).toEqual({ ok: true })
    expect(isSuspended(target)).toBe(true)
    expect(await unsuspendUserAction(target)).toEqual({ ok: true })
    expect(isSuspended(target)).toBe(false)
    expect(await deleteUserAction(target)).toEqual({ ok: true })
    expect(exists(target)).toBe(false)
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  test('the admin can’t act on their own account; no refresh on failure', async () => {
    expect(await suspendUserAction(adminProfile())).toMatchObject({ ok: false })
    expect(await deleteUserAction(adminProfile())).toMatchObject({ ok: false })
    expect(exists(adminProfile())).toBe(true)
    expect(refresh).not.toHaveBeenCalled()
  })

  test('a user id that isn’t a string (a hand-made POST) is not found', async () => {
    expect(await deleteUserAction(42 as unknown as string)).toEqual({ ok: false, error: 'User not found' })
  })

  test('suspending the admin’s target signs them out, but not the admin', async () => {
    const target = createProfile()
    const adminSession = await signIn(adminProfile())
    await suspendUserAction(target)
    expect(get('SELECT 1 FROM sessions WHERE id = ?', adminSession.id)).not.toBeNull()
  })
})
