// Maps backend status/stage to friendly progress labels.
export const STAGE_LABELS = {
  QUEUED: 'Queued',
  DOWNLOADING: 'Searching & downloading satellite imagery',
  PREPROCESSING: 'Preprocessing imagery',
  CHANGE_DETECTION: 'Running change detection',
  SPECTRAL_ANALYSIS: 'Spectral analysis',
  RENDERING: 'Rendering output imagery',
  REPORT_GENERATION: 'Generating AI explanation & report',
  COMPLETED: 'Complete',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
}

export function statusLabel(status) {
  return STAGE_LABELS[status] || status
}

// Ordered pipeline steps for the progress display.
export const PIPELINE = [
  'QUEUED',
  'DOWNLOADING',
  'PREPROCESSING',
  'CHANGE_DETECTION',
  'SPECTRAL_ANALYSIS',
  'RENDERING',
  'REPORT_GENERATION',
  'COMPLETED',
]

export function isRunning(status) {
  return PIPELINE.includes(status) && status !== 'COMPLETED' && status !== 'FAILED'
}

export const TERMINAL_STATUSES = ['COMPLETED', 'FAILED', 'CANCELLED']

export function isTerminal(status) {
  return TERMINAL_STATUSES.includes(status)
}
