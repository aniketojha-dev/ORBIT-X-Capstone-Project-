import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Icon from '../components/ui/Icon'
import { REPO_URL } from '../lib/links'
import SecurityCard from '../components/account/SecurityCard'


function Row({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-sm text-ink text-right min-w-0 truncate">{children}</span>
    </div>
  )
}

export default function AccountPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const signOut = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Account</h1>
        <p className="text-sm text-muted mt-0.5">Your profile and information about this workspace.</p>
      </div>

      <Card title="Profile">
        <div className="flex items-center gap-4 pb-2">
          <span className="w-14 h-14 rounded-full neu-sm flex items-center justify-center shrink-0">
            <span className="text-xl font-semibold text-secondary">
              {(user?.name || 'U').slice(0, 1).toUpperCase()}
            </span>
          </span>
          <div className="min-w-0">
            <div className="text-base font-semibold text-ink truncate">{user?.name}</div>
            <div className="text-sm text-muted truncate">{user?.email}</div>
          </div>
        </div>
        <div className="divide-y divide-border">
          <Row label="Account type">{user?.is_demo ? 'Shared demo workspace' : 'Personal account'}</Row>
          <Row label="Who can see your analyses">
            {user?.is_demo ? 'Every demo visitor' : 'Only you'}
          </Row>
        </div>
        {user?.is_demo && (
          <p className="mt-3 text-xs text-muted">
            The demo workspace is shared and is reset from time to time. Create your own account to keep your
            analyses private.
          </p>
        )}
      </Card>

      {!user?.is_demo && <SecurityCard />}

      <Card title="About ORBIT-X">
        <div className="divide-y divide-border">
          <Row label="Imagery">Sentinel-2 L2A and Landsat C2 L2</Row>
          <Row label="Data source">Microsoft Planetary Computer</Row>
          <Row label="Largest area per analysis">100 km²</Row>
        </div>
        <p className="mt-3 text-xs text-muted">
          The demo runs on free hosting. Outside daytime hours (India time) the server can sleep, and the
          next request then takes around a minute while it wakes up.
        </p>
        <Link to="/privacy" className="mt-3 block text-sm font-semibold text-secondary hover:text-secondary-hover">
          Privacy and data
        </Link>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-secondary hover:text-secondary-hover"
        >
          <Icon name="code" size={16} />
          Source code and documentation
        </a>
      </Card>

      <div className="flex flex-wrap gap-3">
        {user?.is_demo && (
          <Button
            variant="secondary"
            icon="user"
            onClick={() => {
              logout()
              navigate('/register')
            }}
          >
            Create your own account
          </Button>
        )}
        <Button variant="danger" icon="logout" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </div>
  )
}
