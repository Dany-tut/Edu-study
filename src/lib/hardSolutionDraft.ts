import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { AnswerFile } from './answerFiles'

export type SolutionPayload = {
  answer: string
  photos: string[]
  board: string | null
  voice: string | null
  files: AnswerFile[]
}

type Draft = SolutionPayload & {
  roundId: string | null
  pendingFiles?: { id: string; file: File }[]
  pendingVoice?: Blob
}
type Entry = { value: Draft | null; listeners: Set<() => void>; loading?: Promise<void>; saving?: Promise<boolean> }
const empty: Draft = { answer: '', photos: [], board: null, voice: null, files: [], roundId: null }
const cache = new Map<string, Entry>()
let database: Promise<IDBDatabase> | undefined

export const hardSolutionDraftKey = (scope: string, task: string, previousEvent: string | null) =>
  JSON.stringify([scope, task, previousEvent])

function getEntry(key: string): Entry {
  let entry = cache.get(key)
  if (!entry) {
    entry = { value: null, listeners: new Set() }
    cache.set(key, entry)
  }
  return entry
}

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('iskra-homework-drafts', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('hard-solutions')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Homework draft storage unavailable'))
  }).catch(error => { database = undefined; throw error })
  return database
}

async function load(key: string): Promise<void> {
  const entry = getEntry(key)
  try {
    const db = await openDatabase()
    entry.value = await new Promise<Draft>((resolve, reject) => {
      const request = db.transaction('hard-solutions').objectStore('hard-solutions').get(key)
      request.onsuccess = () => resolve(request.result ?? empty)
      request.onerror = () => reject(request.error)
    })
  } catch { entry.value = empty }
  entry.listeners.forEach(listener => listener())
}

export function useHardSolutionDraft(key: string) {
  const subscribe = useCallback((listener: () => void) => {
    const entry = getEntry(key)
    entry.listeners.add(listener)
    return () => { entry.listeners.delete(listener) }
  }, [key])
  const getSnapshot = useCallback(() => getEntry(key).value, [key])
  const draft = useSyncExternalStore(subscribe, getSnapshot)
  useEffect(() => {
    const entry = getEntry(key)
    entry.loading ??= load(key)
  }, [key])
  return draft
}

export function updateHardSolutionDraft(key: string, update: (draft: Draft) => Draft): Promise<boolean> {
  return persistDraft(key, update)
}

function persistDraft(key: string, update: (draft: Draft) => Draft, expectedRound?: string): Promise<boolean> {
  const entry = getEntry(key)
  const current = entry.value ?? empty
  const next = update(current)
  if (current === next) return entry.saving ?? Promise.resolve(true)
  entry.value = next
  entry.saving = (entry.saving ?? Promise.resolve(true)).then(async () => {
    try {
      const db = await openDatabase()
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('hard-solutions', 'readwrite')
        const store = tx.objectStore('hard-solutions')
        let unchanged = true
        if (next === empty) {
          const read = store.get(key)
          read.onsuccess = () => {
            unchanged = !read.result || read.result.roundId === expectedRound
            if (unchanged) store.delete(key)
          }
        } else store.put(next, key)
        tx.oncomplete = () => resolve(unchanged)
        tx.onabort = () => reject(tx.error)
      })
    } catch { return false }
  })
  entry.listeners.forEach(listener => listener())
  return entry.saving
}

/** A late acknowledgement can clear only the draft submitted with that exact id. */
export function acknowledgeHardSolutionDraft(key: string, roundId: string) {
  return persistDraft(key, current => current.roundId === roundId ? empty : current, roundId)
}
