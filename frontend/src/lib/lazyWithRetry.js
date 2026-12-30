import { lazy } from 'react'

const RELOAD_FLAG = 'orbitx:chunk-reload'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Load a page file, retrying when the download fails or stalls.
 *
 * A stalled request would otherwise leave the page on "Loading…" forever.
 * Browsers often remember a failed module download, so the dependable recovery
 * is the one-time page reload at the end: it also picks up new file names when
 * the site was redeployed while the tab was open.
 */
export async function importWithRetry(load, { tries = 2, timeoutMs = 10000 } = {}) {
  let lastError
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const mod = await Promise.race([
        load(),
        wait(timeoutMs).then(() => {
          throw new Error('Page download timed out')
        }),
      ])
      sessionStorage.removeItem(RELOAD_FLAG)
      return mod
    } catch (err) {
      lastError = err
      if (attempt < tries - 1) await wait(800 * (attempt + 1))
    }
  }
  if (!sessionStorage.getItem(RELOAD_FLAG)) {
    sessionStorage.setItem(RELOAD_FLAG, '1')
    window.location.reload()
    return new Promise(() => {})
  }
  throw lastError
}

export default function lazyWithRetry(load) {
  return lazy(() => importWithRetry(load))
}
