import { NextRequest, NextResponse } from 'next/server'
import { readJson } from '@/lib/api'
import { get, now } from '@/lib/db'
import { getCurrentUser } from '@/lib/session'

const PROFILE_COLUMNS = 'id, email, full_name, avatar_url, created_at, updated_at'

// GET /api/auth/profile - the signed-in user's profile
export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const profile = get(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = ?`, user.id)
  if (!profile) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
  }

  return NextResponse.json({ profile })
}

// PATCH /api/auth/profile - update name / avatar
export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await readJson(request)
  if (body instanceof Response) return body
  const { full_name, avatar_url } = body

  try {
    const profile = get(
      `UPDATE profiles
          SET full_name  = CASE WHEN ? THEN ? ELSE full_name END,
              avatar_url = CASE WHEN ? THEN ? ELSE avatar_url END,
              updated_at = ?
        WHERE id = ?
        RETURNING ${PROFILE_COLUMNS}`,
      full_name !== undefined ? 1 : 0, String(full_name ?? ''),
      avatar_url !== undefined ? 1 : 0, avatar_url ?? null,
      now(), user.id,
    )
    return NextResponse.json({ profile })
  } catch (error) {
    console.error('Error updating profile:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
