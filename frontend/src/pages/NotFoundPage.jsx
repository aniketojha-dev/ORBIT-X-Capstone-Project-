import { Link } from 'react-router-dom'
import Icon from '../components/ui/Icon'

/** Shown for any address that isn't a page, inside the app or on its own. */
export default function NotFoundPage({ signedIn }) {
  return (
    <div className={`flex items-center justify-center px-4 ${signedIn ? 'py-16' : 'min-h-screen'}`}>
      <div className="card max-w-md w-full p-8 text-center">
        <span className="neu-icon w-14 h-14 mx-auto">
          <Icon name="map" size={24} className="text-primary" />
        </span>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted mt-5">Error 404</p>
        <h1 className="text-xl font-bold text-ink mt-1">This page doesn’t exist</h1>
        <p className="text-sm text-muted mt-2">
          The link may be old or mistyped. If it pointed to an analysis, it may have been deleted.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to={signedIn ? '/' : '/login'} className="btn btn-primary px-4 py-2.5 text-sm">
            {signedIn ? 'Go to the dashboard' : 'Go to sign in'}
          </Link>
          {signedIn && (
            <Link to="/history" className="btn btn-ghost px-4 py-2.5 text-sm">
              Open History
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
