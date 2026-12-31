import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, setToken, getToken, UNAUTHORIZED_EVENT } from './client'

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function mockFetch(...responses) {
  const fn = vi.fn()
  for (const r of responses) fn.mockImplementationOnce(() => (r instanceof Error ? Promise.reject(r) : Promise.resolve(r)))
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('sends the token and parses JSON', async () => {
    setToken('tok-1')
    const fetch = mockFetch(json(200, { ok: 1 }))
    await expect(api.get('/projects')).resolves.toEqual({ ok: 1 })
    const [url, opts] = fetch.mock.calls[0]
    expect(url).toMatch(/\/api\/v1\/projects$/)
    expect(opts.headers.Authorization).toBe('Bearer tok-1')
  })

  it('turns the standard error shape into ApiError', async () => {
    mockFetch(json(409, { success: false, error: { code: 'ANALYSIS_RUNNING', message: 'Still running' } }))
    const err = await api.del('/analyses/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, code: 'ANALYSIS_RUNNING', message: 'Still running' })
  })

  it('uses a friendly message for server errors without a body', async () => {
    mockFetch(new Response('Internal error', { status: 500 }))
    const err = await api.get('/projects').catch((e) => e)
    expect(err.message).toMatch(/server had a problem/i)
  })

  it('says the server is starting when its proxy answers 502-504', async () => {
    mockFetch(new Response('Bad gateway', { status: 502 }))
    const err = await api.get('/projects').catch((e) => e)
    expect(err.message).toMatch(/starting up/i)
  })

  it('reports network failures clearly', async () => {
    mockFetch(new TypeError('Failed to fetch'))
    const err = await api.get('/projects').catch((e) => e)
    expect(err.code).toBe('NETWORK_ERROR')
  })

  it('ends the session on a 401 from a signed-in request', async () => {
    setToken('old')
    const onUnauthorized = vi.fn()
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    mockFetch(json(401, { error: { code: 'TOKEN_REVOKED', message: 'Signed out' } }))
    await api.get('/auth/me').catch(() => {})
    window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(getToken()).toBeNull()
  })

  it('keeps the session when a sign-in attempt gets 401', async () => {
    setToken('still-valid')
    const onUnauthorized = vi.fn()
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    mockFetch(json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } }))
    await api.post('/auth/login', { email: 'a@b.co', password: 'x' }).catch(() => {})
    window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    expect(onUnauthorized).not.toHaveBeenCalled()
    expect(getToken()).toBe('still-valid')
  })

  it('sends a JSON body with DELETE when given one', async () => {
    const fetch = mockFetch(new Response(null, { status: 204 }))
    await api.del('/auth/me', { password: 'pw' })
    const [, opts] = fetch.mock.calls[0]
    expect(opts.method).toBe('DELETE')
    expect(JSON.parse(opts.body)).toEqual({ password: 'pw' })
  })
})
