// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DeleteAccount } from '@/components/settings/delete-account'

const toast = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }))

const EMAIL = 'pat@example.com'

describe('DeleteAccount', () => {
  let onDeleted: ReturnType<typeof vi.fn<() => void>>
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    toast.mockClear()
    onDeleted = vi.fn<() => void>()
    fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ deleted: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<DeleteAccount email={EMAIL} onDeleted={onDeleted} />)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const start = () => fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
  const input = () => screen.getByLabelText(/to confirm/i) as HTMLInputElement
  const type = (text: string) => fireEvent.change(input(), { target: { value: text } })
  const deleteButton = () => screen.getByRole('button', { name: /delete my account/i }) as HTMLButtonElement
  const confirmDelete = async () => { await act(async () => { fireEvent.click(deleteButton()) }) }

  test('starts closed: nothing to type, nothing deleted', () => {
    expect(screen.queryByLabelText(/to confirm/i)).toBeNull()
    expect(screen.getByText(/can.t be undone/i)).toBeTruthy()
  })

  test('opening it explains what will be deleted and asks to retype the email', () => {
    start()
    for (const what of [/all your lists/, /public links/, /API keys/, /Google sign-in/]) {
      expect(screen.getByText(what)).toBeTruthy()
    }
    expect(screen.getByText(EMAIL)).toBeTruthy()
    expect(input().value).toBe('')
  })

  test('the delete button stays disabled until the email is typed exactly', () => {
    start()
    expect(deleteButton().disabled).toBe(true)
    for (const wrong of ['pat', 'pat@example.co', 'DELETE', 'someone@example.com']) {
      type(wrong)
      expect(deleteButton().disabled).toBe(true)
    }
    type(' PAT@example.com ')
    expect(deleteButton().disabled).toBe(false)
  })

  test('deleting sends the typed confirmation and then leaves', async () => {
    start()
    type(EMAIL)
    await confirmDelete()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/profile', expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({ confirm: EMAIL }),
    }))
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Account deleted' }))
    expect(onDeleted).toHaveBeenCalledOnce()
  })

  test('a server error is shown, nothing is left, and it can be tried again', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Failed to delete account' }), { status: 500 }))
    start()
    type(EMAIL)
    await confirmDelete()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "Couldn't delete your account", description: 'Failed to delete account', variant: 'destructive',
    }))
    expect(onDeleted).not.toHaveBeenCalled()
    expect(deleteButton().disabled).toBe(false)
  })

  test('Cancel closes it and forgets what was typed', () => {
    start()
    type(EMAIL)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText(/to confirm/i)).toBeNull()
    start()
    expect(input().value).toBe('')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
