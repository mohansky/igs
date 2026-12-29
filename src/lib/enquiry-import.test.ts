import { describe, expect, it } from 'vitest'
import { parseCsv, parseEnquirySheet, parseSheetDate } from './enquiry-import'

const HEADER =
  'DOE,DOB,Parent Name,Child Name,Class,Ph Number,Email,Status,Follow up,Reason,Reference,Notes,'
const parse = (...lines: string[]) =>
  parseEnquirySheet([HEADER, ...lines].join('\n'))

describe('parseCsv', () => {
  it('handles quoted commas, quotes and newlines', () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\ne,f')).toEqual([
      ['a', 'b, "c"\nd'],
      ['e', 'f'],
    ])
  })
})

describe('parseSheetDate', () => {
  it('reads two-digit years and rejects impossible dates', () => {
    expect(parseSheetDate('4.11.26')).toBe('2026-11-04')
    expect(parseSheetDate('31.02.26')).toBeNull()
    expect(parseSheetDate('-')).toBeNull()
  })

  it('infers a missing year from the enquiry date', () => {
    expect(parseSheetDate('Follow up on 12.11', '2026-09-29')).toBe(
      '2026-11-12',
    )
    expect(parseSheetDate('Follow up on 04.01', '2026-12-24')).toBe(
      '2027-01-04',
    )
  })
})

describe('parseEnquirySheet', () => {
  it('maps an open enquiry', () => {
    const { rows } = parse(
      '12.10.26,22.11.23,Asha,Mira,L.K.G ,9000000001,a@example.com,Looking for LKG 27-28,Follow up on 04.01.27,,Googe search,Some note,came to school',
    )
    expect(rows[0]).toMatchObject({
      childDob: '2023-11-22',
      classSought: 'LKG',
      joiningYear: '2027-28',
      parentEmail: 'a@example.com',
      enquiryDate: '2026-10-12',
      source: 'Google',
      status: 'new',
      followUpDate: '2027-01-04',
    })
    expect(rows[0].notes).toContain('Some note\ncame to school')
  })

  it('maps outcomes', () => {
    const outcome = (status: string, reason = '', reference = '') => {
      const [row] = parse(
        `12.10.26,,Asha,Mira,Nursery,9000000001,,${status},Follow up on 12.11,${reason},${reference},,`,
      ).rows
      return [row.status, row.closeReason, row.followUpDate]
    }
    expect(outcome('Admitted to Nursery')).toEqual(['admitted', null, null])
    expect(outcome('Admitted elsewhere ', 'Fees is too high')).toEqual([
      'closed',
      'Fees too high',
      null,
    ])
    expect(outcome('Mailed', 'Joined elsewhere ')[1]).toBe(
      'Joined another school',
    )
    expect(outcome('', '?', 'admitted elsewhere')[0]).toBe('closed')
    expect(outcome('', 'Wrong details')[1]).toBe('Wrong contact details')
    expect(outcome('Will confirm')).toEqual(['new', null, '2026-11-12'])
  })

  it('fills gaps and reports rows it cannot use', () => {
    const { rows, problems } = parse(
      '12.10.26,,,Mira,,9000000001,,,,,,,',
      '-,,Ravi,,,9000000002,,,,,,,',
      '13.10.26,,Nophone,,,,,,,,,,',
      ',,,,,,,,,,,,',
    )
    expect(rows.map((r) => [r.parentName, r.enquiryDate])).toEqual([
      ['Parent of Mira', '2026-10-12'],
      ['Ravi', '2026-10-12'],
    ])
    expect(rows[1].notes).toContain('estimated')
    expect(problems).toHaveLength(1)
  })

  it('rejects a file with different columns', () => {
    expect(() => parseEnquirySheet('a,b\n1,2')).toThrow('Missing columns')
  })
})
