/**
 * The admin is a single, fixed account: this Google-verified email. No role column,
 * so nobody can be promoted (or promote themselves) through the database or the API.
 * Safe to import from client components (no database access here).
 */
export const ADMIN_EMAIL = 'strzibny@gmail.com'

export function isAdmin(user: { email?: string | null; emailVerified?: boolean | null } | null | undefined) {
  return Boolean(user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL)
}
