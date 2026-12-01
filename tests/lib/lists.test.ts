import { describe, expect, test } from 'vitest'
import { DEFAULT_COLOR } from '@/types/database'
import { isHexColor, parseGroups, resolveGroup } from '@/lib/lists'

const groups = [{ id: 'a', name: 'A', color: '#22c55e' }]

test('isHexColor accepts only 6-digit hex', () => {
  expect(['#22c55e', '#22C55E'].every(isHexColor)).toBe(true)
  expect(['22c55e', '#0f0', '#22c55e0', 'green', '', null, 1].some(isHexColor)).toBe(false)
})

describe('parseGroups', () => {
  test('trims names and lowercases colors', () => {
    expect(parseGroups([{ id: 'a', name: ' A ', color: '#22C55E', extra: 1 }]))
      .toEqual({ groups: [{ id: 'a', name: 'A', color: '#22c55e' }] })
  })
  test('treats missing groups as none', () => {
    expect(parseGroups(undefined)).toEqual({ groups: [] })
    expect(parseGroups(null)).toEqual({ groups: [] })
  })
  test('rejects blank ids and names', () => {
    expect(parseGroups([{ id: ' ', name: 'A', color: '#22c55e' }]).error).toBeDefined()
    expect(parseGroups([{ id: 'a', name: ' ', color: '#22c55e' }]).error).toBeDefined()
    expect(parseGroups([null]).error).toBeDefined()
  })
})

describe('resolveGroup', () => {
  test('a group’s color for a country in it, the default otherwise', () => {
    expect(resolveGroup(groups, 'a', undefined)).toEqual({ groupId: 'a', color: '#22c55e' })
    for (const none of [undefined, null, '']) {
      expect(resolveGroup(groups, none, undefined)).toEqual({ groupId: null, color: DEFAULT_COLOR })
    }
  })
  test('accepts a color only when it is the one the country gets anyway', () => {
    expect(resolveGroup(groups, 'a', '#22C55E').error).toBeUndefined()
    expect(resolveGroup(groups, null, DEFAULT_COLOR).error).toBeUndefined()
    expect(resolveGroup(groups, 'a', '').error).toBeUndefined()
    expect(resolveGroup(groups, 'a', DEFAULT_COLOR).error).toMatch(/recolor the group instead/)
    expect(resolveGroup(groups, null, '#22c55e').error).toMatch(/put it in a group to color it/)
  })
  test('an unknown group is an error', () => {
    expect(resolveGroup(groups, 'nope', undefined).error).toBe('Unknown group "nope"')
  })
})
