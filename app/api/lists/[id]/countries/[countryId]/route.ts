import { NextResponse } from 'next/server'
import { isUuid, query, queryOne } from '@/lib/db'
import { userOwnsList } from '@/lib/lists'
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
    if (!(await userOwnsList(id, user.id))) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }
    if (!isUuid(countryId)) {
      return NextResponse.json({ error: 'Country not found' }, { status: 404 })
    }

    const { notes, color, group_id } = await request.json()

    const sets: string[] = []
    const values: unknown[] = []
    for (const [column, value] of [['notes', notes], ['color', color], ['group_id', group_id]] as const) {
      if (value === undefined) continue
      values.push(value || null)
      sets.push(`${column} = $${values.length}`)
    }

    values.push(countryId, id)
    const country = await queryOne(
      sets.length > 0
        ? `UPDATE list_countries SET ${sets.join(', ')}
            WHERE id = $${values.length - 1} AND list_id = $${values.length}
            RETURNING *`
        : 'SELECT * FROM list_countries WHERE id = $1 AND list_id = $2',
      values,
    )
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
    if (!(await userOwnsList(id, user.id))) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    if (isUuid(countryId)) {
      await query('DELETE FROM list_countries WHERE id = $1 AND list_id = $2', [countryId, id])
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error in DELETE /api/lists/[id]/countries/[countryId]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
