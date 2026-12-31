import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useServerStatus } from '../context/ServerStatusContext'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Icon from '../components/ui/Icon'
import MetricCard from '../components/ui/MetricCard'
import StatusBadge from '../components/ui/StatusBadge'
import Alert from '../components/ui/Alert'
import AuthImage from '../components/ui/AuthImage'
import { SkeletonCard } from '../components/ui/Skeleton'
import { isRunning } from '../lib/status'
import { analysisTitle, formatArea, formatDateTime, formatPct, formatRange } from '../lib/format'
import { useSatelliteStatus } from '../context/SatelliteStatusContext'

export default function DashboardPage() {
  const navigate = useNavigate()
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [latest, setLatest] = useState(null)
  const satellite = useSatelliteStatus()

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const list = (await api.get('/analyses')) || []
      setHistory(list)
      const done = list.find((a) => a.status === 'COMPLETED')
      setLatest(done ? await api.get(`/analyses/${done.analysis_id}`).catch(() => done) : null)
    } catch (err) {
      setHistory([])
      setLoadError(err?.message || 'Could not load your analyses.')
    } finally {
      setLoading(false)
    }
  }, [])

  // When the server comes back after an outage, reload without a click.
  const server = useServerStatus()
  useEffect(() => {
    if (server.status === 'online' && loadError) load()
  }, [server.status]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load()
  }, [load])

  const completed = history.filter((a) => a.status === 'COMPLETED').length
  const running = history.filter((a) => isRunning(a.status)).length
  const failed = history.filter((a) => a.status === 'FAILED').length

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-[fadeInUp_.25s_ease]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Dashboard</h1>
          <p className="text-sm text-muted mt-0.5">Your latest results and analyses at a glance.</p>
        </div>
        <Button icon="plus" onClick={() => navigate('/analysis')}>
          New analysis
        </Button>
      </div>

      {satellite.ready === false && !loadError && server.status === 'online' && (
        <Alert
          variant="warning"
          title="Satellite data is unavailable"
          action={
            <Button variant="ghost" size="sm" icon="refresh" onClick={satellite.recheck}>
              Check again
            </Button>
          }
        >
          New analyses can’t start until the satellite catalogue answers again. Finished results are unaffected.
        </Alert>
      )}

      {loadError && (
        <Alert variant="danger" title="Could not load your analyses" action={<Button variant="ghost" size="sm" icon="refresh" onClick={load}>Try again</Button>}>
          {loadError}
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} rows={2} />)}
        </div>
      ) : loadError && history.length === 0 ? null : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Analyses" value={history.length} icon="analysis" sub="In this workspace" />
          <MetricCard label="Completed" value={completed} icon="checkCircle" sub="Results ready to view" />
          <MetricCard label="In progress" value={running} icon="refresh" sub={running ? 'Updating automatically' : 'Nothing running'} />
          <MetricCard label="Failed" value={failed} icon="warning" sub={failed ? 'Open one to see why' : 'No failures'} />
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2"><SkeletonCard rows={6} /></div>
          <SkeletonCard rows={6} />
        </div>
      ) : loadError && history.length === 0 ? null : history.length === 0 ? (
        <GettingStarted onStart={() => navigate('/analysis')} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2">
            {latest ? <LatestResult a={latest} /> : <NoResultYet running={running} />}
          </div>
          <Card
            title="Recent analyses"
            actions={
              <Link to="/history" className="text-sm font-medium text-secondary hover:text-secondary-hover">
                View all
              </Link>
            }
            bodyClassName="!p-0"
          >
            <ul className="divide-y divide-border">
              {history.slice(0, 5).map((a) => (
                <li key={a.analysis_id}>
                  <Link
                    to={`/analysis/${a.analysis_id}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-ink truncate">{analysisTitle(a)}</div>
                      <div className="text-xs text-muted mt-0.5 truncate">{formatRange(a.before_date, a.after_date)}</div>
                    </div>
                    <StatusBadge status={a.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  )
}

function LatestResult({ a }) {
  const cs = a.change_summary || {}
  const overlay = a.images?.overlay
  return (
    <Card
      title="Latest result"
      subtitle={`Finished ${formatDateTime(a.completed_at || a.created_at)}`}
      actions={
        <Link
          to={`/analysis/${a.analysis_id}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-secondary hover:text-secondary-hover"
        >
          Open results <Icon name="chevronRight" size={14} />
        </Link>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-5">
        <Link to={`/analysis/${a.analysis_id}`} className="sm:col-span-3 block" aria-label={`Open results for ${analysisTitle(a)}`}>
          {overlay ? (
            <AuthImage path={overlay} alt={`Detected changes in ${analysisTitle(a)}, highlighted on the after image`} className="aspect-[4/3]" />
          ) : (
            <div className="aspect-[4/3] rounded-xl neu-inset flex items-center justify-center text-xs text-muted">
              Change map not available
            </div>
          )}
        </Link>
        <div className="sm:col-span-2 flex flex-col">
          <h3 className="text-lg font-semibold text-ink leading-snug">{analysisTitle(a)}</h3>
          <p className="text-xs text-muted mt-1">{formatRange(a.before_date, a.after_date)}</p>
          <dl className="mt-4 space-y-3">
            <Stat label="Area changed" value={formatPct(cs.change_pct)} note={cs.changed_area_km2 != null ? formatArea(cs.changed_area_km2) : null} />
            <Stat label="Change regions" value={cs.region_count ?? '—'} />
            <Stat label="Usable (cloud-free) area" value={formatPct(cs.valid_pct)} />
          </dl>
          {a.explanation?.classification_label && (
            <p className="mt-4 text-sm text-ink-secondary">
              Mostly <span className="text-ink font-medium">{a.explanation.classification_label}</span>.
            </p>
          )}
        </div>
      </div>
    </Card>
  )
}

function Stat({ label, value, note }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm font-semibold text-ink tabular-nums text-right">
        {value}
        {note && <span className="block text-[11px] font-normal text-muted">{note}</span>}
      </dd>
    </div>
  )
}

function NoResultYet({ running }) {
  return (
    <Card title="Latest result">
      <p className="text-sm text-muted">
        {running
          ? 'Your analysis is still running. Its change map appears here as soon as it finishes.'
          : 'None of your analyses has finished yet. Open one from the list to see what happened.'}
      </p>
    </Card>
  )
}

const STEPS = [
  { icon: 'polygon', title: 'Draw an area', text: 'Outline up to 100 km² on the map, or pick a sample place.' },
  { icon: 'calendar', title: 'Choose two dates', text: 'ORBIT-X finds the clearest Sentinel-2 or Landsat image near each date.' },
  { icon: 'analysis', title: 'See what changed', text: 'Get a change map, region list and a plain-language report, usually within a few minutes.' },
]

function GettingStarted({ onStart }) {
  return (
    <Card>
      <div className="py-4">
        <h2 className="text-lg font-semibold text-ink">Run your first analysis</h2>
        <p className="text-sm text-muted mt-1">Compare two satellite images of the same place and see what changed between them.</p>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="neu-inset-sm rounded-xl p-4">
              <div className="flex items-center gap-2">
                <span className="neu-icon w-8 h-8"><Icon name={s.icon} size={15} className="text-primary" /></span>
                <span className="text-xs text-muted">Step {i + 1}</span>
              </div>
              <h3 className="text-sm font-semibold text-ink mt-3">{s.title}</h3>
              <p className="text-xs text-muted mt-1">{s.text}</p>
            </li>
          ))}
        </ol>
        <Button className="mt-5" icon="plus" onClick={onStart}>
          New analysis
        </Button>
      </div>
    </Card>
  )
}
