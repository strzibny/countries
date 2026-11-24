import { isUuid, queryOne } from '@/lib/db'

/**
 * Ownership check that replaces Supabase's row-level security: every list
 * route must call this (or filter by user_id) before touching a list.
 */
export async function userOwnsList(listId: string, userId: string) {
  if (!isUuid(listId)) return false
  const row = await queryOne('SELECT 1 FROM country_lists WHERE id = $1 AND user_id = $2', [listId, userId])
  return row !== null
}
