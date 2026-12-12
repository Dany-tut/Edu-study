import { applyConfirmedAttendance, reconcileAttendanceSnapshot, type AttendanceConfirmation, type ConfirmedAttendance } from './confirmedAttendance'
import { attendanceSourceReady } from './journalTransfer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { getOwnerId } from './owner'
import { useAllStudentsSnapshot, useGroups } from './useGroups'
import type { CourseJournalData } from './courseJournal'
import { journalPages, journalBatches, journalRowsById } from './journalRequests'
import { journalPages as adaptiveJournalPages, journalParallelPages } from './journalPages'
import { createAuthDataChangeGuard } from './authDataChange'
import { journalPaintTiming } from './platformPerformance'
import { readFreshJournalSnapshot, readStartupJournalSnapshot } from './journalSnapshotStartup'
import { shouldReloadJournalForChange } from './journalRealtimePolicy'
import { subscribeTeacherDataChanges } from './teacherDataRealtime'

const SLOW_JOURNAL = 'Журнал загружается дольше обычного. Проверьте соединение и нажмите «Обновить».'
const timedOut = () => new DOMException('Journal load timed out', 'TimeoutError')
/** Обрыв, таймаут сервера и пустой пул соединений — не сырой «AbortError», а понятная причина. */
export function journalLoadMessage(e: unknown) {
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  const code = typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : ''
  const message = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  if (name === 'AbortError' || name === 'TimeoutError' || code === '57014' || code === 'PGRST003' || /aborted|timeout|timed out/i.test(message)) return SLOW_JOURNAL
  return message || 'Не удалось загрузить журнал'
}

// A bounded pool avoids serial round trips for large rosters and session IDs.
async function byIds<T>(table: string, columns: string, field: string, ids: string[], signal: AbortSignal): Promise<T[]> {
  const started = performance.now()
  if (table === 'lessons' && field === 'id') {
    const rows = await journalRowsById<T>(ids, signal, batch => supabase.from(table).select(columns)
      .in('id', batch).order('id').range(0, batch.length - 1).abortSignal(signal).retry(false))
    console.debug('[journal-read] ' + JSON.stringify({ table, rows: rows.length, ms: Math.round(performance.now() - started), exactIds: true }))
    return rows
  }
  const rows = await journalBatches(ids, batch => {
    const build = (offset: number, size: number) => supabase.from(table).select(columns)
      .in(field, batch).order(table === 'teacher_lesson_sessions' ? 'schedule_id' : 'id')
      .range(offset, offset + size - 1).abortSignal(signal).retry(false)
    // The invoker view returns task summaries, never rich lesson bodies.
    if (table === 'teacher_journal_lessons_v1') return journalParallelPages<T>(build, signal, 1000, 2)
    if (table === 'lesson_progress') return journalParallelPages<T>(build, signal, 1000, 2)
    return adaptiveJournalPages<T>(build, signal)
  })
  console.debug('[journal-read] ' + JSON.stringify({ table, rows: rows.length, ms: Math.round(performance.now() - started) }))
  return rows
}
const idsCount = (ids: string) => (JSON.parse(ids) as string[]).length

async function readJournalSnapshot(owner: string, complete: boolean, signal: AbortSignal, source: string) {
  return readFreshJournalSnapshot(owner, complete, signal, source)
}

// Brief, in-memory reuse for iPhone tab switches. Keep one complete server
// snapshot, scoped to the authenticated owner and never written to storage.
let recentSnapshot: { owner: string; complete: boolean; expires: number; data: CourseJournalData } | null = null
let snapshotGeneration = 0
function invalidateRecentSnapshot() {
  recentSnapshot = null
  snapshotGeneration++
}
const journalAuthChanged = createAuthDataChangeGuard()
supabase.auth.onAuthStateChange((event, session) => {
  if (journalAuthChanged(event, session)) invalidateRecentSnapshot()
})
if (typeof window !== 'undefined') window.addEventListener('iskra:journal-changed', invalidateRecentSnapshot)

async function readRecentJournalSnapshot(owner: string, complete: boolean, signal: AbortSignal, reuse: boolean, source: string) {
  const cached = recentSnapshot
  if (reuse && cached?.owner === owner && cached.complete === complete && cached.expires > Date.now()) {
    return cached.data
  }
  const generation = snapshotGeneration
  const data = await readJournalSnapshot(owner, complete, signal, source)
  if (data && !signal.aborted && generation === snapshotGeneration) {
    recentSnapshot = { owner, complete, expires: Date.now() + 15_000, data }
  }
  return data
}

export function useCourseJournal(completeWorkList = false, enabled = true, parallelRoster = false) {
  const { groups, loading: groupsLoading } = useGroups()
  const { value: students, loading: studentsLoading } = useAllStudentsSnapshot()
  const rosterReady = !groupsLoading && !studentsLoading
  const lastLoaded = useRef(0)
  const loadedScope = useRef('')
  const loadedCompleteWorkList = useRef(false)
  const reloadSource = useRef('manual-refresh')
  const traceStart = useRef(0)
  const traceReady = useRef(0)
  const confirmedRevision = useRef(0)
  const confirmations = useRef<AttendanceConfirmation[]>([])
  const [data, updateData] = useState<CourseJournalData | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Повторная загрузка не удалась, но прежний журнал остаётся на экране.
  const [stale, setStale] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const dataRef = useRef(data)
  dataRef.current = data
  const setData = useCallback((action: Parameters<typeof updateData>[0]) => {
    if (parallelRoster) invalidateRecentSnapshot()
    if (action === null) { confirmations.current = []; confirmedRevision.current++ }
    updateData(action)
  }, [parallelRoster])
  const reloadFrom = useCallback((source: string) => {
    reloadSource.current = source
    if (parallelRoster) invalidateRecentSnapshot()
    setTick(n => n + 1)
  }, [parallelRoster])
  const reload = useCallback(() => reloadFrom('manual-refresh'), [reloadFrom])
  const commitAttendance = useCallback((edits: ConfirmedAttendance[]) => {
    if (!edits.length) return
    confirmations.current.push({ revision: ++confirmedRevision.current, edits })
    if (parallelRoster) invalidateRecentSnapshot()
    updateData(current => current ? applyConfirmedAttendance(current, edits) : current)
  }, [parallelRoster])
  const prefetch = useRef<{ tick: number; confirmedRevision: number; owner: Promise<string | null>; read: Promise<CourseJournalData | null> } | null>(null)
  useEffect(() => {
    if (!enabled || (tick === 0 && dataRef.current && Date.now() - lastLoaded.current < 30_000)) return
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(timedOut()), 20_000)
    const owner = getOwnerId()
    const read = owner.then(id => id
      ? parallelRoster
        ? readRecentJournalSnapshot(id, completeWorkList, controller.signal, tick === 0, tick === 0 ? 'native-route-load' : reloadSource.current)
        : tick === 0
          ? readStartupJournalSnapshot(id, completeWorkList, controller.signal, 'route-prefetch-consumer')
          : readJournalSnapshot(id, completeWorkList, controller.signal, reloadSource.current)
      : null).finally(() => clearTimeout(timeout))
    // Roster may still be loading when a failed request settles.
    void read.catch(() => {})
    prefetch.current = { tick, confirmedRevision: confirmedRevision.current, owner, read }
    return () => {
      prefetch.current = null
      clearTimeout(timeout)
      controller.abort()
    }
  }, [completeWorkList, enabled, parallelRoster, tick])
  const studentIds = JSON.stringify(students.map(s => s.id).sort())
  const groupIds = JSON.stringify(groups.map(g => g.id).sort())
  useEffect(() => {
    if (!enabled) return
    const loadKey = JSON.stringify([studentIds, groupIds, tick])
    const loadedDataIsCompleteEnough = loadedCompleteWorkList.current || !completeWorkList
    if (data && loadedScope.current === loadKey && loadedDataIsCompleteEnough && Date.now() - lastLoaded.current < 30_000) {
      setLoading(false)
      return
    }
    if (!rosterReady) {
      const timeout = setTimeout(() => {
        setError('Не удалось дождаться списка учеников. Проверьте соединение и нажмите «Обновить».')
        setLoading(false)
      }, 20_000)
      return () => clearTimeout(timeout)
    }
    const readRevision = prefetch.current?.tick === tick ? prefetch.current.confirmedRevision : confirmedRevision.current
    let active = true
    const controller = new AbortController()
    const { signal } = controller
    // Уже показанный журнал не заменяем ошибкой: сбой перезагрузки — плашка поверх.
    const fail = (message: string) => {
      if (dataRef.current && !dataRef.current.demo) setStale(message)
      else setError(message)
    }
    lastLoaded.current = Date.now()
    const loadStarted = performance.now()
    traceStart.current = loadStarted
    setLoading(true); setError(null)
    async function load() {
      const owner = await getOwnerId()
      if (!owner && import.meta.env.DEV) {
        const { journalDemo } = await import('../data/courseJournalDemo')
        return journalDemo()
      }
      if (!owner) throw new Error('Нужно войти в кабинет преподавателя')
      // The compact snapshot keeps complete grades/answers/attempts, but sends
      // task-source presence once instead of thousands of repeated task types.
      // Required failures never become a partial journal. Only a missing RPC
      // falls back to the complete paginated reader during migration rollout.
      const early = prefetch.current
      if (early?.tick === tick) prefetch.current = null
      const snapshot = early?.tick === tick && await early.owner === owner
        ? await early.read
        : tick === 0
          ? await readStartupJournalSnapshot(owner, completeWorkList, signal, 'route-load')
          : await readJournalSnapshot(owner, completeWorkList, signal, reloadSource.current)
      if (snapshot) return snapshot
      const [owned, shares] = await Promise.all([
        journalPages<CourseJournalData['courses'][number]>(offset => supabase.from('courses')
        .select('id, short_id, title, subject, kind, group_ids, student_ids')
        .eq('created_by', owner).order('id').range(offset, offset + 499).abortSignal(signal).retry(false), signal),
        journalPages<{ course_id: string }>(offset => supabase.from('course_shares')
        .select('course_id').eq('teacher_id', owner).order('course_id').range(offset, offset + 499).abortSignal(signal).retry(false), signal),
      ])
      const sharedIds = shares.map(s => s.course_id).filter(id => !owned.some(c => c.id === id))
      const courses = [...owned, ...await byIds<CourseJournalData['courses'][number]>('courses',
        'id, short_id, title, subject, kind, group_ids, student_ids', 'id', sharedIds, signal)]
      const ids: string[] = JSON.parse(studentIds)
      const gids: string[] = JSON.parse(groupIds)
      const scope = [gids.length ? `group_id.in.(${gids.join(',')})` : '', ids.length ? `student_id.in.(${ids.join(',')})` : ''].filter(Boolean).join(',')
      const courseIds = courses.map(c => c.id)
      const warnings: string[] = []
      const eventsAndMarks = (scope ? journalPages<CourseJournalData['events'][number]>(offset => supabase.from('schedule_lessons')
          .select('id, lesson_id, node_type, group_id, student_id, date, time_start, time_end, lesson_title, subject, status')
          .or(scope).order('id').range(offset, offset + 499).abortSignal(signal).retry(false), signal) : Promise.resolve([])).then(async events => {
        const marks = await byIds<CourseJournalData['marks'][number]>('teacher_lesson_sessions', 'schedule_id, attendance', 'schedule_id', events.map(e => e.id), signal)
          .catch(error => { if (signal.aborted) throw error; warnings.push('Не удалось загрузить отметки занятий. Посещаемость может быть неполной.'); return [] })
        return { events, marks }
      })
      const [lessons, modules, work, { events, marks }, assignments, legacy, attempts] = await Promise.all([
        byIds<CourseJournalData['lessons'][number]>('teacher_journal_lessons_v1', 'id, short_id, course_id, module_id, title, kind, position, lesson_number, scheduled_date, scheduled_time, rec_date, rec_time, lesson_sched_manual, delivery_mode, youtube_url, hwTask:hw_tasks, recTask:rec_tasks, hwDate:hw_date, recHwDate:rec_hw_date' + (completeWorkList ? ',extraHw:extra_hw' : ''), 'course_id', courseIds, signal),
        byIds<CourseJournalData['modules'][number]>('course_modules', 'id, course_id, label, position', 'course_id', courseIds, signal),
        byIds<CourseJournalData['work'][number]>('lesson_progress', 'id, student_id, lesson_ref, status, score, attachments, updated_at, review_comment', 'student_id', ids, signal),
        eventsAndMarks,
        journalPages<CourseJournalData['assignments'][number]>(offset => supabase.from('homework')
          .select('id, lesson_id, group_id, title, due_date, status, basicTask:basic_tasks->0' + (completeWorkList ? ',assignedAt:assigned_at,basicTasks:basic_tasks' : '')).eq('created_by', owner).order('id').range(offset, offset + 499).abortSignal(signal).retry(false), signal),
        attendanceSourceReady().then(withSource => byIds<CourseJournalData['legacy'][number]>('lesson_attendance',
          'id, student_id, lesson_date, lesson_title, present, grade' + (withSource ? ', source, schedule_lesson_id' : ''), 'student_id', ids, signal)),
        byIds<CourseJournalData['attempts'][number]>('homework_attempts', 'id, student_id, lesson_ref, number, status, score, passing_score, submitted_at, review_comment', 'student_id', ids, signal)
          .catch(error => { if (signal.aborted) throw error; warnings.push('История попыток недоступна. Показаны текущие результаты работ.'); return [] }),
      ])
      return { courses, lessons, modules, work, events, assignments, legacy, marks, attempts, warnings, demo: false, students: [], groups: [] } as CourseJournalData
    }
    const timeout = setTimeout(() => {
      controller.abort(timedOut())
      if (active) {
        active = false
        fail(SLOW_JOURNAL)
        setLoading(false)
      }
    }, 20_000)
    void load().then(next => { if (active) { loadedScope.current = loadKey; loadedCompleteWorkList.current = completeWorkList; lastLoaded.current = Date.now(); traceReady.current = performance.now(); console.debug('[journal-ready] ' + JSON.stringify({ ms: Math.round(performance.now() - loadStarted), completeWorkList, lessons: next.lessons.length, work: next.work.length, modules: next.modules.length, assignments: next.assignments.length, attempts: next.attempts.length, events: next.events.length, marks: next.marks.length, students: idsCount(studentIds), groups: idsCount(groupIds) })); setStale(null); updateData(reconcileAttendanceSnapshot(next, confirmations.current, readRevision)); confirmations.current = confirmations.current.filter(c => c.revision > readRevision) } }).catch(e => {
      if (active) fail(journalLoadMessage(e))
    }).finally(() => { clearTimeout(timeout); controller.abort(); if (active) setLoading(false) })
    return () => { active = false; clearTimeout(timeout); controller.abort() }
  }, [studentIds, groupIds, tick, completeWorkList, rosterReady, enabled])
  useEffect(() => {
    if (!data || !enabled) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => journalPaintTiming(traceStart.current, traceReady.current))
    })
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second) }
  }, [data, enabled])
  useEffect(() => {
    const authDataChanged = createAuthDataChangeGuard()
    const focus = () => { if (document.visibilityState === 'visible' && Date.now() - lastLoaded.current > 30_000) reloadFrom('focus') }
    window.addEventListener('focus', focus)
    if (parallelRoster) window.addEventListener('iskra:journal-changed', reload)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (authDataChanged(event, session) && event !== 'INITIAL_SESSION') {
        setData(null)
        reloadFrom('auth-change')
      } else if (event === 'USER_UPDATED') {
        reloadFrom('auth-user-updated')
      }
    })
    return () => { window.removeEventListener('focus', focus); window.removeEventListener('iskra:journal-changed', reload); subscription.unsubscribe() }
  }, [reload, reloadFrom, parallelRoster, setData])
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = subscribeTeacherDataChanges(
      ['students', 'groups', 'homework', 'lesson_progress', 'lesson_attendance', 'schedule_lessons', 'teacher_lesson_sessions', 'courses', 'course_modules'],
      change => {
        // Initial SUBSCRIBED syncs race the cold snapshot that started on route
        // entry. They do not represent a mutation; re-reading here launched a
        // second, fresh RPC while the first one was still in Postgres. A later
        // reconnect still performs a catch-up read for changes missed offline.
        if (!shouldReloadJournalForChange(change)) return
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => { timer = null; reloadFrom(change.eventType === 'SYNC' ? `realtime-${change.syncKind ?? 'unknown'}` : `realtime-${change.eventType.toLowerCase()}`) }, 450)
      },
    )
    return () => { unsubscribe(); if (timer) clearTimeout(timer) }
  }, [enabled, reloadFrom])
  const resolved = useMemo(() => data && !data.demo ? { ...data, students, groups } : data, [data, students, groups])
  return { data: resolved, loading, error, stale, reload, setData, commitAttendance }
}
