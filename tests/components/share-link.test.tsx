// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ShareLink, publicListUrl } from '@/components/lists/share-link'

const toast = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }))

const LIST_ID = '96020e1e-8786-4277-a495-5aed84a6b72e'
const URL = `${window.location.origin}/directory/${LIST_ID}`

/** Browser APIs jsdom lacks, set per test and removed after. */
function stub(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, { value, configurable: true, writable: true })
}
const stubbed: [object, string][] = [
  [navigator, 'clipboard'], [navigator, 'share'], [window, 'isSecureContext'], [window, 'matchMedia'], [document, 'execCommand'],
]

function renderLink(isPublic = true) {
  render(<ShareLink listId={LIST_ID} listName="Visited" isPublic={isPublic} />)
}
/** Clicks and lets the async handler (clipboard promise) settle. */
async function click(el: Element) {
  await act(async () => { fireEvent.click(el) })
}
const copyButton = () => screen.getByRole('button', { name: /copy link|copied/i }) as HTMLButtonElement

describe('ShareLink', () => {
  beforeEach(() => {
    toast.mockClear()
    stub(window, 'matchMedia', () => ({ matches: false }))
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    for (const [target, key] of stubbed) Reflect.deleteProperty(target, key)
  })

  test('publicListUrl is the absolute /directory link', () => {
    expect(publicListUrl(LIST_ID)).toBe(URL)
  })

  test('writes out the full public URL', () => {
    renderLink()
    expect(screen.getByLabelText('Public link').textContent).toBe(URL)
    expect(screen.getByText('Public link')).toBeTruthy()
  })

  test('a private list still shows the URL, with a hint and copying disabled', () => {
    renderLink(false)
    expect(screen.getByLabelText('Public link').textContent).toBe(URL)
    expect(screen.getByText(/Turn on Public so others can open this link/)).toBeTruthy()
    expect(copyButton().disabled).toBe(true)
  })

  test('copies with the Clipboard API, then shows "Copied" for a moment', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stub(navigator, 'clipboard', { writeText })
    stub(window, 'isSecureContext', true)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    renderLink()

    await click(copyButton())
    expect(copyButton().textContent).toBe('Copied')
    expect(writeText).toHaveBeenCalledWith(URL)
    expect(toast).toHaveBeenCalledWith({ title: 'Link copied' })

    act(() => { vi.advanceTimersByTime(2000) })
    expect(copyButton().textContent).toBe('Copy link')
  })

  test('without a secure context (phone on the LAN dev server) it falls back to execCommand', async () => {
    const writeText = vi.fn()
    stub(navigator, 'clipboard', { writeText })
    stub(window, 'isSecureContext', false)
    let copied = ''
    stub(document, 'execCommand', vi.fn(() => {
      const area = document.querySelector('textarea')
      copied = area && area.selectionEnd > 0 ? area.value : '' // selected, as execCommand copies the selection
      return true
    }))
    renderLink()

    await click(copyButton())
    expect(copyButton().textContent).toBe('Copied')
    expect(writeText).not.toHaveBeenCalled()
    expect(document.execCommand).toHaveBeenCalledWith('copy')
    expect(copied).toBe(URL)
    expect(document.querySelector('textarea')).toBeNull() // cleaned up
  })

  test('falls back too when the Clipboard API rejects', async () => {
    stub(navigator, 'clipboard', { writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    stub(window, 'isSecureContext', true)
    stub(document, 'execCommand', vi.fn(() => true))
    renderLink()

    await click(copyButton())
    expect(copyButton().textContent).toBe('Copied')
    expect(document.execCommand).toHaveBeenCalledWith('copy')
  })

  test('when nothing can copy, says so and asks to copy by hand', async () => {
    stub(document, 'execCommand', vi.fn(() => false))
    renderLink()

    await click(copyButton())
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't copy", variant: 'destructive' }))
    expect(copyButton().textContent).toBe('Copy link')
  })

  test('no Share button on desktop, even where the browser has navigator.share', () => {
    stub(navigator, 'share', vi.fn())
    renderLink()
    expect(screen.queryByRole('button', { name: /share/i })).toBeNull()
  })

  test('on a phone, Share opens the system share sheet with the list', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stub(navigator, 'share', share)
    stub(window, 'matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' }))
    renderLink()

    await click(await screen.findByRole('button', { name: /share/i }))
    expect(share).toHaveBeenCalledWith({ title: 'Visited', url: URL })
  })

  test('dismissing the share sheet is not an error', async () => {
    stub(navigator, 'share', vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError')))
    stub(window, 'matchMedia', () => ({ matches: true }))
    renderLink()

    await click(await screen.findByRole('button', { name: /share/i }))
    expect(navigator.share).toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
  })
})
