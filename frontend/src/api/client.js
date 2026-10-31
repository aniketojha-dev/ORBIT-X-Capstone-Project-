const TOKEN_KEY = 'orbitx_token'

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
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  const resp = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  })

  let body = null
  try {
    body = await resp.json()
  } catch {
    // non-JSON
  }

  if (!resp.ok) {
    const err = body?.error || {}
    throw new ApiError(resp.status, err.code || 'ERROR', err.message || resp.statusText)
  }
  return body
}

export const api = {
  get: (path) => request(path),
  post: (path, data) => request(path, { method: 'POST', body: JSON.stringify(data) }),
  put: (path, data) => request(path, { method: 'PUT', body: JSON.stringify(data) }),
  del: (path) => request(path, { method: 'DELETE' }),
  image: imageUrl,
}

// Fetch an authenticated image and return an object URL suitable for <img>.
// `apiPath` is a backend-relative path like `/api/v1/projects/.../images/x.png`.
async function imageUrl(apiPath) {
  const path = apiPath.replace(/^\/api\/v1/, '')
  const headers = {}
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`
  const resp = await fetch(`/api/v1${path}`, { headers })
  if (!resp.ok) throw new ApiError(resp.status, 'ERROR', resp.statusText)
  const blob = await resp.blob()
  return URL.createObjectURL(blob)
}
