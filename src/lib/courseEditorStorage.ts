/** Read the identity of this project's stored session for local draft routing.
 * The SDK and RLS independently verify every database write. */
export function courseEditorOwner(): string | null {
  try {
    const host = new URL(import.meta.env.VITE_SUPABASE_URL).hostname
    const storageKey = `sb-${host.split('.')[0]}-auth-token`
    const id = JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.user?.id
    return typeof id === 'string' && id ? id : null
  } catch { return null }
}

const editorKey = (owner: string) => `ce-session:${encodeURIComponent(owner)}`

export function courseEditorDraftNamespace(owner: string, course: string): string {
  return `coursed.owner:${encodeURIComponent(owner)}:${encodeURIComponent(course)}.`
}

export function readCourseEditorSession(owner: string | null): string | null {
  if (!owner) return null
  try { return sessionStorage.getItem(editorKey(owner)) } catch { return null }
}

export function writeCourseEditorSession(owner: string | null, json: string) {
  if (!owner) return
  try { sessionStorage.setItem(editorKey(owner), json) } catch { /* unavailable */ }
}

export function clearCourseEditorSession(owner: string | null) {
  if (!owner) return
  try { sessionStorage.removeItem(editorKey(owner)) } catch { /* unavailable */ }
}
