import Icon from './Icon'
import Button from './Button'

export default function EmptyState({
  icon = 'target',
  title,
  description,
  actionLabel,
  onAction,
  actionIcon = 'plus',
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-6 py-12 border border-dashed border-border-strong rounded-xl bg-white/[0.02] backdrop-blur-sm ${className}`}
    >
      <div className="w-14 h-14 rounded-full neu flex items-center justify-center mb-4">
        <Icon name={icon} size={24} className="text-muted" />
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="text-sm text-muted mt-1 max-w-sm">{description}</p>}
      {actionLabel && onAction && (
        <Button variant="primary" size="md" icon={actionIcon} className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  )
}
