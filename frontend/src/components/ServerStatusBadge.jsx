import { useServerStatus, WAKE_ESTIMATE_S } from '../context/ServerStatusContext'
import Icon from './ui/Icon'

const LOOK = {
  checking: { label: 'Connecting', tone: 'text-muted', dot: 'bg-slate-400', ring: 'border-white/10' },
  online: { label: 'Online', tone: 'text-emerald-300', dot: 'bg-emerald-400', ring: 'border-emerald-400/30' },
  waking: { label: 'Waking up', tone: 'text-amber-300', dot: 'bg-amber-400', ring: 'border-amber-400/30' },
  sleeping: { label: 'Sleeping', tone: 'text-sky-300', dot: 'bg-sky-400', ring: 'border-sky-400/30' },
  offline: { label: 'Offline', tone: 'text-rose-300', dot: 'bg-rose-400', ring: 'border-rose-400/30' },
}

const EXPLAIN = {
  checking: 'Checking the ORBIT-X server…',
  online: 'The ORBIT-X server is running.',
  waking: 'The free server was asleep and is starting. This takes up to a minute.',
  sleeping: 'The free server sleeps after 15 minutes without use. It wakes on your next action.',
  offline: "The server isn't responding. It may be restarting.",
}

function Dot({ status, className }) {
  const look = LOOK[status]
  return (
    <span className={`relative flex h-2.5 w-2.5 shrink-0 ${className || ''}`} aria-hidden="true">
      {(status === 'online' || status === 'waking' || status === 'checking') && (
        <span
          className={`absolute inline-flex h-full w-full rounded-full opacity-60 ${look.dot} ${
            status === 'online' ? 'animate-ping [animation-duration:2.5s]' : 'animate-ping'
          }`}
        />
      )}
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${look.dot}`} />
    </span>
  )
}

/**
 * Live server status. `compact` (header) shows a pill; the full version (sign-in
 * page) adds an explanation, a progress bar while waking and a retry button.
 */
export default function ServerStatusBadge({ compact = false, className = '' }) {
  const { status, wakingSeconds, retry } = useServerStatus()
  const look = LOOK[status]
  const progress = Math.min(95, Math.round((wakingSeconds / WAKE_ESTIMATE_S) * 100))
  const label =
    status === 'waking' && wakingSeconds > 0 ? `${look.label} · ${wakingSeconds}s` : look.label

  if (compact) {
    return (
      <span
        role="status"
        aria-live="polite"
        title={EXPLAIN[status]}
        className={`inline-flex items-center gap-2 rounded-full border ${look.ring} bg-white/[0.04] px-2.5 py-1 text-xs font-medium ${look.tone} ${className}`}
      >
        {status === 'sleeping' ? <Icon name="moon" size={13} /> : <Dot status={status} />}
        <span className="sr-only">Server: </span>
        <span className="tabular-nums">
          {look.label}
          {status === 'waking' && wakingSeconds > 0 && <span className="hidden sm:inline"> · {wakingSeconds}s</span>}
        </span>
        {status === 'offline' && (
          <button type="button" onClick={retry} className="underline hover:text-ink">
            Retry
          </button>
        )}
      </span>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border ${look.ring} bg-white/[0.03] px-3.5 py-3 ${className}`}
    >
      <div className="flex items-center gap-2.5">
        {status === 'sleeping' ? (
          <Icon name="moon" size={15} className={look.tone} />
        ) : status === 'waking' ? (
          <Icon name="refresh" size={15} className={`${look.tone} animate-spin`} />
        ) : (
          <Dot status={status} />
        )}
        <span className={`text-sm font-semibold ${look.tone}`}>
          Server: <span className="tabular-nums">{label}</span>
        </span>
        {status === 'offline' && (
          <button type="button" onClick={retry} className="ml-auto text-xs font-semibold text-secondary hover:text-secondary-hover">
            Try again
          </button>
        )}
      </div>
      {status !== 'online' && <p className="mt-1.5 text-xs text-muted">{EXPLAIN[status]}</p>}
      {status === 'waking' && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-200 transition-[width] duration-1000 ease-linear"
            style={{ width: `${Math.max(progress, 4)}%` }}
          />
        </div>
      )}
    </div>
  )
}
