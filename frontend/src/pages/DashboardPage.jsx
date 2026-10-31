import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Icon from '../components/ui/Icon'
import MetricCard from '../components/ui/MetricCard'
import StatusBadge from '../components/ui/StatusBadge'
import EmptyState from '../components/ui/EmptyState'
import Alert from '../components/ui/Alert'
import { SkeletonCard } from '../components/ui/Skeleton'
import { isRunning } from '../lib/status'

export default function DashboardPage() {
  const navigate = useNavigate()
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [providerStatus, setProviderStatus] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get('/analyses')
      setHistory(res || [])
    } catch {
      setHistory([])
    } finally {
      setLoading(false)
    }
  }, [])

  const checkProvider = useCallback(async () => {
    try {
      setProviderStatus(await api.get('/satellite/status'))
    } catch {
      setProviderStatus({ ready: false })
    }
  }, [])

  useEffect(() => {
    load()
    checkProvider()
  }, [load, checkProvider])

  const completed = history.filter((a) => a.status === 'COMPLETED')
  const running = history.filter((a) => isRunning(a.status))
  const failed = history.filter((a) => a.status === 'FAILED')
  const totalAreaKm2 = completed.reduce((sum, a) => sum + (a.change_summary?.changed_area_km2 ?? a.change_summary?.area_km2 ?? 0), 0)
  const isReady = providerStatus?.ready !== false

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-[fadeInUp_.25s_ease]">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Workspace</h1>
          <p className="text-sm text-muted mt-0.5">Monitor and analyze Earth observation change.</p>
        </div>
        <Button icon="plus" onClick={() => navigate('/analysis')}>
          New Analysis
        </Button>
      </div>

      {/* Provider unavailable banner */}
      {!isReady && (
        <Alert
          variant="warning"
          title="Satellite service unavailable"
          action={
            <Button variant="ghost" size="sm" icon="refresh" onClick={checkProvider}>
              Re-check
            </Button>
          }
        >
          {providerStatus?.message || 'Please check the satellite provider configuration.'} Analyses
          cannot run until the service is reachable.
        </Alert>
      )}

      {/* Metric cards */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} rows={2} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Total Analyses" value={history.length} icon="analysis" sub="All time in workspace" />
          <MetricCard label="Completed" value={completed.length} icon="checkCircle" sub="Successfully finished" />
          <MetricCard label="In Progress" value={running.length} icon="refresh" sub={running.length ? 'Running now' : 'None running'} />
          <MetricCard label="Failed" value={failed.length} icon="warning" deltaTone={failed.length ? 'danger' : 'success'} sub="Need attention" />
        </div>
      )}

      {/* Recent analyses */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {loading ? (
            <SkeletonCard rows={5} />
          ) : history.length === 0 ? (
            <Card className="p-2">
              <EmptyState
                icon="target"
                title="No analyses yet"
                description="Define an area of interest on the map and run your first change-detection analysis."
                actionLabel="Start an Analysis"
                onAction={() => navigate('/analysis')}
                actionIcon="analysis"
              />
            </Card>
          ) : (
            <Card
              title="Recent Analyses"
              subtitle={`${history.length} total`}
              actions={
                history.length > 5 && (
                  <Button variant="ghost" size="sm" onClick={() => navigate('/history')}>
                    View all
                  </Button>
                )
              }
            >
              <div className="-mx-5 divide-y divide-border">
                {history.slice(0, 6).map((a) => (
                  <AnalysisRow key={a.analysis_id} a={a} />
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right rail: quick actions / status */}
        <div className="space-y-6">
          <Card title="Quick Actions">
            <div className="space-y-2">
              <QuickAction icon="analysis" label="New Analysis" desc="Run change detection" onClick={() => navigate('/analysis')} />
              <QuickAction icon="history" label="History" desc="Browse past runs" onClick={() => navigate('/history')} />
              <QuickAction icon="reports" label="Reports" desc="Export and share" onClick={() => navigate('/reports')} />
            </div>
          </Card>

          <Card title="Satellite Status" bodyClassName="pb-3">
            <ProvStatus providerStatus={providerStatus} onCheck={checkProvider} />
          </Card>
        </div>
      </div>
    </div>
  )
}

function AnalysisRow({ a }) {
  return (
    <Link
      to={`/analysis/${a.analysis_id}`}
      className="flex items-center gap-4 px-5 py-3.5 hover:bg-hover transition-colors group"
    >
      <span className="w-9 h-9 rounded-lg bg-hover flex items-center justify-center shrink-0">
        <Icon name="analysis" size={17} className="text-muted group-hover:text-primary transition-colors" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-ink truncate font-mono">{a.analysis_id}</div>
        <div className="text-xs text-muted mt-0.5">
          {a.before_date || '—'} → {a.after_date || '—'}
          {a.change_summary && (
            <span className="text-muted"> · changed:{a.change_summary.change_pct != null ? `${a.change_summary.change_pct}%` : '—'}</span>
          )}
        </div>
      </div>
      <StatusBadge status={a.status} />
      <Icon name="chevronRight" size={16} className="text-muted group-hover:text-ink shrink-0" />
    </Link>
  )
}

function QuickAction({ icon, label, desc, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 w-full p-2.5 rounded-lg hover:bg-hover transition-colors text-left"
    >
      <span className="w-9 h-9 rounded-lg bg-primary-soft/50 flex items-center justify-center shrink-0">
        <Icon name={icon} size={17} className="text-primary" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="block text-xs text-muted">{desc}</span>
      </span>
      <Icon name="chevronRight" size={15} className="text-muted ml-auto shrink-0" />
    </button>
  )
}

function ProvStatus({ providerStatus, onCheck }) {
  if (!providerStatus) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted">
        <span className="w-2 h-2 rounded-full bg-hover animate-pulse" /> Checking…
      </div>
    )
  }
  const ready = providerStatus.ready
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className={`w-2.5 h-2.5 rounded-full ${ready ? 'bg-success' : 'bg-warning'}`} />
          <span className="text-ink font-medium">{ready ? 'Available' : 'Unavailable'}</span>
        </div>
        <button onClick={onCheck} className="text-xs text-muted hover:text-ink flex items-center gap-1">
          <Icon name="refresh" size={13} /> refresh
        </button>
      </div>
      <div className="text-xs text-muted">
        Provider:{' '}
        <span className="text-ink-secondary font-medium">
          {providerStatus.provider || 'sentinel-2'}
        </span>
      </div>
      <div className="text-xs text-muted">
        {ready
          ? 'Ready to run analyses.'
          : (providerStatus.message || 'Satellite provider configuration may be incomplete.')}
      </div>
    </div>
  )
}
