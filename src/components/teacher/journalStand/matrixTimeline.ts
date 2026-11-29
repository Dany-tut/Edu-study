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
