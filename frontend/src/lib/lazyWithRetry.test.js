import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importWithRetry } from './lazyWithRetry'

describe('importWithRetry', () => {
  let reload
  beforeEach(() => {
    vi.useFakeTimers()
    reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('retries a failed download and returns the module', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce({ default: 'Page' })
    const p = importWithRetry(load)
    await vi.runAllTimersAsync()
    await expect(p).resolves.toEqual({ default: 'Page' })
    expect(load).toHaveBeenCalledTimes(2)
    expect(reload).not.toHaveBeenCalled()
  })

  it('gives up on a stalled download and reloads the page once', async () => {
    const load = vi.fn(() => new Promise(() => {}))
    importWithRetry(load, { tries: 2, timeoutMs: 1000 })
    await vi.runAllTimersAsync()
    expect(load).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('throws instead of reloading again, so it can never loop', async () => {
    sessionStorage.setItem('orbitx:chunk-reload', '1')
    const load = vi.fn().mockRejectedValue(new Error('still broken'))
    const p = importWithRetry(load)
    const assertion = expect(p).rejects.toThrow('still broken')
    await vi.runAllTimersAsync()
    await assertion
    expect(reload).not.toHaveBeenCalled()
  })
})
