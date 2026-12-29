import { createServerFn } from '@tanstack/react-start'
import { db } from '#/db'
import { enquiries } from '#/db/schema'
import { desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { ENQUIRY_STATUSES } from '#/lib/enquiries'
import { schoolToday } from '#/lib/fee-math'
import { requireRole } from './auth-utils'

const enquiryStatus = z.enum(ENQUIRY_STATUSES)

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')

// `source` is free-form in practice (real rows contain e.g. "Google"), so it's
// bounded rather than enumerated.
const enquiryFields = {
  // Often not known on a first call; stored as '' (the column is NOT NULL).
  childName: z.string().trim().max(200),
  childDob: dateString.nullish(),
  classSought: z.string().max(50).nullish(),
  joiningYear: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Expected YYYY-YY')
    .nullish(),
  parentName: z.string().trim().min(1).max(200),
  parentOccupation: z.string().max(200).nullish(),
  parentPhone: z.string().trim().min(1).max(30),
  parentEmail: z.email().max(320).nullish(),
  address: z.string().max(1000).nullish(),
  enquiryDate: dateString,
  source: z.string().max(100).nullish(),
  visitDate: dateString.nullish(),
  visitTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Expected HH:mm')
    .nullish(),
  followUpDate: dateString.nullish(),
  notes: z.string().max(10000).nullish(),
}

export type Enquiry = typeof enquiries.$inferSelect

// ── List all enquiries (admin/staff) ─────────────────────────

export const listEnquiries = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireRole(['admin', 'staff'])
    return db.select().from(enquiries).orderBy(desc(enquiries.createdAt))
  },
)

// ── Create enquiry ────────────────────────────────────────────

export const createEnquiry = createServerFn({ method: 'POST' })
  .inputValidator(z.object(enquiryFields))
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])
    const [row] = await db.insert(enquiries).values(data).returning()
    return row
  })

// ── Update enquiry ────────────────────────────────────────────

export const updateEnquiry = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      id: z.number().int().positive(),
      updates: z
        .object({
          ...enquiryFields,
          status: enquiryStatus,
          closeReason: z.string().max(200).nullish(),
          assignedToUserId: z.string().nullish(),
        })
        .partial(),
    }),
  )
  .handler(async ({ data }) => {
    await requireRole(['admin', 'staff'])
    const [row] = await db
      .update(enquiries)
      .set({ ...data.updates, updatedAt: new Date() })
      .where(eq(enquiries.id, data.id))
      .returning()
    return row
  })

// ── Log a call / message ──────────────────────────────────────

// Adds a dated line to the top of the notes. Done in SQL so two people logging
// at the same time can't overwrite each other.
export const logEnquiryUpdate = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      id: z.number().int().positive(),
      text: z.string().trim().min(1).max(500),
      followUpDate: dateString.nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const session = await requireRole(['admin', 'staff'])
    const line = `${schoolToday()} (${session.user.name}): ${data.text}`
    const [row] = await db
      .update(enquiries)
      .set({
        notes: sql`${line} || coalesce(char(10) || ${enquiries.notes}, '')`,
        followUpDate: data.followUpDate,
        updatedAt: new Date(),
      })
      .where(eq(enquiries.id, data.id))
      .returning()
    return row
  })

// ── Delete enquiry ────────────────────────────────────────────

export const deleteEnquiry = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data }) => {
    await requireRole(['admin'])
    await db.delete(enquiries).where(eq(enquiries.id, data.id))
    return { success: true }
  })
