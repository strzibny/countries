import type { Metadata } from 'next'
import { RequireAuth } from '@/components/auth/require-auth'
import { noIndex } from '@/lib/seo'

export const metadata: Metadata = { title: 'My lists', alternates: null, ...noIndex }

export default function ListsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <RequireAuth>{children}</RequireAuth>
}
