import { describe, expect, it } from 'vitest'
import {
  classFromText,
  isFollowUpDue,
  matchesEnquirySearch,
  phoneKey,
} from './enquiries'

describe('isFollowUpDue', () => {
  const today = '2026-12-29'

  it('is due today and when overdue, not before', () => {
    const due = (followUpDate: string | null) =>
      isFollowUpDue({ status: 'new', followUpDate }, today)
    expect(due('2026-12-29')).toBe(true)
    expect(due('2026-12-01')).toBe(true)
    expect(due('2026-12-30')).toBe(false)
    expect(due(null)).toBe(false)
  })

  it('ignores admitted and closed enquiries', () => {
    for (const status of ['admitted', 'closed']) {
      expect(isFollowUpDue({ status, followUpDate: today }, today)).toBe(false)
    }
  })
})

describe('phoneKey', () => {
  it('ignores country code and formatting', () => {
    expect(phoneKey('+91 98765 43210')).toBe('9876543210')
    expect(phoneKey('09876543210')).toBe('9876543210')
  })

  it('is empty for a number that is too short', () => {
    expect(phoneKey('987654321')).toBe('')
  })
})

describe('matchesEnquirySearch', () => {
  const enquiry = {
    childName: '',
    parentName: 'Asha Rao',
    parentPhone: '9876543210',
    parentEmail: null,
  }

  it('matches names and phone numbers in any format', () => {
    expect(matchesEnquirySearch(enquiry, 'asha')).toBe(true)
    expect(matchesEnquirySearch(enquiry, '+91 98765 43210')).toBe(true)
    expect(matchesEnquirySearch(enquiry, '98765')).toBe(true)
    expect(matchesEnquirySearch(enquiry, '')).toBe(true)
  })

  it('does not match on stray digits inside words', () => {
    expect(matchesEnquirySearch(enquiry, 'ravi 9')).toBe(false)
    expect(matchesEnquirySearch(enquiry, '-')).toBe(false)
  })
})

describe('classFromText', () => {
  it('finds a single class however it is written', () => {
    expect(classFromText('3 years / L.K.G ')).toBe('LKG')
    expect(classFromText('play group')).toBe('Playgroup')
    expect(classFromText('4 years')).toBe('')
    expect(classFromText('Nursery or LKG')).toBe('')
  })
})
