const MAX_REFS = 30
const lessonRef = /^[a-z0-9_-]{1,120}$/i
let tabId: string | undefined

export function courseRosterTabId() {
  return tabId ??= crypto.randomUUID()
}

export function courseRosterChange(before: readonly string[], after: readonly string[]) {
  const previous = new Set(before)
  const next = new Set(after)
  const removed = [...previous].filter(ref => !next.has(ref))
  const added = [...next].filter(ref => !previous.has(ref))
  const duplicates = after.length - next.size
  if (!removed.length && !added.length && !duplicates) return null
  return {
    before: before.length,
    after: after.length,
    removed_count: removed.length,
    added_count: added.length,
    removed_refs: removed.filter(ref => typeof ref === 'string' && lessonRef.test(ref)).slice(0, MAX_REFS),
    added_refs: added.filter(ref => typeof ref === 'string' && lessonRef.test(ref)).slice(0, MAX_REFS),
    duplicate_count: duplicates,
  }
}
