import { describe, expect, it } from 'vitest'
import {
  contentDisposition,
  downloadHref,
  downloadTitle,
  formatFileSize,
  isDownloadName,
} from './downloads'

describe('downloads', () => {
  it('makes a title from the file name', () => {
    expect(downloadTitle('IGS-Handbook.pdf')).toBe('IGS Handbook')
    expect(downloadTitle('IGS-2026-27-Instructions.pdf')).toBe(
      'IGS 2026-27 Instructions',
    )
    expect(downloadTitle('Leave-Request-form.pdf')).toBe('Leave Request Form')
    expect(downloadTitle('fee_policy v1.2.docx')).toBe('Fee Policy V1.2')
  })

  it('accepts plain file names only', () => {
    expect(isDownloadName('IGS-Handbook.pdf')).toBe(true)
    for (const bad of ['', '../staff/a.pdf', 'sub/a.pdf', 'a\\b.pdf', '..'])
      expect(isDownloadName(bad)).toBe(false)
  })

  it('opens PDFs in the browser but always saves other types', () => {
    expect(contentDisposition('a.pdf', false)).toMatch(/^inline;/)
    expect(contentDisposition('a.pdf', true)).toMatch(/^attachment;/)
    expect(contentDisposition('a.html', false)).toMatch(/^attachment;/)
  })

  it('keeps quotes and non-English letters out of the plain file name', () => {
    expect(contentDisposition('Gebühr "A".pdf', true)).toBe(
      `attachment; filename="Geb_hr _A_.pdf"; filename*=UTF-8''Geb%C3%BChr%20%22A%22.pdf`,
    )
  })

  it('builds links and sizes', () => {
    expect(downloadHref('a b.pdf', { save: true })).toBe(
      '/api/downloads/a%20b.pdf?save=1',
    )
    expect(formatFileSize(77955)).toBe('76 KB')
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB')
  })
})
