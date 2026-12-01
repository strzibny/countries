import { NextResponse } from 'next/server'
import { readJson } from '@/lib/api'
import { all, get, isUuid, now, run, type Param } from '@/lib/db'
import { groupsStillInUse, parseGroups, toList, type ListRow } from '@/lib/lists'
import { requireUser } from '@/lib/session'

type Params = { params: Promise<{ id: string }> }

// GET /api/lists/[id] - Fetch single list with all countries
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await requireUser()
    if (user instanceof Response) return user
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const list = get<ListRow>('SELECT * FROM country_lists WHERE id = ? AND user_id = ?', id, user.id)
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const countries = all('SELECT * FROM list_countries WHERE list_id = ? ORDER BY created_at', id)

    return NextResponse.json({ list: { ...toList(list), countries } })
  } catch (error) {
    console.error('Error in GET /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH /api/lists/[id] - Update list name/description/groups/visibility
export async function PATCH(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await requireUser()
    if (user instanceof Response) return user
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const body = await readJson(request)
    if (body instanceof Response) return body
    const { name, description, groups, is_public, is_discoverable } = body

    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }

    const current = get<{ is_public: number }>(
      'SELECT is_public FROM country_lists WHERE id = ? AND user_id = ?',
      id, user.id,
    )
    if (!current) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const parsed = parseGroups(groups)
    if (groups !== undefined) {
      if (parsed.error) {
        return NextResponse.json({ error: parsed.error }, { status: 400 })
      }
      // Removing a group doesn't silently drop or ungroup its countries
      const inUse = groupsStillInUse(id, parsed.groups)
      if (inUse.length > 0) {
        const which = inUse.map((g) => `"${g.group_id}" (${g.count})`).join(', ')
        return NextResponse.json(
          { error: `Remove or move the countries in group ${which} before removing the group` },
          { status: 409 },
        )
      }
    }

    // Discoverable requires the list to be (or become) public
    if (is_discoverable === true && is_public !== true && current.is_public !== 1) {
      return NextResponse.json(
        { error: 'List must be public before it can be discoverable' },
        { status: 400 },
      )
    }

    const sets: string[] = []
    const values: Param[] = []
    const set = (column: string, value: Param) => {
      sets.push(`${column} = ?`)
      values.push(value)
    }

    if (name !== undefined) set('name', name.trim())
    if (description !== undefined) set('description', description?.trim() || null)
    if (groups !== undefined) set('groups', JSON.stringify(parsed.groups))
    if (is_public !== undefined) set('is_public', is_public ? 1 : 0)
    // Making a list private also makes it undiscoverable
    if (is_public === false) set('is_discoverable', 0)
    else if (is_discoverable !== undefined) set('is_discoverable', is_discoverable ? 1 : 0)

    if (sets.length === 0) {
      const list = get<ListRow>('SELECT * FROM country_lists WHERE id = ?', id)!
      return NextResponse.json({ list: toList(list) })
    }

    set('updated_at', now())
    // A recolored group recolors its countries: country_lists_groups_recolor (migration 007)
    const list = get<ListRow>(
      `UPDATE country_lists SET ${sets.join(', ')} WHERE id = ? AND user_id = ? RETURNING *`,
      ...values, id, user.id,
    )
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    return NextResponse.json({ list: toList(list) })
  } catch (error) {
    console.error('Error in PATCH /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// DELETE /api/lists/[id] - Delete list (its countries cascade)
export async function DELETE(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await requireUser()
    if (user instanceof Response) return user

    if (isUuid(id)) {
      run('DELETE FROM country_lists WHERE id = ? AND user_id = ?', id, user.id)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error in DELETE /api/lists/[id]:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
