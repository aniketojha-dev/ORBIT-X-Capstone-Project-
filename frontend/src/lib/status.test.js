import { describe, expect, it } from 'vitest'
import { canDelete, isRunning, statusLabel } from './status'

describe('analysis status helpers', () => {
  it('treats pipeline stages as running, final states as not', () => {
    for (const s of ['QUEUED', 'DOWNLOADING', 'RENDERING']) expect(isRunning(s)).toBe(true)
    for (const s of ['COMPLETED', 'FAILED', 'CANCELLED']) expect(isRunning(s)).toBe(false)
  })

  it('allows deleting queued and finished analyses but not running ones', () => {
    expect(canDelete('QUEUED')).toBe(true)
    expect(canDelete('COMPLETED')).toBe(true)
    expect(canDelete('FAILED')).toBe(true)
    expect(canDelete('DOWNLOADING')).toBe(false)
    expect(canDelete('CHANGE_DETECTION')).toBe(false)
  })

  it('falls back to the raw status for unknown values', () => {
    expect(statusLabel('COMPLETED')).toBe('Complete')
    expect(statusLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })
})
