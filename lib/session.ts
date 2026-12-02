import { headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { isSuspended } from '@/lib/admin-data'
import { auth } from '@/lib/auth'

/** The signed-in user for the current request (session cookie only), or null. */
export async function getCurrentUser() {
  const session = await auth.api.getSession({ headers: await headers() })
  return session?.user ?? null
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>

/** The API key sent as `x-api-key: <key>` or `Authorization: Bearer <key>`, if any. */
function apiKeyFrom(requestHeaders: Headers) {
  const header = requestHeaders.get('x-api-key')
  if (header) return header.trim()
  const authorization = requestHeaders.get('authorization')
  const match = authorization?.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

const unauthorized = (error = 'Unauthorized') => NextResponse.json({ error }, { status: 401 })

/**
 * For the lists API: the user behind the request's API key, or else its session.
 * Returns a ready 401/429 response when neither works.
 *
 *   const user = await requireUser()
 *   if (user instanceof Response) return user
 *
 * A request that sends a key is judged by the key alone; a bad key doesn't fall
 * back to the session cookie.
 */
export async function requireUser(): Promise<CurrentUser | Response> {
  const requestHeaders = await headers()
  const key = apiKeyFrom(requestHeaders)

  if (!key) {
    const session = await auth.api.getSession({ headers: requestHeaders })
    return session?.user ?? unauthorized()
  }

  // Checks the hash, expiry and enabled flag, and counts the request against the key's rate limit
  const result = await auth.api.verifyApiKey({ body: { key } })
  if (!result.valid || !result.key) {
    const code = result.error?.code
    if (code === 'RATE_LIMITED' || code === 'USAGE_EXCEEDED') {
      const tryAgainIn = (result.error as { details?: { tryAgainIn?: number } } | null)?.details?.tryAgainIn
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        {
          status: 429,
          headers: tryAgainIn ? { 'Retry-After': String(Math.ceil(tryAgainIn / 1000)) } : undefined,
        },
      )
    }
    return unauthorized(code === 'KEY_EXPIRED' ? 'API key has expired' : 'Invalid API key')
  }

  const ctx = await auth.$context
  const user = await ctx.internalAdapter.findUserById(result.key.referenceId)
  if (!user) return unauthorized('Invalid API key')
  // Keys outlive sessions, so a suspended user's keys are refused here
  if (isSuspended(user.id)) return NextResponse.json({ error: 'Account suspended' }, { status: 403 })
  return user as CurrentUser
}
