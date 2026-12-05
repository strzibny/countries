// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { AboutDialog } from '@/components/about-dialog'
import { MobileNavMenu } from '@/components/mobile-nav-menu'
import { buttonVariants } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const openSettings = vi.hoisted(() => vi.fn())
vi.mock('@/components/settings/settings-provider', () => ({ useOpenSettings: () => openSettings }))

afterEach(cleanup)

describe('MobileNavMenu', () => {
  const open = () => fireEvent.keyDown(screen.getByRole('button', { name: 'Menu' }), { key: 'Enter' })

  test('is hidden from the md breakpoint up (desktop shows the buttons instead)', () => {
    render(<MobileNavMenu onAbout={() => {}} />)
    expect(screen.getByRole('button', { name: 'Menu' }).className).toContain('md:hidden')
  })

  test('holds About and Public lists', () => {
    const onAbout = vi.fn()
    render(<MobileNavMenu onAbout={onAbout} />)
    open()
    expect(screen.getByRole('menuitem', { name: /public lists/i }).getAttribute('href')).toBe('/directory')
    fireEvent.click(screen.getByRole('menuitem', { name: /about/i }))
    expect(onAbout).toHaveBeenCalledOnce()
  })

  test('adds the items passed to it', () => {
    render(
      <MobileNavMenu onAbout={() => {}}>
        <DropdownMenuItem>Get started</DropdownMenuItem>
      </MobileNavMenu>,
    )
    open()
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['About', 'Public lists', 'Get started'])
  })
})

describe('AboutDialog', () => {
  test('explains sharing: private by default, Public, Discoverable', () => {
    render(<AboutDialog open onOpenChange={() => {}} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('Lists are private until you share them')
    expect(dialog.textContent).toMatch(/Public: anyone with the link can view the list/)
    expect(dialog.textContent).toMatch(/Discoverable: the list also appears in Public lists/)
  })

  test('the Public lists link goes to the directory and closes the dialog', () => {
    const onOpenChange = vi.fn()
    render(<AboutDialog open onOpenChange={onOpenChange} />)
    const link = screen.getByRole('link', { name: 'Public lists' })
    expect(link.getAttribute('href')).toBe('/directory')
    link.addEventListener('click', e => e.preventDefault()) // jsdom can't navigate
    fireEvent.click(link)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test('scrolls instead of overflowing a phone screen', () => {
    render(<AboutDialog open onOpenChange={() => {}} />)
    expect(screen.getByRole('dialog').className).toMatch(/max-h-\[85dvh\].*overflow-y-auto/)
  })
})

describe('Button', () => {
  // The app is dark-only; `dark:` variants in the base classes outranked colors passed in
  // className, so header buttons hovered to dark text on a dark background
  test.each(['default', 'outline', 'ghost', 'secondary', 'destructive', 'link'] as const)(
    'the %s variant has no dark: overrides', (variant) => {
      expect(buttonVariants({ variant })).not.toMatch(/\bdark:(hover:)?(bg|text|border)-/)
    },
  )

  test('colors passed in className replace the variant colors', () => {
    const classes = cn(buttonVariants({ variant: 'outline' }), 'bg-white/10 border-transparent text-white hover:bg-gray-700 hover:text-white').split(' ')
    expect(classes.filter(c => c.startsWith('hover:bg-'))).toEqual(['hover:bg-gray-700'])
    expect(classes.filter(c => c.startsWith('hover:text-'))).toEqual(['hover:text-white'])
    expect(classes.filter(c => /^bg-/.test(c))).toEqual(['bg-white/10'])
    expect(classes.filter(c => /^border-(?!0)[a-z]/.test(c))).toEqual(['border-transparent'])
  })

  test('only colors are animated, so a hover does not flash through other states', () => {
    expect(buttonVariants()).toContain('transition-colors')
    expect(buttonVariants()).not.toContain('transition-all')
  })
})
