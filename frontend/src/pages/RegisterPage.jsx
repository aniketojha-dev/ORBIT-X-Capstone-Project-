import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Button from '../components/ui/Button'
import { Field, TextInput } from '../components/ui/Field'
import Alert from '../components/ui/Alert'
import AuthLayout from '../components/layout/AuthLayout'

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
    <AuthLayout>
        <div className="card-elevated p-7 sm:p-8">
          <h1 className="text-lg font-semibold text-ink mb-1">Create account</h1>
          <p className="text-sm text-muted mb-5">Free. Your analyses stay private to you.</p>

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
