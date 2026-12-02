import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import AdminPage, { metadata } from '@/app/admin/page'
import { suspendUser, USERS_PER_PAGE } from '@/lib/admin-data'
import { run } from '@/lib/db'
import { adminProfile, createProfile, signIn, signOut } from '../helpers/session'

// The header needs the client-side auth provider; it isn't what's under test here
vi.mock('@/components/site-header', () => ({ SiteHeader: () => <header>site header</header> }))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))

type Params = Record<string, string | string[] | undefined>
const render = async (params: Params = {}) =>
  renderToStaticMarkup(await AdminPage({ searchParams: Promise.resolve(params) }))

describe('access', () => {
  test('signed out or not the admin: 404', async () => {
    signOut()
    await expect(render()).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
    await signIn(createProfile())
    await expect(render()).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })

  test('kept out of search engines', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false })
  })
})

describe('as the admin', () => {
  const suspended = randomUUID()
  const withAvatar = randomUUID()

  beforeAll(async () => {
    await signIn(adminProfile())
    run('INSERT INTO profiles (id, email, full_name) VALUES (?, ?, ?)', suspended, `banned-${suspended}@example.test`, 'Banned Bob')
    suspendUser(suspended)
    run('INSERT INTO profiles (id, email, full_name, avatar_url) VALUES (?, ?, ?, ?)',
      withAvatar, `pic-${withAvatar}@example.test`, '', 'https://example.test/a.png')
  })

  test('shows the stats and sign-ups', async () => {
    const html = await render()
    for (const label of ['Users', 'New, 30 days', 'Active, 30 days', 'Suspended', 'API keys', 'Lists',
      'Public lists', 'Countries marked', 'Sign-ups per month']) {
      expect(html).toContain(label)
    }
    expect(html).toContain('new this week')
    expect(html).toContain('in the directory')
  })

  test('lists users with their status, and actions for everyone but the admin', async () => {
    const html = await render()
    expect(html).toContain('Banned Bob')
    expect(html).toMatch(/title="Since [^"]+">Suspended</)
    expect(html).toContain('Unsuspend')
    // The admin's own row: an Admin badge, no buttons. Everyone else has Delete.
    expect(html).toContain('>Admin</span>')
    const rows = html.split('<tr').length - 2 // minus the header row and the text before it
    expect(html.split('>Delete<').length - 1).toBe(rows - 1)
    // A user without a name shows a dash, one with an avatar shows it
    expect(html).toContain('src="https://example.test/a.png"')
    expect(html).toContain('>—</p>')
  })

  test('search narrows the list, and says so', async () => {
    const html = await render({ q: '  Banned Bob ' })
    expect(html).toContain('Banned Bob')
    expect(html).not.toContain(`pic-${withAvatar}`)
    expect(html).toContain('matching “Banned Bob”')
    expect(html).toContain('value="Banned Bob"')
  })

  test('no match: an empty state', async () => {
    expect(await render({ q: 'nobody-has-this-name' })).toContain('No users found')
  })

  test('pages through users, keeping the search', async () => {
    for (let i = 0; i < USERS_PER_PAGE + 5; i++) createProfile({ name: `Paged ${i}` })

    const first = await render({ q: 'Paged' })
    expect(first).toContain('Page 1 of 2')
    expect(first).toContain('href="/admin?q=Paged&amp;page=2"')
    expect(first).not.toContain('Previous')

    const second = await render({ q: ['Paged', 'ignored'], page: '2' })
    expect(second).toContain('href="/admin?q=Paged"')
    expect(second).not.toContain('Next')
    expect(second.split('Paged ').length - 1).toBe(5)

    // Without a search, page 2 links back to the bare URL
    expect(await render({ page: '2' })).toContain('href="/admin"')
  })

  test.each(['abc', '0', '-3'])('a bad page number (%s) shows page 1', async (page) => {
    expect(await render({ page })).toContain('Page 1 of')
  })
})
