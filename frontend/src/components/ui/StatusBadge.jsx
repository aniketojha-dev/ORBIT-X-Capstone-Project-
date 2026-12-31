import Badge from './Badge'
import { statusShort, isRunning } from '../../lib/status'

// The one badge for an analysis status, used on every page. Colour always
// matches meaning: green finished, red failed, amber waiting or working.
function toneFor(status) {
  if (status === 'COMPLETED') return 'success'
  if (status === 'FAILED') return 'danger'
  if (status === 'CANCELLED') return 'muted'
  return 'warning'
}

export default function StatusBadge({ status }) {
  const running = isRunning(status) && status !== 'QUEUED'
  return (
    <Badge tone={toneFor(status)} icon={running ? 'refresh' : status === 'COMPLETED' ? 'checkCircle' : status === 'FAILED' ? 'warning' : undefined}>
      {statusShort(status)}
    </Badge>
  )
}
