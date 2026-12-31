import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Button from '../components/ui/Button'
import { Field, TextInput } from '../components/ui/Field'
import Alert from '../components/ui/Alert'
import AuthLayout from '../components/layout/AuthLayout'
import ServerStatusBadge from '../components/ServerStatusBadge'
import { useServerStatus } from '../context/ServerStatusContext'

export default function LoginPage() {
  const { login, demoLogin, sessionExpired } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // Where the visitor was heading before being asked to sign in (a shared link).
  const target = location.state?.from
  const from = target?.pathname ? `${target.pathname}${target.search || ''}` : '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const server = useServerStatus()
  const serverStarting = server.status === 'checking' || server.status === 'waking'
  const [demoBusy, setDemoBusy] = useState(false)

  async function onDemo() {
    setError('')
    setDemoBusy(true)
    try {
      await demoLogin()
      navigate(from, { replace: true })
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
    <AuthLayout>
        <div className="card-elevated p-7 sm:p-8">
          <h1 className="text-lg font-semibold text-ink mb-1">Welcome back</h1>
          <p className="text-sm text-muted mb-5">Sign in to your workspace</p>

          <ServerStatusBadge className="mb-5" />

          {(server.demo || serverStarting) && (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                icon="satellite"
                className="w-full"
                loading={demoBusy}
                disabled={serverStarting}
                onClick={onDemo}
              >
                {demoBusy ? 'Opening demo…' : 'Try the live demo'}
              </Button>
              <p className="text-xs text-muted text-center mt-2">
                {serverStarting
                  ? 'The demo opens as soon as the server is awake.'
                  : 'No sign-up. Opens a shared workspace with a finished example analysis.'}
              </p>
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
            <Link to="/about" className="hover:text-ink">
              About ORBIT-X
            </Link>
            <span aria-hidden="true"> · </span>
            <Link to="/privacy" className="hover:text-ink">
              Privacy and data
            </Link>
          </p>
        </div>
    </AuthLayout>
  )
}
