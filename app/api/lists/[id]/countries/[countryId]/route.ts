import { NextResponse } from 'next/server'
import { readJson } from '@/lib/api'
import { db, get, isUniqueViolation, isUuid, now, run, type Param } from '@/lib/db'
import { listGroups, resolveGroup, userOwnsList } from '@/lib/lists'
import { hasRegions } from '@/lib/regions'
import { requireUser } from '@/lib/session'

type Params = { params: Promise<{ id: string; countryId: string }> }

// PATCH /api/lists/[id]/countries/[countryId] - Update country notes/color/group
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id, countryId } = await params
    const user = await requireUser()
    if (user instanceof Response) return user
    if (!userOwnsList(id, user.id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }
    if (!isUuid(countryId)) {
      return NextResponse.json({ error: 'Country not found' }, { status: 404 })
    }

    const body = await readJson(request)
    if (body instanceof Response) return body
    const { notes, color, group_id } = body

    const row = get<{ country_code: string; group_id: string | null }>(
      'SELECT country_code, group_id FROM list_countries WHERE id = ? AND list_id = ?', countryId, id,
    )
    if (!row) {
      return NextResponse.json({ error: 'Country not found' }, { status: 404 })
    }

    const sets: string[] = []
    const values: Param[] = []
    const set = (column: string, value: Param) => {
      sets.push(`${column} = ?`)
      values.push(value)
    }

    if (notes !== undefined) set('notes', notes ? String(notes) : null)

    if (group_id !== undefined || color !== undefined) {
      // The color follows the (new or current) group; a different one is rejected
      const group = resolveGroup(listGroups(id), group_id !== undefined ? group_id : row.group_id, color)
      if (group.error) {
        return NextResponse.json({ error: group.error }, { status: 400 })
      }
      // The US and its states have a row per group; moving one between groups is a delete
      // and an add (the client does that), since its states must follow their country row
      if (hasRegions(row.country_code) && group.groupId !== row.group_id) {
        return NextResponse.json({ error: 'Change the group by removing and adding the row' }, { status: 400 })
      }
      set('group_id', group.groupId)
      set('color', group.color)
    }

    let country
    if (sets.length > 0) {
      sets.push('updated_at = ?')
      values.push(now())
      try {
        country = get(
          `UPDATE list_countries SET ${sets.join(', ')} WHERE id = ? AND list_id = ? RETURNING *`,
          ...values, countryId, id,
        )
      } catch (error) {
        if (isUniqueViolation(error)) {
          return NextResponse.json({ error: 'Country already in this group' }, { status: 409 })
        }
        throw error
      }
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
    const user = await requireUser()
    if (user instanceof Response) return user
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
