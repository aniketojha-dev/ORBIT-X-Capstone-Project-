import { describe, expect, it } from 'vitest'
import { safeRedirectPath } from './redirect'

describe('safeRedirectPath', () => {
  it('keeps in-app paths and their query', () => {
    expect(safeRedirectPath({ pathname: '/analysis/OX-1', search: '?tab=after' })).toBe('/analysis/OX-1?tab=after')
  })
  it('falls back to the dashboard when there is no target', () => {
    expect(safeRedirectPath(undefined)).toBe('/')
    expect(safeRedirectPath({})).toBe('/')
  })
  it.each(['//evil.example', '/\\evil.example', 'https://evil.example', '/a\tb', '/a\\b', 'javascript:alert(1)'])(
    'refuses %s',
    (pathname) => {
      expect(safeRedirectPath({ pathname })).toBe('/')
    },
  )
  it('never sends you back to the sign-in pages', () => {
    expect(safeRedirectPath({ pathname: '/login' })).toBe('/')
  })
})
