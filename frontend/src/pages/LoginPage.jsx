import { useEffect, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { api } from '../api/client'
import Button from '../components/ui/Button'
import { Field, TextInput } from '../components/ui/Field'
import Icon from '../components/ui/Icon'
import Alert from '../components/ui/Alert'

export default function LoginPage() {
  const { login, demoLogin, sessionExpired } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from?.pathname || '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const server = useServerStatus()
  const [demoBusy, setDemoBusy] = useState(false)

  async function onDemo() {
    setError('')
    setDemoBusy(true)
    try {
      await demoLogin()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setDemoBusy(false)
    }
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 animate-[fadeInUp_.35s_ease]">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="flex items-center gap-3 mb-8">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-glow ring-4 ring-white/5">
            <Icon name="satellite" size={24} className="text-ink-inverse" strokeWidth={1.6} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gradient">ORBIT-X</h1>
            <p className="text-xs text-muted uppercase tracking-[0.16em] font-medium">AI Satellite Intelligence</p>
          </div>
        </div>

        <div className="card-elevated p-7 sm:p-8">
          <h2 className="text-lg font-semibold text-ink mb-1">Welcome back</h2>
          <p className="text-sm text-muted mb-5">Sign in to your workspace</p>

          {server.waking && (
            <Alert variant="info" className="mb-4" icon="refresh">
              Waking up the server. The free hosting tier sleeps when idle, so the first visit can take up to a minute.
            </Alert>
          )}
          {server.down && (
            <Alert variant="warning" className="mb-4">
              The server is not responding right now. It may be restarting or under maintenance.{' '}
              <button type="button" className="underline font-medium" onClick={server.retry}>Try again</button>
            </Alert>
          )}

          {server.demo && (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                icon="satellite"
                className="w-full"
                loading={demoBusy}
                onClick={onDemo}
              >
                {demoBusy ? 'Opening demo…' : 'Try the live demo'}
              </Button>
              <p className="text-xs text-muted text-center mt-2">No sign-up. Opens a shared workspace with a finished example analysis.</p>
              <div className="flex items-center gap-3 my-5 text-xs text-muted">
                <span className="h-px flex-1 bg-white/10" /> or sign in <span className="h-px flex-1 bg-white/10" />
              </div>
            </>
          )}

          {!error && sessionExpired && <Alert variant="warning" className="mb-4">Your session expired. Please sign in again.</Alert>}
          {error && <Alert variant="danger" className="mb-4">{error}</Alert>}

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Email" required>
              <TextInput
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
              />
            </Field>
            <Field label="Password" required>
              <TextInput
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
              />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <p className="text-sm text-muted mt-5 text-center">
            Don't have an account?{' '}
            <Link to="/register" className="text-secondary hover:text-secondary-hover font-medium">
              Create account
            </Link>
          </p>
          <p className="text-xs text-muted mt-3 text-center">
            <Link to="/privacy" className="hover:text-ink">
              Privacy and data
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

// Polls /health until the API answers: free hosts sleep when idle and take a
// while to wake. Reports whether the server offers the public demo, and says
// so plainly (with a retry) if the server stays unreachable.
function useServerStatus() {
  const [state, setState] = useState({ demo: false, waking: false, down: false })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let cancelled = false
    let timer
    let attempts = 0
    const check = async () => {
      try {
        const health = await api.get('/health')
        if (!cancelled) setState({ demo: !!health?.demo, waking: false, down: false })
      } catch {
        attempts += 1
        if (cancelled) return
        if (attempts < 24) {
          setState((s) => ({ ...s, waking: true, down: false }))
          timer = setTimeout(check, 5000)
        } else {
          setState({ demo: false, waking: false, down: true })
        }
      }
    }
    check()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [round])
  return { ...state, retry: () => setRound((r) => r + 1) }
}
