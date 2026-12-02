import type { Metadata } from 'next'
import { getPublicList } from '@/lib/lists'
import { countCountries } from '@/lib/regions'
import { coverVersion } from '@/lib/og/list-cover'
import { noIndex, OG_SIZE, pageMetadata, SITE_NAME } from '@/lib/seo'

type Props = { params: Promise<{ id: string }>; children: React.ReactNode }

function describe(names: string[], count: number) {
  if (count === 0) return 'An empty country list.'
  const shown = names.slice(0, 6).join(', ')
  return count > 6 ? `${shown} and ${count - 6} more.` : `${shown}.`
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { id } = await params
  const list = getPublicList(id)
  if (!list) return { title: { absolute: 'List not found - MyCountryList' }, alternates: null, ...noIndex }

  const count = countCountries(list.countries)
  const names = [...new Set(list.countries.filter((c) => !c.region_code).map((c) => c.country_name))]
  const summary = `${count} ${count === 1 ? 'country' : 'countries'} by ${list.owner_name}`
  const description = list.description?.trim()
    ? `${list.description.trim()} · ${summary} on an interactive 3D globe.`
    : `${summary}: ${describe(names, count)} Explore it on an interactive 3D globe.`

  return {
    ...pageMetadata({
      title: list.name,
      description: description.slice(0, 300),
      path: `/directory/${list.id}`,
      image: {
        url: `/directory/${list.id}/cover.png?v=${coverVersion(list)}`,
        ...OG_SIZE,
        alt: `${list.name}: a country list on ${SITE_NAME}, shown on a map`,
      },
    }),
    // Shared by link but not listed in the directory: keep it out of search results too
    ...(list.is_discoverable ? {} : noIndex),
  }
}

export default function ListLayout({ children }: Props) {
  return children
}
