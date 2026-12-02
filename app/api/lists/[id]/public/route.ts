import { NextResponse } from 'next/server'
import { getPublicList } from '@/lib/lists'

// GET /api/lists/[id]/public - Fetch a list publicly (no auth required)
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const list = getPublicList(id)
    if (!list) {
      return NextResponse.json({ error: 'List not found' }, { status: 404 })
    }

    return NextResponse.json({ list }, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    })
  } catch (error) {
    console.error('Error in GET /api/lists/[id]/public:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
