import Icon from '../ui/Icon'
import { polygonAreaKm2, formatArea, polygonVertexCount } from '../../lib/geo'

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

export default function AnalysisPreview({ aoi, aoiName, beforeDate, afterDate, cloud, source, beforeScene, afterScene, runSegmentation, runObjectDetection }) {
  const area = aoi ? polygonAreaKm2(aoi) : null
  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center gap-2">
        <span className="w-8 h-8 rounded-lg bg-secondary-soft flex items-center justify-center">
          <Icon name="eye" size={16} className="text-secondary" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-ink">Analysis Preview</h3>
          <p className="text-xs text-muted">Summary before you run</p>
        </div>
      </div>
      <div className="px-5 py-2 divide-y divide-border">
        <Row icon="target" label="Area of interest" value={aoi ? (aoiName || 'AOI') : 'Not set'} />
        <Row icon="map" label="Verified area" value={area ? formatArea(area) : '—'} />
        <Row icon="target" label="Geometry" value={aoi ? `${polygonVertexCount(aoi)} vertices` : '—'} />
        <Row icon="calendar" label="Before" value={beforeDate || '—'} />
        <Row icon="calendar" label="After" value={afterDate || '—'} />
        <Row icon="cloud" label="Cloud limit" value={cloud != null ? `${cloud}%` : '—'} />
        <Row icon="satellite" label="Source" value={source || '—'} />
        <Row icon="layers" label="Before scene" value={beforeScene ? beforeScene.scene_id.slice(0, 24) : 'Auto'} />
        <Row icon="layers" label="After scene" value={afterScene ? afterScene.scene_id.slice(0, 24) : 'Auto'} />
        <Row icon="target" label="Segmentation" value={runSegmentation ? 'On' : 'Off'} />
        <Row icon="eye" label="Object detection" value={runObjectDetection ? 'On' : 'Off'} />
      </div>
    </div>
  )
}
