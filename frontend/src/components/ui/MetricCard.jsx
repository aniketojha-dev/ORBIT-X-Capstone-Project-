import Icon from './Icon'

export default function MetricCard({ label, value, sub, icon, delta, deltaTone = 'success', className = '' }) {
  return (
    <div className={`card card-interactive p-4 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        {icon && (
          <span className="neu-icon w-9 h-9">
            <Icon name={icon} size={16} className="text-primary drop-shadow-[0_0_6px_rgb(45_212_191_/_0.7)]" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-bold text-ink tabular-nums tracking-tight">{value}</span>
        {delta != null && (
          <span className={`text-xs font-semibold ${deltaTone === 'danger' ? 'text-danger' : 'text-success'}`}>
            {delta}
          </span>
        )}
      </div>
      {sub && <p className="text-xs text-muted mt-1">{sub}</p>}
    </div>
  )
}
