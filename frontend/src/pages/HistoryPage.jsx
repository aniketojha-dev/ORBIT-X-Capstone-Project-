import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { statusShort, isRunning, canDelete } from '../lib/status'
import { analysisTitle, formatDate, formatPct, formatRange } from '../lib/format'
import Card from '../components/ui/Card'
import Icon from '../components/ui/Icon'
import StatusBadge from '../components/ui/StatusBadge'
import { TextInput, Select } from '../components/ui/Field'
import EmptyState from '../components/ui/EmptyState'
import Alert from '../components/ui/Alert'
import Button from '../components/ui/Button'
import { SkeletonCard } from '../components/ui/Skeleton'
import DeleteAnalysisDialog from '../components/analysis/DeleteAnalysisDialog'
import { useAuth } from '../context/AuthContext'
import { useServerStatus } from '../context/ServerStatusContext'

export default function HistoryPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [history, setHistory] = useState([])
  const [toDelete, setToDelete] = useState(null)
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortDir, setSortDir] = useState('newest')

  const runningRef = useRef([])

  const load = useCallback(async () => {
    try {
      const res = await api.get('/analyses')
      const list = res || []
      setHistory(list)
      setLoadError('')
      return list
    } catch (err) {
      // Keep what is already on screen; an empty list would wrongly say
      // "No analyses yet" while the server is unreachable.
      setLoadError(err.message || 'Could not load your analyses.')
      return null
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
    let cancelled = false
    let timer = null

    async function loop() {
      const list = await load()
      if (cancelled || !list) return
      runningRef.current = list.filter((a) => isRunning(a.status))
      // Keep polling while any analysis is still running so statuses update in
      // place; stop once everything has reached a terminal state.
      if (runningRef.current.length > 0) {
        timer = setTimeout(loop, 5000)
      }
    }

    loop()

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [load])

  const filtered = useMemo(() => {
    let list = [...history]
    // Status filter
    if (statusFilter === 'completed') list = list.filter((a) => a.status === 'COMPLETED')
    else if (statusFilter === 'running') list = list.filter((a) => isRunning(a.status))
    else if (statusFilter === 'failed') list = list.filter((a) => a.status === 'FAILED')
    // Search
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(
        (a) =>
          a.analysis_id.toLowerCase().includes(q) ||
          (a.area_name || '').toLowerCase().includes(q) ||
          formatRange(a.before_date, a.after_date).toLowerCase().includes(q) ||
          (a.before_date && a.before_date.includes(q)) ||
          (a.after_date && a.after_date.includes(q)) ||
          statusShort(a.status).toLowerCase().includes(q)
      )
    }
    // Sort
    list.sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0
      return sortDir === 'newest' ? tb - ta : ta - tb
    })
    return list
  }, [history, search, statusFilter, sortDir])

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-[fadeInUp_.25s_ease]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">History</h1>
          <p className="text-sm text-muted mt-0.5">
            {loadError && history.length === 0 ? 'Your analyses appear here once the server responds.' : `${history.length} ${history.length === 1 ? 'analysis' : 'analyses'} in workspace`}
          </p>
        </div>
      </div>

      {/* Filters */}
      <Card bodyClassName="pt-4 pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[200px] max-w-sm">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                <Icon name="search" size={15} />
              </span>
              <TextInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by place, date or ID…"
                aria-label="Search analyses"
                className="pl-9"
              />
            </div>
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44" aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="running">In progress</option>
            <option value="failed">Failed</option>
          </Select>
          <button
            onClick={() => setSortDir((d) => (d === 'newest' ? 'oldest' : 'newest'))}
            className="flex items-center gap-1.5 text-sm text-muted hover:text-ink transition-colors px-3 py-2 rounded-md hover:bg-white/[0.04]"
          >
            <Icon name={sortDir === 'newest' ? 'chevronDown' : 'chevronUp'} size={14} />
            {sortDir === 'newest' ? 'Newest first' : 'Oldest first'}
          </button>
        </div>
      </Card>

      {loadError && (
        <Alert
          variant="danger"
          title="Could not load your analyses"
          action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => { setLoading(true); load() }}>Try again</Button>}
        >
          {loadError}
        </Alert>
      )}

      {/* Table */}
      {loading ? (
        <div className="space-y-3">
          <SkeletonCard rows={6} />
        </div>
      ) : loadError && history.length === 0 ? null : filtered.length === 0 ? (
        <EmptyState
          icon="history"
          title={history.length === 0 ? 'No analyses yet' : 'No results match your filter'}
          description={history.length === 0 ? 'Run an analysis and it will appear here.' : 'Try adjusting your search or filter.'}
          actionLabel={history.length === 0 ? 'New analysis' : 'Clear filters'}
          onAction={history.length === 0 ? () => navigate('/analysis') : () => { setSearch(''); setStatusFilter('all') }}
          actionIcon={history.length === 0 ? 'plus' : 'close'}
        />
      ) : (
        <Card bodyClassName="!p-0">
          <div className="-mx-0 overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-border bg-white/[0.02]">
                <tr>
                  <th className="table-th">Area</th>
                  <th className="table-th">Compared</th>
                  <th className="table-th text-right">Changed</th>
                  <th className="table-th text-right">Regions</th>
                  <th className="table-th">Created</th>
                  <th className="table-th">Status</th>
                  <th className="table-th w-28" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((a) => (
                  <tr key={a.analysis_id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="table-td max-w-[240px]">
                      <Link to={`/analysis/${a.analysis_id}`} className="block text-sm font-medium text-ink hover:text-secondary truncate">
                        {analysisTitle(a)}
                      </Link>
                      <span className="block text-[11px] font-mono text-muted truncate">{a.analysis_id}</span>
                    </td>
                    <td className="table-td text-sm text-ink-secondary whitespace-nowrap">
                      {formatRange(a.before_date, a.after_date)}
                    </td>
                    <td className="table-td text-sm text-ink-secondary text-right tabular-nums">
                      {formatPct(a.change_summary?.change_pct)}
                    </td>
                    <td className="table-td text-sm text-ink-secondary text-right tabular-nums">
                      {a.change_summary?.region_count ?? '—'}
                    </td>
                    <td className="table-td text-sm text-muted whitespace-nowrap">
                      {formatDate(a.created_at)}
                    </td>
                    <td className="table-td">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="table-td text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/analysis/${a.analysis_id}`}
                          className="text-sm text-secondary hover:text-secondary-hover font-medium inline-flex items-center gap-1"
                        >
                          Open <Icon name="chevronRight" size={14} />
                        </Link>
                        {!user?.is_demo && canDelete(a.status) && (
                          <button
                            onClick={() => setToDelete(a.analysis_id)}
                            className="icon-btn p-1.5 text-muted hover:text-danger"
                            aria-label={`Delete ${analysisTitle(a)}`}
                            title="Delete"
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length < history.length && (
            <div className="px-4 py-3 border-t border-border text-xs text-muted">
              Showing {filtered.length} of {history.length}
            </div>
          )}
        </Card>
      )}
      <DeleteAnalysisDialog
        analysisId={toDelete}
        onClose={() => setToDelete(null)}
        onDeleted={(uid) => {
          setToDelete(null)
          setHistory((list) => list.filter((x) => x.analysis_id !== uid))
        }}
      />
    </div>
  )
}
