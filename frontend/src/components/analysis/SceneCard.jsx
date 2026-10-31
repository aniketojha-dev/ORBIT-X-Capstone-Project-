import Icon from '../ui/Icon'
import Badge from '../ui/Badge'

function cloudTone(cc) {
  if (cc == null) return 'muted'
  if (cc <= 10) return 'success'
  if (cc <= 40) return 'warning'
  return 'danger'
}

// Scene card for the "Select Imagery" step. `selected` renders a highlight.
export default function SceneCard({ scene, selected, onSelect, actionLabel = 'Use scene', index }) {
  const cloud = scene.cloud_cover
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={!!selected}
      className={`w-full text-left rounded-xl border p-3.5 transition-all ${
        selected
          ? 'border-primary bg-primary-soft/20 shadow-focus'
          : 'border-border bg-panel hover:border-border-strong hover:bg-hover'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-mono text-ink truncate">{scene.scene_id}</div>
          <div className="text-[11px] text-muted mt-0.5 font-mono">{scene.datetime || 'date unknown'}</div>
        </div>
        <Icon
          name="satellite"
          size={16}
          className={selected ? 'text-primary shrink-0' : 'text-muted shrink-0'}
        />
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <Badge tone="muted">{scene.platform || 'Sentinel-2'}</Badge>
        <Badge tone={cloudTone(cloud)}>
          <Icon name="cloud" size={11} /> {cloud != null ? `${cloud.toFixed(0)}%` : 'n/a'}
        </Badge>
        {index != null && <Badge tone="secondary">#{index + 1}</Badge>}
      </div>
      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-[11px] text-muted flex items-center gap-1">
          <Icon name="image" size={12} /> {scene.bands?.length || 0} bands
        </span>
        {selected ? (
          <span className="text-xs font-semibold text-primary flex items-center gap-1">
            <Icon name="checkCircle" size={13} /> Selected
          </span>
        ) : (
          <span className="text-xs text-secondary group-hover:text-secondary-hover">
            {actionLabel} →</span>
        )}
      </div>
    </button>
  )
}
