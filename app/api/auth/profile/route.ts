import { NextRequest, NextResponse } from 'next/server'
import { queryOne } from '@/lib/db'
import { getCurrentUser } from '@/lib/session'

const PROFILE_COLUMNS = 'id, email, full_name, avatar_url, created_at, updated_at'

// GET /api/auth/profile - the signed-in user's profile
export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const profile = await queryOne(`SELECT ${PROFILE_COLUMNS} FROM profiles WHERE id = $1`, [user.id])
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

  const { full_name, avatar_url } = await request.json()

  try {
    const profile = await queryOne(
      `UPDATE profiles
          SET full_name  = CASE WHEN $2::boolean THEN $3 ELSE full_name END,
              avatar_url = CASE WHEN $4::boolean THEN $5 ELSE avatar_url END
        WHERE id = $1
        RETURNING ${PROFILE_COLUMNS}`,
      [user.id, full_name !== undefined, full_name ?? '', avatar_url !== undefined, avatar_url ?? null],
    )
    return NextResponse.json({ profile })
  } catch (error) {
    console.error('Error updating profile:', error)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
