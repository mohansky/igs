import { describe, expect, it } from 'vitest'
import {
  formatClock,
  formatDuration,
  isException,
  summariseTimings,
  timingDays,
} from './staff-timings'
import type { TimingRecord } from './staff-timings'

const rec = (
  name: string,
  checkIn: string | null,
  checkOut: string | null,
  extra: Partial<TimingRecord> = {},
): TimingRecord => ({
  userId: name,
  staffName: name,
  date: '2026-12-01',
  status: 'present',
  checkIn,
  checkOut,
  defaultCheckIn: '09:00',
  defaultCheckOut: '13:30',
  notes: null,
  ...extra,
})

const dayOf = (records: TimingRecord[], name: string) =>
  timingDays(records).find((d) => d.staffName === name)!

describe('timingDays', () => {
  it('counts late only after 09:15, and notes sign-ins after 08:40', () => {
    const records = [
      rec('OnTime', '08:40', '13:31'),
      rec('AfterExpected', '08:41', '13:31'),
      rec('AtLimit', '09:15', '13:31'),
      rec('Late', '09:16', '13:31'),
    ]
    const result = (name: string) => {
      const d = dayOf(records, name)
      return [d.afterExpectedBy, d.late, isException(d)]
    }
    expect(result('OnTime')).toEqual([0, false, false])
    expect(result('AfterExpected')).toEqual([1, false, false])
    expect(result('AtLimit')).toEqual([35, false, false])
    expect(result('Late')).toEqual([36, true, true])
  })

  it('compares sign-out with that day, not a fixed time', () => {
    const short = [
      rec('A', '08:30', '12:30'),
      rec('B', '08:30', '12:30'),
      rec('C', '08:30', '12:05'),
      rec('D', '08:30', '12:00'),
    ]
    // Typical is 12:17, so nobody left 30 minutes early on this short day.
    expect(timingDays(short).every((d) => d.leftEarlyBy === 0)).toBe(true)
    const normal = [
      rec('A', '08:30', '13:30'),
      rec('B', '08:30', '13:30'),
      rec('C', '08:30', '13:00'),
    ]
    expect(dayOf(normal, 'C').leftEarlyBy).toBe(30)
  })

  it('needs three sign-outs to call one early', () => {
    const two = [rec('A', '08:30', '13:30'), rec('B', '08:30', '11:00')]
    expect(dayOf(two, 'B').leftEarlyBy).toBe(0)
  })

  it('does not judge default or missing times', () => {
    const records = [rec('Default', '09:00', '13:30'), rec('Blank', null, null)]
    for (const d of timingDays(records)) {
      expect(d.unconfirmed).toBe(true)
      expect(isException(d)).toBe(false)
    }
    // Only the sign-out was left as it was: the sign-in is real.
    expect(dayOf([rec('A', '09:05', '13:30')], 'A').afterExpectedBy).toBe(25)
  })
})

describe('summariseTimings', () => {
  it('averages recorded times only and counts leave', () => {
    const records = [
      rec('A', '08:30', '13:00'),
      rec('A', '08:50', '13:40', { date: '2026-12-02' }),
      rec('A', '09:00', '13:30', { date: '2026-12-03' }),
      rec('A', null, null, { date: '2026-12-04', status: 'leave' }),
    ]
    const [row] = summariseTimings(records, timingDays(records))
    expect(row).toMatchObject({
      daysIn: 3,
      leave: 1,
      afterExpected: 1,
      unconfirmed: 1,
    })
    expect(formatClock(row.avgIn)).toBe('08:40')
    expect(formatDuration(row.avgWorked)).toBe('4h 40m')
  })
})
