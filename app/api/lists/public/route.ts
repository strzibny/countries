import { NextResponse } from 'next/server'
import { all } from '@/lib/db'

// GET /api/lists/public - Fetch all public & discoverable lists
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const q = searchParams.get('q')?.trim() || ''
    // Escape LIKE wildcards so the search term is matched literally.
    // Note: SQLite's LIKE is case-insensitive for ASCII letters only.
    const pattern = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null

    const lists = all(
      `SELECT l.id, l.name, l.description, l.updated_at,
              (SELECT count(DISTINCT c.country_code) FROM list_countries c WHERE c.list_id = l.id AND c.region_code IS NULL) AS country_count,
              coalesce(nullif(p.full_name, ''), 'Anonymous') AS owner_name
         FROM country_lists l
         LEFT JOIN profiles p ON p.id = l.user_id
        WHERE l.is_public = 1 AND l.is_discoverable = 1 AND p.suspended_at IS NULL
          AND (? IS NULL OR l.name LIKE ? ESCAPE '\\')
        ORDER BY l.updated_at DESC
        LIMIT 50`,
      pattern, pattern,
    )

    return NextResponse.json({ lists }, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    console.error('Error in GET /api/lists/public:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
