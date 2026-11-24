import { NextResponse } from 'next/server'
import { pool, query } from '@/lib/db'
import { getCurrentUser } from '@/lib/session'

// GET /api/lists - Fetch all user's lists with country counts
export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const lists = await query(
      `SELECT l.*,
              (SELECT count(*)::int FROM list_countries c WHERE c.list_id = l.id) AS country_count
         FROM country_lists l
        WHERE l.user_id = $1
        ORDER BY l.updated_at DESC`,
      [user.id],
    )

    return NextResponse.json({ lists })
  } catch (error) {
    console.error('Error in GET /api/lists:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/lists - Create new list (optionally with countries)
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { name, description, countries, groups } = body

    if (!name || typeof name !== 'string') {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      const { rows: [list] } = await client.query(
        `INSERT INTO country_lists (user_id, name, description, groups)
         VALUES ($1, $2, $3, $4::jsonb)
         RETURNING *`,
        [user.id, name.trim(), description?.trim() || null, JSON.stringify(Array.isArray(groups) ? groups : [])],
      )

      if (Array.isArray(countries) && countries.length > 0) {
        await client.query(
          `INSERT INTO list_countries (list_id, country_code, country_name, notes, color, group_id)
           SELECT $1, x.country_code, x.country_name, NULLIF(x.notes, ''), NULLIF(x.color, ''), NULLIF(x.group_id, '')
             FROM jsonb_to_recordset($2::jsonb)
                  AS x(country_code text, country_name text, notes text, color text, group_id text)
            WHERE x.country_code IS NOT NULL AND x.country_name IS NOT NULL
           ON CONFLICT (list_id, country_code) DO NOTHING`,
          [list.id, JSON.stringify(countries)],
        )
      }

      await client.query('COMMIT')
      return NextResponse.json({ list }, { status: 201 })
    } catch (error) {
      await client.query('ROLLBACK')
      console.error('Error creating list:', error)
      return NextResponse.json({ error: 'Failed to create list' }, { status: 500 })
    } finally {
      client.release()
    }
  } catch (error) {
    console.error('Error in POST /api/lists:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
