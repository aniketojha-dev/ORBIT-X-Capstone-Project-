import Badge from './Badge'
import { statusLabel, isRunning } from '../../lib/status'

// Maps backend analysis status to a consistent, color-coded badge.
function toneFor(status) {
  if (status === 'COMPLETED') return 'success'
  if (status === 'FAILED') return 'danger'
  return 'warning'
}

export default function StatusBadge({ status, showLabel = true }) {
  const running = isRunning(status)
  return (
    <Badge tone={toneFor(status)} icon={running ? 'refresh' : undefined}>
      {showLabel ? statusLabel(status) : status}
      {running && <span className="ml-0.5 inline-block w-1.5 h-1.5 rounded-full bg-current animate-pulse" />}
    </Badge>
  )
}
