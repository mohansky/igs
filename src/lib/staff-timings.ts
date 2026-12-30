// Works out teachers' timings from staff attendance records: a summary per
// person, and the days that stand out. Times are HH:mm, school time.

/** Teachers are expected in by this time. Shown for information only. */
export const EXPECTED_SIGN_IN = '08:40'
/** Signing in after this counts as late. */
export const LATE_AFTER = '09:15'
/** Leaving this many minutes before that day's typical sign-out is early. */
export const LEFT_EARLY_MINUTES = 30
// With fewer sign-outs than this, a day has no "typical" one to compare with.
const MIN_SIGN_OUTS = 3

export interface TimingRecord {
  userId: string
  staffName: string | null
  date: string
  status: string
  checkIn: string | null
  checkOut: string | null
  defaultCheckIn: string | null
  defaultCheckOut: string | null
  notes: string | null
}

export interface TimingDay {
  id: string
  userId: string
  staffName: string
  date: string
  checkIn: string | null
  checkOut: string | null
  /** Minutes between sign-in and sign-out. */
  worked: number | null
  /** Minutes after EXPECTED_SIGN_IN; 0 when by then or not recorded. */
  afterExpectedBy: number
  /** Signed in after LATE_AFTER. */
  late: boolean
  /** Minutes before the day's typical sign-out; 0 unless that's early. */
  leftEarlyBy: number
  typicalSignOut: number | null
  /** Times are missing or still the profile's defaults, so not judged. */
  unconfirmed: boolean
  notes: string | null
}

export interface TimingSummary {
  userId: string
  staffName: string
  daysIn: number
  leave: number
  absent: number
  avgIn: number | null
  avgOut: number | null
  avgWorked: number | null
  afterExpected: number
  late: number
  leftEarly: number
  unconfirmed: number
}

export function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

/** 528 → "08:48" */
export function formatClock(minutes: number | null): string {
  if (minutes === null) return '-'
  const m = Math.round(minutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 276 → "4h 36m" */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return '-'
  const m = Math.round(minutes)
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

const average = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const wasIn = (r: TimingRecord) => r.status === 'present' || r.status === 'late'

// The marking page fills in each person's default times, so a day where both
// are still the defaults was most likely never checked.
const hasDefaultTimes = (r: TimingRecord) =>
  !!r.checkIn &&
  !!r.checkOut &&
  r.checkIn === r.defaultCheckIn &&
  r.checkOut === r.defaultCheckOut

/** One entry per person per day they were in, newest first. */
export function timingDays(records: TimingRecord[]): TimingDay[] {
  const present = records.filter(wasIn)

  const signOuts = new Map<string, number[]>()
  for (const r of present) {
    if (!r.checkOut || hasDefaultTimes(r)) continue
    const list = signOuts.get(r.date) ?? []
    list.push(toMinutes(r.checkOut))
    signOuts.set(r.date, list)
  }

  return present
    .map((r): TimingDay => {
      const isDefault = hasDefaultTimes(r)
      const signIn = r.checkIn && !isDefault ? toMinutes(r.checkIn) : null
      const signOut = r.checkOut && !isDefault ? toMinutes(r.checkOut) : null
      const outs = signOuts.get(r.date) ?? []
      const typical = outs.length >= MIN_SIGN_OUTS ? median(outs) : null
      const early = signOut !== null && typical !== null ? typical - signOut : 0
      return {
        id: `${r.userId} ${r.date}`,
        userId: r.userId,
        staffName: r.staffName ?? '-',
        date: r.date,
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        worked: signIn !== null && signOut !== null ? signOut - signIn : null,
        afterExpectedBy:
          signIn === null
            ? 0
            : Math.max(0, signIn - toMinutes(EXPECTED_SIGN_IN)),
        late: signIn !== null && signIn > toMinutes(LATE_AFTER),
        leftEarlyBy: early >= LEFT_EARLY_MINUTES ? Math.round(early) : 0,
        typicalSignOut: typical,
        unconfirmed: signIn === null || signOut === null,
        notes: r.notes,
      }
    })
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || a.staffName.localeCompare(b.staffName),
    )
}

/** Late or left early. Missing 08:40 alone isn't one. */
export function isException(day: TimingDay): boolean {
  return day.late || day.leftEarlyBy > 0
}

/** One row per person, by name. */
export function summariseTimings(
  records: TimingRecord[],
  days: TimingDay[],
): TimingSummary[] {
  const people = new Map(records.map((r) => [r.userId, r.staffName ?? '-']))
  return [...people]
    .map(([userId, staffName]): TimingSummary => {
      const own = records.filter((r) => r.userId === userId)
      const ownDays = days.filter((d) => d.userId === userId)
      const recorded = own.filter((r) => wasIn(r) && !hasDefaultTimes(r))
      const times = (key: 'checkIn' | 'checkOut') =>
        recorded.flatMap((r) => {
          const time = r[key]
          return time ? [toMinutes(time)] : []
        })
      return {
        userId,
        staffName,
        daysIn: ownDays.length,
        leave: own.filter((r) => r.status === 'leave').length,
        absent: own.filter((r) => r.status === 'absent').length,
        avgIn: average(times('checkIn')),
        avgOut: average(times('checkOut')),
        avgWorked: average(
          ownDays.flatMap((d) => (d.worked === null ? [] : [d.worked])),
        ),
        afterExpected: ownDays.filter((d) => d.afterExpectedBy > 0).length,
        late: ownDays.filter((d) => d.late).length,
        leftEarly: ownDays.filter((d) => d.leftEarlyBy > 0).length,
        unconfirmed: ownDays.filter((d) => d.unconfirmed).length,
      }
    })
    .sort((a, b) => a.staffName.localeCompare(b.staffName))
}
