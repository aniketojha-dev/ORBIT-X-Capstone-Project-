import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'

const json = (status, body) => new Response(JSON.stringify(body), { status })

function Probe() {
  const { user, sessionExpired } = useAuth()
  return (
    <div>
      <span data-testid="user">{user ? user.email : 'none'}</span>
      <span data-testid="expired">{String(sessionExpired)}</span>
    </div>
  )
}

function start(storedUser, responses) {
  localStorage.setItem('orbitx_token', 'old-token')
  localStorage.setItem('orbitx_user', JSON.stringify(storedUser))
  const fetch = vi.fn()
  for (const r of responses) fetch.mockImplementationOnce(() => Promise.resolve(r))
  vi.stubGlobal('fetch', fetch)
  const reload = vi.fn()
  const replace = vi.fn()
  vi.stubGlobal('location', { ...window.location, pathname: '/', reload, replace })
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
  return { fetch, reload }
}

afterEach(() => vi.unstubAllGlobals())

const expired = json(401, { error: { code: 'TOKEN_INVALID', message: 'expired' } })

describe('expired sessions', () => {
  it('signs a demo visitor back in to the demo without a "session expired" notice', async () => {
    const demo = { id: 1, email: 'demo@orbitx.dev', name: 'Demo', is_demo: true }
    const { fetch, reload } = start(demo, [expired, json(200, { access_token: 'new-token', user: demo })])
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(fetch.mock.calls[1][0]).toMatch(/\/auth\/demo$/)
    expect(localStorage.getItem('orbitx_token')).toBe('new-token')
    expect(screen.getByTestId('expired')).toHaveTextContent('false')
  })

  it('signs a personal account out and says the session expired', async () => {
    const me = { id: 2, email: 'me@example.com', name: 'Me', is_demo: false }
    const { fetch } = start(me, [expired])
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
    expect(screen.getByTestId('expired')).toHaveTextContent('true')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
