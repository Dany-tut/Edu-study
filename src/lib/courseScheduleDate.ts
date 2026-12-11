/** Accept both persisted ISO dates and the editor's dotted dates. Never send
 * malformed dates or silently omit a slot: the caller keeps the saved schedule. */
export function courseScheduleDate(raw: string): string {
  const dot = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw)
  const iso = dot ? `${dot[3]}-${dot[2]}-${dot[1]}` : raw
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('Invalid course schedule date')
  const date = new Date(`${iso}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error('Invalid course schedule date')
  }
  return iso
}
