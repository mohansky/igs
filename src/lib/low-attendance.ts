// The rule behind the dashboard's low attendance alert, and the periods the
// Low Attendance tab can show it for.

import { fyEndDate, fyStartDate, fyStartYearOf } from './financial-year'

export const LOW_ATTENDANCE_DAYS = 30
export const LOW_ATTENDANCE_PERCENT = 75

/** What the alert counts: the last 30 days. */
export const RECENT_PERIOD = 'recent'

// 'recent', 'year:2026' (school year starting May 2026) or 'month:2026-12'.
export const LOW_ATTENDANCE_PERIOD =
  /^(recent|year:\d{4}|month:\d{4}-(0[1-9]|1[0-2]))$/

/** First and last date (YYYY-MM-DD, inclusive) of a period. */
export function periodRange(
  period: string,
  today: string,
): { from: string; to: string } {
  const [kind, value] = period.split(':')
  if (kind === 'year') {
    return { from: fyStartDate(Number(value)), to: fyEndDate(Number(value)) }
  }
  if (kind === 'month') {
    // Dates compare as text, so -31 covers shorter months too.
    return { from: `${value}-01`, to: `${value}-31` }
  }
  const from = new Date(`${today}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - LOW_ATTENDANCE_DAYS)
  return { from: from.toISOString().slice(0, 10), to: today }
}

/** Months (YYYY-MM) grouped by school year, most recent first. */
export function monthsBySchoolYear(
  months: string[],
): { startYear: number; months: string[] }[] {
  const groups = new Map<number, string[]>()
  for (const month of [...months].sort((a, b) => b.localeCompare(a))) {
    const startYear = fyStartYearOf(`${month}-01`)
    groups.set(startYear, [...(groups.get(startYear) ?? []), month])
  }
  return [...groups].map(([startYear, list]) => ({ startYear, months: list }))
}
