import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Newer Node versions ship their own (disabled) localStorage global, which
// can hide jsdom's. Give tests a working in-memory Storage either way.
function memoryStorage() {
  let data = new Map()
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
    clear: () => void (data = new Map()),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
}
for (const name of ['localStorage', 'sessionStorage']) {
  let ok = false
  try {
    ok = typeof globalThis[name]?.getItem === 'function'
  } catch {
    ok = false
  }
  if (!ok) Object.defineProperty(globalThis, name, { value: memoryStorage(), configurable: true, writable: true })
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})
