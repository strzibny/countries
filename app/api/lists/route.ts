import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { all, db, get, now } from '@/lib/db'
import { checkRegion, toList, type ListRow } from '@/lib/lists'
import { hasRegions } from '@/lib/regions'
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
              (SELECT count(DISTINCT c.country_code) FROM list_countries c WHERE c.list_id = l.id AND c.region_code IS NULL) AS country_count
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
  region_code?: string | null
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
          `INSERT OR IGNORE INTO list_countries (id, list_id, country_code, region_code, country_name, notes, color, group_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        const valid = (countries as NewCountry[]).filter((c) => c?.country_code && c?.country_name)
        // Countries first, then regions; a region is only kept if its country is in the same group,
        // and only countries with regions may be in several groups
        const countryRows = new Set<string>()
        const seenCountries = new Set<string>()
        for (const c of [...valid.filter((c) => !c.region_code), ...valid.filter((c) => c.region_code)]) {
          const region = checkRegion(c.country_code!, c.region_code)
          if (region.error) continue
          const groupKey = `${c.country_code}@${c.group_id || ''}`
          if (region.regionCode) {
            if (!countryRows.has(groupKey)) continue
          } else {
            if (!hasRegions(c.country_code!) && seenCountries.has(c.country_code!)) continue
            seenCountries.add(c.country_code!)
            countryRows.add(groupKey)
          }
          insert.run(
            randomUUID(), list.id as string, c.country_code!, region.regionCode, region.regionName ?? c.country_name!,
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
