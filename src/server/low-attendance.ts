import { and, eq, gte, lte, sql } from 'drizzle-orm'
import { db } from '#/db'
import {
  attendance,
  classes,
  effectiveClassId,
  studentProfiles,
} from '#/db/schema'
import { schoolToday } from '#/lib/fee-math'
import {
  LOW_ATTENDANCE_PERCENT,
  RECENT_PERIOD,
  periodRange,
} from '#/lib/low-attendance'

// Students present on fewer than 75% of their marked days in a period (the
// last 30 days unless given), lowest first. Late counts as not present, as in the other attendance
// rates. Shared by the dashboard alert's count and the Low attendance tab, so
// the two always agree.
//
// No role check here: call it only from server functions that do one.
export async function findLowAttendance(period: string = RECENT_PERIOD) {
  const { from, to } = periodRange(period, schoolToday())

  const countOf = (status: string) =>
    sql<number>`SUM(CASE WHEN ${attendance.status} = ${status} THEN 1 ELSE 0 END)`.mapWith(
      Number,
    )
  const present = countOf('present')
  const marked = sql<number>`COUNT(*)`.mapWith(Number)

  return db
    .select({
      id: studentProfiles.id,
      studentName: studentProfiles.studentName,
      admissionNumber: studentProfiles.admissionNumber,
      className: classes.name,
      classSection: classes.section,
      present,
      late: countOf('late'),
      absent: countOf('absent'),
      marked,
    })
    .from(attendance)
    .innerJoin(
      studentProfiles,
      eq(attendance.studentUserId, studentProfiles.id),
    )
    .leftJoin(classes, sql`${classes.id} = ${effectiveClassId}`)
    .where(and(gte(attendance.date, from), lte(attendance.date, to)))
    .groupBy(studentProfiles.id)
    .having(sql`${present} * 100 < ${marked} * ${LOW_ATTENDANCE_PERCENT}`)
    .orderBy(sql`CAST(${present} AS REAL) / ${marked}`)
}
