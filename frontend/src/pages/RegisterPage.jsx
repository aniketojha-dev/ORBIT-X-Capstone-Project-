import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Button from '../components/ui/Button'
import { Field, TextInput } from '../components/ui/Field'
import Icon from '../components/ui/Icon'
import Alert from '../components/ui/Alert'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await register(email, name, password)
      navigate('/', { replace: true })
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
          <h2 className="text-lg font-semibold text-ink mb-1">Create account</h2>
          <p className="text-sm text-muted mb-5">Start monitoring change on Earth</p>

          {error && <Alert variant="danger" className="mb-4">{error}</Alert>}

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label="Name" required>
              <TextInput
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
              />
            </Field>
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
            <Field label="Password" hint="At least 8 characters, mixing letters with numbers or symbols" required>
              <TextInput
                type="password"
                required
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              {busy ? 'Creating…' : 'Create account'}
            </Button>
          </form>

          <p className="text-sm text-muted mt-5 text-center">
            Already have an account?{' '}
            <Link to="/login" className="text-secondary hover:text-secondary-hover font-medium">
              Sign in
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
