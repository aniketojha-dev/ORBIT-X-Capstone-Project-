// Where to send someone after they sign in. Only paths inside this app are
// allowed, so a crafted link can never bounce a user to another site
// ("//evil.example", "/\evil.example", "https://…", control characters).
export function safeRedirectPath(target) {
  const path = typeof target?.pathname === 'string' ? target.pathname : ''
  const search = typeof target?.search === 'string' ? target.search : ''
  const candidate = `${path}${search}`
  if (!candidate.startsWith('/')) return '/'
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return '/'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(candidate)) return '/'
  if (candidate === '/login' || candidate === '/register') return '/'
  return candidate
}
