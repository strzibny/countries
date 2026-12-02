import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  title: 'Explore country lists',
  description: 'Browse country lists shared by the community. Discover travel lists, visited countries, and more on an interactive 3D globe.',
  path: '/directory',
})

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
