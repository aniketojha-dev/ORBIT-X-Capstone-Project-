import Icon from './Icon'

export default function MetricCard({ label, value, sub, icon, delta, deltaTone = 'success', className = '' }) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
        {icon && (
          <span className="w-8 h-8 rounded-lg bg-primary-soft/50 flex items-center justify-center">
            <Icon name={icon} size={16} className="text-primary" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-bold text-ink tabular-nums">{value}</span>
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
