import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, API_DOWN_EVENT, API_OK_EVENT } from '../api/client'

/**
 * Tracks whether the backend is reachable, so the UI can say so.
 *
 * The website is always online (Vercel), but the API runs on a free Render
 * instance that sleeps after 15 minutes without requests and needs up to a
 * minute to wake. States:
 *
 *   checking  first health check still running (short)
 *   online    the API answered recently
 *   waking    the API isn't answering yet; free servers take ~1 minute to start
 *   sleeping  nothing reached the API for 15 minutes, so it has probably gone
 *             to sleep; it wakes on the next action
 *   offline   it stayed unreachable for over two and a half minutes
 *
 * Checks run only while the tab is visible and the visitor is active, so an
 * idle tab never keeps the free server awake.
 */

export const WAKE_ESTIMATE_S = 60
const SHOW_WAKING_AFTER_MS = 2500 // a slow first answer means it's starting up
const OFFLINE_AFTER_MS = 150_000
const WAKING_RETRY_MS = 5000
const OFFLINE_RETRY_MS = 30_000
const ONLINE_CHECK_MS = 120_000
const SLEEP_AFTER_MS = 15 * 60_000 // Render's idle timeout
const ACTIVE_WINDOW_MS = 10 * 60_000 // stop checking after 10 min without input

const ServerStatusContext = createContext(null)

export function ServerStatusProvider({ children }) {
  const [status, setStatus] = useState('checking')
  const [demo, setDemo] = useState(false)
  const [wakingSince, setWakingSince] = useState(null)
  const [now, setNow] = useState(() => Date.now())

  const statusRef = useRef('checking')
  const lastSeen = useRef(0)
  const lastActive = useRef(Date.now())
  const trouble = useRef(null) // when the current outage started
  const inFlight = useRef(false)
  const retryTimer = useRef(null)

  const set = useCallback((s) => {
    statusRef.current = s
    setStatus(s)
  }, [])

  const markOnline = useCallback(() => {
    lastSeen.current = Date.now()
    trouble.current = null
    setWakingSince(null)
    if (statusRef.current !== 'online') set('online')
  }, [set])

  const check = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    clearTimeout(retryTimer.current)
    const started = Date.now()
    if (statusRef.current === 'sleeping' || statusRef.current === 'offline') {
      trouble.current = trouble.current ?? started
    }
    // Only call it "waking" if the answer is slow; a quick answer stays quiet.
    const slow = setTimeout(() => {
      if (statusRef.current !== 'offline') {
        trouble.current = trouble.current ?? started
        setWakingSince((w) => w ?? trouble.current)
        set('waking')
      }
    }, SHOW_WAKING_AFTER_MS)
    try {
      const health = await api.get('/health', { timeout: 65_000 })
      setDemo(!!health?.demo)
      markOnline()
    } catch {
      trouble.current = trouble.current ?? started
      if (Date.now() - trouble.current >= OFFLINE_AFTER_MS) {
        set('offline')
        setWakingSince(null)
        retryTimer.current = setTimeout(check, OFFLINE_RETRY_MS)
      } else {
        setWakingSince((w) => w ?? trouble.current)
        set('waking')
        retryTimer.current = setTimeout(check, WAKING_RETRY_MS)
      }
    } finally {
      clearTimeout(slow)
      inFlight.current = false
    }
  }, [markOnline, set])

  // First check, plus reacting to what ordinary API calls see.
  useEffect(() => {
    check()
    const onOk = () => markOnline()
    const onDown = () => check()
    window.addEventListener(API_OK_EVENT, onOk)
    window.addEventListener(API_DOWN_EVENT, onDown)
    return () => {
      window.removeEventListener(API_OK_EVENT, onOk)
      window.removeEventListener(API_DOWN_EVENT, onDown)
      clearTimeout(retryTimer.current)
    }
  }, [check, markOnline])

  // A slow clock: updates the waking timer, notices sleep, and re-checks an
  // online server now and then while someone is actually using the page.
  useEffect(() => {
    const tick = setInterval(() => {
      const t = Date.now()
      setNow(t)
      const s = statusRef.current
      if (s === 'online' && t - lastSeen.current >= SLEEP_AFTER_MS) set('sleeping')
      const active = document.visibilityState === 'visible' && t - lastActive.current < ACTIVE_WINDOW_MS
      if (s === 'online' && active && t - lastSeen.current >= ONLINE_CHECK_MS) check()
    }, 1000)
    return () => clearInterval(tick)
  }, [check, set])

  // Coming back to the page wakes a sleeping server straight away.
  useEffect(() => {
    const onActivity = () => {
      const wasIdle = Date.now() - lastActive.current > 5000
      lastActive.current = Date.now()
      if (wasIdle && document.visibilityState === 'visible' && statusRef.current === 'sleeping') check()
    }
    const events = ['pointerdown', 'keydown', 'visibilitychange', 'focus']
    events.forEach((e) => window.addEventListener(e, onActivity))
    return () => events.forEach((e) => window.removeEventListener(e, onActivity))
  }, [check])

  const value = useMemo(
    () => ({
      status,
      demo,
      wakingSeconds: wakingSince ? Math.max(0, Math.round((now - wakingSince) / 1000)) : 0,
      retry: () => {
        trouble.current = Date.now()
        setWakingSince(trouble.current)
        set('waking')
        check()
      },
    }),
    [status, demo, wakingSince, now, check, set],
  )

  return <ServerStatusContext.Provider value={value}>{children}</ServerStatusContext.Provider>
}

export function useServerStatus() {
  const ctx = useContext(ServerStatusContext)
  if (!ctx) throw new Error('useServerStatus must be used inside ServerStatusProvider')
  return ctx
}
