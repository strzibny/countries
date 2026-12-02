// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { AccountMenuItems } from '@/components/account-menu-items'
import { SignInError } from '@/components/auth/sign-in-error'
import { DropdownMenu, DropdownMenuContent } from '@/components/ui/dropdown-menu'
import { ADMIN_EMAIL } from '@/lib/admin'

const state = vi.hoisted(() => ({
  search: new URLSearchParams(),
  user: null as { email: string; emailVerified: boolean } | null,
  openSettings: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => state.search }))
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('@/components/settings/settings-provider', () => ({ useOpenSettings: () => state.openSettings }))

afterEach(cleanup)

describe('SignInError', () => {
  const show = (query: string) => {
    state.search = new URLSearchParams(query)
    render(<SignInError />)
    return screen.queryByRole('alert')?.textContent ?? null
  }

  test('nothing without an error', () => {
    expect(show('')).toBeNull()
  })

  test('a suspended account sees why', () => {
    expect(show('error=ACCOUNT_SUSPENDED&error_description=Your+account+has+been+suspended.'))
      .toBe('Your account has been suspended.')
  })

  test('a suspended account without a description gets the default message', () => {
    expect(show('error=ACCOUNT_SUSPENDED')).toBe('Your account has been suspended.')
  })

  test('any other error is generic (the description is not echoed)', () => {
    expect(show('error=access_denied&error_description=<b>injected</b>')).toBe('Could not sign you in. Please try again.')
  })
})

describe('AccountMenuItems', () => {
  const adminLink = (user: typeof state.user) => {
    state.user = user
    render(
      <DropdownMenu open>
        <DropdownMenuContent>
          <AccountMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>,
    )
    expect(screen.getByRole('menuitem', { name: /settings/i })).toBeTruthy()
    return screen.queryByRole('menuitem', { name: /admin/i })
  }

  test('the admin sees a link to /admin', () => {
    expect(adminLink({ email: ADMIN_EMAIL, emailVerified: true })?.getAttribute('href')).toBe('/admin')
  })

  test.each([
    [/settings/i, 'profile'],
    [/api keys/i, 'api-keys'],
  ])('%s opens that settings tab', (name, tab) => {
    adminLink(null)
    fireEvent.click(screen.getByRole('menuitem', { name }))
    expect(state.openSettings).toHaveBeenLastCalledWith(tab)
  })

  test.each([
    ['signed out', null],
    ['another user', { email: 'someone@example.test', emailVerified: true }],
    ['the admin email, unverified', { email: ADMIN_EMAIL, emailVerified: false }],
  ])('%s: no admin link', (_, user) => {
    expect(adminLink(user)).toBeNull()
  })
})
