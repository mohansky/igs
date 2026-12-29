import { describe, expect, it } from 'vitest'
import {
  LOW_ATTENDANCE_PERIOD,
  monthsBySchoolYear,
  periodRange,
} from './low-attendance'

describe('periodRange', () => {
  it('covers the last 30 days, a school year or a month', () => {
    const today = '2027-01-10'
    expect(periodRange('recent', today)).toEqual({
      from: '2026-12-11',
      to: today,
    })
    expect(periodRange('year:2026', today)).toEqual({
      from: '2026-05-01',
      to: '2027-04-30',
    })
    expect(periodRange('month:2026-11', today)).toEqual({
      from: '2026-11-01',
      to: '2026-11-31',
    })
  })
})

describe('LOW_ATTENDANCE_PERIOD', () => {
  it('rejects anything else', () => {
    expect(LOW_ATTENDANCE_PERIOD.test('month:2026-12')).toBe(true)
    expect(LOW_ATTENDANCE_PERIOD.test('month:2026-13')).toBe(false)
    expect(LOW_ATTENDANCE_PERIOD.test('2026-12')).toBe(false)
  })
})

describe('monthsBySchoolYear', () => {
  it('splits years at May, newest first', () => {
    expect(monthsBySchoolYear(['2026-04', '2026-12', '2026-05'])).toEqual([
      { startYear: 2026, months: ['2026-12', '2026-05'] },
      { startYear: 2025, months: ['2026-04'] },
    ])
  })
})
