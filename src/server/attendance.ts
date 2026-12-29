import { createServerFn } from '@tanstack/react-start'
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'
import { db } from '#/db'
import {
  attendance,
  effectiveClassId,
  studentProfiles,
  studentParents,
  user,
} from '#/db/schema'
import { schoolToday } from '#/lib/fee-math'
import { getSession } from './auth'
import { requireRole } from './auth-utils'
import { LOW_ATTENDANCE_PERIOD } from '#/lib/low-attendance'
import { findLowAttendance } from './low-attendance'

// Who last saved a record. Every save re-stamps all rows in it, so this is
// "last saved by", not "first marked by".
const markedBy = alias(user, 'marked_by')

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')

// Previously unconstrained free text. Matches what AttendanceMarker sends and
// what already exists in the table (present / absent, plus late from the UI).
const attendanceStatus = z.enum(['present', 'absent', 'late'])

export type AttendanceStatus = z.infer<typeof attendanceStatus>

export const markAttendance = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      date: dateString,
      records: z
        .array(
          z.object({
            studentUserId: z.string().min(1),
            status: attendanceStatus,
            notes: z.string().max(1000).optional(),
          }),
        )
        .min(1)
        .max(500),
    }),
  )
  .handler(async ({ data }) => {
    const session = await requireRole(['admin', 'staff'])
    const markedByUserId = session.user.id

    // A day that hasn't happened can't have attendance (school time).
    if (data.date > schoolToday()) {
      throw new Error('Attendance cannot be marked for a future date.')
    }

    // One round-trip instead of one INSERT per student — a full class was
    // previously N sequential queries against Turso.
    const statements = data.records.map((record) =>
      db
        .insert(attendance)
        .values({
          studentUserId: record.studentUserId,
          date: data.date,
          status: record.status,
          notes: record.notes,
          markedByUserId,
        })
        .onConflictDoUpdate({
          target: [attendance.studentUserId, attendance.date],
          set: {
            status: record.status,
            notes: record.notes,
            markedByUserId,
            updatedAt: new Date(),
          },
        }),
    )

    await db.batch(statements as [(typeof statements)[number]])

    return { success: true }
  })

// Undo a day: delete one class's saved records for a date, e.g. a day marked
// by mistake (wrong or future date). Covers every student in the class, not
// just active ones, so nothing is left behind.
export const clearAttendance = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      date: dateString,
      classId: z.number().int().positive(),
    }),
  )
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])

    const studentIds = (
      await db
        .select({ id: studentProfiles.id })
        .from(studentProfiles)
        .where(sql`${effectiveClassId} = ${data.classId}`)
    ).map((s) => String(s.id))
    if (studentIds.length === 0) return { deleted: 0 }

    const deleted = await db
      .delete(attendance)
      .where(
        and(
          eq(attendance.date, data.date),
          inArray(attendance.studentUserId, studentIds),
        ),
      )
      .returning({ id: attendance.id })

    return { deleted: deleted.length }
  })

export const getAttendanceByDate = createServerFn({ method: 'GET' })
  .inputValidator(
    z.object({
      date: dateString,
      classId: z.number().int().positive().optional(),
    }),
  )
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])

    const students = data.classId
      ? await db
          .select()
          .from(studentProfiles)
          .where(
            and(
              sql`${effectiveClassId} = ${data.classId}`,
              eq(studentProfiles.isActive, true),
            ),
          )
      : []

    const allRecords = (
      await db
        .select({ record: attendance, markedByName: markedBy.name })
        .from(attendance)
        .leftJoin(markedBy, eq(markedBy.id, attendance.markedByUserId))
        .where(eq(attendance.date, data.date))
    ).map((r) => ({ ...r.record, markedByName: r.markedByName }))

    const studentProfileIds = students.map((s) => String(s.id))
    const records = data.classId
      ? allRecords.filter((r) => studentProfileIds.includes(r.studentUserId))
      : allRecords

    return { students, records }
  })

export const listAttendance = createServerFn({ method: 'GET' })
  .inputValidator(
    z.object({
      classId: z.number().int().positive().optional(),
      startDate: dateString.optional(),
      endDate: dateString.optional(),
    }),
  )
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])

    const conditions = []
    if (data.startDate) {
      conditions.push(gte(attendance.date, data.startDate))
    }
    if (data.endDate) {
      conditions.push(lte(attendance.date, data.endDate))
    }

    const baseQuery = db
      .select({
        id: attendance.id,
        date: attendance.date,
        status: attendance.status,
        notes: attendance.notes,
        studentUserId: attendance.studentUserId,
        studentName: studentProfiles.studentName,
        admissionNumber: studentProfiles.admissionNumber,
        classId: sql<number | null>`${effectiveClassId}`,
        markedByName: markedBy.name,
        markedAt: attendance.updatedAt,
      })
      .from(attendance)
      .leftJoin(
        studentProfiles,
        eq(attendance.studentUserId, studentProfiles.id),
      )
      .leftJoin(markedBy, eq(markedBy.id, attendance.markedByUserId))

    if (data.classId) {
      conditions.push(sql`${effectiveClassId} = ${data.classId}`)
    }

    const result =
      conditions.length > 0
        ? await baseQuery.where(and(...conditions))
        : await baseQuery

    return result
  })

export const listLowAttendance = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ period: z.string().regex(LOW_ATTENDANCE_PERIOD) }))
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])
    return findLowAttendance(data.period)
  })

// Months (YYYY-MM) that have any attendance, for the period dropdown.
export const listAttendanceMonths = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireRole(['admin', 'staff'])
    const rows = await db
      .selectDistinct({
        month: sql<string>`substr(${attendance.date}, 1, 7)`,
      })
      .from(attendance)
      .where(lte(attendance.date, schoolToday()))
    return rows.map((r) => r.month)
  },
)

export const getStudentAttendance = createServerFn({ method: 'GET' })
  .inputValidator(
    (data: {
      studentProfileId?: number
      startDate?: string
      endDate?: string
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await getSession()
    if (!session) throw new Error('Unauthorized')

    const userRole = (session.user as { role?: string }).role ?? 'student'
    const isStaffOrAdmin =
      userRole === 'admin' || userRole === 'staff' || userRole === 'auditor'

    // If a specific student profile ID is given, verify access
    let studentUserId = session.user.id
    if (data.studentProfileId) {
      const profile = (
        await db
          .select()
          .from(studentProfiles)
          .where(eq(studentProfiles.id, data.studentProfileId))
          .limit(1)
      ).at(0)
      if (!profile) throw new Error('Forbidden')

      // Staff/admin can view any student; others must own or be a linked parent
      if (!isStaffOrAdmin && profile.userId !== session.user.id) {
        const parentLink = await db
          .select()
          .from(studentParents)
          .where(
            and(
              eq(studentParents.studentProfileId, data.studentProfileId!),
              eq(studentParents.parentUserId, session.user.id),
            ),
          )
          .limit(1)
        if (parentLink.length === 0) throw new Error('Forbidden')
      }
      studentUserId = String(profile.id)
    }

    const conditions = [eq(attendance.studentUserId, studentUserId)]

    if (data.startDate) {
      conditions.push(gte(attendance.date, data.startDate))
    }
    if (data.endDate) {
      conditions.push(lte(attendance.date, data.endDate))
    }

    const records = await db
      .select()
      .from(attendance)
      .where(and(...conditions))

    return records
  })
