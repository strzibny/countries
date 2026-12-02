import { NextResponse } from 'next/server'
import { all, get, isUuid } from '@/lib/db'
import { toList, type ListRow } from '@/lib/lists'

// GET /api/lists/[id]/public - Fetch a list publicly (no auth required)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    // Only lists that are explicitly public, of owners who aren't suspended. Owner's name only, never email.
    const list = get<ListRow>(
      `SELECT l.id, l.name, l.description, l.is_public, l.groups, l.created_at,
              coalesce(nullif(p.full_name, ''), 'Anonymous') AS owner_name
         FROM country_lists l
         LEFT JOIN profiles p ON p.id = l.user_id
        WHERE l.id = ? AND l.is_public = 1 AND p.suspended_at IS NULL`,
      id,
    )
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const countries = all(
      `SELECT id, country_code, region_code, country_name, notes, color, group_id
         FROM list_countries WHERE list_id = ? ORDER BY created_at`,
      id,
    )

    return NextResponse.json({ list: { ...toList(list), countries } }, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    console.error('Error in GET /api/lists/[id]/public:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
