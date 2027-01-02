// The staff Downloads page lists the files directly inside this R2 folder.
export const DOWNLOADS_PREFIX = 'downloads/'

// Only these open in the browser; anything else is always saved as a file, so
// an uploaded HTML page can never run on the site's own address.
const VIEWABLE = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp'])

export function fileExtension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function isViewable(name: string) {
  return VIEWABLE.has(fileExtension(name))
}

// "Leave-Request-form.pdf" -> "Leave Request Form". A hyphen between digits
// stays, so "IGS-2026-27-Instructions.pdf" -> "IGS 2026-27 Instructions".
export function downloadTitle(name: string) {
  const ext = fileExtension(name)
  const base = ext ? name.slice(0, -(ext.length + 1)) : name
  return base
    .replace(/(\D)-+|-+(?=\D)/g, '$1 ')
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ')
}

// A plain file name: no folders, so a request can't leave downloads/.
export function isDownloadName(name: string) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    !/[/\\]/.test(name) &&
    !name.startsWith('.')
  )
}

export function downloadHref(name: string, { save = false } = {}) {
  return `/api/downloads/${encodeURIComponent(name)}${save ? '?save=1' : ''}`
}

export function contentDisposition(name: string, save: boolean) {
  const type = save || !isViewable(name) ? 'attachment' : 'inline'
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_')
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
