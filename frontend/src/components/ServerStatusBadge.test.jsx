import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ServerStatusProvider } from '../context/ServerStatusContext'
import ServerStatusBadge from './ServerStatusBadge'

const healthy = () => Promise.resolve(new Response(JSON.stringify({ status: 'ok', demo: true }), { status: 200 }))
const gateway = () => Promise.resolve(new Response('waking', { status: 502 }))
const never = () => new Promise(() => {})

function renderBadge(fetchImpl) {
  vi.stubGlobal('fetch', vi.fn(fetchImpl))
  return render(
    <ServerStatusProvider>
      <ServerStatusBadge />
    </ServerStatusProvider>,
  )
}

const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))

describe('server status badge', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows Online when the server answers', async () => {
    renderBadge(healthy)
    await advance(10)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Online')
  })

  it('shows Waking up with a timer while a slow server starts, then Online', async () => {
    let wake
    renderBadge(() => new Promise((r) => (wake = r)))
    await advance(3000)
    expect(screen.getByRole('status')).toHaveTextContent(/Waking up · \d+s/)
    expect(screen.getByRole('status')).toHaveTextContent(/up to a minute/)
    await act(async () => wake(new Response(JSON.stringify({ status: 'ok' }), { status: 200 })))
    await advance(10)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Online')
  })

  it('keeps retrying through gateway errors and goes Offline after 2.5 minutes', async () => {
    const fetch = vi.fn(gateway)
    vi.stubGlobal('fetch', fetch)
    render(
      <ServerStatusProvider>
        <ServerStatusBadge />
      </ServerStatusProvider>,
    )
    await advance(10)
    expect(screen.getByRole('status')).toHaveTextContent('Waking up')
    await advance(155_000)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Offline')
    expect(fetch.mock.calls.length).toBeGreaterThan(20)

    // Retry brings it back once the server answers.
    fetch.mockImplementation(healthy)
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    await advance(10)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Online')
  })

  it('shows Sleeping after 15 quiet minutes and wakes on the next action', async () => {
    const fetch = vi.fn(healthy)
    vi.stubGlobal('fetch', fetch)
    render(
      <ServerStatusProvider>
        <ServerStatusBadge />
      </ServerStatusProvider>,
    )
    await advance(10)
    // Checks stop 10 minutes after the last input; 15 minutes after the last
    // check the server has gone to sleep.
    await advance(26 * 60_000)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Sleeping')
    const callsWhileIdle = fetch.mock.calls.length

    fireEvent.pointerDown(window)
    await advance(10)
    expect(fetch.mock.calls.length).toBeGreaterThan(callsWhileIdle)
    expect(screen.getByRole('status')).toHaveTextContent('Server: Online')
  })

  it('does not ping an idle tab forever', async () => {
    const fetch = vi.fn(healthy)
    vi.stubGlobal('fetch', fetch)
    render(
      <ServerStatusProvider>
        <ServerStatusBadge />
      </ServerStatusProvider>,
    )
    await advance(60 * 60_000)
    // One check at start plus at most a few while the visitor counted as active.
    expect(fetch.mock.calls.length).toBeLessThanOrEqual(6)
  })
})

describe('compact badge', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('renders a pill with the state', async () => {
    vi.stubGlobal('fetch', vi.fn(never))
    render(
      <ServerStatusProvider>
        <ServerStatusBadge compact />
      </ServerStatusProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Connecting')
  })
})
