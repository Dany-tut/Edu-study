import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { useGroups, useAllStudents } from './useGroups'
import { LOAD_FIXTURE, fixtureWeek } from './loadFixture'
import { createAuthDataChangeGuard } from './authDataChange'
import { subscribeTeacherDataChanges } from './teacherDataRealtime'

/*
 * Расписание учителя на неделю + перенос занятий (экран «Расписание»).
 *
 * Читаем schedule_lessons напрямую: у таблицы нет владельца, поэтому, как и
 * виджет «Сегодня», оставляем строки своих групп и своих учеников. Групповое
 * занятие бывает строкой группы И строками её учеников с той же датой, временем
 * и темой (0117) — в ленте это одно занятие, строки учеников прячем.
 *
 * Меняем только через функции 0121 (schedule_move / _shift / _cancel): они
 * двигают двойники вместе, пишут дату в урок курса и сроки его ДЗ и шлют
 * ученикам уведомление. Каждая возвращает снимок `undo` для «Отменить» в тосте.
 */

export interface SchedItem {
  id: string
  /** YYYY-MM-DD — день по часам школы (Москва). */
  date: string
  time: string
  endTime: string
  title: string
  /** Номер урока, 0-based как в базе; подпись — +1. */
  number: number | null
  groupId: string | null
  studentId: string | null
  who: string
  color: string
  subject?: string
  level?: string
  isIndividual?: boolean
  cancelled: boolean
  rec: boolean
  /** Запись, а не занятие: узел «Запись» или урок «В записи». Открывается
   *  «с HH:MM», конца нет (endTime пустой), «идёт сейчас» не бывает,
   *  «Начать / Завершить урок» не нужны. `rec` — только узел «Запись»: по нему
   *  выбирается шаблон ДЗ записи. */
  recording?: boolean
  /** Строка родилась из урока курса — перенос пишет дату и в урок. */
  fromCourse: boolean
  lessonId?: string | null
  status?: 'upcoming' | 'live' | 'completed' | 'cancelled'
}

/** Строка расписания — запись: узел «Запись» или урок курса «В записи». */
function isRecordingRow(r: { node_type: string | null; lessons?: { delivery_mode: string | null } | null }): boolean {
  return r.node_type === 'rec' || r.lessons?.delivery_mode === 'recording'
}

export type SchedUndo = Record<string, unknown>

const p2 = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

/** Сегодня по Москве — расписание школы живёт в её часах. */
export function todayMsk(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date())
  } catch {
    return isoDay(new Date())
  }
}

/** True once the scheduled end has passed on the school's Moscow clock. */
export function scheduleHasEnded(date: string, startTime: string, endTime?: string | null, now = new Date()): boolean {
  const parts: Record<string, string> = {}
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now)) parts[p.type] = p.value
  const day = `${parts.year}-${parts.month}-${parts.day}`
  const hour = parts.hour === '24' ? '00' : parts.hour
  const clock = `${hour}:${parts.minute}`
  const scheduledEnd = (endTime || startTime).slice(0, 5)
  return date < day || (date === day && scheduledEnd <= clock)
}

/** YYYY-MM-DD ± дни, без часовых поясов (полдень — чтобы перевод часов не съел день). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

/** Понедельник недели, в которой лежит день. */
export function weekStart(day: string): string {
  const d = new Date(`${day}T12:00:00`)
  return addDays(day, -((d.getDay() + 6) % 7))
}

// Separate response identity from roster enrichment: hydration/renames change
// labels locally and must not fetch the same week again. The auth scope gates
// the raw snapshot during render, before the next effect can start its read.
let weekAuthScope = 0
const weekAuthListeners = new Set<() => void>()
const weekAuthChanged = createAuthDataChangeGuard()
supabase.auth.onAuthStateChange((event, session) => {
  if (!weekAuthChanged(event, session)) return
  weekAuthScope++
  for (const listener of weekAuthListeners) listener()
})
const subscribeWeekAuth = (listener: () => void) => {
  weekAuthListeners.add(listener)
  return () => { weekAuthListeners.delete(listener) }
}
const readWeekAuthScope = () => weekAuthScope

type WeekRow = {
  id: string; date: string; time_start: string | null; time_end: string | null
  lesson_title: string | null; lesson_number: number | null; subject: string | null
  group_id: string | null; student_id: string | null; status: string | null
  node_type: string | null; lesson_id: string | null
  groups: { name: string; color: string | null } | null
  lessons: { delivery_mode: string | null } | null
}

export function useTeacherWeek(start: string) {
  const { groups } = useGroups()
  const students = useAllStudents()
  const scope = useSyncExternalStore(subscribeWeekAuth, readWeekAuthScope, readWeekAuthScope)
  const [raw, setRaw] = useState<{ start: string; scope: number; rows: WeekRow[]; error: boolean } | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick(n => n + 1), [])
  // Keep the established DEV example, but fetch once when real roster arrives.
  const devDemo = import.meta.env.DEV && groups.length === 0

  useEffect(() => {
    if (LOAD_FIXTURE || devDemo) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = subscribeTeacherDataChanges(['schedule_lessons', 'groups', 'students'], change => {
      if (change.eventType === 'SYNC' && change.syncKind === 'initial') return
      if (timer) clearTimeout(timer)
      timer = setTimeout(reload, 120)
    })
    return () => { unsubscribe(); if (timer) clearTimeout(timer) }
  }, [reload, scope, devDemo])

  useEffect(() => {
    if (LOAD_FIXTURE || devDemo) return
    let alive = true
    const controller = new AbortController()
    void Promise.resolve(supabase
      .from('schedule_lessons')
      .select('id, date, time_start, time_end, lesson_title, lesson_number, subject, group_id, student_id, status, node_type, lesson_id, groups(name, color), lessons(delivery_mode)')
      .gte('date', start)
      .lte('date', addDays(start, 6))
      .abortSignal(controller.signal))
      .then(({ data, error }) => {
        if (!alive || scope !== weekAuthScope) return
        if (error) console.error('[schedule] week load failed', error)
        setRaw({ start, scope, rows: (error ? [] : data ?? []) as unknown as WeekRow[], error: !!error })
      })
      .catch(error => {
        if (!alive || scope !== weekAuthScope) return
        console.error('[schedule] week load failed', error)
        setRaw({ start, scope, rows: [], error: true })
      })
    return () => { alive = false; controller.abort() }
  }, [start, tick, scope, devDemo])

  const items = useMemo<SchedItem[] | null>(() => {
    if (LOAD_FIXTURE) return fixtureWeek(LOAD_FIXTURE, start)
    if (devDemo) return devWeek(start)
    if (!raw || raw.start !== start || raw.scope !== scope) return null
    const myGroups = new Map(groups.map(g => [g.id, g]))
    const myStudents = new Map(students.map(s => [s.id, s]))

    const rows = raw.rows.filter(r =>
      (r.group_id && myGroups.has(r.group_id)) || (r.student_id && myStudents.has(r.student_id)))
    const key = (r: WeekRow) => `${r.date}|${(r.time_start ?? '').padStart(5, '0')}|${r.lesson_title ?? ''}|${r.node_type ?? ''}`
    const groupKeys = new Set(rows.filter(r => r.group_id).map(r => `${r.group_id}|${key(r)}`))
    const out: SchedItem[] = []
    for (const r of rows) {
      const stu = r.student_id ? myStudents.get(r.student_id) : undefined
      const group = myGroups.get(r.group_id ?? stu?.groupId ?? '')
      // Строка ученика при строке его группы — двойник группового занятия.
      if (!r.group_id && stu?.groupId && groupKeys.has(`${stu.groupId}|${key(r)}`)) continue
      out.push({
        id: r.id,
        date: String(r.date).slice(0, 10),
        time: (r.time_start ?? '').padStart(5, '0').slice(0, 5),
        endTime: isRecordingRow(r) ? '' : (r.time_end ?? '').slice(0, 5),
        title: r.lesson_title ?? '',
        number: r.lesson_number,
        groupId: r.group_id,
        studentId: r.student_id,
        who: r.groups?.name ?? stu?.name ?? '',
        color: r.groups?.color ?? 'var(--color-purple)',
        subject: r.subject?.trim() || group?.subject?.trim() || stu?.subject?.trim() || undefined,
        level: group?.level?.trim() || undefined,
        isIndividual: r.group_id ? group?.isIndividual ?? false : true,
        cancelled: r.status === 'cancelled',
        rec: r.node_type === 'rec',
        recording: isRecordingRow(r),
        fromCourse: !!r.lesson_id,
        lessonId: r.lesson_id,
        status: r.status as SchedItem['status'],
      })
    }
    out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    return out
  }, [start, scope, raw, groups, students, devDemo])
  const error = !!(!LOAD_FIXTURE && !devDemo && raw?.start === start && raw.scope === scope && raw.error)

  return { items, reload, error }
}

function devWeek(start: string): SchedItem[] {
  const base = { endTime: '', number: null, studentId: null, cancelled: false, rec: false, fromCourse: false }
  const mk = (d: number, time: string, who: string, title: string, color: string, extra: Partial<SchedItem> = {}): SchedItem =>
    ({ ...base, id: `dev-${d}-${time}`, date: addDays(start, d), time, endTime: time.replace(/^(\d\d)/, h => String(Number(h) + 1).padStart(2, '0')).replace(/:00$/, ':30'), who, title, color, groupId: 'dev', ...extra })
  return [
    mk(1, '16:00', 'Био ОГЭ 2027', 'Клетка', '#3FCC8A', { subject: 'Биология', level: 'ОГЭ', isIndividual: false }),
    mk(3, '12:00', 'Хим ЕГЭ 2027', 'Электролиз', '#786AD7', { number: 6, fromCourse: true, subject: 'Химия', level: 'ЕГЭ', isIndividual: false }),
    mk(3, '17:30', 'Аня К.', 'Индивидуально', '#F59E0B', { groupId: null, studentId: 'dev-s', subject: 'Химия', level: 'ЕГЭ', isIndividual: true }),
    mk(4, '16:00', 'Хим ЕГЭ 2027', 'Гидролиз', '#786AD7', { number: 7, fromCourse: true, subject: 'Химия', level: 'ЕГЭ', isIndividual: false }),
    mk(5, '12:00', 'Био ЕГЭ 2027', 'Ботаника: ткани', '#3FCC8A', { cancelled: true, subject: 'Биология', level: 'ЕГЭ', isIndividual: false }),
  ]
}

type Result = { undo: SchedUndo; moved: number }

async function call(fn: string, args: Record<string, unknown>): Promise<Result> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as Result
}

// Перенос из интерфейса помечается для «Финансов»: учитель решит, как считать
// урок (billing_v2). Без миграции — прежний schedule_move.
export const scheduleMove = async (id: string, date: string, time: string | null, notify = true) => {
  const args = { p_id: id, p_date: date, p_time: time, p_notify: notify }
  const { data, error } = await supabase.rpc('schedule_move_tracked', args)
  if (!error) return data as Result
  if (error.code === 'PGRST202' || /schedule_move_tracked/.test(error.message)) return call('schedule_move', args)
  throw new Error(error.message)
}

export const scheduleShift = (id: string, notify = true) =>
  call('schedule_shift', { p_id: id, p_notify: notify })

export const scheduleCancel = (id: string, notify = true) =>
  call('schedule_cancel', { p_id: id, p_notify: notify })

/** Разовое занятие «+» на выбранный день (0122_schedule_add.sql). */
export const scheduleAdd = (groupId: string | null, studentId: string | null, title: string, date: string, time: string, notify = true) =>
  call('schedule_add', { p_group: groupId, p_student: studentId, p_title: title, p_date: date, p_time: time, p_notify: notify })

/** Атомарно назначить урок ученику без курса, сохранив выбранный предмет. */
export const scheduleAddStudent = (studentId: string, subject: string, title: string, date: string, time: string, notify = true) =>
  call('schedule_add_student', { p_student: studentId, p_subject: subject, p_title: title, p_date: date, p_time: time, p_notify: notify })

/**
 * Будущие занятия группы на ~6 недель вперёд — список для «+»: какой урок уже
 * стоит в расписании и на какой день. Групповое занятие бывает строкой группы и
 * двойниками учеников (0117) — берём одно, строку группы предпочитаем.
 */
export async function fetchGroupUpcoming(groupId: string | null, studentId?: string, subject?: string): Promise<SchedItem[]> {
  if (!groupId && !studentId) return []
  const today = todayMsk()
  let query = supabase
    .from('schedule_lessons')
    .select('id, date, time_start, time_end, lesson_title, lesson_number, group_id, student_id, status, node_type, lesson_id, lessons(delivery_mode)')

    .gte('date', today)
    .lte('date', addDays(today, 42))
    .neq('status', 'cancelled')
    .order('date')
    .order('time_start')
  query = groupId ? query.eq('group_id', groupId) : query.eq('student_id', studentId!)
  if (subject) query = query.eq('subject', subject)
  const { data, error } = await query
  if (error) throw new Error('Не удалось загрузить занятия')
  type Row = {
    id: string; date: string; time_start: string | null; time_end: string | null
    lesson_title: string | null; lesson_number: number | null
    group_id: string | null; student_id: string | null
    status: string | null; node_type: string | null; lesson_id: string | null
    lessons: { delivery_mode: string | null } | null
  }
  const seen = new Set<string>()
  const out: SchedItem[] = []
  for (const r of (data ?? []) as unknown as Row[]) {
    const key = `${r.date}|${(r.time_start ?? '').padStart(5, '0')}|${r.lesson_title ?? ''}|${r.node_type ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id: r.id,
      date: String(r.date).slice(0, 10),
      time: (r.time_start ?? '').padStart(5, '0').slice(0, 5),
      endTime: isRecordingRow(r) ? '' : (r.time_end ?? '').slice(0, 5),
      title: r.lesson_title ?? '',
      number: r.lesson_number,
      groupId: r.group_id,
      studentId: r.student_id,
      who: '',
      color: 'var(--color-purple)',
      cancelled: false,
      rec: r.node_type === 'rec',
      recording: isRecordingRow(r),
      fromCourse: !!r.lesson_id,
    })
  }
  return out
}

export async function scheduleUndo(undo: SchedUndo) {
  const { error } = await supabase.rpc('schedule_undo', { p_undo: undo })
  if (error) throw new Error(error.message)
}

/** Текст ошибки функции для тоста: «Это занятие не ваше» и т. п. — как есть, прочее — общее. */
export function scheduleError(e: unknown): string {
  const m = e instanceof Error ? e.message : ''
  return /[а-яё]/i.test(m) ? m : 'Не получилось — попробуйте ещё раз'
}
