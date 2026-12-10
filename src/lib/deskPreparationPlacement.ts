import type { LayoutItem } from './useDeskLayouts'

export type PreparationSide = 'below' | 'right' | 'left'

function overlaps(a: LayoutItem, b: LayoutItem) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** Reserve the calendar and its new neighbour before fitting displaced widgets. */
export function placeDeskPreparation(
  items: LayoutItem[],
  calendar: LayoutItem,
  preparation: LayoutItem,
  side: PreparationSide,
  columns: number,
): LayoutItem[] | null {
  if (side !== 'below' && calendar.w + preparation.w > columns) return null
  const cal = { ...calendar }
  const prep = { ...preparation }
  if (side === 'below') {
    prep.x = Math.min(cal.x, columns - prep.w)
    prep.y = cal.y + cal.h
  } else {
    const start = Math.min(Math.max(0, cal.x - (side === 'left' ? prep.w : 0)), columns - cal.w - prep.w)
    cal.x = start + (side === 'left' ? prep.w : 0)
    prep.x = side === 'left' ? start : start + cal.w
    prep.y = cal.y
  }

  const reserved = [cal, prep]
  // Preserve every unaffected card in place. A displaced card looks along its own row before moving down.
  const peers = items.filter(item => item.i !== calendar.i)
  const unaffected = peers.filter(item => !reserved.some(rect => overlaps(item, rect)))
  const placed = [...reserved, ...unaffected]
  const displaced = peers.filter(item => !unaffected.includes(item)).sort((a, b) => a.y - b.y || a.x - b.x)
  for (const item of displaced) {
    const columnsByDistance = Array.from({ length: columns - item.w + 1 }, (_, x) => x)
      .sort((a, b) => Math.abs(a - item.x) - Math.abs(b - item.x))
    const next = { ...item }
    for (;;) {
      const column = columnsByDistance.find(x => !placed.some(rect => overlaps({ ...next, x }, rect)))
      if (column !== undefined) {
        next.x = column
        break
      }
      next.y = Math.min(...placed.filter(rect => next.y < rect.y + rect.h && next.y + next.h > rect.y)
        .map(rect => rect.y + rect.h))
    }
    placed.push(next)
  }
  const byId = new Map(placed.map(item => [item.i, item]))
  return [...items.map(item => byId.get(item.i) ?? item), prep]
}
