import { NextResponse } from 'next/server'
import { db, get, isUuid, now, run, type Param } from '@/lib/db'
import { userOwnsList } from '@/lib/lists'
import { hasRegions } from '@/lib/regions'
import { getCurrentUser } from '@/lib/session'

type Params = { params: Promise<{ id: string; countryId: string }> }

// PATCH /api/lists/[id]/countries/[countryId] - Update country notes/color/group
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id, countryId } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!userOwnsList(id, user.id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }
    if (!isUuid(countryId)) {
      return NextResponse.json({ error: 'Country not found' }, { status: 404 })
    }

    const { notes, color, group_id } = await request.json()

    // The US and its states have a row per group; moving one between groups is a delete
    // and an add (the client does that), since its states must follow their country row
    if (group_id !== undefined) {
      const row = get<{ country_code: string; group_id: string | null }>(
        'SELECT country_code, group_id FROM list_countries WHERE id = ? AND list_id = ?', countryId, id,
      )
      if (row && hasRegions(row.country_code) && (group_id || null) !== row.group_id) {
        return NextResponse.json({ error: 'Change the group by removing and adding the row' }, { status: 400 })
      }
    }

    const sets: string[] = []
    const values: Param[] = []
    for (const [column, value] of [['notes', notes], ['color', color], ['group_id', group_id]] as const) {
      if (value === undefined) continue
      sets.push(`${column} = ?`)
      values.push(value ? String(value) : null)
    }

    let country
    if (sets.length > 0) {
      sets.push('updated_at = ?')
      values.push(now())
      country = get(
        `UPDATE list_countries SET ${sets.join(', ')} WHERE id = ? AND list_id = ? RETURNING *`,
        ...values, countryId, id,
      )
    } else {
      country = get('SELECT * FROM list_countries WHERE id = ? AND list_id = ?', countryId, id)
    }
    if (!country) {
      return NextResponse.json({ error: 'Country not found' }, { status: 404 })
    }

    return NextResponse.json({ country })
  } catch (error) {
    console.error('Error in PATCH /api/lists/[id]/countries/[countryId]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/lists/[id]/countries/[countryId] - Remove country from list
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id, countryId } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!userOwnsList(id, user.id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    if (isUuid(countryId)) {
      // Removing a country also removes its regions in the same group (e.g. the US in "Visited" and its states there)
      db.transaction(() => {
        const row = get<{ country_code: string; region_code: string | null; group_id: string | null }>(
          'SELECT country_code, region_code, group_id FROM list_countries WHERE id = ? AND list_id = ?', countryId, id,
        )
        if (!row) return
        if (!row.region_code) {
          run('DELETE FROM list_countries WHERE list_id = ? AND country_code = ? AND region_code IS NOT NULL AND group_id IS ?',
            id, row.country_code, row.group_id)
        }
        run('DELETE FROM list_countries WHERE id = ? AND list_id = ?', countryId, id)
      })()
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error in DELETE /api/lists/[id]/countries/[countryId]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
