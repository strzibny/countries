import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isAdmin } from '@/lib/admin'
import { getSignupsByMonth, getStats, searchUsers, USERS_PER_PAGE } from '@/lib/admin-data'
import { getCurrentUser } from '@/lib/session'
import { UserActions } from './user-actions'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
  alternates: null,
}

const number = new Intl.NumberFormat('en')
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' })

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-4">
      <p className="text-xs uppercase tracking-wide text-white/50">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{number.format(value)}</p>
      {note && <p className="mt-0.5 text-xs text-white/50">{note}</p>}
    </div>
  )
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  // Anyone else gets a plain 404, so the page doesn't reveal that it exists
  if (!isAdmin(await getCurrentUser())) notFound()

  const params = await searchParams
  const q = first(params.q)?.trim() ?? ''
  const page = Math.max(1, Number.parseInt(first(params.page) ?? '1', 10) || 1)

  const stats = getStats()
  const signups = getSignupsByMonth(12)
  const maxSignups = Math.max(1, ...signups.map((s) => s.count))
  const { users, total } = searchUsers(q, page)
  const pages = Math.max(1, Math.ceil(total / USERS_PER_PAGE))

  const pageHref = (p: number) => {
    const sp = new URLSearchParams()
    if (q) sp.set('q', q)
    if (p > 1) sp.set('page', String(p))
    const s = sp.toString()
    return s ? `/admin?${s}` : '/admin'
  }

  return (
    <div className="min-h-screen bg-gray-900">
      <SiteHeader />

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        <h1 className="text-3xl font-bold text-white">Admin</h1>

        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Users" value={stats.users} note={`${number.format(stats.newUsers7d)} new this week`} />
            <Stat label="New, 30 days" value={stats.newUsers30d} />
            <Stat label="Active, 30 days" value={stats.activeUsers30d} note="signed in or used the app" />
            <Stat label="Suspended" value={stats.suspendedUsers} />
            <Stat label="API keys" value={stats.apiKeys} />
            <Stat label="Lists" value={stats.lists} />
            <Stat label="Public lists" value={stats.publicLists} note={`${number.format(stats.discoverableLists)} in the directory`} />
            <Stat label="Countries marked" value={stats.countries} note="across all lists" />
          </div>

          <div className="rounded-lg border border-white/10 bg-white/5 p-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-white/50">Sign-ups per month</p>
            <div className="flex h-28 items-end gap-2">
              {signups.map((s) => (
                <div key={s.month} className="flex flex-1 flex-col items-center gap-1" title={`${s.month}: ${s.count}`}>
                  <span className="text-[10px] tabular-nums text-white/60">{s.count || ''}</span>
                  <div
                    className="w-full rounded-t bg-blue-500"
                    style={{ height: `${(s.count / maxSignups) * 72}px`, minHeight: s.count ? 2 : 0 }}
                  />
                  <span className="text-[10px] text-white/40">{monthLabel.format(new Date(`${s.month}-01T00:00:00Z`))}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-xl font-semibold text-white">
              Users <span className="text-white/40">{number.format(total)}{q && ` matching “${q}”`}</span>
            </h2>
            <form action="/admin" className="flex w-full max-w-sm gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search name or email"
                  className="border-white/20 bg-white/10 pl-9 text-white placeholder:text-white/40"
                />
              </div>
              <Button type="submit" variant="outline" className="border-transparent bg-white/10 text-white hover:bg-gray-700 hover:text-white">
                Search
              </Button>
            </form>
          </div>

          <div className="overflow-x-auto rounded-lg border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase tracking-wide text-white/50">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium">Last active</th>
                  <th className="px-4 py-3 text-right font-medium">Lists</th>
                  <th className="px-4 py-3 text-right font-medium">Countries</th>
                  <th className="px-4 py-3 text-right font-medium">Keys</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-white/80">
                {users.map((u) => {
                  const self = isAdmin({ email: u.email, emailVerified: true })
                  return (
                    <tr key={u.id} className={u.suspended_at ? 'bg-amber-500/5' : undefined}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {u.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={u.avatar_url} alt="" className="h-8 w-8 rounded-full" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-white/10" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">{u.full_name || '—'}</p>
                            <p className="truncate text-xs text-white/50">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{day.format(new Date(u.created_at))}</td>
                      <td className="whitespace-nowrap px-4 py-3">{u.last_active_at ? day.format(new Date(u.last_active_at)) : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{u.list_count}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{u.country_count}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{u.api_key_count}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {self ? (
                          <span className="rounded bg-blue-500/20 px-2 py-0.5 text-xs text-blue-200">Admin</span>
                        ) : u.suspended_at ? (
                          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs text-amber-200" title={`Since ${day.format(new Date(u.suspended_at))}`}>
                            Suspended
                          </span>
                        ) : (
                          <span className="text-xs text-white/50">Active</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {!self && <UserActions user={{ id: u.id, email: u.email, suspended: Boolean(u.suspended_at) }} />}
                      </td>
                    </tr>
                  )
                })}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-white/50">No users found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="flex items-center justify-between text-sm text-white/60">
              <span>Page {page} of {pages}</span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className="flex items-center gap-1 rounded-md px-3 py-1.5 hover:bg-white/10 hover:text-white">
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={pageHref(page + 1)} className="flex items-center gap-1 rounded-md px-3 py-1.5 hover:bg-white/10 hover:text-white">
                    Next <ChevronRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
