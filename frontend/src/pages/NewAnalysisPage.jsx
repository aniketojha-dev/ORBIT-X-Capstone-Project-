import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSatelliteStatus } from '../context/SatelliteStatusContext'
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
import { Skeleton } from '../components/ui/Skeleton'
import SceneCard from '../components/analysis/SceneCard'
import AnalysisPreview from '../components/analysis/AnalysisPreview'
import { polygonBounds } from '../lib/geo'

const STEPS = [
  { id: 'area', label: 'Area' },
  { id: 'imagery', label: 'Dates & imagery' },
  { id: 'review', label: 'Review & run' },
]
const LAST_STEP = STEPS.length - 1

// Places with visible change, so a first-time visitor can run a real analysis
// in two clicks. Each stays well under the 100 km² limit.
const SAMPLE_PLACES = [
  {
    name: 'Navi Mumbai airport site',
    note: 'New airport on cleared land, 2017 → 2024',
    before: '2017-01-15',
    after: '2024-01-15',
    bbox: [73.045, 18.975, 73.095, 19.015],
  },
  {
    name: 'Kokapet, Hyderabad',
    note: 'Land cleared for new towers, 2019 → 2024',
    before: '2019-02-01',
    after: '2024-02-01',
    bbox: [78.32, 17.38, 78.36, 17.41],
  },
  {
    name: 'Hussain Sagar, Hyderabad',
    note: 'City lake and parks over one year',
    before: '2024-01-01',
    after: '2024-12-01',
    bbox: [78.45, 17.4, 78.49, 17.43],
  },
]

function bboxPolygon([w, s, e, n]) {
  return { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }
}

const SOURCES = [
  { value: 'sentinel-2', label: 'Sentinel-2 (10 m detail)' },
  { value: 'landsat', label: 'Landsat 8/9 (30 m detail)' },
]
const sourceLabel = (v) => SOURCES.find((x) => x.value === v)?.label || v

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
  const [aoiName, setAoiName] = useState('')
  const [fitTarget, setFitTarget] = useState(null)
  const [beforeDate, setBeforeDate] = useState('2024-01-01')
  const [afterDate, setAfterDate] = useState('2024-12-01')
  const [cloud, setCloud] = useState(20)
  const [source, setSource] = useState('sentinel-2')

  const [beforeScenes, setBeforeScenes] = useState(null) // null = not searched
  const [afterScenes, setAfterScenes] = useState(null)
  const [beforeSceneId, setBeforeSceneId] = useState('')
  const [afterSceneId, setAfterSceneId] = useState('')
  const [searching, setSearching] = useState({ before: false, after: false })
  const [searchError, setSearchError] = useState('')

  const [busy, setBusy] = useState(false)

  const projectIdRef = useRef(null)

  const satellite = useSatelliteStatus()

  // Each step starts at the top of the page, wherever the Continue button was.
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [step])
  const providerStatus = satellite.status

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
      toast.error('Draw an area on the map first.', { title: 'No area yet' })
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

  const canAdvance = step === 0 ? !!aoi : !!bbox && !datesInvalid && !sceneOrderError

  const goNext = () => {
    if (!canAdvance) return
    if (step === LAST_STEP) {
      runAnalysis()
      return
    }
    setStep((s) => Math.min(LAST_STEP, s + 1))
  }

  function pickSample(place) {
    const geom = bboxPolygon(place.bbox)
    setAoi(geom)
    setFitTarget(geom)
    setAoiName(place.name)
    setBeforeDate(place.before)
    setAfterDate(place.after)
    toast.success(`${place.name} is ready. Continue to check the dates.`, { title: 'Sample place selected' })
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
      const area = await api.post(`/projects/${pid}/areas`, { name: aoiName.trim() || 'Untitled area', geojson: aoi })
      const analysis = await api.post(`/projects/${pid}/analyses`, {
        area_id: area.id,
        before_date: beforeDate,
        after_date: afterDate,
        source,
        max_cloud_cover: cloud,
        before_scene_id: beforeSceneId || undefined,
        after_scene_id: afterSceneId || undefined,
      })
      toast.success('You can follow its progress on the results page.', { title: 'Analysis started' })
      navigate(`/analysis/${analysis.analysis_id}`)
    } catch (err) {
      toast.error(err.message, { title: 'Could not start analysis' })
    } finally {
      setBusy(false)
    }
  }

  const isReady = satellite.ready !== false
  const summary = { aoi, aoiName, beforeDate, afterDate, cloud, source: sourceLabel(source), beforeScene, afterScene }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-[fadeInUp_.25s_ease]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">New analysis</h1>
          <p className="text-sm text-muted mt-0.5">Compare two satellite images of one place and see what changed.</p>
        </div>
        <div className="w-full md:w-auto md:min-w-[440px]">
          <Stepper steps={STEPS} current={step} onStepClick={(i) => i < step && setStep(i)} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-4">
          {step === 0 && (
            <AreaStep aoi={aoi} setAoi={setAoi} aoiName={aoiName} setAoiName={setAoiName} fitTarget={fitTarget} />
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
            <>
              {!isReady && (
                <Alert
                  variant="warning"
                  title="Satellite data is unavailable"
                  action={<Button variant="ghost" size="sm" icon="refresh" onClick={satellite.recheck}>Check again</Button>}
                >
                  {providerStatus?.message || 'The satellite catalogue is not answering.'} You can run the analysis once it is back.
                </Alert>
              )}
              <AnalysisPreview {...summary} />
            </>
          )}
        </div>

        <aside className={`space-y-4 ${step === 0 ? "order-first lg:order-none" : ""}`}>
          {step === 0 && <SamplePlaces onPick={pickSample} />}
          {step === 0 && <div className="hidden lg:block"><DrawingTips /></div>}
          {step === 1 && <AnalysisPreview {...summary} />}
          {step === 2 && <WhatHappensNext />}
        </aside>
      </div>

      <div className="flex items-center justify-between pt-4 border-t border-border">
        <Button variant="ghost" icon="arrowLeft" onClick={goBack} disabled={step === 0 || busy}>
          Back
        </Button>
        <div className="flex items-center gap-3">
          {step === 0 && !aoi && <span className="hidden sm:inline text-xs text-muted">Draw an area or pick a sample place to continue.</span>}
          <Button
            icon={step === LAST_STEP ? 'play' : 'arrowRight'}
            onClick={goNext}
            disabled={!canAdvance || (step === LAST_STEP && (!isReady || busy))}
            loading={step === LAST_STEP && busy}
          >
            {step === LAST_STEP ? (busy ? 'Starting…' : 'Run analysis') : 'Continue'}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ---------------- Step 1: Area ---------------- */
function AreaStep({ aoi, setAoi, aoiName, setAoiName, fitTarget }) {
  return (
    <Card title="Choose an area" subtitle="Draw a rectangle or polygon on the map, up to 100 km².">
      <MapView aoi={aoi} onAoiChange={setAoi} onAoiClear={() => setAoi(null)} fitGeometry={fitTarget} height={400} />
      <div className="mt-4">
        <Field label="Area name" hint="Shown on your results and in History.">
          <TextInput value={aoiName} onChange={(e) => setAoiName(e.target.value)} placeholder="e.g. Hyderabad lake shore" maxLength={120} />
        </Field>
      </div>
    </Card>
  )
}

function SamplePlaces({ onPick }) {
  return (
    <Card title="Sample places" subtitle="Real places with visible change. One click fills in the area and dates.">
      <ul className="space-y-2">
        {SAMPLE_PLACES.map((p) => (
          <li key={p.name}>
            <button
              type="button"
              onClick={() => onPick(p)}
              className="w-full text-left rounded-xl px-3 py-2.5 neu-sm hover:shadow-glow transition-shadow flex items-center gap-3"
            >
              <span className="neu-icon w-8 h-8 shrink-0"><Icon name="target" size={15} className="text-primary" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink truncate">{p.name}</span>
                <span className="block text-xs text-muted truncate">{p.note}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function DrawingTips() {
  return (
    <Card title="Drawing on the map">
      <ul className="space-y-1.5 text-xs text-ink-secondary list-disc ml-4">
        <li><b className="text-ink">Rectangle:</b> pick the tool, then drag on the map.</li>
        <li><b className="text-ink">Polygon:</b> click each corner, double-click to finish.</li>
        <li><b className="text-ink">Pan:</b> move the map without drawing.</li>
      </ul>
    </Card>
  )
}

function WhatHappensNext() {
  return (
    <Card title="What happens next">
      <ol className="space-y-2.5 text-sm text-ink-secondary list-decimal ml-4">
        <li>ORBIT-X downloads the two images and masks clouds.</li>
        <li>It measures how each pixel changed and outlines the changed regions.</li>
        <li>You get a change map, a region list and a report, usually within a few minutes.</li>
      </ol>
      <p className="text-xs text-muted mt-3">You can leave the page; the analysis keeps running and appears in History.</p>
    </Card>
  )
}

/* ---------------- Step 1: Select Imagery ---------------- */
function ImageryStep({ beforeDate, afterDate, setBeforeDate, setAfterDate, source, setSource, cloud, setCloud, beforeScenes, afterScenes, searching, searchError, beforeSceneId, afterSceneId, onSearch, onPickBefore, onPickAfter, dateError, windowDays }) {
  return (
    <div className="space-y-4">
      <Card title="Dates and imagery" subtitle={`ORBIT-X uses the clearest image within ${windowDays} days of each date. Picking exact images is optional.`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Before date" hint="The earlier image">
            <TextInput type="date" value={beforeDate} min="2015-07-01" max={todayIso()} onChange={(e) => setBeforeDate(e.target.value)} />
          </Field>
          <Field label="After date" hint="The later image to compare">
            <TextInput type="date" value={afterDate} min="2015-07-01" max={todayIso()} onChange={(e) => setAfterDate(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <Field label="Satellite">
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
            Find before images
          </Button>
          <Button variant="outline" size="sm" icon="search" loading={searching.after} onClick={() => onSearch('after')}>
            Find after images
          </Button>
        </div>
        <p className="text-xs text-muted mt-4">
          Clouds and shadows are masked out. Change is measured across visible, near-infrared and short-wave infrared
          bands, then labelled as vegetation, water or built-up change from NDVI, NDWI and NDBI.
        </p>
        {dateError && <Alert variant="warning" className="mt-3">{dateError}</Alert>}
        {searchError && <Alert variant="danger" className="mt-3">{searchError}</Alert>}
      </Card>

      <SceneList
        title="Before images"
        scenes={beforeScenes}
        searching={searching.before}
        selectedId={beforeSceneId}
        onPick={onPickBefore}
        tone="before"
      />
      <SceneList
        title="After images"
        scenes={afterScenes}
        searching={searching.after}
        selectedId={afterSceneId}
        onPick={onPickAfter}
        tone="after"
      />
    </div>
  )
}

function SceneList({ title, scenes, searching, selectedId, onPick, tone }) {
  // Picking exact images is optional: nothing to show until a search runs.
  if (!scenes && !searching) return null
  const accent = tone === 'before' ? 'text-secondary border-secondary' : 'text-primary border-primary'
  return (
    <Card title={title} actions={<Badge tone={scenes && scenes.length ? 'muted' : 'outline'}>{scenes ? scenes.length : '—'} found</Badge>}>
      {searching ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : scenes.length === 0 ? (
        <p className="text-sm text-muted flex items-center gap-2">
          <Icon name="warning" size={15} className="text-warning" /> No images found near this date. Try another date or allow more cloud cover.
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
