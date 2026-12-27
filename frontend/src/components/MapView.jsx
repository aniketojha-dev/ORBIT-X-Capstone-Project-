import { useEffect, useRef, useState, useCallback } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import Icon from './ui/Icon'
import Tooltip from './ui/Tooltip'
import {
  geoToBbox,
  polygonAreaKm2,
  polygonPerimeterKm,
  polygonVertexCount,
  polygonCenter,
  formatArea,
  formatMeters,
} from '../lib/geo'

export const BASE_STYLES = {
  imagery: {
    version: 8,
    sources: {
      esri: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: 'Tiles © Esri',
        maxzoom: 19,
      },
    },
    layers: [{ id: 'esri', type: 'raster', source: 'esri' }],
  },
  streets: {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors',
        maxzoom: 19,
      },
    },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  },
  dark: {
    version: 8,
    sources: {
      carto: {
        type: 'raster',
        tiles: ['https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '© OpenStreetMap © CARTO',
        maxzoom: 19,
      },
    },
    layers: [{ id: 'carto-dark', type: 'raster', source: 'carto' }],
  },
}

const AOI_FILL = '#2dd4bf'
const AOI_LINE = '#5eead4'

function ensureLayers(map, hasAoi, hasRegions) {
  if (!map || !map.isStyleLoaded()) return
  // AOI source/layers
  if (!map.getSource('aoi')) {
    map.addSource('aoi', { type: 'geojson', data: emptyFC() })
  }
  if (hasAoi) {
    if (!map.getLayer('aoi-fill')) {
      map.addLayer({ id: 'aoi-fill', type: 'fill', source: 'aoi', paint: { 'fill-color': AOI_FILL, 'fill-opacity': 0.18 } })
    }
    if (!map.getLayer('aoi-outline')) {
      map.addLayer({ id: 'aoi-outline', type: 'line', source: 'aoi', paint: { 'line-color': AOI_LINE, 'line-width': 2, 'line-opacity': 0.9 } })
    }
  }
  // Region overlay source/layers
  if (!map.getSource('regions')) {
    map.addSource('regions', { type: 'geojson', data: emptyFC() })
  }
  if (hasRegions) {
    if (!map.getLayer('regions-fill')) {
      map.addLayer({
        id: 'regions-fill',
        type: 'fill',
        source: 'regions',
        paint: { 'fill-color': ['coalesce', ['get', 'color'], '#f87171'], 'fill-opacity': 0.55 },
      })
    }
    if (!map.getLayer('regions-outline')) {
      map.addLayer({
        id: 'regions-outline',
        type: 'line',
        source: 'regions',
        paint: { 'line-color': ['coalesce', ['get', 'color'], '#f87171'], 'line-width': 1.5 },
      })
    }
  }
}

function emptyFC() {
  return { type: 'FeatureCollection', features: [] }
}

export default function MapView({
  aoi,
  onAoiChange,
  onAoiClear,
  regions,
  height = 440,
  drawEnabled = true,
  initialTool = 'rectangle',
  interactive = true,
  mapRef,
  fitGeometry,
}) {
  const containerRef = useRef(null)
  const mapInstance = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [base, setBase] = useState('imagery')
  const [tool, setTool] = useState(initialTool)

  // Refs to keep latest values available in map event closures
  const aoiRef = useRef(aoi)
  const regionsRef = useRef(regions || [])
  const toolRef = useRef(tool)
  const drawStartRef = useRef(null)
  const drawPointsRef = useRef([])

  // ---- map lifecycle ----
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASE_STYLES.imagery,
      center: [78.47, 17.41],
      zoom: 11,
      attributionControl: { compact: true },
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
    mapInstance.current = map

    const onStyleData = () =>
      ensureLayers(map, !!aoiRef.current, (regionsRef.current || []).length > 0)
    // Re-apply current AOI / regions once the style is ready: they may have
    // arrived before it finished loading (or a basemap switch reset sources).
    const applyData = () => {
      onStyleData()
      if (aoiRef.current && map.getSource('aoi')) {
        map.getSource('aoi').setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: aoiRef.current }] })
      }
      if (regionsRef.current?.length && map.getSource('regions')) {
        map.getSource('regions').setData({
          type: 'FeatureCollection',
          features: regionsRef.current.map((r) => ({
            type: 'Feature',
            geometry: r.geometry,
            properties: { color: colorForScore(r.change_score) },
          })),
        })
      }
    }
    map.on('load', () => {
      setLoaded(true)
      applyData()
    })
    map.on('style.load', () => setTimeout(applyData, 0))
    map.on('styledata', onStyleData)

    if (mapRef) mapRef.current = map

    return () => {
      map.remove()
      mapInstance.current = null
      if (mapRef) mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- update aoi on prop change ----
  useEffect(() => {
    aoiRef.current = aoi
    const map = mapInstance.current
    if (map && map.isStyleLoaded() && map.getSource('aoi')) {
      map.getSource('aoi').setData({
        type: 'FeatureCollection',
        features: aoi ? [{ type: 'Feature', geometry: aoi }] : [],
      })
    }
  }, [aoi])

  // ---- update regions on prop change ----
  useEffect(() => {
    regionsRef.current = regions || []
    const map = mapInstance.current
    if (!map || !map.isStyleLoaded()) return
    if (!map.getSource('regions')) {
      ensureLayers(map, !!aoiRef.current, (regions || []).length > 0)
    }
    const src = map.getSource('regions')
    if (!src) return
    const features = (regions || []).map((r) => ({
      type: 'Feature',
      geometry: r.geometry,
      properties: { color: colorForScore(r.change_score) },
    }))
    src.setData({ type: 'FeatureCollection', features })
    ensureLayers(map, !!aoiRef.current, (regions || []).length > 0)
  }, [regions])

  // ---- tool ref sync ----
  useEffect(() => {
    toolRef.current = tool
  }, [tool])

  const setAoiData = useCallback((polygon) => {
    const map = mapInstance.current
    if (!map || !map.isStyleLoaded() || !map.getSource('aoi')) return
    map.getSource('aoi').setData({
      type: 'FeatureCollection',
      features: polygon ? [{ type: 'Feature', geometry: polygon }] : [],
    })
  }, [])

  // ---- draw handlers ----
  useEffect(() => {
    const map = mapInstance.current
    if (!map || !loaded || !interactive) return

    const active = tool !== 'none'

    const onDown = (e) => {
      if (!active) return
      if (toolRef.current === 'rectangle') {
        drawStartRef.current = { lng: e.lngLat.lng, lat: e.lngLat.lat }
        drawPointsRef.current = []
        map.dragPan.disable()
        map.getCanvas().style.cursor = 'crosshair'
      } else if (toolRef.current === 'polygon') {
        drawPointsRef.current = [...drawPointsRef.current, [e.lngLat.lng, e.lngLat.lat]]
        if (drawPointsRef.current.length > 1) {
          setAoiData({ type: 'Polygon', coordinates: [...drawPointsRef.current, drawPointsRef.current[0]].map((p) => [p[0], p[1]]) })
        }
      }
    }
    const onMove = (e) => {
      if (toolRef.current === 'rectangle' && drawStartRef.current) {
        const s = drawStartRef.current
        setAoiData(makeRect(s.lng, s.lat, e.lngLat.lng, e.lngLat.lat))
      }
    }
    const onUp = (e) => {
      if (toolRef.current === 'rectangle' && drawStartRef.current) {
        const s = drawStartRef.current
        const rect = makeRect(s.lng, s.lat, e.lngLat.lng, e.lngLat.lat)
        drawStartRef.current = null
        setAoiData(rect)
        onAoiChange?.(rect)
        map.dragPan.enable()
        map.getCanvas().style.cursor = ''
      }
    }
    const onDblClick = () => {
      if (toolRef.current === 'polygon' && drawPointsRef.current.length >= 3) {
        const pts = drawPointsRef.current
        const poly = { type: 'Polygon', coordinates: [[...pts, pts[0]]] }
        drawPointsRef.current = []
        setAoiData(poly)
        onAoiChange?.(poly)
      }
    }

    map.on('mousedown', onDown)
    map.on('mousemove', onMove)
    map.on('mouseup', onUp)
    map.on('dblclick', onDblClick)

    return () => {
      map.off('mousedown', onDown)
      map.off('mousemove', onMove)
      map.off('mouseup', onUp)
      map.off('dblclick', onDblClick)
      map.dragPan.enable()
    }
  }, [loaded, interactive, setAoiData, onAoiChange])

  // ---- zoom to a geometry (e.g. the analysed AOI) once the map is ready ----
  useEffect(() => {
    const map = mapInstance.current
    if (!map || !loaded || !fitGeometry) return
    const b = geoToBbox(fitGeometry)
    if (b) map.fitBounds(b, { padding: 40, duration: 0 })
  }, [loaded, fitGeometry])

  // ---- external commands ----
  const fitAoi = useCallback(() => {
    const map = mapInstance.current
    if (map && aoiRef.current) {
      const b = geoToBbox(aoiRef.current)
      if (b) map.fitBounds(b, { padding: 60, duration: 600 })
    }
  }, [])

  useEffect(() => {
    if (mapRef && typeof mapRef === 'object' && !mapRef.current) {
      mapRef.current = {
        fitAoi,
        getMap: () => mapInstance.current,
      }
    }
  }, [mapRef, fitAoi])

  const clearAoi = () => {
    drawStartRef.current = null
    drawPointsRef.current = []
    setAoiData(null)
    onAoiClear ? onAoiClear() : onAoiChange?.(null)
  }

  const switchBase = (next) => {
    setBase(next)
    mapInstance.current?.setStyle(BASE_STYLES[next])
  }

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-border" style={{ height }}>
      <div ref={containerRef} className="w-full h-full" />

      {drawEnabled && interactive && <Toolbar
        tool={tool}
        setTool={setTool}
        base={base}
        switchBase={switchBase}
        hasAoi={!!aoi}
        onClear={clearAoi}
        onFit={fitAoi}
      />}

      {aoi && drawEnabled && <AoiHud aoi={aoi} onFit={fitAoi} onClear={clearAoi} compact={!!regions?.length} />}

      {base === 'imagery' && (
        <div className="absolute bottom-2 left-2 z-10 text-[10px] px-1.5 py-0.5 rounded bg-black/50 text-white/80">
          Imagery © Esri
        </div>
      )}
    </div>
  )
}

function Toolbar({ tool, setTool, base, switchBase, hasAoi, onClear, onFit }) {
  const tools = [
    { id: 'none', icon: 'locate', label: 'Pan / navigate' },
    { id: 'rectangle', icon: 'rectangle', label: 'Draw rectangle AOI' },
    { id: 'polygon', icon: 'polygon', label: 'Draw polygon AOI (double-click to finish)' },
  ]
  return (
    <div className="absolute top-3 left-3 z-10 flex flex-col gap-2">
      {/* Draw tools */}
      <div className="flex flex-col gap-1 p-1 rounded-lg bg-elevated/95 backdrop-blur border border-border-strong shadow-lg">
        {tools.map((t) => (
          <Tooltip key={t.id} label={t.label} side="right">
            <button
              onClick={() => setTool(t.id)}
              aria-label={t.label}
              aria-pressed={tool === t.id}
              className={`p-2 rounded-md transition-colors ${
                tool === t.id ? 'bg-primary text-primary-contrast' : 'text-ink-secondary hover:text-ink hover:bg-hover'
              }`}
            >
              <Icon name={t.icon} size={17} />
            </button>
          </Tooltip>
        ))}
        <div className="my-0.5 h-px bg-border" />
        <Tooltip label="Fit to AOI" side="right">
          <button
            onClick={onFit}
            disabled={!hasAoi}
            className="p-2 rounded-md text-ink-secondary hover:text-ink hover:bg-hover disabled:opacity-40"
            aria-label="Fit to AOI"
          >
            <Icon name="target" size={17} />
          </button>
        </Tooltip>
        <Tooltip label="Clear AOI" side="right">
          <button
            onClick={onClear}
            disabled={!hasAoi}
            className="p-2 rounded-md text-ink-secondary hover:text-danger hover:bg-hover disabled:opacity-40"
            aria-label="Clear AOI"
          >
            <Icon name="trash" size={17} />
          </button>
        </Tooltip>
      </div>

      {/* Base layer switcher */}
      <div className="flex flex-col p-1 rounded-lg bg-elevated/95 backdrop-blur border border-border-strong shadow-lg">
        {[
          { id: 'imagery', icon: 'satellite', label: 'Satellite' },
          { id: 'streets', icon: 'map', label: 'Streets' },
          { id: 'dark', icon: 'moon', label: 'Dark' },
        ]
          .filter((b) => b.id !== null)
          .map((b) => (
            <Tooltip key={b.id} label={b.label} side="right">
              <button
                onClick={() => switchBase(b.id)}
                aria-label={b.label}
                aria-pressed={base === b.id}
                className={`p-2 rounded-md transition-colors ${
                  base === b.id ? 'bg-secondary text-ink-inverse' : 'text-ink-secondary hover:text-ink hover:bg-hover'
                }`}
              >
                <Icon name={b.icon} size={17} />
              </button>
            </Tooltip>
          ))}
      </div>
    </div>
  )
}

function AoiHud({ aoi, onFit, onClear, compact }) {
  const area = polygonAreaKm2(aoi)
  const perim = polygonPerimeterKm(aoi)
  const verts = polygonVertexCount(aoi)
  const center = polygonCenter(aoi)
  return (
    <div className="absolute right-3 top-3 z-10 w-52 card-elevated p-3 shadow-lg">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-primary flex items-center gap-1">
          <Icon name="target" size={12} /> AOI
        </span>
        <div className="flex gap-1">
          <button onClick={onFit} className="p-1 text-muted hover:text-ink" aria-label="Fit">
            <Icon name="target" size={13} />
          </button>
          <button onClick={onClear} className="p-1 text-muted hover:text-danger" aria-label="Clear">
            <Icon name="trash" size={13} />
          </button>
        </div>
      </div>
      <dl className="space-y-1 text-xs">
        <AoiRow label="Area" value={formatArea(area)} />
        <AoiRow label="Perimeter" value={formatMeters(perim * 1000)} />
        <AoiRow label="Vertices" value={String(verts)} />
        {center && (
          <AoiRow
            label="Center"
            value={`${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`}
          />
        )}
      </dl>
      <div className="mt-2 pt-2 border-t border-border flex items-center gap-1.5 text-success text-[11px]">
        <Icon name="checkCircle" size={13} /> Valid region
      </div>
    </div>
  )
}

function AoiRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="font-mono text-ink-secondary text-right truncate">{value}</dd>
    </div>
  )
}

function makeRect(lng0, lat0, lng1, lat1) {
  if (lng0 === lng1 || lat0 === lat1) return null
  return {
    type: 'Polygon',
    coordinates: [
      [
        [lng0, lat0],
        [lng1, lat0],
        [lng1, lat1],
        [lng0, lat1],
        [lng0, lat0],
      ],
    ],
  }
}

export function colorForScore(score) {
  // teal (low) -> amber (mid) -> red (high change)
  const t = Math.max(0, Math.min(1, score))
  if (t < 0.5) {
    const s = t * 2
    const r = Math.round(45 + s * 195)
    const g = Math.round(212 - s * 87)
    return `rgb(${r},${g},167)`
  }
  const s = (t - 0.5) * 2
  const r = Math.round(240 - s * 0)
  const g = Math.round(125 - s * 50)
  return `rgb(${r},${g},${Math.round(75 - s * 0)})`
}
