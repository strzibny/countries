import { NextResponse } from 'next/server'
import { get } from '@/lib/db'

export const dynamic = 'force-dynamic'

// Health check for kamal-proxy: only route traffic to containers that can read the DB.
export function GET() {
  try {
    get('SELECT 1')
    return NextResponse.json({ status: 'ok' })
  } catch {
    return NextResponse.json({ status: 'db unavailable' }, { status: 503 })
  }
}
