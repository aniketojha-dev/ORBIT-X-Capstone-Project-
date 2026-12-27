import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import MapView from '../components/MapView'
import Stepper from '../components/ui/Stepper'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import Alert from '../components/ui/Alert'
import Icon from '../components/ui/Icon'
import Badge from '../components/ui/Badge'
import { Field, TextInput, Select, Slider } from '../components/ui/Field'
import { useToast } from '../components/ui/Toast'
import StatusBadge from '../components/ui/StatusBadge'
import { Skeleton } from '../components/ui/Skeleton'
import SceneCard from '../components/analysis/SceneCard'
import AnalysisPreview from '../components/analysis/AnalysisPreview'
import { polygonBounds } from '../lib/geo'

const STEPS = [
  { id: 'aoi', label: 'Define AOI' },
  { id: 'imagery', label: 'Select Imagery' },
  { id: 'configure', label: 'Configure' },
  { id: 'review', label: 'Review' },
  { id: 'run', label: 'Run' },
  { id: 'results', label: 'Results' },
]

const SOURCES = [
  { value: 'sentinel-2', label: 'Sentinel-2 · MSI · 10m' },
  { value: 'landsat', label: 'Landsat 8/9 · OLI · 30m' },
]

function toDateInput(d) {
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : d
}

// Must match SCENE_SEARCH_WINDOW_DAYS on the backend (also returned by /satellite/status).
const DEFAULT_WINDOW_DAYS = 60

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function dateError(beforeDate, afterDate) {
  if (!beforeDate || !afterDate) return 'Set both a before and an after date.'
  if (afterDate <= beforeDate) return 'The after date must be later than the before date.'
  if (afterDate > todayIso()) return 'The after date cannot be in the future.'
  if (beforeDate < '2015-07-01') return 'Sentinel-2 imagery starts in mid-2015; pick a later before date.'
  return ''
}

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export default function NewAnalysisPage() {
  const navigate = useNavigate()
  const toast = useToast()

  const [step, setStep] = useState(0)
  const [aoi, setAoi] = useState(null)
  const [aoiName, setAoiName] = useState('My AOI')
  const [beforeDate, setBeforeDate] = useState('2024-01-01')
  const [afterDate, setAfterDate] = useState('2024-12-01')
  const [cloud, setCloud] = useState(20)
  const [source, setSource] = useState('sentinel-2')

  const [providerStatus, setProviderStatus] = useState(null)
  const [beforeScenes, setBeforeScenes] = useState(null) // null = not searched
  const [afterScenes, setAfterScenes] = useState(null)
  const [beforeSceneId, setBeforeSceneId] = useState('')
  const [afterSceneId, setAfterSceneId] = useState('')
  const [searching, setSearching] = useState({ before: false, after: false })
  const [searchError, setSearchError] = useState('')

  const [busy, setBusy] = useState(false)
  const [lastRun, setLastRun] = useState(null)

  const projectIdRef = useRef(null)

  const checkProvider = useCallback(async () => {
    try {
      setProviderStatus(await api.get('/satellite/status'))
    } catch {
      setProviderStatus({ ready: false })
    }
  }, [])

  useEffect(() => {
    checkProvider()
  }, [checkProvider])

  // Scene lists depend on sensor, cloud limit and dates: clear them (and any
  // picked scene) whenever those change so stale picks are never submitted.
  useEffect(() => {
    setBeforeScenes(null)
    setBeforeSceneId('')
  }, [source, cloud, beforeDate, aoi])
  useEffect(() => {
    setAfterScenes(null)
    setAfterSceneId('')
  }, [source, cloud, afterDate, aoi])

  const windowDays = providerStatus?.scene_search_window_days || DEFAULT_WINDOW_DAYS
  const datesInvalid = dateError(beforeDate, afterDate)

  const bbox = aoi ? (() => {
    const b = polygonBounds(aoi)
    return b ? [b.minLng, b.minLat, b.maxLng, b.maxLat] : null
  })() : null

  const ensureProject = useCallback(async () => {
    if (projectIdRef.current != null) return projectIdRef.current
    let projects = []
    try {
      projects = await api.get('/projects')
    } catch {
      projects = []
    }
    let pid = projects[0]?.id
    if (!pid) {
      const created = await api.post('/projects', { name: 'Satellite Intelligence' })
      pid = created.id
    }
    projectIdRef.current = pid
    return pid
  }, [])

  // ---- scene search ----
  async function searchScenes(side) {
    if (!bbox) {
      toast.error('Define an AOI first', { title: 'Missing area' })
      return
    }
    if (side === 'before' && !beforeDate) return toast.error('Set a before date')
    if (side === 'after' && !afterDate) return toast.error('Set an after date')
    setSearchError('')
    setSearching((s) => ({ ...s, [side]: true }))
    const date = side === 'before' ? beforeDate : afterDate
    try {
      const res = await api.post('/satellite/search', {
        bbox,
        start_date: addDays(date, -windowDays),
        end_date: [addDays(date, windowDays), todayIso()].sort()[0],
        source,
        max_cloud_cover: cloud,
        limit: 12,
      })
      if (side === 'before') setBeforeScenes(res || [])
      else setAfterScenes(res || [])
    } catch (err) {
      setSearchError(err.message)
      toast.error(err.message, { title: 'Search failed' })
    } finally {
      setSearching((s) => ({ ...s, [side]: false }))
    }
  }

  const pickBefore = (id) => setBeforeSceneId((cur) => (cur === id ? '' : id))
  const pickAfter = (id) => setAfterSceneId((cur) => (cur === id ? '' : id))

  const beforeScene = beforeScenes?.find((s) => s.scene_id === beforeSceneId)
  const afterScene = afterScenes?.find((s) => s.scene_id === afterSceneId)
  const sceneOrderError =
    beforeScene?.datetime && afterScene?.datetime && afterScene.datetime <= beforeScene.datetime
      ? 'The picked after scene was acquired before the picked before scene.'
      : ''

  const canAdvance = step === 0 ? !!aoi : step === 1 ? !!bbox && !datesInvalid && !sceneOrderError : !datesInvalid

  const goNext = () => {
    if (!canAdvance) return
    if (step === 4) {
      runAnalysis()
      return
    }
    setStep((s) => Math.min(5, s + 1))
  }
  const goBack = () => setStep((s) => Math.max(0, s - 1))

  async function runAnalysis() {
    if (datesInvalid || sceneOrderError) {
      toast.error(datesInvalid || sceneOrderError, { title: 'Check the dates' })
      return
    }
    setBusy(true)
    try {
      const pid = await ensureProject()
      const area = await api.post(`/projects/${pid}/areas`, { name: aoiName, geojson: aoi })
      const analysis = await api.post(`/projects/${pid}/analyses`, {
        area_id: area.id,
        before_date: beforeDate,
        after_date: afterDate,
        source,
        max_cloud_cover: cloud,
        before_scene_id: beforeSceneId || undefined,
        after_scene_id: afterSceneId || undefined,
      })
      setLastRun(analysis)
      setStep(5)
      setTimeout(() => navigate(`/analysis/${analysis.analysis_id}`, { replace: true }), 1200)
    } catch (err) {
      toast.error(err.message, { title: 'Could not start analysis' })
    } finally {
      setBusy(false)
    }
  }

  const isReady = providerStatus?.ready !== false

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-[fadeInUp_.25s_ease]">
      <div>
        <h1 className="text-2xl font-bold text-ink">New Analysis</h1>
        <p className="text-sm text-muted mt-0.5">
          Guided workflow · step <span className="text-primary font-medium">{step + 1}</span> of {STEPS.length}
        </p>
      </div>

      <Stepper steps={STEPS} current={step} onStepClick={setStep} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {step === 0 && (
            <AoiStep
              aoi={aoi}
              setAoi={setAoi}
              aoiName={aoiName}
              setAoiName={setAoiName}
            />
          )}
          {step === 1 && (
            <ImageryStep
              beforeDate={beforeDate}
              afterDate={afterDate}
              setBeforeDate={setBeforeDate}
              setAfterDate={setAfterDate}
              source={source}
              setSource={setSource}
              cloud={cloud}
              setCloud={setCloud}
              beforeScenes={beforeScenes}
              afterScenes={afterScenes}
              searching={searching}
              searchError={searchError}
              beforeSceneId={beforeSceneId}
              afterSceneId={afterSceneId}
              onSearch={searchScenes}
              onPickBefore={pickBefore}
              onPickAfter={pickAfter}
              dateError={datesInvalid || sceneOrderError}
              windowDays={windowDays}
            />
          )}
          {step === 2 && (
            <ConfigureStep
              cloud={cloud}
              setCloud={setCloud}
              source={source}
              setSource={setSource}
            />
          )}
          {step === 3 && (
            <ReviewStep
              aoi={aoi}
              aoiName={aoiName}
              beforeDate={beforeDate}
              afterDate={afterDate}
              cloud={cloud}
              source={source}
              beforeScene={beforeScene}
              afterScene={afterScene}
            />
          )}
          {step === 4 && (
            <RunStep
              ready={isReady}
              providerStatus={providerStatus}
              checkProvider={checkProvider}
              busy={busy}
              onRun={runAnalysis}
              summary={{ aoiName, beforeDate, afterDate, cloud, source, beforeScene, afterScene }}
            />
          )}
          {step === 5 && (
            <ResultsStep lastRun={lastRun} />
          )}
        </div>

        {/* Right rail: live preview / map on relevant steps */}
        <div className="space-y-6">
          {step !== 0 && <PreviewCard aoi={aoi} aoiName={aoiName} beforeDate={beforeDate} afterDate={afterDate} cloud={cloud} source={source} beforeScene={beforeScene} afterScene={afterScene} />}
          {step === 5 && lastRun && (
            <Card title="Submission">
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Status</span>
                  <StatusBadge status={lastRun.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Progress</span>
                  <span className="font-mono text-ink-secondary">{lastRun.progress}%</span>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Footer nav */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        <Button variant="ghost" icon="arrowLeft" onClick={goBack} disabled={step === 0}>
          Back
        </Button>
        <div className="flex items-center gap-2">
          {step === 1 && (
            <Button variant="outline" icon="search" loading={searching.before || searching.after} onClick={() => { searchScenes('before'); searchScenes('after') }}>
              Search scenes
            </Button>
          )}
          <Button
            icon={step === 4 ? 'play' : 'arrowRight'}
            onClick={goNext}
            disabled={!canAdvance || (step === 4 && (!isReady || busy))}
            loading={step === 4 && busy}
          >
            {step === 4 ? 'Run Analysis' : step === 5 ? 'Done' : 'Next Step'}
          </Button>
        </div>
      </div>
    </div>
  )
}

function PreviewCard(props) {
  return (
    <div>
      <div className="mb-2 section-label">Configuration</div>
      <AnalysisPreview {...props} />
    </div>
  )
}

/* ---------------- Step 0: Define AOI ---------------- */
function AoiStep({ aoi, setAoi, aoiName, setAoiName }) {
  return (
    <div className="space-y-4">
      <Card title="Define your Area of Interest" subtitle="Draw a rectangle or polygon on the map to define the region to analyze.">
        <MapView aoi={aoi} onAoiChange={setAoi} onAoiClear={() => setAoi(null)} height={420} />
        <div className="mt-4">
          <Field label="AOI name" hint="A readable label for this area">
            <TextInput value={aoiName} onChange={(e) => setAoiName(e.target.value)} placeholder="e.g. Hyderabad urban growth" />
          </Field>
        </div>
      </Card>
      <InfoTips />
    </div>
  )
}

function InfoTips() {
  return (
    <Alert variant="info" title="Drawing tips">
      <ul className="list-disc ml-4 space-y-1">
        <li>Select the <b>rectangle</b> tool and drag on the map to draw a box.</li>
        <li>Use the <b>polygon</b> tool to draw an irregular shape, then double-click to finish.</li>
        <li>Pick <b>Pan</b> to navigate without drawing.</li>
      </ul>
    </Alert>
  )
}

/* ---------------- Step 1: Select Imagery ---------------- */
function ImageryStep({ beforeDate, afterDate, setBeforeDate, setAfterDate, source, setSource, cloud, setCloud, beforeScenes, afterScenes, searching, searchError, beforeSceneId, afterSceneId, onSearch, onPickBefore, onPickAfter, dateError, windowDays }) {
  return (
    <div className="space-y-4">
      <Card title="Select Imagery" subtitle={`Pick dates, then optionally choose exact scenes. Scenes within ±${windowDays} days of each date are considered; if you don't pick one, the clearest, closest scene is used.`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Before date" hint="Reference (earlier) acquisition">
            <TextInput type="date" value={beforeDate} min="2015-07-01" max={todayIso()} onChange={(e) => setBeforeDate(e.target.value)} />
          </Field>
          <Field label="After date" hint="Later acquisition to compare against">
            <TextInput type="date" value={afterDate} min="2015-07-01" max={todayIso()} onChange={(e) => setAfterDate(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <Field label="Sensor">
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Max cloud cover">
            <Slider label=" " value={cloud} min={0} max={100} unit="%" onChange={setCloud} />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon="search" loading={searching.before} onClick={() => onSearch('before')}>
            Find before scenes
          </Button>
          <Button variant="outline" size="sm" icon="search" loading={searching.after} onClick={() => onSearch('after')}>
            Find after scenes
          </Button>
        </div>
        {dateError && <Alert variant="warning" className="mt-3">{dateError}</Alert>}
        {searchError && <Alert variant="danger" className="mt-3">{searchError}</Alert>}
      </Card>

      <SceneList
        title="Before scenes"
        emptyHint="Click “Find before scenes” to search the archive."
        scenes={beforeScenes}
        searching={searching.before}
        selectedId={beforeSceneId}
        onPick={onPickBefore}
        tone="before"
      />
      <SceneList
        title="After scenes"
        emptyHint="Click “Find after scenes” to search the archive."
        scenes={afterScenes}
        searching={searching.after}
        selectedId={afterSceneId}
        onPick={onPickAfter}
        tone="after"
      />
    </div>
  )
}

function SceneList({ title, scenes, searching, selectedId, onPick, emptyHint, tone }) {
  const accent = tone === 'before' ? 'text-secondary border-secondary' : 'text-primary border-primary'
  return (
    <Card title={title} actions={<Badge tone={scenes && scenes.length ? 'muted' : 'outline'}>{scenes ? scenes.length : '—'} found</Badge>}>
      {searching ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : !scenes ? (
        <p className="text-sm text-muted flex items-center gap-2">
          <Icon name="info" size={15} /> {emptyHint}
        </p>
      ) : scenes.length === 0 ? (
        <p className="text-sm text-muted flex items-center gap-2">
          <Icon name="warning" size={15} className="text-warning" /> No scenes found for this window. Try widening the date range or raising the cloud limit.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {scenes.map((s, i) => (
            <SceneCard
              key={s.scene_id}
              scene={s}
              index={i}
              selected={selectedId === s.scene_id}
              onSelect={() => onPick(s.scene_id)}
              actionLabel={tone === 'before' ? 'Use as Before' : 'Use as After'}
            />
          ))}
        </div>
      )}
    </Card>
  )
}

/* ---------------- Step 2: Configure ---------------- */
function ConfigureStep({ cloud, setCloud, source, setSource }) {
  return (
    <Card title="Configure Analysis" subtitle="Tune the change-detection parameters.">
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="neu-inset-sm rounded-xl p-4">
            <div className="section-label mb-3">Detection</div>
            <Slider label="Cloud cover threshold" value={cloud} unit="%" onChange={setCloud} hint="Scenes above this cloud cover are excluded." />
          </div>
          <div className="neu-inset-sm rounded-xl p-4">
            <div className="section-label mb-3">Sensor</div>
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
            <div className="text-xs text-muted mt-2">Sentinel-2 provides 10m resolution true-color and spectral indices.</div>
          </div>
        </div>
        <div className="neu-inset-sm rounded-xl p-4 text-sm text-ink-secondary space-y-1">
          <div className="section-label mb-1">Method</div>
          <p>Cloud, shadow and no-data pixels are masked using the sensor's quality band.</p>
          <p>Change is measured as the surface-reflectance difference across visible, NIR and SWIR bands; changed areas are labelled from NDVI, NDWI and NDBI shifts.</p>
        </div>
      </div>
    </Card>
  )
}

/* ---------------- Step 3: Review ---------------- */
function ReviewStep(props) {
  return (
    <Card title="Review" subtitle="Confirm the configuration before running.">
      <AnalysisPreview {...props} />
    </Card>
  )
}

/* ---------------- Step 4: Run ---------------- */
function RunStep({ ready, providerStatus, checkProvider, busy, onRun, summary }) {
  return (
    <Card title="Run Analysis" subtitle="Launch the change-detection job.">
      <div className="space-y-4">
        {ready ? (
          <Alert variant="success" title="Ready to run">
            Satellite service is available. Your analysis will be queued and processed in the background.
          </Alert>
        ) : (
          <Alert
            variant="warning"
            title="Satellite service unavailable"
            action={<Button variant="ghost" size="sm" icon="refresh" onClick={checkProvider}>Re-check</Button>}
          >
            {providerStatus?.message || 'Please check the satellite provider configuration.'} Running will fail until the service is reachable.
          </Alert>
        )}
        <div className="neu-inset-sm rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-muted">AOI</span><span className="text-ink-secondary">{summary.aoiName}</span></div>
          <div className="flex justify-between"><span className="text-muted">Window</span><span className="text-ink-secondary">{summary.beforeDate} → {summary.afterDate}</span></div>
          <div className="flex justify-between"><span className="text-muted">Cloud limit</span><span className="text-ink-secondary">{summary.cloud}%</span></div>
          <div className="flex justify-between"><span className="text-muted">Source</span><span className="text-ink-secondary">{summary.source}</span></div>
          {summary.beforeScene && <div className="flex justify-between"><span className="text-muted">Before scene</span><span className="font-mono text-ink-secondary truncate">{summary.beforeScene.scene_id.slice(0, 26)}</span></div>}
          {summary.afterScene && <div className="flex justify-between"><span className="text-muted">After scene</span><span className="font-mono text-ink-secondary truncate">{summary.afterScene.scene_id.slice(0, 26)}</span></div>}
        </div>
        <Button variant="primary" size="lg" icon="play" loading={busy} disabled={!ready || busy} onClick={onRun} className="w-full">
          {busy ? 'Starting…' : 'Run Analysis'}
        </Button>
      </div>
    </Card>
  )
}

/* ---------------- Step 5: Results ---------------- */
function ResultsStep({ lastRun }) {
  return (
    <Card>
      <div className="flex flex-col items-center text-center py-8">
        <div className="w-14 h-14 rounded-full bg-success-soft flex items-center justify-center mb-4 animate-pulse">
          <Icon name="checkCircle" size={28} className="text-success" />
        </div>
        <h3 className="text-lg font-semibold text-ink">Analysis started</h3>
        <p className="text-sm text-muted mt-1 max-w-md">
          Your analysis has been queued. You're being redirected to the results view where you can track progress and download the report.
        </p>
        {lastRun && (
          <div className="mt-4 flex items-center gap-2 text-sm">
            <span className="text-muted">ID:</span>
            <span className="font-mono text-ink-secondary">{lastRun.analysis_id}</span>
            <StatusBadge status={lastRun.status} />
          </div>
        )}
      </div>
    </Card>
  )
}
