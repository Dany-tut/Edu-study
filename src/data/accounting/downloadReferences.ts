import { ACC_FILE_SIZES } from './accFiles'
import archiveDownloads from './archiveDownloads.json'

export type AccountingDownload = { name: string; downloadName: string; url: string; archive: boolean }
const archives: Record<string, string> = archiveDownloads
export function accountingDownload(name: string): AccountingDownload | undefined {
  const downloadName = Object.prototype.hasOwnProperty.call(ACC_FILE_SIZES, name) ? name : archives[name]
  if (!downloadName || !Object.prototype.hasOwnProperty.call(ACC_FILE_SIZES, downloadName)) return
  return { name, downloadName, url: `/courses/accounting/${encodeURIComponent(downloadName)}`, archive: downloadName !== name }
}
const names = [...new Set([...Object.keys(ACC_FILE_SIZES), ...Object.keys(archives)])].sort((a, b) => b.length - a.length)
const pattern = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
export type AccountingReference = { text: string; file?: AccountingDownload }

/** Match only verified assets, preserving offsets around typographic word joiners. */
export function accountingReferences(text: string): AccountingReference[] {
  const positions: number[] = []
  let plain = ''
  for (let i = 0; i < text.length; i++) {
    if (/[\u2060\u200b\u00ad]/.test(text[i])) continue
    positions.push(i); plain += text[i]
  }
  const parts: AccountingReference[] = []
  let at = 0
  for (const match of plain.matchAll(new RegExp(pattern, 'gu'))) {
    const start = match.index!, end = start + match[0].length
    // No suffix matches, renamed examples, or filenames embedded in URLs.
    if (/[\p{L}\p{N}_.\/-]/u.test(plain[start - 1] ?? '') || /[\p{L}\p{N}_-]/u.test(plain[end] ?? '') || /^\.[\p{L}\p{N}]/u.test(plain.slice(end))) continue
    const file = accountingDownload(match[0])
    if (!file) continue
    const from = positions[start], to = positions[end - 1] + 1
    if (from > at) parts.push({ text: text.slice(at, from) })
    parts.push({ text: match[0], file }); at = to
  }
  if (at < text.length) parts.push({ text: text.slice(at) })
  return parts
}
