import { get, isUuid } from '@/lib/db'
import type { CountryGroup } from '@/types/database'
import { findRegion, regionParent } from '@/lib/regions'

/**
 * Ownership check that replaces Supabase's row-level security: every list
 * route must call this (or filter by user_id) before touching a list.
 */
export function userOwnsList(listId: string, userId: string) {
  if (!isUuid(listId)) return false
  return get('SELECT 1 FROM country_lists WHERE id = ? AND user_id = ?', listId, userId) !== null
}

export interface ListRow {
  groups: string
  is_public: number
  is_discoverable?: number
  [key: string]: unknown
}

/** SQLite stores booleans as 0/1 and JSON as text; give the API the same shapes Supabase did. */
export function toList(row: ListRow): Record<string, unknown> {
  const list: Record<string, unknown> = {
    ...row,
    groups: JSON.parse(row.groups) as CountryGroup[],
    is_public: row.is_public === 1,
  }
  if (row.is_discoverable !== undefined) list.is_discoverable = row.is_discoverable === 1
  return list
}

/**
 * Validate a region sent by a client. Returns the canonical region name, or an error.
 * A missing region_code means the row is the country itself.
 */
export function checkRegion(countryCode: string, regionCode: unknown):
  { regionCode: string | null; regionName: string | null; error?: string } {
  if (regionCode === undefined || regionCode === null || regionCode === '') {
    return { regionCode: null, regionName: null }
  }
  const region = typeof regionCode === 'string' ? findRegion(regionCode) : null
  if (!region || regionParent(region.code) !== countryCode) {
    return { regionCode: null, regionName: null, error: 'Unknown region' }
  }
  return { regionCode: region.code, regionName: region.name }
}
