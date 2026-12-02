import { listCard } from '@/lib/og/card'
import { listCover } from '@/lib/og/list-cover'
import { getPublicList } from '@/lib/lists'
import { SITE_NAME } from '@/lib/seo'

// GET /directory/[id]/cover.png?v=<version> - the list's social card (Open Graph image).
// The page links it with the list's cover version (lib/og/list-cover.ts), so the URL changes
// whenever the picture would, and sites that cache images by URL fetch the new one. Any version,
// old or missing, gets the list as it is now: links already shared never break.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const list = getPublicList(id)
  if (!list) {
    // Not public (or no such list): the generic card, nothing about the list
    return listCard({
      title: 'Country list',
      subtitle: SITE_NAME,
      colors: {},
      headers: { 'cache-control': 'public, max-age=300' },
    })
  }
  return listCard({
    ...listCover(list),
    headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' },
  })
}
