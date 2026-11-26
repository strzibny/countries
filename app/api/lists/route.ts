import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { all, db, get, now } from '@/lib/db'
import { toList, type ListRow } from '@/lib/lists'
import { getCurrentUser } from '@/lib/session'

// GET /api/lists - Fetch all user's lists with country counts
export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const lists = all<ListRow>(
      `SELECT l.*,
              (SELECT count(*) FROM list_countries c WHERE c.list_id = l.id) AS country_count
         FROM country_lists l
        WHERE l.user_id = ?
        ORDER BY l.updated_at DESC`,
      user.id,
    )

    return NextResponse.json({ lists: lists.map(toList) })
  } catch (error) {
    console.error('Error in GET /api/lists:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

interface NewCountry {
  country_code?: string
  country_name?: string
  notes?: string
  color?: string
  group_id?: string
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

    const createList = db.transaction(() => {
      const timestamp = now()
      const list = get<ListRow>(
        `INSERT INTO country_lists (id, user_id, name, description, groups, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
        randomUUID(), user.id, name.trim(), description?.trim() || null,
        JSON.stringify(Array.isArray(groups) ? groups : []), timestamp, timestamp,
      )!

      if (Array.isArray(countries)) {
        const insert = db.prepare(
          `INSERT INTO list_countries (id, list_id, country_code, country_name, notes, color, group_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (list_id, country_code) DO NOTHING`,
        )
        for (const c of countries as NewCountry[]) {
          if (!c?.country_code || !c?.country_name) continue
          insert.run(
            randomUUID(), list.id as string, c.country_code, c.country_name,
            c.notes || null, c.color || null, c.group_id || null, timestamp, timestamp,
          )
        }
      }
      return list
    })

    try {
      return NextResponse.json({ list: toList(createList()) }, { status: 201 })
    } catch (error) {
      console.error('Error creating list:', error)
      return NextResponse.json({ error: 'Failed to create list' }, { status: 500 })
    }
  } catch (error) {
    console.error('Error in POST /api/lists:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
