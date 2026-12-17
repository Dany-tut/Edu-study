// sessionStorage drafts die when iOS evicts the app or tab. This keeps one
// durable copy of an UNSAVED course draft in localStorage, scoped to the signed-in
// account so a shared device never shows one teacher's work to another. It is
// only a fallback: the session draft wins, and the restored copy goes through
// the normal recovery path, which checks it against the server version.

import { stampKey } from './courseConfirmedBaseline'

type VersionedDraft = { serverStamp?: string; editorRecovery?: { editedAt?: number } }
type StoredDraft<T> = { savedAt: number; draft: T }

const snapshotsSeen = new Map<string, string>()

const PREFIX = 'iskra:course-draft:'
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

function signedInUserId(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? ''
      if (!/^sb-.+-auth-token$/.test(key)) continue
      const id = (JSON.parse(localStorage.getItem(key) ?? 'null') as { user?: { id?: string } } | null)?.user?.id
      if (id) return id
    }
  } catch { /* blocked storage or foreign value */ }
  return null
}

const keyFor = (owner: string, courseKey: string) => `${PREFIX}${owner}:${courseKey}`

// A discard invalidates the shared backup only if this tab owns the exact
// snapshot. A different tab may still have independent unsaved work there.
const DISCARD_PREFIX = 'iskra:course-draft-discarded:'
const TAB_OPENED_AT = Date.now()
const discardKeyFor = (owner: string, courseKey: string) => `${DISCARD_PREFIX}${owner}:${courseKey}`

function notNewerThan(raw: string, editedAt: number | undefined): boolean {
  if (typeof editedAt !== 'number' || !Number.isFinite(editedAt)) return false
  try {
    const saved = JSON.parse(raw) as StoredDraft<VersionedDraft> | null
    const at = saved?.draft?.editorRecovery?.editedAt ?? saved?.savedAt
    return typeof at === 'number' && at <= editedAt
  } catch { return true /* A malformed snapshot has no recovery value. */ }
}

function discardedAt(owner: string, courseKey: string): number {
  try { return Number(localStorage.getItem(discardKeyFor(owner, courseKey))) || 0 } catch { return 0 }
}

/** `upToEditedAt` — правка, до которой вкладка отказывается от черновика
 *  («Взять из базы»). Копию, которую вкладка не читала (открылась из черновика
 *  сессии), удаляем, если она не новее этой правки: это та же работа, и иначе
 *  после перезагрузки она поднималась снова с тем же окном сверки. Более новая
 *  копия другой вкладки остаётся. */
export function discardDurableCourseDraft(courseKey: string, owner = signedInUserId(), upToEditedAt?: number) {
  if (!owner) return
  try {
    const key = keyFor(owner, courseKey)
    const current = localStorage.getItem(key)
    if (current !== null && current !== snapshotsSeen.get(key) && !notNewerThan(current, upToEditedAt)) return
    localStorage.setItem(discardKeyFor(owner, courseKey), String(Date.now()))
    localStorage.removeItem(key)
    snapshotsSeen.delete(key)
  } catch { /* blocked storage */ }
}

export function writeDurableCourseDraft(courseKey: string, draft: unknown, owner = signedInUserId()) {
  if (!owner) return
  const incoming = draft as VersionedDraft
  const editTime = incoming?.editorRecovery?.editedAt
  const discarded = discardedAt(owner, courseKey)
  if (discarded && discarded >= (typeof editTime === 'number' && Number.isFinite(editTime) ? editTime : TAB_OPENED_AT)) return
  try {
    const key = keyFor(owner, courseKey)
    const current = localStorage.getItem(key)
    if (current && current !== snapshotsSeen.get(key)) {
      let previous: StoredDraft<VersionedDraft> | null = null
      try { previous = JSON.parse(current) } catch { /* A malformed snapshot has no recovery value. */ }
      if (previous?.draft && Date.now() - previous.savedAt <= MAX_AGE_MS) {
        const oldStamp = stampKey(previous.draft.serverStamp)
        const newStamp = stampKey(incoming.serverStamp)
        if (oldStamp && (!newStamp || newStamp < oldStamp)) return
        const oldEdit = previous.draft.editorRecovery?.editedAt ?? previous.savedAt
        const newEdit = incoming.editorRecovery?.editedAt
        if (newEdit == null || newEdit <= oldEdit) return
      }
    }
    const next = JSON.stringify({ savedAt: Date.now(), draft })
    localStorage.setItem(key, next)
    snapshotsSeen.set(key, next)
  } catch { /* quota */ }
}

export function readDurableCourseDraft<T>(courseKey: string, owner = signedInUserId()): T | null {
  if (!owner) return null
  try {
    const raw = localStorage.getItem(keyFor(owner, courseKey))
    if (!raw) return null
    const saved = JSON.parse(raw) as { savedAt?: number; draft?: T }
    if (!saved.draft || !saved.savedAt || Date.now() - saved.savedAt > MAX_AGE_MS
      || saved.savedAt <= discardedAt(owner, courseKey)) {
      localStorage.removeItem(keyFor(owner, courseKey))
      return null
    }
    snapshotsSeen.set(keyFor(owner, courseKey), raw)
    return saved.draft
  } catch { return null }
}

export function clearDurableCourseDraft(courseKey: string, owner = signedInUserId()) {
  if (!owner) return
  const key = keyFor(owner, courseKey)
  try {
    // A late acknowledgement belongs to the snapshot this editor used. A
    // different tab may already have put newer unsaved work in the shared slot.
    if (localStorage.getItem(key) === snapshotsSeen.get(key)) localStorage.removeItem(key)
    snapshotsSeen.delete(key)
  } catch { /* blocked storage */ }
}
