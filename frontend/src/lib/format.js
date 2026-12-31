// One place for how dates, numbers and change types are written, so every page
// shows the same thing the same way.

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function toDate(value) {
  if (!value) return null
  // Plain "YYYY-MM-DD" strings are calendar days: read them as local dates so
  // they never shift by a day in time zones west of UTC.
  let text = String(value)
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    text += 'T00:00:00' // a calendar date: keep it on that day locally
  } else if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    text += 'Z' // server times without a zone are UTC
  }
  const d = new Date(text)
  return Number.isNaN(d.getTime()) ? null : d
}

/** "1 Jan 2024", or "—" when missing. */
export function formatDate(value) {
  const d = toDate(value)
  return d ? DATE.format(d) : '—'
}

/** "31 Dec 2026, 13:29", or "—" when missing. */
export function formatDateTime(value) {
  const d = toDate(value)
  return d ? DATE_TIME.format(d) : '—'
}

/** "1 Jan 2024 → 1 Dec 2024" */
export function formatRange(from, to) {
  return `${formatDate(from)} → ${formatDate(to)}`
}

/** Percentages are always shown with up to two decimals: "1.58%". */
export function formatPct(value) {
  if (value == null || Number.isNaN(Number(value))) return '—'
  return `${Number(value).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%`
}

// Same wording as the backend report (explanation_service.CLASS_LABELS).
const CLASS_LABELS = {
  potential_vegetation_loss: 'Vegetation loss',
  potential_vegetation_gain: 'Vegetation gain',
  potential_built_up_change: 'New built-up / bare surface',
  potential_water_gain: 'Water gain',
  potential_water_loss: 'Water loss',
  unclassified_change: 'Unclassified change',
  no_significant_change: 'No significant change',
}

export function classLabel(key) {
  if (!key) return '—'
  if (CLASS_LABELS[key]) return CLASS_LABELS[key]
  const text = key.replace(/^potential_/, '').replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The name people gave the area, falling back to the analysis ID. */
export function analysisTitle(a) {
  return a?.area_name?.trim() || a?.analysis_id || 'Analysis'
}

export { formatArea } from './geo'
