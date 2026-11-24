import { NextResponse } from 'next/server'
import { isUuid, query, queryOne } from '@/lib/db'
import { getCurrentUser } from '@/lib/session'

type Params = { params: Promise<{ id: string }> }

// GET /api/lists/[id] - Fetch single list with all countries
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const list = await queryOne('SELECT * FROM country_lists WHERE id = $1 AND user_id = $2', [id, user.id])
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const countries = await query('SELECT * FROM list_countries WHERE list_id = $1 ORDER BY created_at', [id])

    return NextResponse.json({ list: { ...list, countries } })
  } catch (error) {
    console.error('Error in GET /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/lists/[id] - Update list name/description/groups/visibility
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const body = await request.json()
    const { name, description, groups, is_public, is_discoverable } = body

    const current = await queryOne<{ is_public: boolean }>(
      'SELECT is_public FROM country_lists WHERE id = $1 AND user_id = $2',
      [id, user.id],
    )
    if (!current) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    // Discoverable requires the list to be (or become) public
    if (is_discoverable === true && is_public !== true && !current.is_public) {
      return NextResponse.json(
        { error: 'List must be public before it can be discoverable' },
        { status: 400 },
      )
    }

    const sets: string[] = []
    const values: unknown[] = []
    const set = (column: string, value: unknown, cast = '') => {
      values.push(value)
      sets.push(`${column} = $${values.length}${cast}`)
    }

    if (name !== undefined) set('name', String(name).trim())
    if (description !== undefined) set('description', description?.trim() || null)
    if (groups !== undefined) set('groups', JSON.stringify(Array.isArray(groups) ? groups : []), '::jsonb')
    if (is_public !== undefined) set('is_public', Boolean(is_public))
    // Making a list private also makes it undiscoverable
    if (is_public === false) set('is_discoverable', false)
    else if (is_discoverable !== undefined) set('is_discoverable', Boolean(is_discoverable))

    if (sets.length === 0) {
      const list = await queryOne('SELECT * FROM country_lists WHERE id = $1', [id])
      return NextResponse.json({ list })
    }

    values.push(id, user.id)
    const list = await queryOne(
      `UPDATE country_lists SET ${sets.join(', ')}
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING *`,
      values,
    )
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    return NextResponse.json({ list })
  } catch (error) {
    console.error('Error in PATCH /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/lists/[id] - Delete list (its countries cascade)
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!isUuid(id)) {
      return NextResponse.json({ success: true })
    }

    await query('DELETE FROM country_lists WHERE id = $1 AND user_id = $2', [id, user.id])

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error in DELETE /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
