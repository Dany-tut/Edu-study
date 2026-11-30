/** The matrix already supplies dates in chronological display order. Undated
 * columns stay outside the timeline; the returned edge is a column boundary. */
export function todayBoundary(dates: readonly (string | null | undefined)[], today: string): number | null {
  const validDay = (day: string | null | undefined): day is string => {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
    const value = new Date(`${day}T00:00:00.000Z`)
    return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === day
  }
  if (!validDay(today)) return null
  let lastDated = -1
  for (let index = 0; index < dates.length; index++) {
    const day = dates[index]
    if (!validDay(day)) continue
    if (day >= today) return index
    lastDated = index
  }
  return lastDated < 0 ? null : lastDated + 1
}

/** One primary nearest-work column. Equal deadlines keep display order, so
 * the hint and the jump action cannot refer to different columns. */
export function nearestWorkColumn(deadlines: readonly (string | null | undefined)[]): number {
  let index = -1
  for (let i = 0; i < deadlines.length; i++) {
    const day = deadlines[i]
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const value = new Date(`${day}T00:00:00.000Z`)
    if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== day) continue
    if (index < 0 || day < deadlines[index]!) index = i
  }
  return index
}
