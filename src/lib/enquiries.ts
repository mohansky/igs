// Shared enquiry vocabulary and pure helpers, used by the server functions
// and the Enquiries page.

export const ENQUIRY_STATUSES = [
  'new',
  'visit-scheduled',
  'visited',
  'applied',
  'admitted',
  'closed',
] as const

export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]

export const ENQUIRY_CLASSES = ['Playgroup', 'Nursery', 'LKG', 'UKG']

export const ENQUIRY_SOURCES = [
  'Google',
  'Website form',
  'Walk-in',
  'Parent reference',
  'Word of mouth',
  'Social media',
  'Hoarding / banner',
  'School event',
  'Other',
]

export const CLOSE_REASONS = [
  'Joined another school',
  'Fees too high',
  'Too far / different city',
  'No response',
  'Wrong contact details',
  'Other',
]

/**
 * The class named in free text such as "3 years / L.K.G", or '' when none or
 * more than one is.
 */
export function classFromText(text: string): string {
  const t = text.toLowerCase().replace(/[^a-z]/g, '')
  const found = ENQUIRY_CLASSES.filter((c) => t.includes(c.toLowerCase()))
  return found.length === 1 ? found[0] : ''
}

export const enquiryTitle = (e: { childName: string; parentName: string }) =>
  e.childName || `${e.parentName}'s child`

/** Admitted and closed enquiries need no more chasing. */
export function isOpenEnquiry(status: string): boolean {
  return status !== 'admitted' && status !== 'closed'
}

/** An open enquiry whose follow-up date is today or already past. */
export function isFollowUpDue(
  enquiry: { status: string; followUpDate: string | null },
  today: string,
): boolean {
  return (
    isOpenEnquiry(enquiry.status) &&
    !!enquiry.followUpDate &&
    enquiry.followUpDate <= today
  )
}

/**
 * Last 10 digits of a phone number, so "+91 98765 43210" and "9876543210"
 * compare equal. Empty when there are fewer than 10 digits.
 */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 10 ? digits.slice(-10) : ''
}

export function matchesEnquirySearch(
  enquiry: {
    childName: string
    parentName: string
    parentPhone: string
    parentEmail: string | null
  },
  query: string,
): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const text = [enquiry.childName, enquiry.parentName, enquiry.parentEmail]
    .join(' ')
    .toLowerCase()
  if (text.includes(q)) return true
  // Only treat the query as a phone number when it looks like one.
  if (!/^[\d\s+()-]+$/.test(q)) return false
  const digits = phoneKey(q) || q.replace(/\D/g, '')
  return (
    digits !== '' && enquiry.parentPhone.replace(/\D/g, '').includes(digits)
  )
}
