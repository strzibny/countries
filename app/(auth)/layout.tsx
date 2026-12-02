import type { Metadata } from 'next'
import { noIndex } from '@/lib/seo'

export const metadata: Metadata = { title: 'Sign in', alternates: null, ...noIndex }

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
