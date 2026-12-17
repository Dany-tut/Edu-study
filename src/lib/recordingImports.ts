// Автоимпорт записей уроков из папки Google/Яндекс Диска.
// Проект: design/recordings-import/README.md. Сервер — служба iskra-media-sync на
// VPS (docs/infra/media-sync/index.mjs): читает папку, копирует ролики в R2 и
// сама ставит ссылку в урок. Отсюда — только чтение статусов и подтверждения.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { isDriveFileLink, r2CachedUrl } from './videoSource'
import { canRebindRecording, recordingCopy, recordingRemux } from './recordingCopy'

const MEDIA_SYNC = 'https://api.iskra-study.ru/media-sync'

export type RecordingStatus = 'proposed' | 'confirmed' | 'copying' | 'applied' | 'conflict' | 'failed' | 'skipped'
export type MatchKind = 'number' | 'title' | 'order' | 'manual'

export interface RecordingSource {
  id: string; module_id: string; provider: 'gdrive' | 'yadisk'; folder_url: string
  auto_sync: boolean; last_scan_at: string | null; last_error: string | null
}
export interface RecordingItem {
  /** 'single' — одиночная ссылка Google Диска из урока (без папки модуля). */
  kind?: 'folder' | 'single'
  id: string; source_id: string | null; lesson_id: string | null; lesson_short_id: string | null
  provider_file_id: string; file_name: string; size_bytes: number | null
  match_kind: MatchKind | null; status: RecordingStatus; error: string | null
  expected_old_url: string | null; media_url: string | null; updated_at: string
}
export interface ScannedFile {
  provider_file_id: string; file_name: string; size_bytes: number | null
  lesson_id: string | null; match_kind: MatchKind | null; duplicate: boolean; playable: boolean
}
export interface ModuleLesson { id: string; short_id: string; title: string; position: number; lesson_number: number | null; youtube_url: string | null; kind: string | null }
export interface ScanResult {
  provider: 'gdrive' | 'yadisk'; folder_ref: string; folder_url: string
  files: ScannedFile[]; known: number; lessons: ModuleLesson[]
}

async function callService<T>(path: string, body: unknown): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token
  if (!token) throw new Error('Войдите заново')
  let res: Response
  try {
    res = await fetch(`${MEDIA_SYNC}${path}`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(90000),
    })
  } catch {
    throw new Error('Сервер записей не отвечает. Попробуйте ещё раз через минуту.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `Ошибка ${res.status}`)
  return data as T
}

export const scanFolder = (moduleId: string, url: string) => callService<ScanResult>('/scan', { module_id: moduleId, url })
export const kickSource = (sourceId: string) => callService<{ added: number }>('/kick', { source_id: sourceId })

/** Что лежит по ссылке на файл Google Диска: название, тип, длина ролика. */
export interface DriveFileMeta { name: string; mime: string; size: number; duration: number | null; video: boolean }
const driveMetaCache = new Map<string, Promise<DriveFileMeta>>()
export function fetchDriveFileMeta(url: string): Promise<DriveFileMeta> {
  const key = url.trim()
  let p = driveMetaCache.get(key)
  if (!p) {
    p = callService<DriveFileMeta>('/file-meta', { url: key })
    p.catch(() => driveMetaCache.delete(key))
    driveMetaCache.set(key, p)
  }
  return p
}

/** Метаданные файла Диска для показа под ссылкой; null — не файл Диска или ещё грузим. */
export function useDriveFileMeta(url: string | undefined, enabled: boolean): { meta: DriveFileMeta | null; error: string } {
  const [state, setState] = useState<{ key: string; meta: DriveFileMeta | null; error: string }>({ key: '', meta: null, error: '' })
  const key = enabled ? (url ?? '').trim() : ''
  useEffect(() => {
    if (!key) return
    let alive = true
    const timer = setTimeout(() => {
      fetchDriveFileMeta(key).then(
        meta => { if (alive) setState({ key, meta, error: '' }) },
        e => { if (alive) setState({ key, meta: null, error: (e as Error).message }) },
      )
    }, 350)
    return () => { alive = false; clearTimeout(timer) }
  }, [key])
  return state.key === key && key ? { meta: state.meta, error: state.error } : { meta: null, error: '' }
}

export async function saveSourceAndConfirm(moduleId: string, scan: ScanResult, autoSync: boolean,
  rows: Array<{ file: ScannedFile; lessonId: string | null; replace: boolean }>) {
  const { data: sourceId, error } = await supabase.rpc('recording_source_upsert', {
    p_module_id: moduleId, p_provider: scan.provider, p_folder_url: scan.folder_url, p_folder_ref: scan.folder_ref, p_auto_sync: autoSync,
  })
  if (error) throw new Error(error.message)
  await confirmItems(sourceId as string, rows)
  return sourceId as string
}

export async function confirmItems(sourceId: string, rows: Array<{ file: Pick<ScannedFile, 'provider_file_id' | 'file_name' | 'size_bytes' | 'match_kind'>; lessonId: string | null; replace: boolean; manual?: boolean }>) {
  const { error } = await supabase.rpc('recording_import_confirm', {
    p_source_id: sourceId,
    p_items: rows.map(r => ({
      provider_file_id: r.file.provider_file_id, file_name: r.file.file_name, size_bytes: r.file.size_bytes,
      lesson_id: r.lessonId, match_kind: r.manual ? 'manual' : r.file.match_kind, replace_existing: r.replace,
    })),
  })
  if (error) throw new Error(error.message)
  // Разбудить очередь сразу, не ждать минутного цикла службы.
  void kickSource(sourceId).catch(() => {})
}

export async function revertItem(itemId: string) {
  const { data, error } = await supabase.rpc('recording_import_revert', { p_item_id: itemId })
  if (error) throw new Error(error.message)
  return data === true
}

const ACTIVE: RecordingStatus[] = ['confirmed', 'copying']

/** Папки и файлы записей для модулей курса. Пока что-то копируется — опрос раз в 10 с. */
export function useCourseRecordings(moduleIds: string[]) {
  const ids = moduleIds.filter(id => /^[0-9a-f-]{36}$/i.test(id)).sort()
  const key = ids.join(',')
  const [sources, setSources] = useState<Record<string, RecordingSource>>({})
  const [items, setItems] = useState<RecordingItem[]>([])
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const refresh = useCallback(async () => {
    if (!key) { setSources({}); setItems([]); return }
    const { data: src } = await supabase.from('course_module_recording_sources')
      .select('id, module_id, provider, folder_url, auto_sync, last_scan_at, last_error').in('module_id', key.split(','))
    const list = (src ?? []) as RecordingSource[]
    type Row = Omit<RecordingItem, 'lesson_short_id'> & { lessons?: { short_id: string } | { short_id: string }[] | null }
    const shape = (data: unknown) => ((data ?? []) as Row[])
      .map(({ lessons, ...r }) => ({ ...r, lesson_short_id: (Array.isArray(lessons) ? lessons[0]?.short_id : lessons?.short_id) ?? null }))
    const cols = 'id, kind, source_id, lesson_id, provider_file_id, file_name, size_bytes, match_kind, status, error, expected_old_url, media_url, updated_at'
    // Папки модулей и одиночные ссылки Диска из уроков (их копирует та же служба).
    const [folder, single] = await Promise.all([
      list.length
        ? supabase.from('recording_import_items').select(`${cols}, lessons(short_id)`).in('source_id', list.map(s => s.id)).order('file_name')
        : Promise.resolve({ data: [] }),
      supabase.from('recording_import_items').select(`${cols}, lessons!inner(short_id, module_id)`)
        .eq('kind', 'single').in('lessons.module_id', key.split(',')),
    ])
    const rows: RecordingItem[] = [...shape(folder.data), ...shape(single.data)]
    if (!alive.current) return
    setSources(Object.fromEntries(list.map(s => [s.module_id, s])))
    setItems(rows)
  }, [key])

  useEffect(() => { void refresh() }, [refresh])
  const busy = items.some(i => ACTIVE.includes(i.status))
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => { void refresh() }, 10000)
    return () => clearInterval(timer)
  }, [busy, refresh])

  return { sources, items, refresh, busy }
}

export const formatBytes = (n: number | null | undefined) => {
  if (!n) return ''
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} ГБ` : `${Math.max(1, Math.round(n / 1024 ** 2))} МБ`
}

// Poll only while importing from Drive. A lesson already on R2 needs a single
// reverse lookup so that drafts made before the import survive reopening.
export function useLessonDriveCopy(lessonShortId: string | undefined, source: string | undefined) {
  const url = source?.trim() ?? ''
  const drive = isDriveFileLink(url)
  const [item, setItem] = useState<RecordingItem | null>(null)
  useEffect(() => {
    if (!lessonShortId || (!drive && !r2CachedUrl(url))) { setItem(null); return }
    let active = true
    let misses = 0
    let timer: ReturnType<typeof setTimeout>
    async function refresh(shortId: string) {
      const { data, error } = await supabase.from('recording_import_items')
        .select('id, kind, source_id, lesson_id, provider_file_id, file_name, size_bytes, match_kind, status, error, expected_old_url, media_url, updated_at, lessons!inner(short_id)')
        .eq('kind', 'single').eq('lessons.short_id', shortId).eq(drive ? 'expected_old_url' : 'media_url', url)
        .order('updated_at', { ascending: false }).limit(1)
      if (!active) return
      const row = (data?.[0] ?? null) as RecordingItem | null
      if (!error) setItem(row ? { ...row, lesson_short_id: shortId } : null)
      if (error ? ++misses < 3 : drive && (row ? ACTIVE.includes(row.status) : ++misses < 6)) {
        timer = setTimeout(() => void refresh(shortId), 10000)
      }
    }
    void refresh(lessonShortId)
    return () => { active = false; clearTimeout(timer) }
  }, [drive, url, lessonShortId])
  if (!item || item.lesson_short_id !== lessonShortId) return null
  return item.expected_old_url === url || item.media_url === url ? item : null
}

/** Preview the current server file only when the old draft URL and the new
 * file are proven to be two containers of the same recording. No save. */
export function useLessonRemuxCopy(shortId: string | undefined, url: string | undefined) {
  const [result, setResult] = useState<ReturnType<typeof recordingRemux>>(null)
  useEffect(() => {
    if (!shortId || !url || !r2CachedUrl(url)) return
    const controller = new AbortController()
    void (async () => {
      const { data, error } = await supabase.from('recording_import_items')
        .select('kind,status,media_url,media_meta,lessons!inner(short_id,youtube_url)')
        .eq('kind', 'single').eq('status', 'applied').eq('lessons.short_id', shortId)
        .eq('media_meta->remux_equivalence->>from', url)
        .abortSignal(controller.signal).maybeSingle()
      if (controller.signal.aborted) return
      const lesson = data?.lessons as unknown as { youtube_url?: string } | null | undefined
      const to = lesson?.youtube_url
      setResult(!error && data && to ? recordingRemux(data, shortId, url, to) : null)
    })().catch(() => { if (!controller.signal.aborted) setResult(null) })
    return () => controller.abort()
  }, [shortId, url])
  return result?.lesson === shortId && result?.from === url ? result : null
}

export async function verifyRecordingCopy(id: string, shortId: string, from: string, to: string, signal: AbortSignal) {
  if (!canRebindRecording(from, to)) return null
  const drive = isDriveFileLink(from)
  const query = supabase.from('recording_import_items')
    .select('kind,status,expected_old_url,media_url,media_meta')
    .eq('lesson_id', id).eq('kind', 'single').eq('status', 'applied').eq('media_url', to)
  const { data, error } = await (drive ? query.eq('expected_old_url', from)
    : query.eq('media_meta->remux_equivalence->>from', from)).abortSignal(signal).maybeSingle()
  if (error || !data) return null
  return drive ? recordingCopy({ ...data, lesson_short_id: shortId }, shortId, to)
    : recordingRemux(data, shortId, from, to)
}
