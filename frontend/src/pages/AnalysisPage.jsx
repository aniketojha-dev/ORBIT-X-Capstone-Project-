import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { PIPELINE, statusLabel, isRunning, isTerminal, canDelete } from '../lib/status'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Icon from '../components/ui/Icon'
import Badge from '../components/ui/Badge'
import Alert from '../components/ui/Alert'
import StatusBadge from '../components/ui/StatusBadge'
import Progress from '../components/ui/Progress'
import MetricCard from '../components/ui/MetricCard'
import EmptyState from '../components/ui/EmptyState'
import ErrorBoundary from '../components/ErrorBoundary'
import { SkeletonCard } from '../components/ui/Skeleton'
import { Tabs } from '../components/ui/Tabs'
import MapView, { colorForScore } from '../components/MapView'
import { formatArea } from '../lib/geo'
import DeleteAnalysisDialog from '../components/analysis/DeleteAnalysisDialog'
import { useAuth } from '../context/AuthContext'

const RETRY_ACTIONS = {
  SATELLITE_AUTH_FAILED: {
    title: 'Check satellite provider credentials',
    detail: 'Add a valid Planetary Computer subscription key to backend/.env, then retry.',
  },
  SATELLITE_SOURCE_UNAVAILABLE: {
    title: 'Check network / provider configuration',
    detail: 'The satellite service could not be reached. Check your internet connection and provider settings, then retry.',
  },
  INSUFFICIENT_CLEAR_PIXELS: {
    title: 'Too cloudy or not covered',
    detail: 'Too few clear pixels were available. Pick different dates, specific clear scenes, or lower the cloud limit, then retry.',
  },
  ANALYSIS_TIMEOUT: {
    title: 'Analysis took too long',
    detail: 'Try a smaller area of interest, then retry.',
  },
  WORKER_LOST: {
    title: 'Processing was interrupted',
    detail: 'The server restarted while processing. Retry the analysis.',
  },
  NO_SATELLITE_SCENE: {
    title: 'Adjust search criteria',
    detail: 'No matching satellite scenes were found. Widen the date range or increase the cloud-cover threshold, then retry.',
  },
  INVALID_DATE_RANGE: {
    title: 'Check the date range',
    detail: 'The "after" date must be later than the "before" date.',
  },
}

const POLL_INTERVAL_MS = 3000

// Coerce an API result into a shape the UI can always render safely.
// Never assume every field is present — the backend may return partial data
// depending on analysis status.
function normalizeResult(res) {
  const base = res && typeof res === 'object' ? res : {}
  const regions = Array.isArray(base.regions) ? base.regions : []
  return {
    ...base,
    status: base.status || 'UNKNOWN',
    progress: Number.isFinite(Number(base.progress)) ? Number(base.progress) : 0,
    regions,
    change_summary: base.change_summary && typeof base.change_summary === 'object' ? base.change_summary : null,
    spectral: base.spectral && typeof base.spectral === 'object' ? base.spectral : null,
    explanation: base.explanation && typeof base.explanation === 'object' ? base.explanation : null,
    images: base.images && typeof base.images === 'object' ? base.images : null,
    models: Array.isArray(base.models) ? base.models : null,
    report_markdown: typeof base.report_markdown === 'string' ? base.report_markdown : null,
  }
}

export default function AnalysisPage() {
  const { analysisUid } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retrying, setRetrying] = useState(false)

  const resultRef = useRef(null)
  const mountedRef = useRef(true)
  const pollTimerRef = useRef(null)
  const inFlightRef = useRef(false)

  // While running, poll the tiny /status endpoint; fetch the full result
  // (report, regions, images) only on first load and once it finishes.
  const fetchResult = useCallback(async () => {
    // Prevent duplicate/overlapping polls from StrictMode or rapid re-triggers.
    if (inFlightRef.current) return null
    inFlightRef.current = true
    try {
      const current = resultRef.current
      if (current && isRunning(current.status)) {
        const st = await api.get(`/analyses/${analysisUid}/status`)
        if (!mountedRef.current) return null
        if (!isTerminal(st.status)) {
          const updated = { ...current, ...st }
          resultRef.current = updated
          setResult(updated)
          return updated
        }
      }
      const res = await api.get(`/analyses/${analysisUid}`)
      if (!mountedRef.current) return null
      const normalized = normalizeResult(res)
      resultRef.current = normalized
      if (mountedRef.current) {
        setResult(normalized)
        setError('')
        setLoading(false)
      }
      return normalized
    } catch (err) {
      // A failed poll must never wipe an already-rendered result. Only surface
      // an error when there is nothing on screen yet (first load / refresh).
      if (mountedRef.current && !resultRef.current) {
        setError(err?.status === 404 ? 'Analysis not found.' : err?.message || 'Could not load this analysis.')
        setLoading(false)
      }
      if (err?.status === 404 || err?.status === 401) return { status: 'FAILED', __stop: true }
      return null
    } finally {
      inFlightRef.current = false
    }
  }, [analysisUid])

  useEffect(() => {
    mountedRef.current = true

    async function loop() {
      const res = await fetchResult()
      if (!mountedRef.current) return
      // Keep polling while the analysis is still running. Also keep retrying
      // (res === null) after transient failures so the UI recovers once the API
      // is reachable again. Stop only once in a terminal state.
      if (!res || !isTerminal(res.status)) {
        pollTimerRef.current = setTimeout(loop, POLL_INTERVAL_MS)
      }
    }

    loop()

    return () => {
      mountedRef.current = false
      clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [fetchResult])

  async function retry() {
    if (!result) return
    setRetrying(true)
    setError('')
    try {
      const created = await api.post(`/projects/${result.project_id}/analyses`, {
        area_id: result.area_id,
        before_date: result.before_date,
        after_date: result.after_date,
        source: result.source || 'sentinel-2',
        max_cloud_cover: result.max_cloud_cover ?? 20,
      })
      navigate(`/analysis/${created.analysis_id}`, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setRetrying(false)
    }
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        <SkeletonCard rows={3} />
        <SkeletonCard rows={5} />
      </div>
    )
  }

  // If there was an error and nothing rendered yet, show a recovery state
  // instead of an empty page.
  if (error && !result) {
    return (
      <ErrorState
        title="Could not load analysis"
        description={error}
        onRetry={() => {
          setLoading(true)
          setError('')
          fetchResult().then(() => setLoading(false))
        }}
        onBack={() => navigate('/history')}
        backLabel="Return to History"
      />
    )
  }

  // Safety net: on rare occasions result may still be null after loading with no
  // error surfaced (e.g. incomplete response). Never render `result.status`.
  if (!result) {
    return (
      <ErrorState
        title="Could not load analysis"
        description="We received an incomplete response. Please try again."
        onRetry={() => {
          setLoading(true)
          setError('')
          fetchResult().then(() => setLoading(false))
        }}
        onBack={() => navigate('/history')}
        backLabel="Return to History"
      />
    )
  }

  const running = isRunning(result.status)

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-[fadeInUp_.25s_ease]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted mb-1">
            <Link to="/history" className="hover:text-ink flex items-center gap-1">
              <Icon name="arrowLeft" size={13} /> History
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-bold text-ink font-mono truncate">{result.analysis_id}</h1>
            <StatusBadge status={result.status} />
          </div>
          <p className="text-sm text-muted mt-1">
            {result.before_date || '—'} → {result.after_date || '—'}
            {result.created_at && <span className="ml-2">· {new Date(result.created_at).toLocaleString()}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {running && <Button variant="outline" icon="refresh" onClick={fetchResult}>Refresh</Button>}
          {!user?.is_demo && canDelete(result.status) && (
            <Button variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
        </div>
      </div>

      <DeleteAnalysisDialog
        analysisId={confirmDelete ? result.analysis_id : null}
        onClose={() => setConfirmDelete(false)}
        onDeleted={() => navigate('/history', { replace: true })}
      />

      {/* Pipeline / status panels (covers running, unknown, cancelled, failed) */}
      <StatusPanel
        status={result.status}
        progress={result.progress}
        result={result}
        onRetry={retry}
        retrying={retrying}
        onGoBack={() => navigate('/history')}
      />

      {/* COMPLETED results */}
      {result.status === 'COMPLETED' && result.change_summary && <Results result={result} />}
    </div>
  )
}

function StatusPanel({ status, progress, result, onRetry, retrying, onGoBack }) {
  if (isRunning(status)) {
    return <PipelineProgress current={status} progress={progress} />
  }
  if (status === 'FAILED') {
    return <FailedState result={result} onRetry={onRetry} retrying={retrying} onGoBack={onGoBack} />
  }
  if (status === 'CANCELLED') {
    return (
      <Alert variant="warning" title="Analysis cancelled">
        <div className="text-sm mt-1">This analysis was cancelled and did not produce results.</div>
        <button onClick={onGoBack} className="mt-3 underline hover:no-underline text-sm">
          Back to workspace
        </button>
      </Alert>
    )
  }
  if (status === 'COMPLETED') {
    // Results are rendered by the parent. Only show a recovery card when the
    // completed analysis is genuinely missing its results payload.
    if (result?.change_summary) return null
    return (
      <ErrorState
        title="Results not available"
        description="This analysis is marked complete but the results are missing or malformed. Please try refreshing, or run a new analysis."
        onRetry={() => window.location.reload()}
        onBack={onGoBack}
        backLabel="Back to workspace"
      />
    )
  }
  // Unknown / unexpected status — keep the shell alive and explain.
  return (
    <Alert variant="info" title="Unknown status">
      <div className="text-sm mt-1">
        This analysis is in an unexpected state (<span className="font-mono">{status}</span>). Please refresh to check for updates.
      </div>
      <button onClick={() => window.location.reload()} className="mt-3 underline hover:no-underline text-sm">
        Refresh
      </button>
    </Alert>
  )
}

function ErrorState({ title, description, onRetry, onBack, backLabel }) {
  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <Card className="p-6">
        <EmptyState
          icon="warning"
          title={title || 'Could not load analysis'}
          description={description}
          actionLabel="Retry"
          actionIcon="refresh"
          onAction={onRetry}
        />
        {onBack && (
          <div className="mt-4 flex justify-center">
            <Button variant="outline" icon="arrowLeft" onClick={onBack}>
              {backLabel || 'Return to History'}
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}

function PipelineProgress({ current, progress }) {
  const activeIdx = PIPELINE.indexOf(current)
  return (
    <Card title={statusLabel(current)} subtitle={`Processing your analysis · ${progress || 0}%`}>
      <ol className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {PIPELINE.map((step, i) => {
          const done = i < activeIdx
          const active = i === activeIdx
          return (
            <li key={step} className="flex items-center gap-2 text-xs">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center ${
                  done
                    ? 'bg-success text-ink-inverse shadow-[0_0_10px_rgb(52_211_153_/_0.6)]'
                    : active
                    ? 'btn-primary !p-0 animate-pulse'
                    : 'neu-inset-sm text-muted'
                }`}
              >
                {done ? <Icon name="check" size={12} strokeWidth={2.5} /> : i + 1}
              </span>
              <span className={active ? 'text-ink font-medium' : done ? 'text-ink-secondary' : 'text-muted'}>
                {statusLabel(step)}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="mt-5">
        <Progress value={progress || 0} showLabel tone="primary" size="lg" />
      </div>
    </Card>
  )
}

function FailedState({ result, onRetry, retrying, onGoBack }) {
  const guidance = RETRY_ACTIONS[result.error_code] || {
    title: 'Review the error and retry',
    detail: result.error_message || 'The analysis did not complete. Check the error and try again.',
  }
  return (
    <Alert
      variant="danger"
      title="Analysis failed"
      action={
        <Button variant="danger" size="sm" icon="refresh" loading={retrying} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      <div className="mt-1">
        <div className="text-sm"><span className="font-semibold">Reason:</span> {result.error_message || result.error_code || 'Unknown error'}</div>
        <div className="mt-2">
          <div className="font-semibold">{guidance.title}</div>
          <div className="text-danger/80">{guidance.detail}</div>
        </div>
        <button onClick={onGoBack} className="mt-3 underline hover:no-underline text-sm">Back to workspace</button>
      </div>
    </Alert>
  )
}

function Results({ result }) {
  const cs = result.change_summary || {}
  const regions = result.regions || []
  const changedAreaM2 = regions.reduce((s, r) => s + (r.area_m2 || 0), 0)
  return (
    <>
      {/* Summary metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricCard label="Area changed" value={cs.change_pct != null ? `${cs.change_pct}%` : '—'} icon="target" sub={cs.changed_area_km2 != null ? formatArea(cs.changed_area_km2) : changedAreaM2 > 0 ? formatArea(changedAreaM2 / 1e6) : undefined} />
        <MetricCard label="Change intensity" value={cs.overall_score ?? '—'} icon="layers" sub={cs.valid_pct != null ? `0–1 · ${cs.valid_pct}% of area cloud-free` : 'Score (0–1)'} />
        <MetricCard label="Change regions" value={cs.region_count ?? regions.length ?? '—'} icon="polygon" sub={result.explanation?.classification_label ? `Mostly ${result.explanation.classification_label}` : 'Detected regions'} />
        <MetricCard label="Vegetation" value={cs.vegetation_gain_pct != null ? `+${cs.vegetation_gain_pct}% / −${cs.vegetation_loss_pct}%` : `${cs.vegetation_change_pct ?? 0}%`} icon="leaf" sub={`Built-up ${cs.builtup_pct ?? 0}% · Water ${cs.water_change_pct ?? 0}%`} />
      </div>

      {/* Output imagery (rendered raster output) */}
      {result.images && <ImageryViewer images={result.images} />}

      {/* Map + scene info */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card title="Change Map" subtitle={`${result.regions?.length || 0} detected regions overlaid`}>
            <MapBoundary height={430}>
              <MapView
                aoi={result.area_geojson || null}
                fitGeometry={result.area_geojson || null}
                regions={result.regions || []}
                drawEnabled={false}
                interactive
                height={430}
              />
            </MapBoundary>
            <ChangeLegend />
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Scenes">
            <div className="space-y-3">
              <SceneLine label="Before" id={result.before_scene_id} date={(result.before_scene_date || result.before_date || '').slice(0, 10)} />
              <SceneLine label="After" id={result.after_scene_id} date={(result.after_scene_date || result.after_date || '').slice(0, 10)} />
            </div>
          </Card>
          {result.spectral && <SpectralCards spectral={result.spectral} />}
        </div>
      </div>

      {/* AI Intelligence Summary */}
      {result.explanation && <AiSummary explanation={result.explanation} />}

      {/* Region detail */}
      {result.regions?.length > 0 && <RegionTable regions={result.regions} />}

      {/* Models */}
      {result.models && result.models.length > 0 && (
        <Card title="Models">
          <div className="flex flex-wrap gap-2">
            {result.models.map((m, i) => {
              // Models arrive as objects ({name, version, threshold}); tolerate
              // plain-string models from older payloads too.
              const label =
                m && typeof m === 'object'
                  ? [m.name, m.version && `v${m.version}`, m.threshold != null && `threshold ${m.threshold}`]
                      .filter(Boolean)
                      .join(' · ')
                  : m
              return <Badge key={i} tone="primary">{label}</Badge>
            })}
          </div>
        </Card>
      )}

      {/* Full report */}
      {result.report_markdown && <ReportViewer markdown={result.report_markdown} />}

      {/* Report actions */}
      <Card title="Report" subtitle="Export a copy of this analysis report.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" icon="download" onClick={() => downloadReport(result)}>Export Report</Button>
          <Button variant="outline" icon="copy" onClick={() => copySummary(result)}>Copy Summary</Button>
        </div>
      </Card>
    </>
  )
}

function MapBoundary({ children }) {
  return (
    <ErrorBoundary
      key="analysis-map"
      fallback={{
        message: 'The change map could not be rendered.',
      }}
    >
      {children}
    </ErrorBoundary>
  )
}

function ImageryViewer({ images }) {
  const [active, setActive] = useState('overlay')
  const [urls, setUrls] = useState({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let created = []
    ;(async () => {
      try {
        const entries = await Promise.all(
          Object.entries(images).map(async ([key, path]) => {
            const url = await api.image(path)
            if (!cancelled) created.push(url)
            return { key, url }
          })
        )
        if (!cancelled) setUrls(Object.fromEntries(entries.map((e) => [e.key, e.url])))
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
      created.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [images])

  const tabs = [
    { value: 'overlay', label: 'Change Map', icon: <Icon name="analysis" size={14} /> },
    { value: 'before', label: 'Before' },
    { value: 'after', label: 'After' },
    { value: 'mask', label: 'Change Mask' },
  ]

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Icon name="image" size={16} className="text-secondary" /> Output Imagery
        </span>
      }
      subtitle="Rendered change detection output (true-colour composites and change mask)"
    >
      <Tabs tabs={tabs} active={active} onChange={setActive} />
      <div className="mt-4">
        {failed && (
          <div className="text-sm text-muted">Output imagery could not be loaded.</div>
        )}
        {urls[active] && (
          <div className="rounded-xl overflow-hidden neu-inset p-[3px]">
            <img
              src={urls[active]}
              alt={active}
              className="w-full h-auto object-contain max-h-[520px] rounded-[0.6rem] bg-inset"
              loading="lazy"
            />
          </div>
        )}
        {!urls[active] && !failed && (
          <div className="h-64 rounded-xl neu-inset animate-pulse flex items-center justify-center text-sm text-muted">
            Loading image…
          </div>
        )}
      </div>
    </Card>
  )
}

function SceneLine({ label, id, date }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <Badge tone={label === 'Before' ? 'secondary' : 'primary'}>{label}</Badge>
        {date && <span className="text-xs text-muted">{date}</span>}
      </div>
      <div className="text-xs font-mono text-ink-secondary break-all">{id || 'not set (auto-selected)'}</div>
    </div>
  )
}

function ChangeLegend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
      <span className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm" style={{ background: colorForScore(0.15) }} /> Low
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm" style={{ background: colorForScore(0.5) }} /> Moderate
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm" style={{ background: colorForScore(0.95) }} /> High
      </span>
    </div>
  )
}

function SpectralCards({ spectral }) {
  const items = [
    { key: 'ndvi_delta_avg', label: 'NDVI', desc: 'Vegetation', suffix: 'Δ' },
    { key: 'ndwi_delta_avg', label: 'NDWI', desc: 'Water', suffix: 'Δ' },
    { key: 'ndbi_delta_avg', label: 'NDBI', desc: 'Built-up', suffix: 'Δ' },
  ]
  return (
    <Card title="Spectral Indices">
      <div className="space-y-3">
        {items.map((it) => {
          const v = spectral[it.key]
          return (
            <div key={it.key}>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-ink-secondary font-medium">
                  {it.label} <span className="text-muted text-xs">({it.desc})</span>
                </span>
                {v != null && (
                  <span className="font-mono text-primary">
                    {typeof v === 'number' ? v.toFixed(3) : v} {it.suffix}
                  </span>
                )}
              </div>
              {v == null && <div className="text-xs text-muted">not computed</div>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function AiSummary({ explanation }) {
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Icon name="eye" size={16} className="text-secondary" />
          AI Intelligence Summary
        </span>
      }
      actions={explanation.confidence != null && <Badge tone="secondary">Confidence {explanation.confidence}</Badge>}
    >
      {explanation.classification && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <span className="text-xs text-muted uppercase tracking-wide">Classification</span>
          <Badge tone="primary">{explanation.classification_label || explanation.classification}</Badge>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <AiSection tone="success" icon="checkCircle" title="Observed" items={explanation.observations} />
        <AiSection tone="primary" icon="target" title="Detected" items={explanation.detections} />
        <AiSection tone="warning" icon="analysis" title="Inferred" items={explanation.inferences} />
        <AiSection tone="muted" icon="help" title="Uncertainty" items={explanation.uncertainties} />
      </div>
      {explanation.disclaimer && <p className="text-xs text-muted mt-4 border-t border-border pt-3">{explanation.disclaimer}</p>}
    </Card>
  )
}

function AiSection({ tone, icon, title, items }) {
  if (!items || items.length === 0) return null
  const textClass = { success: 'text-success', primary: 'text-primary', warning: 'text-warning', muted: 'text-muted' }[tone]
  return (
    <div className="rounded-xl neu-inset-sm p-4">
      <div className={`flex items-center gap-2 text-sm font-semibold ${textClass} mb-2`}>
        <Icon name={icon} size={15} /> {title}
        <span className="text-xs text-muted ml-auto">{items.length}</span>
      </div>
      <ul className="space-y-1.5">
        {items.slice(0, 6).map((it, i) => (
          <li key={i} className="text-sm text-ink-secondary flex gap-2">
            <span className="w-1 h-1 rounded-full bg-current mt-2 shrink-0" /> {it}
          </li>
        ))}
        {items.length > 6 && <li className="text-xs text-muted">+{items.length - 6} more</li>}
      </ul>
    </div>
  )
}

function RegionTable({ regions }) {
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? regions : regions.slice(0, 10)
  return (
    <Card
      title={`Changed regions (${regions.length})`}
      subtitle="Highest-confidence change regions"
      actions={
        regions.length > 10 && (
          <Button variant="ghost" size="sm" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Show top 10' : `Show all ${regions.length}`}
          </Button>
        )
      }
    >
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-border bg-white/[0.02]">
            <tr>
              <th className="table-th">Region</th>
              <th className="table-th">Area</th>
              <th className="table-th">Score</th>
              <th className="table-th">Type</th>
              <th className="table-th">Signal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((r) => (
              <tr key={r.region_id} className="hover:bg-white/[0.04]">
                <td className="table-td font-mono text-xs">{r.region_id}</td>
                <td className="table-td">{formatArea(r.area_m2 / 1e6)}</td>
                <td className="table-td">
                  <ScoreBar score={r.change_score} />
                </td>
                <td className="table-td text-xs text-ink-secondary">{formatClass(r.classification)}</td>
                <td className="table-td">
                  <span className="inline-block w-3 h-3 rounded-sm" style={{ background: colorForScore(r.change_score) }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function formatClass(c) {
  return c ? c.replace(/^potential_/, '').replace(/_/g, ' ') : '—'
}

function ScoreBar({ score }) {
  const pct = Math.round(score * 100)
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 h-2 rounded-full neu-inset-sm overflow-hidden">
        <span
          className="block h-full rounded-full"
          style={{ width: `${pct}%`, background: colorForScore(score) }}
        />
      </span>
      <span className="text-xs font-mono text-ink-secondary">{score.toFixed(2)}</span>
    </div>
  )
}

function ReportViewer({ markdown }) {
  // Minimal markdown render (headings, bold, lists, paragraphs) without deps.
  const lines = markdown.split('\n')
  return (
    <Card title="Full Report">
      <div className="space-y-2 text-sm text-ink-secondary leading-relaxed max-h-[520px] overflow-y-auto pr-1">
        {lines.map((line, i) => {
          const t = line.trim()
          if (!t) return <div key={i} />
          if (t.startsWith('### ')) return <h3 key={i} className="text-base font-semibold text-ink pt-2">{t.slice(4)}</h3>
          if (t.startsWith('## ')) return <h2 key={i} className="text-lg font-semibold text-ink pt-3">{t.slice(3)}</h2>
          if (t.startsWith('# ')) return <h1 key={i} className="text-xl font-bold text-ink">{t.slice(2)}</h1>
          if (t.startsWith('- ') || t.startsWith('* ')) return <li key={i} className="ml-5 list-disc">{t.slice(2)}</li>
          return <p key={i}>{t}</p>
        })}
      </div>
    </Card>
  )
}

async function downloadReport(result) {
  const text = [
    `ORBIT-X Analysis Report`,
    `Analysis ID: ${result.analysis_id}`,
    `Created: ${result.created_at || ''}`,
    `Window: ${result.before_date || ''} → ${result.after_date || ''}`,
    ``,
    result.report_markdown || '',
  ].join('\n')
  const blob = new Blob([text], { type: 'text/markdown' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `orbitx-${result.analysis_id}.md`
  a.click()
  URL.revokeObjectURL(url)
}

function copySummary(result) {
  const summary = [
    `Analysis ${result.analysis_id}`,
    `Status: ${result.status}`,
    `Overall change: ${result.change_summary?.overall_score ?? ''}`,
    `Area changed: ${result.change_summary?.change_pct ?? ''}%`,
    `Regions: ${result.change_summary?.region_count ?? ''}`,
  ].join('\n')
  navigator.clipboard?.writeText(summary)
}
