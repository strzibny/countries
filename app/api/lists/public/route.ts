import { NextResponse } from 'next/server'
import { query } from '@/lib/db'

// GET /api/lists/public - Fetch all public & discoverable lists
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q')?.trim() || ''
    // Escape LIKE wildcards so the search term is matched literally
    const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null

    const lists = await query(
      `SELECT l.id, l.name, l.description, l.updated_at,
              (SELECT count(*)::int FROM list_countries c WHERE c.list_id = l.id) AS country_count,
              COALESCE(NULLIF(p.full_name, ''), 'Anonymous') AS owner_name
         FROM country_lists l
         LEFT JOIN profiles p ON p.id = l.user_id
        WHERE l.is_public AND l.is_discoverable
          AND ($1::text IS NULL OR l.name ILIKE $1)
        ORDER BY l.updated_at DESC
        LIMIT 50`,
      [pattern],
    )

    return NextResponse.json({ lists }, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    console.error('Error in GET /api/lists/public:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
