import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import { useServerStatus } from './ServerStatusContext'

// One check of the satellite data service, shared by the sidebar, the
// dashboard and the New Analysis page, so they never disagree and the
// endpoint is called once per visit instead of once per component.

const SatelliteStatusContext = createContext({ status: null, checking: true, recheck: () => {} })

export function SatelliteStatusProvider({ children }) {
  const [status, setStatus] = useState(null)
  const [checking, setChecking] = useState(true)

  const recheck = useCallback(async () => {
    setChecking(true)
    try {
      setStatus(await api.get('/satellite/status'))
    } catch (err) {
      setStatus({ ready: false, message: err?.message })
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    recheck()
  }, [recheck])

  // A failed check during a server outage says nothing about the satellites:
  // check again as soon as our own server answers.
  const server = useServerStatus()
  useEffect(() => {
    if (server.status === 'online' && status?.ready === false) recheck()
  }, [server.status]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({ status, checking, recheck }), [status, checking, recheck])
  return <SatelliteStatusContext.Provider value={value}>{children}</SatelliteStatusContext.Provider>
}

/**
 * { status, checking, recheck, ready }
 * ready is null while the first check runs, then true or false.
 */
export function useSatelliteStatus() {
  const ctx = useContext(SatelliteStatusContext)
  const server = useServerStatus()
  let ready = ctx.status == null ? null : ctx.status.ready !== false
  // While our own server is unreachable the satellite state is unknown, not "down".
  if (ready === false && server.status !== 'online') ready = null
  return { ...ctx, ready }
}
