// Turns the school's old enquiry Google Sheet (exported as CSV) into enquiry
// rows. Used by scripts/import-enquiries.ts.
//
// The sheet's columns are free text, so statuses are matched loosely and the
// original wording is always kept in the notes.

import { classFromText, isOpenEnquiry } from './enquiries'
import type { EnquiryStatus } from './enquiries'

export type ImportedEnquiry = {
  childName: string
  childDob: string | null
  classSought: string | null
  joiningYear: string | null
  parentName: string
  parentPhone: string
  parentEmail: string | null
  enquiryDate: string
  source: string | null
  status: EnquiryStatus
  closeReason: string | null
  followUpDate: string | null
  notes: string
}

/** Parse CSV text, including quoted cells with commas, quotes and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (src[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

/**
 * First "DD.MM.YY" or "DD.MM" date in the text, as YYYY-MM-DD. Without a year,
 * it's the first such date on or after `notBefore`.
 */
export function parseSheetDate(
  text: string,
  notBefore?: string,
): string | null {
  const m = /(?<![\d.])(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?(?!\d)/.exec(
    text,
  )
  if (!m) return null
  const build = (year: number) => {
    const date = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[1])))
    const valid =
      date.getUTCMonth() === Number(m[2]) - 1 &&
      date.getUTCDate() === Number(m[1])
    return valid ? date.toISOString().slice(0, 10) : null
  }
  if (m[3]) return build(Number(m[3]) + (m[3].length === 2 ? 2000 : 0))
  if (!notBefore) return null
  const year = Number(notBefore.slice(0, 4))
  const sameYear = build(year)
  return sameYear && sameYear < notBefore ? build(year + 1) : sameYear
}

function mapSource(reference: string): string | null {
  const r = reference.toLowerCase()
  if (!r || /admitted|joined/.test(r)) return null
  if (/goog/.test(r)) return 'Google'
  if (/website/.test(r)) return 'Website form'
  if (/walk/.test(r)) return 'Walk-in'
  if (/parent/.test(r)) return 'Parent reference'
  if (/neighbou?r|friend/.test(r)) return 'Word of mouth'
  if (/banner|hoarding/.test(r)) return 'Hoarding / banner'
  return 'Other'
}

function mapOutcome(
  status: string,
  reason: string,
  reference: string,
): { status: EnquiryStatus; closeReason: string | null } {
  const closed = (closeReason: string) => ({
    status: 'closed' as const,
    closeReason,
  })
  const all = [status, reason, reference].join(' | ').toLowerCase()
  if (/wrong (details|number)/.test(all)) return closed('Wrong contact details')
  if (/wrong city/.test(all)) return closed('Too far / different city')
  if (/(admitted|joined) elsewhere|admitted to native/.test(all)) {
    return closed(
      /fees?\b.*high/.test(all) ? 'Fees too high' : 'Joined another school',
    )
  }
  if (/^admitted (to|on)\b/i.test(status)) {
    return { status: 'admitted', closeReason: null }
  }
  return { status: 'new', closeReason: null }
}

const COLUMNS = [
  'DOE',
  'DOB',
  'Parent Name',
  'Child Name',
  'Class',
  'Ph Number',
  'Email',
  'Status',
  'Follow up',
  'Reason',
  'Reference',
  'Notes',
] as const

export function parseEnquirySheet(csv: string): {
  rows: ImportedEnquiry[]
  /** Rows that can't be imported, and why. */
  problems: string[]
} {
  const [header = [], ...body] = parseCsv(csv)
  const names = header.map((h) => h.trim().toLowerCase())
  const index = Object.fromEntries(
    COLUMNS.map((c) => [c, names.indexOf(c.toLowerCase())]),
  ) as Record<(typeof COLUMNS)[number], number>
  const missing = COLUMNS.filter((c) => index[c] === -1)
  if (missing.length) {
    throw new Error(`Missing columns in the CSV: ${missing.join(', ')}`)
  }

  const rows: ImportedEnquiry[] = []
  const problems: string[] = []
  let lastDate: string | null = null

  body.forEach((cells, i) => {
    if (cells.every((c) => !c.trim())) return
    const get = (c: (typeof COLUMNS)[number]) => (cells[index[c]] ?? '').trim()
    const line = `Sheet row ${i + 2}`

    const phone = get('Ph Number')
    const parent = get('Parent Name')
    const child = get('Child Name')
    if (!phone || !(parent || child)) {
      problems.push(`${line}: no phone number or no name`)
      return
    }
    const ownDate = parseSheetDate(get('DOE'))
    // The sheet is in rough date order, so a missing date borrows the one above.
    const enquiryDate = ownDate ?? lastDate
    if (!enquiryDate) {
      problems.push(`${line}: no enquiry date`)
      return
    }
    lastDate = enquiryDate

    const { status, closeReason } = mapOutcome(
      get('Status'),
      get('Reason'),
      get('Reference'),
    )
    const email = get('Email')
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    const dob = parseSheetDate(get('DOB'))
    const year = /\b(\d{2})-(\d{2})\b/.exec(`${get('Status')} ${get('Notes')}`)
    const isYear = year && (Number(year[1]) + 1) % 100 === Number(year[2])

    const extra = cells
      .slice(COLUMNS.length)
      .map((c) => c.trim())
      .filter(Boolean)
    const notes = [
      'Imported from the enquiry Google Sheet.',
      !ownDate && 'Enquiry date missing in the sheet; estimated.',
      !parent && 'Parent name missing in the sheet.',
      ...(['Status', 'Follow up', 'Reason', 'Reference'] as const).map(
        (c) => !/^([?-]|done)?$/i.test(get(c)) && `${c}: ${get(c)}`,
      ),
      email && !emailOk && `Email: ${email}`,
      get('DOB') && !dob && `DOB: ${get('DOB')}`,
      get('Class') && !classFromText(get('Class')) && `Class: ${get('Class')}`,
      get('Notes'),
      ...extra,
    ].filter(Boolean)

    rows.push({
      childName: child,
      childDob: dob,
      classSought: classFromText(get('Class')) || null,
      joiningYear: isYear ? `20${year[1]}-${year[2]}` : null,
      parentName: parent || `Parent of ${child}`,
      parentPhone: phone,
      parentEmail: emailOk ? email : null,
      enquiryDate,
      source: mapSource(get('Reference')),
      status,
      closeReason,
      followUpDate: isOpenEnquiry(status)
        ? parseSheetDate(get('Follow up'), enquiryDate)
        : null,
      notes: notes.join('\n'),
    })
  })
  return { rows, problems }
}
