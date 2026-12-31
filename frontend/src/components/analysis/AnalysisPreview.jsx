import Icon from '../ui/Icon'
import { polygonAreaKm2, formatArea } from '../../lib/geo'
import { formatDate, formatRange } from '../../lib/format'

function Row({ icon, label, value }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className="text-muted flex items-center gap-2">
        <Icon name={icon} size={14} /> {label}
      </span>
      <span className="text-ink-secondary font-medium text-right truncate ml-3">{value || '—'}</span>
    </div>
  )
}

function sceneText(scene) {
  if (!scene) return 'Clearest match'
  return `${formatDate(scene.datetime)}${scene.cloud_cover != null ? ` \u00b7 ${Math.round(scene.cloud_cover)}% cloud` : ''}`
}

export default function AnalysisPreview({ aoi, aoiName, beforeDate, afterDate, cloud, source, beforeScene, afterScene }) {
  const area = aoi ? polygonAreaKm2(aoi) : null
  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-ink">Your analysis</h3>
        <p className="text-xs text-muted mt-0.5">Check these settings before you run.</p>
      </div>
      <div className="px-5 py-2 divide-y divide-border">
        <Row icon="target" label="Area" value={aoi ? aoiName?.trim() || 'Untitled area' : 'Not drawn yet'} />
        <Row icon="map" label="Size" value={area ? formatArea(area) : '\u2014'} />
        <Row icon="calendar" label="Dates" value={formatRange(beforeDate, afterDate)} />
        <Row icon="satellite" label="Satellite" value={source} />
        <Row icon="cloud" label="Max cloud cover" value={cloud != null ? `${cloud}%` : '\u2014'} />
        <Row icon="layers" label="Before image" value={sceneText(beforeScene)} />
        <Row icon="layers" label="After image" value={sceneText(afterScene)} />
      </div>
    </div>
  )
}
