const tones = {
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  secondary: 'bg-secondary',
}

export default function Progress({ value = 0, max = 100, tone = 'primary', size = 'md', showLabel = false }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="flex items-center gap-3">
      <div
        className={`w-full ${size === 'lg' ? 'h-2.5' : 'h-2'} bg-inset rounded-full overflow-hidden border border-border`}
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full ${tones[tone]} transition-[width] duration-300 ease-out`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-xs font-mono text-ink-secondary tabular-nums shrink-0">{Math.round(pct)}%</span>
      )}
    </div>
  )
}
