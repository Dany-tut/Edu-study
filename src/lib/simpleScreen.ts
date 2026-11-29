import type { ReconScreen, ReconBox } from '../data/accounting/accFigures'
import type { HotspotArea, HotspotSpec } from './screenHotspot'
import { reconScreenBoxes } from '../data/accounting/accFigures'

export interface ScreenItem { id: string; label: string }
export interface ScreenField extends ScreenItem { value: string }
export interface ScreenRow { id: string; cells: string[] }
export interface SimpleScreenDocument {
  version: 1
  title: string
  buttons: ScreenItem[]
  fields: ScreenField[]
  text: string
  table?: { columns: ScreenItem[]; rows: ScreenRow[] }
}
export const screenItemId = () => crypto.randomUUID()
export function emptySimpleScreen(): SimpleScreenDocument {
  return { version: 1, title: 'Новый экран', buttons: [], fields: [], text: '' }
}
/** The saved image also contains a standard reconstruction for older clients. */
export function simpleScreenRecon(doc: SimpleScreenDocument): ReconScreen {
  return {
    app: 'Учебный экран', window: doc.title,
    buttons: doc.buttons.map(b => b.label || 'Кнопка'),
    fields: doc.fields.map(f => [f.label || 'Поле', f.value]),
    ...(doc.text ? { message: doc.text } : {}),
    ...(doc.table ? { grid: { headers: doc.table.columns.map(c => c.label || 'Столбец'), rows: doc.table.rows.map(r => doc.table!.columns.map((_, i) => r.cells[i] ?? '')) } } : {}),
  }
}
export function simpleElementId(doc: SimpleScreenDocument, box: ReconBox): string {
  const p = box.id.split('-')
  if (p[0] === 'btn') return doc.buttons[Number(p[1])]?.id ?? box.id
  if (p[0] === 'field') return doc.fields[Number(p[1])]?.id ?? box.id
  if (p[0] === 'cell') return `${doc.table?.rows[Number(p[1])]?.id}:${doc.table?.columns[Number(p[2])]?.id}`
  return box.id
}
/** Recalculate every area from its stable element ID, including table cells. */
export function simpleScreenSpec(doc: SimpleScreenDocument, previous?: HotspotSpec): HotspotSpec {
  const recon = simpleScreenRecon(doc)
  const frame = reconScreenBoxes(recon, { bare: true })
  const boxes = new Map(frame.boxes.map(b => [simpleElementId(doc, b), b]))
  const keep = (areas: HotspotArea[] = []) => areas.flatMap(a => {
    const b = boxes.get(a.id)
    return b ? [{ ...a, label: b.label, x: b.x / frame.w, y: b.y / frame.h, w: b.w / frame.w, h: b.h / frame.h }] : []
  })
  const same = previous?.image.kind === 'recon' && !!previous.image.simple
  const oldDefaultAlt = previous?.image.kind === 'recon' && previous.image.simple ? `Учебный экран «${previous.image.simple.title}»` : ''
  const alt = !previous?.image.alt || previous.image.alt === oldDefaultAlt ? `Учебный экран «${doc.title}»` : previous.image.alt
  return {
    ...previous,
    image: { kind: 'recon', recon, simple: structuredClone(doc), alt, badge: true },
    natural: { w: frame.w, h: frame.h },
    targets: same ? keep(previous.targets) : [], traps: same ? keep(previous.traps) : [],
  }
}
/** Defensive parsing of private templates: never render arbitrary API JSON. */
export function isSimpleScreen(v: unknown): v is SimpleScreenDocument {
  if (!v || typeof v !== 'object') return false
  const d = v as SimpleScreenDocument
  const item = (x: unknown): x is ScreenItem => !!x && typeof x === 'object' && typeof (x as ScreenItem).id === 'string' && typeof (x as ScreenItem).label === 'string' && (x as ScreenItem).label.length <= 120
  if (d.version !== 1 || typeof d.title !== 'string' || d.title.length > 120 || typeof d.text !== 'string' || d.text.length > 2000) return false
  if (!Array.isArray(d.buttons) || d.buttons.length > 12 || !d.buttons.every(item)) return false
  if (!Array.isArray(d.fields) || d.fields.length > 12 || !d.fields.every(f => item(f) && typeof f.value === 'string' && f.value.length <= 200)) return false
  if (d.table && (!Array.isArray(d.table.columns) || d.table.columns.length < 1 || d.table.columns.length > 6 || !d.table.columns.every(item) || !Array.isArray(d.table.rows) || d.table.rows.length > 20 || !d.table.rows.every(r => r && typeof r.id === 'string' && Array.isArray(r.cells) && r.cells.length === d.table!.columns.length && r.cells.every(c => typeof c === 'string' && c.length <= 200)))) return false
  const ids = [...d.buttons, ...d.fields, ...(d.table?.columns ?? []), ...(d.table?.rows ?? [])].map(i => i.id)
  return ids.every(id => /^[a-zA-Z0-9-]{1,80}$/.test(id)) && new Set(ids).size === ids.length
}
