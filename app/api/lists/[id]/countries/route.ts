import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { all, get, isUniqueViolation, now } from '@/lib/db'
import { userOwnsList } from '@/lib/lists'
import { getCurrentUser } from '@/lib/session'

type Params = { params: Promise<{ id: string }> }

// GET /api/lists/[id]/countries - Get countries in list
export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!userOwnsList(id, user.id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const countries = all('SELECT * FROM list_countries WHERE list_id = ? ORDER BY created_at', id)

    return NextResponse.json({ countries })
  } catch (error) {
    console.error('Error in GET /api/lists/[id]/countries:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST /api/lists/[id]/countries - Add country to list
export async function POST(request: Request, { params }: Params) {
  try {
    const { id } = await params
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!userOwnsList(id, user.id)) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    const { country_code, country_name, notes, color, group_id } = await request.json()

    if (!country_code || !country_name) {
      return NextResponse.json({ error: 'country_code and country_name are required' }, { status: 400 })
    }

    try {
      const timestamp = now()
      const country = get(
        `INSERT INTO list_countries (id, list_id, country_code, country_name, notes, color, group_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
        randomUUID(), id, String(country_code), String(country_name),
        notes || null, color || null, group_id || null, timestamp, timestamp,
      )
      return NextResponse.json({ country }, { status: 201 })
    } catch (error) {
      if (isUniqueViolation(error)) {
        return NextResponse.json({ error: 'Country already in list' }, { status: 409 })
      }
      console.error('Error adding country:', error)
      return NextResponse.json({ error: 'Failed to add country' }, { status: 500 })
    }
  } catch (error) {
    console.error('Error in POST /api/lists/[id]/countries:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
