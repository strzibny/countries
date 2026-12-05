// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { SidePanel, isDesktop, panelAfterPick } from '@/components/globe/side-panel'

// jsdom has no PointerEvent: a MouseEvent of the same type reaches React's onPointer*
// handlers and carries clientY; timeStamp is set by hand so flick speed is deterministic
function pointer(el: Element, type: string, clientY: number, timeStamp: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  act(() => { el.dispatchEvent(event) })
}

/** Drags the handle from y=100 by `distance` px in `steps` moves, `ms` apart. */
function drag(handle: Element, distance: number, { steps = 10, ms = 50 } = {}) {
  let t = 1000
  pointer(handle, 'pointerdown', 100, t)
  for (let i = 1; i <= steps; i++) {
    t += ms
    pointer(handle, 'pointermove', 100 + (distance * i) / steps, t)
  }
  pointer(handle, 'pointerup', 100 + distance, t)
}

const sheetOf = (handle: Element) => handle.parentElement as HTMLElement

describe('SidePanel', () => {
  let onClose: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) // not React's scheduler
    HTMLElement.prototype.setPointerCapture = vi.fn()
    onClose = vi.fn<() => void>()
    render(<SidePanel onClose={onClose}><p>Panel content</p></SidePanel>)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  const handle = () => screen.getByRole('button', { name: 'Close panel' })
  const finishAnimation = () => act(() => { vi.advanceTimersByTime(300) })

  test('renders its content under a drag handle', () => {
    expect(screen.getByText('Panel content')).toBeTruthy()
    expect(handle()).toBeTruthy()
  })

  test('a tap on the handle closes the sheet', () => {
    drag(handle(), 0, { steps: 0 })
    expect(onClose).not.toHaveBeenCalled() // waits for the slide-out
    finishAnimation()
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('the sheet follows the finger while dragging, without animating', () => {
    const h = handle()
    pointer(h, 'pointerdown', 100, 1000)
    pointer(h, 'pointermove', 160, 1200)
    expect(sheetOf(h).style.transform).toBe('translateY(60px)')
    expect(sheetOf(h).style.transition).toBe('none')
  })

  test('dragging up does not move the sheet', () => {
    const h = handle()
    pointer(h, 'pointerdown', 100, 1000)
    pointer(h, 'pointermove', 40, 1200)
    expect(sheetOf(h).style.transform).toBe('')
  })

  test('a short, slow pull springs back and keeps the sheet open', () => {
    drag(handle(), 40)
    expect(sheetOf(handle()).style.transform).toBe('')
    finishAnimation()
    expect(onClose).not.toHaveBeenCalled()
  })

  test('pulling it down far enough closes it', () => {
    drag(handle(), 160)
    finishAnimation()
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('a quick flick closes it even when short', () => {
    drag(handle(), 40, { steps: 2, ms: 10 }) // 2px/ms
    finishAnimation()
    expect(onClose).toHaveBeenCalledOnce()
  })

  test('a cancelled drag (e.g. the browser took over the gesture) springs back', () => {
    const h = handle()
    pointer(h, 'pointerdown', 100, 1000)
    pointer(h, 'pointermove', 300, 1500)
    pointer(h, 'pointercancel', 300, 1500)
    expect(sheetOf(h).style.transform).toBe('')
    finishAnimation()
    expect(onClose).not.toHaveBeenCalled()
  })

  test('Enter or Space on the focused handle closes it', () => {
    fireEvent.keyDown(handle(), { key: 'Enter' })
    finishAnimation()
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('panelAfterPick', () => {
  test('on desktop a pick always shows the panel', () => {
    expect(panelAfterPick('none', 'selection', true)).toBe('selection')
    expect(panelAfterPick('lists', 'list-detail', true)).toBe('list-detail')
  })

  test('on a phone a closed sheet stays closed (the bottom bar shows the count)', () => {
    expect(panelAfterPick('none', 'selection', false)).toBe('none')
    expect(panelAfterPick('none', 'list-detail', false)).toBe('none')
  })

  test('on a phone an open sheet switches to what was picked into', () => {
    expect(panelAfterPick('lists', 'selection', false)).toBe('selection')
    expect(panelAfterPick('selection', 'selection', false)).toBe('selection')
  })
})

describe('isDesktop', () => {
  afterEach(() => { Reflect.deleteProperty(window, 'matchMedia') })

  test('follows the md breakpoint', () => {
    const matchMedia = vi.fn((query: string) => ({ matches: query === '(min-width: 768px)' }))
    Object.defineProperty(window, 'matchMedia', { value: matchMedia, configurable: true })
    expect(isDesktop()).toBe(true)
    matchMedia.mockReturnValue({ matches: false })
    expect(isDesktop()).toBe(false)
  })
})
