import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatPct, formatRange } from './format'

describe('format helpers', () => {
  it('reads server times without a zone as UTC, like times that have one', () => {
    // Regression: "Created" (no zone) and "Finished" (+00:00) differed by hours.
    expect(formatDateTime('2026-12-31T14:01:53.676168')).toBe(
      formatDateTime('2026-12-31T14:01:53.676168+00:00'),
    )
  })

  it('keeps calendar dates on their day', () => {
    expect(formatDate('2024-01-15')).toBe('15 Jan 2024')
    expect(formatRange('2017-01-15', '2024-01-15')).toBe('15 Jan 2017 → 15 Jan 2024')
  })

  it('handles missing values and percentages', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatPct(21.153)).toBe('21.15%')
  })
})
