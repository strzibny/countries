// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { UserActions } from '@/app/admin/user-actions'

const actions = vi.hoisted(() => ({
  suspendUserAction: vi.fn(),
  unsuspendUserAction: vi.fn(),
  deleteUserAction: vi.fn(),
}))
vi.mock('@/app/admin/actions', () => actions)

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const user = { id: 'u1', email: 'someone@example.test', suspended: false }
const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(() => {
  for (const fn of [...Object.values(actions), ...Object.values(toast)]) fn.mockReset()
})
afterEach(cleanup)

describe('an active user', () => {
  test('suspend asks first, then suspends and confirms with a toast', async () => {
    actions.suspendUserAction.mockResolvedValue({ ok: true })
    render(<UserActions user={user} />)
    expect(screen.queryByRole('button', { name: /unsuspend/i })).toBeNull()

    fireEvent.click(button(/^suspend$/i))
    expect(screen.getByRole('dialog').textContent).toContain('Suspend this user?')
    expect(screen.getByRole('dialog').textContent).toContain(user.email)
    expect(actions.suspendUserAction).not.toHaveBeenCalled()

    fireEvent.click(button(/^suspend$/i)) // the dialog's confirm button (the row's is behind the modal)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(actions.suspendUserAction).toHaveBeenCalledWith('u1')
    expect(toast.success).toHaveBeenCalledWith('User suspended', { description: user.email })
  })

  test('cancel closes the dialog without doing anything', () => {
    render(<UserActions user={user} />)
    fireEvent.click(button(/^delete$/i))
    expect(screen.getByRole('dialog').textContent).toContain("can't be undone")
    fireEvent.click(button('Cancel'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(actions.deleteUserAction).not.toHaveBeenCalled()
  })

  test('Escape closes the dialog too', () => {
    render(<UserActions user={user} />)
    fireEvent.click(button(/^delete$/i))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('delete forever, and a failure is shown as an error toast', async () => {
    actions.deleteUserAction.mockResolvedValue({ ok: false, error: 'User not found' })
    render(<UserActions user={user} />)
    fireEvent.click(button(/^delete$/i))
    fireEvent.click(button('Delete forever'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't do that", { description: 'User not found' }))
    expect(actions.deleteUserAction).toHaveBeenCalledWith('u1')
  })

  test('while an action runs, the dialog stays open and its buttons are disabled', async () => {
    let finish!: (value: { ok: true }) => void
    actions.deleteUserAction.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(<UserActions user={user} />)
    fireEvent.click(button(/^delete$/i))
    fireEvent.click(button('Delete forever'))

    await waitFor(() => expect((button('Delete forever') as HTMLButtonElement).disabled).toBe(true))
    expect((button('Cancel') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }) // ignored while pending
    expect(screen.getByRole('dialog')).toBeTruthy()

    await act(async () => finish({ ok: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('User deleted', { description: user.email })
  })
})

describe('a suspended user', () => {
  test('unsuspend runs straight away, with a spinner while it does', async () => {
    let finish!: (value: { ok: true }) => void
    actions.unsuspendUserAction.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    render(<UserActions user={{ ...user, suspended: true }} />)
    expect(screen.queryByRole('button', { name: /^suspend$/i })).toBeNull()

    fireEvent.click(button(/unsuspend/i))
    await waitFor(() => expect((button(/unsuspend/i) as HTMLButtonElement).disabled).toBe(true))
    expect(button(/unsuspend/i).querySelector('.animate-spin')).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()

    await act(async () => finish({ ok: true }))
    expect(actions.unsuspendUserAction).toHaveBeenCalledWith('u1')
    expect(toast.success).toHaveBeenCalledWith('User unsuspended', { description: user.email })
    expect((button(/unsuspend/i) as HTMLButtonElement).disabled).toBe(false)
  })
})
