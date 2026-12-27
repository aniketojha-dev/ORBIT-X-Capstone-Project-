const tones = {
  primary: 'bg-gradient-to-r from-primary to-secondary shadow-[0_0_12px_rgb(45_212_191_/_0.55)]',
  success: 'bg-success shadow-[0_0_10px_rgb(52_211_153_/_0.5)]',
  warning: 'bg-warning',
  danger: 'bg-danger',
  secondary: 'bg-secondary',
}

export default function Progress({ value = 0, max = 100, tone = 'primary', size = 'md', showLabel = false }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="flex items-center gap-3">
      <div
        className={`w-full ${size === 'lg' ? 'h-3' : 'h-2.5'} neu-inset-sm rounded-full overflow-hidden p-[2px]`}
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
