const TOKEN_KEY = 'orbitx_token'

// Where the API lives. Empty = same origin (Vite dev proxy or a reverse
// proxy). Set VITE_API_BASE_URL (e.g. https://orbitx-api.example.com) when
// the frontend and backend are hosted separately.
const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
const API_PREFIX = '/api/v1'
const REQUEST_TIMEOUT_MS = 30000

export const UNAUTHORIZED_EVENT = 'orbitx:unauthorized'
// Fired after every request, so the server status badge reflects what real
// calls see: "ok" when the API answered, "down" when it couldn't be reached.
export const API_OK_EVENT = 'orbitx:api-ok'
export const API_DOWN_EVENT = 'orbitx:api-down'
const emit = (name) => window.dispatchEvent(new CustomEvent(name))

// A 401 from these means "wrong email or password", not "session ended".
const SIGN_IN_PATHS = ['/auth/login', '/auth/register', '/auth/demo']

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields || []
  }
}

function apiUrl(path) {
  // Accept both "/projects" and "/api/v1/projects" style paths.
  const clean = path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length) : path
  return `${API_ORIGIN}${API_PREFIX}${clean}`
}

async function rawFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeout || REQUEST_TIMEOUT_MS)
  let resp
  try {
    resp = await fetch(apiUrl(path), { ...options, headers, signal: controller.signal })
  } catch (err) {
    emit(API_DOWN_EVENT)
    if (err?.name === 'AbortError') {
      throw new ApiError(0, 'TIMEOUT', 'The server took too long to respond. Please try again.')
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the ORBIT-X server. Check your connection.')
  } finally {
    clearTimeout(timer)
  }

  // A sleeping or restarting free server answers 502-504 from its proxy.
  emit(resp.status >= 502 && resp.status <= 504 ? API_DOWN_EVENT : API_OK_EVENT)

  if (resp.status === 401 && token && !SIGN_IN_PATHS.includes(path)) {
    // Session expired or revoked: sign out everywhere in the app.
    clearToken()
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
  }
  return resp
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  const resp = await rawFetch(path, { ...options, headers })

  let body = null
  try {
    body = await resp.json()
  } catch {
    // non-JSON (e.g. proxy error page)
  }

  if (!resp.ok) {
    const err = body?.error || {}
    const fallback =
      resp.status >= 502 && resp.status <= 504
        ? 'The server is starting up. This usually takes under a minute.'
        : resp.status >= 500
          ? 'The server had a problem. Please try again shortly.'
          : resp.statusText || 'Request failed'
    throw new ApiError(resp.status, err.code || 'ERROR', err.message || fallback, err.fields)
  }
  return body
}

// Fetch an authenticated image and return an object URL suitable for <img>.
async function imageUrl(apiPath) {
  const resp = await rawFetch(apiPath)
  if (!resp.ok) throw new ApiError(resp.status, 'IMAGE_ERROR', 'Could not load image')
  const blob = await resp.blob()
  return URL.createObjectURL(blob)
}

export const api = {
  get: (path, opts) => request(path, opts),
  post: (path, data) => request(path, { method: 'POST', body: JSON.stringify(data) }),
  put: (path, data) => request(path, { method: 'PUT', body: JSON.stringify(data) }),
  del: (path, data) =>
    request(path, { method: 'DELETE', ...(data === undefined ? {} : { body: JSON.stringify(data) }) }),
  image: imageUrl,
}
