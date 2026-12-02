import { randomUUID } from 'node:crypto'
import { makeSignature } from 'better-auth/crypto'
import { auth } from '@/lib/auth'
import { ADMIN_EMAIL } from '@/lib/admin'
import { get, run } from '@/lib/db'
import { requestHeaders } from './request'

/** A profile row; `admin` gives it the admin's (verified) email. */
export function createProfile(options: { admin?: boolean; verified?: boolean; name?: string; email?: string } = {}) {
  const id = randomUUID()
  const email = options.email ?? (options.admin ? ADMIN_EMAIL : `${id}@example.test`)
  run(
    'INSERT INTO profiles (id, email, full_name, email_verified) VALUES (?, ?, ?, ?)',
    id, email, options.name ?? 'Test user', options.verified === false ? 0 : 1,
  )
  return id
}

/** The admin profile, created on first use (emails are unique). */
export function adminProfile() {
  return get<{ id: string }>('SELECT id FROM profiles WHERE email = ?', ADMIN_EMAIL)?.id ?? createProfile({ admin: true })
}

/**
 * Sign `userId` in for the next server calls: a real Better Auth session, sent as the
 * signed session cookie the browser would send (next/headers reads requestHeaders).
 */
export async function signIn(userId: string) {
  const ctx = await auth.$context
  const session = await ctx.internalAdapter.createSession(userId)
  const signed = `${session.token}.${await makeSignature(session.token, process.env.BETTER_AUTH_SECRET!)}`
  requestHeaders.current = new Headers({ cookie: `better-auth.session_token=${encodeURIComponent(signed)}` })
  return session
}

export function signOut() {
  requestHeaders.current = new Headers()
}
