import { MetadataRoute } from 'next'
import { query } from '@/lib/db'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://mycountrylist.com'

// Render on request: the database isn't reachable during `next build` in Docker.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${BASE_URL}/public`,
      changeFrequency: 'daily',
      priority: 0.8,
    },
  ]

  // Add all public + discoverable lists
  try {
    const lists = await query<{ id: string; updated_at: Date }>(
      `SELECT id, updated_at FROM country_lists
        WHERE is_public AND is_discoverable
        ORDER BY updated_at DESC
        LIMIT 1000`,
    )

    for (const list of lists) {
      entries.push({
        url: `${BASE_URL}/public/${list.id}`,
        lastModified: list.updated_at,
        changeFrequency: 'weekly',
        priority: 0.6,
      })
    }
  } catch (error) {
    console.error('Error generating sitemap:', error)
  }

  return entries
}
