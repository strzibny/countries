import { all, get, isUuid, now, run } from '@/lib/db'
import { ADMIN_EMAIL } from '@/lib/admin'

// Queries behind /admin. The page and its actions check isAdmin() first; these don't.

export const USERS_PER_PAGE = 50

export interface AdminStats {
  users: number
  newUsers7d: number
  newUsers30d: number
  activeUsers30d: number
  suspendedUsers: number
  lists: number
  publicLists: number
  discoverableLists: number
  countries: number
  apiKeys: number
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

export function getStats(): AdminStats {
  const d7 = daysAgo(7)
  const d30 = daysAgo(30)
  return get<AdminStats>(
    `SELECT
       (SELECT count(*) FROM profiles)                                          AS users,
       (SELECT count(*) FROM profiles WHERE created_at >= ?)                    AS newUsers7d,
       (SELECT count(*) FROM profiles WHERE created_at >= ?)                    AS newUsers30d,
       (SELECT count(DISTINCT user_id) FROM sessions WHERE updated_at >= ?)     AS activeUsers30d,
       (SELECT count(*) FROM profiles WHERE suspended_at IS NOT NULL)           AS suspendedUsers,
       (SELECT count(*) FROM country_lists)                                     AS lists,
       (SELECT count(*) FROM country_lists WHERE is_public = 1)                 AS publicLists,
       (SELECT count(*) FROM country_lists WHERE is_public = 1 AND is_discoverable = 1) AS discoverableLists,
       (SELECT count(*) FROM list_countries WHERE region_code IS NULL)          AS countries,
       (SELECT count(*) FROM api_keys)                                          AS apiKeys`,
    d7, d30, d30,
  )!
}

/** Sign-ups per month for the last `months` months, oldest first, months without any included. */
export function getSignupsByMonth(months = 12): { month: string; count: number }[] {
  const start = new Date()
  start.setUTCDate(1)
  start.setUTCMonth(start.getUTCMonth() - (months - 1))
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))
    return d.toISOString().slice(0, 7)
  })
  const rows = all<{ month: string; count: number }>(
    `SELECT substr(created_at, 1, 7) AS month, count(*) AS count
       FROM profiles WHERE created_at >= ? GROUP BY month`,
    `${keys[0]}-01`,
  )
  const counts = new Map(rows.map((r) => [r.month, r.count]))
  return keys.map((month) => ({ month, count: counts.get(month) ?? 0 }))
}

export interface AdminUser {
  id: string
  email: string
  full_name: string
  avatar_url: string | null
  created_at: string
  suspended_at: string | null
  last_active_at: string | null
  list_count: number
  country_count: number
  api_key_count: number
}

/** Users matching `query` (name or email, case-insensitive), newest first. */
export function searchUsers(query: string, page = 1): { users: AdminUser[]; total: number } {
  const q = query.trim()
  // Escape LIKE wildcards so the search term is matched literally
  const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null
  const where = `(? IS NULL OR p.email LIKE ? ESCAPE '\\' OR p.full_name LIKE ? ESCAPE '\\')`
  const offset = (Math.max(1, Math.floor(page)) - 1) * USERS_PER_PAGE

  const total = get<{ n: number }>(`SELECT count(*) AS n FROM profiles p WHERE ${where}`, pattern, pattern, pattern)!.n
  const users = all<AdminUser>(
    `SELECT p.id, p.email, p.full_name, p.avatar_url, p.created_at, p.suspended_at,
            (SELECT max(s.updated_at) FROM sessions s WHERE s.user_id = p.id) AS last_active_at,
            (SELECT count(*) FROM country_lists l WHERE l.user_id = p.id) AS list_count,
            (SELECT count(*) FROM list_countries c JOIN country_lists l ON l.id = c.list_id
              WHERE l.user_id = p.id AND c.region_code IS NULL) AS country_count,
            (SELECT count(*) FROM api_keys k WHERE k.reference_id = p.id) AS api_key_count
       FROM profiles p
      WHERE ${where}
      ORDER BY p.created_at DESC, p.id
      LIMIT ? OFFSET ?`,
    pattern, pattern, pattern, USERS_PER_PAGE, offset,
  )
  return { users, total }
}

export type AdminActionResult = { ok: true } | { ok: false; error: string }

/** The target of a suspend or delete: must exist, and must not be the admin. */
function target(userId: string): AdminActionResult & { email?: string } {
  if (!isUuid(userId)) return { ok: false, error: 'User not found' }
  const user = get<{ email: string }>('SELECT email FROM profiles WHERE id = ?', userId)
  if (!user) return { ok: false, error: 'User not found' }
  if (user.email.toLowerCase() === ADMIN_EMAIL) return { ok: false, error: 'The admin account can’t be changed here' }
  return { ok: true, email: user.email }
}

/** Suspend a user and sign them out everywhere. Their data stays. */
export function suspendUser(userId: string): AdminActionResult {
  const t = target(userId)
  if (!t.ok) return t
  run('UPDATE profiles SET suspended_at = coalesce(suspended_at, ?), updated_at = ? WHERE id = ?', now(), now(), userId)
  run('DELETE FROM sessions WHERE user_id = ?', userId)
  return { ok: true }
}

export function unsuspendUser(userId: string): AdminActionResult {
  const t = target(userId)
  if (!t.ok) return t
  run('UPDATE profiles SET suspended_at = NULL, updated_at = ? WHERE id = ?', now(), userId)
  return { ok: true }
}

/** Delete a user and everything of theirs (sessions, accounts, API keys, lists, countries cascade). */
export function deleteUser(userId: string): AdminActionResult {
  const t = target(userId)
  if (!t.ok) return t
  run('DELETE FROM profiles WHERE id = ?', userId)
  return { ok: true }
}

export function isSuspended(userId: string) {
  return get('SELECT 1 FROM profiles WHERE id = ? AND suspended_at IS NOT NULL', userId) !== null
}
