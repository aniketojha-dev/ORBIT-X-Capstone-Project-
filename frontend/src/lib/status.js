// Maps backend status/stage to friendly progress labels.
export const STAGE_LABELS = {
  QUEUED: 'Queued',
  DOWNLOADING: 'Downloading satellite imagery',
  PREPROCESSING: 'Masking clouds',
  CHANGE_DETECTION: 'Running change detection',
  SPECTRAL_ANALYSIS: 'Measuring spectral indices',
  RENDERING: 'Rendering images',
  REPORT_GENERATION: 'Writing the report',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
}

export function statusLabel(status) {
  return STAGE_LABELS[status] || status
}

/**
 * The short word used on badges, filters and counters everywhere:
 * Queued, In progress, Completed, Failed or Cancelled. The detailed stage
 * (statusLabel) is shown only on the analysis page's progress card.
 */
export function statusShort(status) {
  if (status === 'QUEUED') return 'Queued'
  if (isRunning(status)) return 'In progress'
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

// The server refuses to delete an analysis while a worker is processing it;
// waiting in the queue is fine.
export function canDelete(status) {
  return !isRunning(status) || status === 'QUEUED'
}

export const TERMINAL_STATUSES = ['COMPLETED', 'FAILED', 'CANCELLED']

export function isTerminal(status) {
  return TERMINAL_STATUSES.includes(status)
}
