import type { TaskWidgetItem } from './widgetTasks'
import { lessonNumberShift } from './lessonNumber'
import { visibleCourseModules, type CourseVisibilityRow } from './courseVisibilityModel'
import { readTranscript } from './localTranscription'
import { readEdit } from './lessonEdit'
import { resolveStudentSubjects } from './studentSubject'
/**
 * Typed Supabase query functions for the student dashboard.
 * All functions return typed data; errors are swallowed and return null/[].
 */
import { supabase } from './supabase'
import { trackEvent } from './analytics'
import { isVideoWatchRef } from './videoProgress'
import { applyLessonParticipation, fetchLessonParticipation } from './lessonParticipation'
import { isCourseResetRef } from './homeworkReset'
import { streakDays } from './trainerDay'
import { parseLessonFiles } from './lessonFiles'
import { t } from './i18n'
import type { HardTaskStudentBlock, HardTaskReviewBlock, HardTaskDef } from './useHomework'
import { getSessionUser } from './owner'
import { useStudentTz } from './studentTz'
import { convertWallTime, wallDateTimeInTz } from './teacherTz'
import { getScheduleState, type ScheduleEventStatus } from './scheduleState'
import { studentScheduleScope } from './studentScheduleScope'
import type { BasicAnswersPayload } from './basicAnswers'
import { homeworkResult, homeworkDisplayScore, type HomeworkAttempt, type HomeworkResult } from './homeworkResult'

type DbError = { message?: string; code?: string } | null | undefined

/**
 * Классификация ошибки чтения. `network`/`timeout` отделяют сетевой обрыв и
 * таймаут выражения от настоящей ошибки БД: мобильный Safari рвёт фоновые
 * коннекты, и такой `TypeError: Load failed` раньше летел в `db_error`
 * неотличимо от RLS-отказа или 5xx, раздувая админскую сводку ложными
 * «ошибками базы». Правила — те же, что в classifyCourseSaveFailure.
 */
type DbErrorKind = 'auth' | 'network' | 'timeout' | 'server'
export function classifyDbError(error: DbError): DbErrorKind {
  const code = error?.code ?? ''
  const message = error?.message ?? ''
  if (/^PGRST30\d$/.test(code) || code === '42501' || /jwt|token.*expired|row-level security|permission denied/i.test(message)) return 'auth'
  if (code === '57014' || /statement timeout|canceling statement|timeouterror|timed ?out/i.test(message)) return 'timeout'
  if (!code && /failed to fetch|load failed|networkerror|network request|lock was stolen|was stolen|stole it|fetch is aborted|aborterror/i.test(message)) return 'network'
  return 'server'
}

/**
 * Транзиент, который безопасно повторить у ЧТЕНИЯ: сетевой обрыв, таймаут
 * выражения, нехватка коннектов/обрыв соединения и украденная auth-блокировка.
 * Есть SQLSTATE-код (ответ сервера) — повторяем только известные инфраструктурные
 * коды, остальное (RLS, 23505, 4xx) считаем окончательным. Отмену при уходе со
 * страницы («Fetch is aborted») НЕ повторяем — это штатный шум.
 */
function isTransientDbError(error: unknown): boolean {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : String(error ?? '')
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  if (code) return code === '57014' || code === '53300' || code === '08006' || code === '08003'
  return /statement timeout|canceling statement|failed to fetch|load failed|networkerror|network request|lock was stolen|was stolen|stole it|timeouterror|timed ?out/i.test(message)
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/**
 * Ограниченный ретрай ТОЛЬКО чтений и ТОЛЬКО на транзиентных ошибках
 * (сеть/таймаут/обрыв/украденная блокировка). Запись (данные-предохранитель,
 * AGENTS.md) сюда не заворачиваем никогда: повтор POST мог бы применить действие
 * дважды. Возвращает `{data,error}` в форме PostgREST; на нетранзиентный БРОСОК
 * пробрасывает дальше, поэтому у вызова не меняется ни ветка `if (error)`, ни
 * внешний try/catch. Транзиентный бросок превращаем в возвращённую ошибку той же
 * формы — её подхватит обычная `if (error) reportDbError(...)`, одно событие.
 */
async function retryTransient<T>(
  make: () => PromiseLike<{ data: T | null; error: DbError }>,
  tries = 2,
): Promise<{ data: T | null; error: DbError }> {
  let res: { data: T | null; error: DbError } = { data: null, error: { message: 'unavailable' } }
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      res = await make()
    } catch (e) {
      if (!isTransientDbError(e)) throw e
      res = { data: null, error: { message: String((e as Error)?.message ?? e), code: (e as { code?: string })?.code } }
    }
    if (!res.error || !isTransientDbError(res.error)) return res
    if (attempt < tries - 1) await sleep(300 * (attempt + 1) + Math.floor(Math.random() * 150))
  }
  return res
}

/**
 * Report a real Supabase error (RLS denial, 5xx, timeout) to console + analytics
 * so it surfaces in the admin dashboard instead of vanishing into a silent `[]`.
 * Empty result sets are NOT errors and are not reported.
 */
// Отмена запроса (уход со страницы, заморозка вкладки в iOS) — не ошибка базы,
// а обрыв сети уже записан событием api_request с адресом запроса.
const NOT_A_DB_ERROR = /^(AbortError|TypeError: (Load failed|Failed to fetch|NetworkError))/
function reportDbError(ctx: string, error: DbError) {
  if (!error) return
  if (!error.code && NOT_A_DB_ERROR.test(String(error.message ?? ''))) { console.warn(`[db:${ctx}]`, error.message); return }
  console.error(`[db:${ctx}]`, error)
  try { trackEvent('db_error', { ctx, msg: String(error.message ?? '').slice(0, 200), code: error.code ?? null,
    kind: classifyDbError(error), online: typeof navigator !== 'undefined' ? navigator.onLine : null }) } catch { /**/ }
}

// «Похож на UUID». Битая student_session (легаси-формат без id/groupId) даёт
// undefined, который в шаблонной строке/сериализации PostgREST превращается в
// литерал "undefined" → 400 `invalid input syntax for type uuid`. Такие id
// отсекаем ДО сети и возвращаем пустой результат.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v)
}
import {
  type Subject,
  type Lesson,
  type LessonStatus,
  type LessonShape,
  type ScheduleDay,
  type ScheduleLesson,
  type QuizQuestion,
  type QuizAnswer,
  type ScienceFact,
  type ScienceMeme,
  type CourseReaction,
} from '../data/mockData'

// ─── Schedule ────────────────────────────────────────────────────────────────

interface DbScheduleLesson {
  lesson_id?: string | null
  id: string
  group_id: string
  date: string
  time_start: string
  time_end?: string | null
  subject: string
  lesson_title: string
  lesson_number: number
  node_type?: 'lesson' | 'rec'
  status?: ScheduleEventStatus
}

// Охват человека для календаря: поллинг каждую минуту не должен каждый раз
// ходить в RPC + students. TTL 5 минут; сброс при смене/выходе пользователя.
const PERSON_SCOPE_TTL_MS = 5 * 60_000
const personScopeCache = new Map<string, { at: number; scope: PersonScope }>()
let personScopeAuthWatch = false
function watchPersonScopeAuth() {
  if (personScopeAuthWatch) return
  personScopeAuthWatch = true
  let lastUser: string | null | undefined
  supabase.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null
    if (event === 'SIGNED_OUT' || (lastUser !== undefined && uid !== lastUser)) personScopeCache.clear()
    lastUser = uid
  })
}
async function cachedPersonScope(fallback: { id: string; groupId: string }): Promise<PersonScope> {
  watchPersonScopeAuth()
  const key = `${fallback.id}|${fallback.groupId}`
  const hit = personScopeCache.get(key)
  if (hit && Date.now() - hit.at < PERSON_SCOPE_TTL_MS) return hit.scope
  const scope = await fetchPersonScope(fallback)
  personScopeCache.set(key, { at: Date.now(), scope })
  return scope
}

/**
 * known — то, что вызывающий уже знает: охват человека из трека и каталог
 * курсов. Без них функция сама ходит за охватом (2 запроса) и за всей
 * структурой курсов (ещё 2) — раньше это делалось на каждой загрузке главной,
 * каждую минуту в опросе и в ленте месяца.
 */
export async function fetchScheduleDays(groupId: string, studentId?: string, range?: { from: string; to: string }, known?: { person?: PersonScope; catalog?: Subject[] }): Promise<ScheduleDay[]> {
  await useStudentTz.getState().load()
  const viewerTz = useStudentTz.getState().tz
  const now = new Date()
  const todayDate = wallDateTimeInTz(now.toISOString(), viewerTz).day
  const today = new Date(`${todayDate}T12:00:00Z`)
  // Include school dates on either side of the student's visible window.
  const from = new Date(today); from.setUTCDate(from.getUTCDate() - 4)
  const to   = new Date(today); to.setUTCDate(to.getUTCDate() + 8)

  const pad2 = (n: number) => String(n).padStart(2, '0')
  const fmt  = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth()+1)}-${pad2(d.getUTCDate())}`

  const first = range ? new Date(`${range.from}T12:00:00Z`) : new Date(today.getTime() - 3 * 86400000)
  const last = range ? new Date(`${range.to}T12:00:00Z`) : new Date(today.getTime() + 7 * 86400000)
  if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime()) || first > last || last.getTime() - first.getTime() > 45 * 86400000) throw new Error('Invalid schedule range')
  if (range) { from.setTime(first.getTime() - 86400000); to.setTime(last.getTime() + 86400000) }

  // A lesson reaches the student either through their group OR a direct
  // (student-scoped) assignment. Match both.
  // Resolve the entire person here so initial load, polling and month views
  // cannot accidentally narrow the calendar back to the active login row.
  if (known?.person && isUuid(studentId)) {
    watchPersonScopeAuth()
    personScopeCache.set(`${studentId}|${groupId}`, { at: Date.now(), scope: known.person })
  }
  const person = isUuid(studentId)
    ? known?.person ?? await cachedPersonScope({ id: studentId, groupId })
    : { rows: [{ id: '', groupId }], studentIds: [] }
  const scope = studentScheduleScope(person.rows)
  if (scope.length === 0) return []

  const { data, error } = await retryTransient(() => supabase
    .from('schedule_lessons')
    .select('id, lesson_id, date, time_start, time_end, subject, lesson_title, lesson_number, node_type, status')
    .or(scope.join(','))
    .gte('date', fmt(from))
    .lte('date', fmt(to))
    .order('date', { ascending: true })
    .order('time_start', { ascending: true }))

  if (error) reportDbError('fetchScheduleDays', error)
  if (error) throw error
  if (!data) throw new Error('Schedule response unavailable')

  // A dated material without a clock time is a calendar item too. It has no
  // schedule row (the course editor only persists timed sessions). Project it
  // from the same assigned catalog as the track, without inventing a start time.
  const catalog = known?.catalog?.length ? known.catalog : await fetchCourseStructure(person.rows, { strict: true })
  for (const subject of catalog) for (const module of subject.modules) for (const lesson of module.lessons) {
    if (!lesson.scheduledDate || lesson.scheduledTime) continue
    const parts = lesson.scheduledDate.split('.')
    const date = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : lesson.scheduledDate
    if (date < fmt(from) || date > fmt(to) || data.some(row => row.lesson_id === lesson.dbId && (row.node_type ?? 'lesson') === (lesson.nodeType === 'rec' ? 'rec' : 'lesson'))) continue
    data.push({ id: `material:${lesson.id}`, lesson_id: lesson.dbId, date, time_start: '', time_end: null,
      subject: subject.subject ?? subject.name, lesson_title: lesson.title, lesson_number: lesson.number,
      node_type: lesson.nodeType === 'rec' ? 'rec' : 'lesson', status: 'upcoming' })
  }

  // The RPC projects only this student's attendance; private teacher state
  // never reaches the browser. If unavailable, leave every mark neutral.
  const attendance = new Map<string, boolean | null>()
  if (data.length) {
    await Promise.all(person.studentIds.filter(isUuid).map(async id => {
      const result = await retryTransient(() => supabase.rpc('student_schedule_attendance', {
        p_student: id, p_schedules: data.filter(row => isUuid(row.id)).map(row => row.id),
      }))
      if (result.error) reportDbError('student_schedule_attendance', result.error)
      else for (const mark of result.data ?? []) {
        if (attendance.get(mark.schedule_id) == null) attendance.set(mark.schedule_id, mark.present)
      }
    }))
  }

  // Build ScheduleDay[] grouped by date. A student targeted via both their
  // group and a direct assignment gets two rows for one lesson — dedup them.
  const byDate = new Map<string, DbScheduleLesson[]>()
  const seen = new Set<string>()
  const localRows = (data as DbScheduleLesson[]).map(row => {
    const local = row.time_start ? convertWallTime(row.date, row.time_start, 'Europe/Moscow', viewerTz) : { day: row.date, time: '' }
    let endDate = row.date
    if (row.time_end && row.time_end < row.time_start) {
      const next = new Date(`${row.date}T12:00:00Z`)
      next.setUTCDate(next.getUTCDate() + 1)
      endDate = fmt(next)
    }
    const end = row.time_end ? convertWallTime(endDate, row.time_end, 'Europe/Moscow', viewerTz) : null
    return {
      ...row, date: local.day, time_start: local.time, time_end: end?.time, endDate: end?.day,
      startsAt: row.time_start ? `${row.date}T${row.time_start.slice(0, 5)}:00+03:00` : undefined,
      endsAt: row.time_end ? `${endDate}T${row.time_end.slice(0, 5)}:00+03:00` : undefined,
    }
  })
  for (const row of localRows) {
    const identity = row.lesson_id ?? `${row.lesson_title}|${row.lesson_number}|${row.subject}`
    const key = `${row.date}|${row.time_start}|${identity}|${row.node_type ?? 'lesson'}`
    if (seen.has(key)) continue
    seen.add(key)
    if (!byDate.has(row.date)) byDate.set(row.date, [])
    byDate.get(row.date)!.push(row)
  }

  const formatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const days: ScheduleDay[] = []

  // Span -3..+7 days from today
  for (let d = new Date(first); d <= last; d.setUTCDate(d.getUTCDate() + 1)) {
    const dateStr = fmt(d)
    const rows = byDate.get(dateStr) ?? []
    const lessons: ScheduleLesson[] = rows.map(row => {
      const event = row as DbScheduleLesson & { endDate?: string; startsAt?: string; endsAt?: string }
      const lesson: ScheduleLesson = {
        id: row.id,
        lessonId: row.lesson_id ?? undefined,
        attendance: attendance.get(row.id) ?? null,
        subject: row.subject,
        lessonTitle: row.lesson_title,
        lessonNumber: row.lesson_number,
        time: row.time_start,
        endTime: row.time_end ?? undefined,
        endDate: event.endDate,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        status: row.status,
        kind: row.node_type === 'rec' ? 'rec' as const : 'lesson' as const,
      }
      const state = getScheduleState({ ...lesson, date: dateStr }, now, viewerTz)
      return {
        ...lesson, passed: state.hasEnded,
        upcoming: (state.phase === 'upcoming' && state.minutesUntil != null && state.minutesUntil <= 60) || undefined,
        minutesUntil: state.minutesUntil != null && state.minutesUntil > 0 ? state.minutesUntil : undefined,
      }
    })
    days.push({
      date: dateStr,
      label: formatter.format(d),
      isToday: dateStr === todayDate,
      lessons,
    })
  }

  return days
}

// ─── Lesson progress ─────────────────────────────────────────────────────────

interface DbProgress {
  lesson_ref: string
  subject: string
  status: LessonStatus
  score: number
  comment: string
  review_comment: string | null
  attachments: ({ tasks?: HardTaskStudentBlock[] } & Partial<BasicAnswersPayload>) | null
  review_attachments: { photos?: string[]; board?: string | null; annotation?: { image: string; w: number; h: number } | null; tasks?: HardTaskReviewBlock[] } | null
  hard_submitted: boolean
}

export type ReviewAttachments = { photos: string[]; board: string | null; annotation?: { image: string; w: number; h: number } | null }
export type ProgressMap = Record<string, {
  status: LessonStatus; score: number | null; comment: string; reviewComment: string;
  result?: HomeworkResult;
  watch?: import('./videoProgress').VideoWatch;
  reviewAttachments: ReviewAttachments; hardSubmitted: boolean;
  // Per-task сложные задания: ответы ученика и ревью учителя (пусто для legacy).
  hardTaskBlocks: HardTaskStudentBlock[];
  hardReviewBlocks: HardTaskReviewBlock[];
}>

// Resolve every student row + group the logged-in person belongs to (all their
// subject cards AND any regular group they were enrolled into). Lets the student
// track show ALL their courses regardless of which subject session is active.
// Строки резолвятся по person_id через RPC (работает и без auth-сессии),
// auth-аккаунт лишь дополняет список; в крайнем случае — одна строка сессии.
export type PersonScope = {
  studentIds: string[]
  groupIds: string[]
  rows: Array<{ id: string; groupId: string }>
}
export async function fetchPersonScope(
  fallback: { id: string; groupId: string },
): Promise<PersonScope> {
  const raw: Array<{ id: string; group_id: string }> = []

  // 1) Строки по person_id — RPC person_student_rows (SECURITY DEFINER). Работает
  // и БЕЗ auth-сессии: легаси-вход (student_login) и протухший токен раньше
  // схлопывали охват до одной строки из localStorage, и курсы остальных
  // предметов человека пропадали из кабинета, хотя назначены верно.
  // ОБА источника — под try: клиент Supabase возвращает `{error}` на ответ
  // сервера, но БРОСАЕТ на отвалившейся сети и на протухшем токене
  // (`auth.getUser()` в этот момент ходит обновлять его сам). Раньше такой
  // бросок улетал наружу, а зовут эту функцию первой строкой загрузки кабинета
  // — ДО защиты allSettled, — и вся загрузка отменялась: `loaded` навсегда
  // оставался false, ученик смотрел на «Загрузка…», пока не перезагрузит
  // страницу. Охват в этом случае честно схлопывается до строки сессии: один
  // предмет лучше пустого экрана.
  if (isUuid(fallback.id)) {
    try {
      const { data, error } = await retryTransient(() => supabase.rpc('person_student_rows', { p_student: fallback.id }))
      if (error) reportDbError('fetchPersonScope.rpc', error)
      for (const r of (data ?? []) as Array<{ id: string; group_id: string }>) raw.push(r)
    } catch (e) {
      reportDbError('fetchPersonScope.rpc', { message: String((e as Error)?.message ?? e) })
    }
  }

  // 2) Строки по auth-аккаунту — дополняют RPC (строка без person_id, но под тем
  // же логином) и держат кабинет живым, если RPC ещё не раскатан в базе.
  try {
    // Сохранённая сессия вместо getUser(): последнему нужен круг до
    // `/auth/v1/user` (250–500 мс замером), а он стоит ПЕРВЫМ на загрузке
    // кабинета — вся остальная восьмёрка запросов ждала его. Здесь нужен id,
    // чьи строки читать, а не проверка права: что отдать, решает RLS.
    const authUser = await getSessionUser()
    if (authUser) {
      const { data, error } = await supabase
        .from('students').select('id, group_id').eq('auth_user_id', authUser.id)
      if (error) reportDbError('fetchPersonScope', error)
      for (const r of (data ?? []) as Array<{ id: string; group_id: string }>) raw.push(r)
    }
  } catch (e) {
    reportDbError('fetchPersonScope.auth', { message: String((e as Error)?.message ?? e) })
  }

  const rows: Array<{ id: string; groupId: string }> = []
  for (const r of raw) {
    if (!r?.id || rows.some(x => x.id === r.id)) continue
    rows.push({ id: r.id, groupId: r.group_id ?? '' })
  }
  if (!rows.some(r => r.id === fallback.id)) rows.push({ id: fallback.id, groupId: fallback.groupId })
  return {
    studentIds: [...new Set(rows.map(r => r.id))],
    groupIds: [...new Set(rows.map(r => r.groupId))],
    rows,
  }
}

/**
 * Прогресс ученика по всем урокам.
 *
 * БРОСАЕТ, если базу спросить не удалось (битые id, сеть, RLS). Пустая карта
 * «ничего не сдано» и пустая карта «мы не знаем» — разные вещи: по первой
 * сверка стирает локально сданную домашку (lib/homeworkReset.ts), и молчаливый
 * `return {}` на отвалившемся запросе стёр бы ученику ответы за весь курс.
 */
export async function fetchLessonProgress(studentIds: string | string[]): Promise<ProgressMap> {
  // Guard: битые id (undefined / "undefined" / пустые) не должны уходить в сеть.
  const ids = (Array.isArray(studentIds) ? studentIds : [studentIds]).filter(isUuid)
  if (ids.length === 0) throw new Error('fetchLessonProgress: нет валидных id ученика')
  const { data, error } = await supabase
    .from('lesson_progress')
    .select('lesson_ref, subject, status, score, comment, review_comment, attachments, review_attachments, hard_submitted')
    .in('student_id', ids)

  if (error) { reportDbError('fetchLessonProgress', error); throw error }
  if (!data) throw new Error('fetchLessonProgress: база вернула пустой ответ')

  const map: ProgressMap = {}
  for (const row of data as DbProgress[]) {
    map[row.lesson_ref] = {
      status: row.status, score: row.score, comment: row.comment,
      reviewComment: row.review_comment ?? '',
      reviewAttachments: {
        photos: Array.isArray(row.review_attachments?.photos) ? row.review_attachments!.photos! : [],
        board: row.review_attachments?.board ?? null,
        annotation: row.review_attachments?.annotation ?? null,
      },
      hardTaskBlocks: Array.isArray(row.attachments?.tasks) ? row.attachments!.tasks! : [],
      hardReviewBlocks: Array.isArray(row.review_attachments?.tasks) ? row.review_attachments!.tasks! : [],
      hardSubmitted: row.hard_submitted,
      result: homeworkResult(row.attachments, row.score, row.status),
      watch: (row.attachments as any)?.video,
    }
  }
  return map
}

export async function upsertLessonProgress(
  studentId: string,
  lessonRef: string,
  subject: string,
  patch: Partial<{ status: LessonStatus; score: number | null; comment: string; attachments: BasicAnswersPayload }>,
): Promise<void> {
  // Единственная ЗАПИСЬ в этом файле — и она была единственной, чья ошибка
  // никуда не уходила: результат теста не сохранился, а экран об этом молчал.
  const { error } = await supabase.from('lesson_progress').upsert({
    student_id: studentId,
    lesson_ref: lessonRef,
    subject,
    ...patch,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'student_id,lesson_ref' })
  if (error) {
    reportDbError('upsertLessonProgress', error)
    throw error
  }
}

async function readAttemptHistory(studentIds: string[]) {
  try {
    return await Promise.all([supabase.from('homework_attempts')
    .select('id,lesson_ref,number,status,score,passing_score,submitted_at,review_comment')
    .in('student_id', studentIds).order('number', { ascending: false }),
    supabase.from('homework_attempt_totals').select('lesson_ref,best_score,attempt_count').in('student_id',studentIds)])
  } catch (error) { reportDbError('homework_attempts', {message: String(error)}); return null }
}

async function hydrateAttemptHistory(studentIds: string[], progress: ProgressMap, pending = readAttemptHistory(studentIds)) {
  const result = await pending
  if (!result) return
  const [{ data, error }, totals] = result
  if (error) { reportDbError('homework_attempts', error); return }
  for (const [ref, p] of Object.entries(progress)) {
    if (!p.result) continue
    const attempts = (data ?? []).filter(a => a.lesson_ref === ref) as HomeworkAttempt[]
    const finals = attempts.filter(a => a.status === 'completed' && a.score !== null).map(a => a.score!)
    if (p.result.percent !== null && p.status !== 'returned') finals.push(p.result.percent)
    for (const total of totals.data ?? []) if (total.lesson_ref === ref && total.best_score !== null) finals.push(total.best_score)
    p.result.attemptCount = (totals.data ?? []).filter(t => t.lesson_ref === ref).reduce((sum,t) => sum + Number(t.attempt_count),0) || attempts.length
    p.result.attempts = attempts
    p.result.bestPercent = finals.length ? Math.max(...finals) : null
    p.result.passed = p.result.bestPercent !== null && p.result.bestPercent >= p.result.passingScore
  }
}

// ─── Course structure from Supabase ──────────────────────────────────────────

interface DbCourse {
  id: string
  short_id: string
  title: string
  subject: string
  student_ids: string[] | null
  group_ids: string[] | null
  number_start?: number | null
  course_modules: Array<{
    id: string
    label: string
    position: number
    lessons: Array<{
      id: string
      short_id: string
      title: string
      lesson_number: number
      shape: string
      /** Лёгкий признак сложного уровня — зеркало lessonHasHardLevel, считается
       *  в базе (миграция 0067). Нужен, чтобы трек знал про хард, не таща
       *  колонку homework. */
      has_hard?: boolean | null
      youtube_url?: string | null
      timecodes?: import('../data/lessonContent').LessonTimecode[]
      kind?: string | null
      test_tasks?: import('../data/mockData').TestTask[] | null
      scheduled_date?: string | null
      scheduled_time?: string | null
      rec_date?: string | null
      rec_time?: string | null
      lesson_sched_manual?: boolean | null
      description?: string | null
      /** Прикреплённые файлы урока — см. lib/lessonFiles. */
      materials?: unknown
    }>
  }>
}

/**
 * Сложные задания, назначенные группам ученика на КОНКРЕТНЫЕ уроки курса
 * («Создать домашку» → выбран урок → блок «Сложные задания»). Хранятся в
 * `homework.hard_tasks`, а `homework.lesson_id` — это uuid строки `lessons`
 * (НЕ short_id, которым урок зовётся на клиенте), поэтому связываем по uuid.
 *
 * Возвращает map lessonUuid → defs; дальше они вливаются в авторское ДЗ урока
 * как задания с isHard, чтобы у харда был ОДИН источник правды: и трек
 * (спутник-звезда), и HomeworkFlow смотрят на одни и те же hwTasks.
 */
async function fetchLessonHardTasks(groupIds: string[]): Promise<Map<string, HardTaskDef[]>> {
  const byLesson = new Map<string, HardTaskDef[]>()
  if (groupIds.length === 0) return byLesson
  const { data, error } = await supabase
    .from('homework')
    .select('lesson_id, hard_tasks, created_at')
    .in('group_id', groupIds)
    .not('lesson_id', 'is', null)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
  if (error) reportDbError('fetchLessonHardTasks', error)
  if (error || !data) return byLesson
  for (const row of data as Array<{ lesson_id: string; hard_tasks?: HardTaskDef[] | null }>) {
    const defs = Array.isArray(row.hard_tasks) ? row.hard_tasks.filter(d => d?.key) : []
    if (defs.length === 0) continue
    // Несколько назначений на один урок (разные группы человека) → объединяем,
    // дедуп по key, порядок — по времени назначения.
    const acc = byLesson.get(row.lesson_id) ?? []
    for (const def of defs) if (!acc.some(d => d.key === def.key)) acc.push(def)
    byLesson.set(row.lesson_id, acc)
  }
  return byLesson
}

/** Определения из банка → задания авторского ДЗ (isHard), в том же виде, в каком
 *  их кладёт standalone-ДЗ (см. standaloneHomework.buildAuthored). */
function hardDefsToTasks(defs: HardTaskDef[]): import('../data/lessonContent').AuthoredHomeworkTask[] {
  return defs.map((d, i) => ({
    id: d.key || `h${i}`,
    type: 'extended' as const,
    isHard: true,
    question: d.statement,
    answer: d.answer,
    image: d.image ?? undefined,
  }))
}

/**
 * ЛЁГКАЯ ПОЛОВИНА КУРСА — то, из чего рисуется трек.
 *
 * Раньше этот запрос забирал курс целиком, вместе с `content` и `homework`
 * каждого урока. Замер на ученике с двумя курсами выживания (516 уроков):
 * ответ 5 374 КБ, из них конспекты и домашки — 4 717 КБ, то есть 88 %. Это
 * больше, чем весь JS приложения, и приезжало при КАЖДОМ входе — ради экрана,
 * которому нужны только названия, номера и статусы. Один раз запрос и вовсе
 * оборвался: `57014 canceling statement due to statement timeout`. Замер того
 * же запроса в проде 26.08.2026: 5,5–8,1 с, при том что все остальные два
 * десятка запросов входа укладывались в 0,4–0,5 с каждый.
 *
 * Тяжёлую половину забирает fetchLessonsHeavy — по требованию, на те уроки,
 * которые ученик открывает (плюс небольшой префетч вокруг его места в курсе,
 * см. ensureLessonsHeavy в store/studentDataStore.ts). До её приезда у урока
 * стоит `heavyPending`, и по нему экраны понимают: «домашки нет» ещё не
 * значит, что её нет (см. открытие урока в DashboardPage и lessonHasHardLevel
 * в data/lessonContent.ts).
 */
/**
 * СКЕЛЕТ ТРЕКА ОДНИМ ЗАПРОСОМ — охват человека, его курсы, режимы доступа и
 * назначенный из банка хард (RPC student_track, миграция 0071).
 *
 * Раньше это были три круга ПОДРЯД: охват → курсы → course_enrollments. Замер на
 * проде: круг до нашего региона стоит 320–400 мс независимо от содержимого
 * (пустой запрос к тому же эндпоинту — 320 мс), то есть секунда уходила на
 * ожидание, а не на работу; сам Postgres собирает весь ответ за 49 мс.
 *
 * Ответ приходит массивами, а не объектами: имена полей повторялись по разу на
 * урок и составляли большую часть веса. Порядок полей задан в самой функции —
 * менять только вместе с ней. На этом ученике: 253 КБ на 9 курсов и 1106 уроков
 * против 455 КБ на 5 курсов и 644 урока у прежнего вложенного JSON.
 *
 * При отказе RPC (не раскатана, сеть) откатываемся на прежнюю пару запросов —
 * кабинет должен открываться и на старой базе.
 */
type LessonTuple = [
  string, string, string, number, string, boolean | null,
  string | null, unknown, string | null, unknown,
  string | null, string | null, string | null, string | null,
  boolean | null, unknown,
]
type ModuleTuple = [number, string, LessonTuple[]]
/** Последний элемент — courses.number_start; у старой функции его нет. */
type CourseTuple = [string, string, string, string, string[] | null, string[] | null, ModuleTuple[], number?]
type ProgressTuple = [string, string, LessonStatus, number, string, string | null, boolean]
type TrackPayload = {
  rows?: Array<[string, string | null]>
  progress?: ProgressTuple[]
  modes?: Record<string, 'full' | 'custom' | 'by_date'>
  pos?: Record<string, number | null>
  hard?: Array<[string, HardTaskDef[] | null]>
  courses?: CourseTuple[]
  /** student_track_v2: поля оценки — тем же ответом, без второго круга. */
  grading?: GradingTuple[]
  /** student_track_v2 с p_focus: уроки только у одного курса. */
  partial?: boolean
}
type GradingTuple = [string, LessonStatus, number | null, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown]

// null means the progress request failed, NOT that the student has no work.
// partial: уроки пришли только у курса первого экрана — у остальных модули
// пустые, полный ответ догружается следом (studentDataStore.load).
export type StudentTrack = { scope: PersonScope; subjects: Subject[]; progress: ProgressMap | null; partial?: boolean }

/** Пустые вложения — их привозит fetchProgressAttachments отдельно. */
const emptyAtt = (): ProgressMap[string]['reviewAttachments'] => ({ photos: [], board: null, annotation: null })

export async function fetchStudentTrack(
  fallback: { id: string; groupId: string },
  focus: string | null = null,
): Promise<StudentTrack> {
  let payload: TrackPayload | null = null
  const args = {
    p_student: isUuid(fallback.id) ? fallback.id : null,
    p_group: isUuid(fallback.groupId) ? fallback.groupId : null,
  }
  // v2 = тот же ответ + оценки (второй круг не нужен) + первый экран по курсу.
  // Если её нет (откат базы), старая RPC и отдельный запрос оценок ниже.
  for (const rpc of ['student_track_v2', 'student_track'] as const) {
    try {
      const { data, error } = await retryTransient(() => rpc === 'student_track_v2'
        ? supabase.rpc(rpc, { ...args, p_focus: focus })
        : supabase.rpc(rpc, args))
      if (error) reportDbError('fetchStudentTrack', error)
      else { payload = data as TrackPayload; break }
    } catch (e) {
      reportDbError('fetchStudentTrack', { message: String((e as Error)?.message ?? e) })
    }
  }

  if (!payload) {
    // Старый путь: три запроса вместо одного, но кабинет открывается.
    const scope = await fetchPersonScope(fallback)
    const [subjects, progress] = await Promise.all([
      fetchCourseStructure(scope.rows),
      fetchLessonProgress(scope.studentIds).catch(() => null),
    ])
    if (progress) await hydrateAttemptHistory(scope.studentIds, progress)
    return { scope, subjects: applyLessonParticipation(subjects, await fetchLessonParticipation(subjects)), progress }
  }

  const rows: Array<{ id: string; groupId: string }> = []
  for (const [id, gid] of payload.rows ?? []) {
    if (!id || rows.some(r => r.id === id)) continue
    rows.push({ id, groupId: gid ?? '' })
  }
  if (rows.length === 0) rows.push({ id: fallback.id, groupId: fallback.groupId })
  const scope: PersonScope = {
    rows,
    studentIds: [...new Set(rows.map(r => r.id))].filter(isUuid),
    groupIds: [...new Set(rows.map(r => r.groupId))].filter(isUuid),
  }

  // Хард из банка: несколько назначений на один урок объединяются, дедуп по key,
  // порядок — по времени назначения (его задаёт сама RPC).
  const hardByLessonId = new Map<string, HardTaskDef[]>()
  for (const [lessonId, defsRaw] of payload.hard ?? []) {
    const defs = Array.isArray(defsRaw) ? defsRaw.filter(d => d?.key) : []
    if (!lessonId || defs.length === 0) continue
    const acc = hardByLessonId.get(lessonId) ?? []
    for (const def of defs) if (!acc.some(d => d.key === def.key)) acc.push(def)
    hardByLessonId.set(lessonId, acc)
  }

  // Прогресс — лёгкой половиной: статусы, оценки, комментарии. Вложения (фото,
  // доска, поблочные ответы) приезжают отдельно и только добавляются к уже
  // показанному экрану, см. fetchProgressAttachments.
  const progress: ProgressMap = {}
  for (const t of payload.progress ?? []) {
    const [ref, , status, score, comment, reviewComment, hardSubmitted] = t
    if (!ref) continue
    progress[ref] = {
      status, score, comment: comment ?? '',
      reviewComment: reviewComment ?? '',
      reviewAttachments: emptyAtt(),
      hardTaskBlocks: [],
      hardReviewBlocks: [],
      hardSubmitted: !!hardSubmitted,
    }
  }

  const modes = payload.modes ?? {}
  const positions = payload.pos ?? {}
  const ownerFor = (studentIds: string[] | null, groupIds: string[] | null): string | undefined =>
    rows.find(r => (studentIds ?? []).includes(r.id))?.id
    ?? rows.find(r => (groupIds ?? []).includes(r.groupId))?.id
  const attendanceIdsFor = (studentIds: string[] | null, groupIds: string[] | null): string[] =>
    [...new Set(rows.filter(r => (studentIds ?? []).includes(r.id) || (groupIds ?? []).includes(r.groupId)).map(r => r.id))]

  const subjects: Subject[] = (payload.courses ?? []).map(c => {
    const [cid, shortId, title, subject, studentIds, groupIds, mods, numberStart] = c
    const numberShift = lessonNumberShift(numberStart)
    return {
      id: shortId,
      dbId: cid,
      name: title,
      subject,
      progress: 0,
      activeModuleId: 1,
      accessMode: modes[cid] ?? 'custom',
      ownerStudentId: ownerFor(studentIds, groupIds),
      attendanceStudentIds: attendanceIdsFor(studentIds, groupIds),
      modules: (mods ?? []).map(([position, label, lessons]) => ({
        id: position,
        label: label?.trim() ? label : 'Уроки',
        loose: !label?.trim() || undefined,
        lessons: (lessons ?? []).flatMap(t => {
          const [lid, lShort, lTitle, num, shape, hasHard, youtube, timecodes, kind, testTasks,
                 schedDate, schedTime, recDate, recTime, schedManual, materials] = t
          const bankHard = hardByLessonId.get(lid)
          const base = {
            dbId: lid,
            title: lTitle,
            number: num,
            numberShift,
            status: 'locked' as LessonStatus,
            kind: kind === 'test' ? 'test' as const : 'lesson' as const,
            testTasks: Array.isArray(testTasks) ? testTasks as Lesson['testTasks'] : undefined,
            subject: shortId,
            heavyPending: true,
            hasHard: hasHard !== false || !!bankHard?.length,
            bankHard: bankHard?.length ? bankHard : undefined,
            videoUrl: youtube ?? undefined,
            timecodes: Array.isArray(timecodes) && timecodes.length
              ? timecodes as Lesson['timecodes'] : undefined,
            files: parseLessonFiles(materials),
            scheduledDate: schedDate ?? undefined,
            scheduledTime: schedTime ?? undefined,
          }
          const diverged = !!schedManual && !!recDate && (recDate !== schedDate || recTime !== schedTime)
          if (diverged) {
            return [
              { ...base, id: `${lShort}~rec`, shape: 'square' as LessonShape, nodeType: 'rec' as const, scheduledDate: recDate ?? undefined, scheduledTime: recTime ?? undefined },
              { ...base, id: lShort, shape: (shape as LessonShape) ?? 'circle', nodeType: 'lesson' as const, videoUrl: undefined },
            ]
          }
          return [{ ...base, id: lShort, shape: (shape as LessonShape) ?? 'circle' }]
        }),
      })),
    }
  })

  const participationP = fetchLessonParticipation(subjects)
  const historyP = readAttemptHistory(scope.studentIds)

  // Only grading metadata, never the full task/voice/photo attachments: a score
  // alone cannot distinguish a finished auto-test from work awaiting its teacher.
  type GradingRow = { lesson_ref: string; status: LessonStatus; score: number | null; snapshot: unknown; answer_rows: unknown;
    review_required: unknown; passing_score: unknown; attempt_id: unknown; testly_key: unknown; draft: unknown;
    reviewed_at: unknown; self_assessment: unknown; video: unknown }
  const applyGrading = (row: GradingRow) => {
    const p = progress[row.lesson_ref] ?? (row.video ? (progress[row.lesson_ref] = { status: row.status, score: row.score ?? 0, comment: '', reviewComment: '', reviewAttachments: emptyAtt(), hardSubmitted: false, hardTaskBlocks: [], hardReviewBlocks: [] }) : undefined)
    if (!p || row.lesson_ref.endsWith('-hard')) return
    if (row.video) p.watch = row.video as import('./videoProgress').VideoWatch
    p.result = homeworkResult({ v: row.snapshot, rows: row.answer_rows,
      reviewRequired: row.review_required, recommendationScore: row.passing_score,
      attemptId: row.attempt_id, testlyKey: row.testly_key, draft: row.draft, reviewedAt: row.reviewed_at,
      selfAssessment: row.self_assessment } as Parameters<typeof homeworkResult>[0], row.score as number, row.status)
    p.status = row.status
    p.score = row.score as number
  }
  if (Array.isArray(payload.grading)) {
    for (const [lesson_ref, status, score, snapshot, answer_rows, review_required, passing_score, attempt_id,
      testly_key, draft, reviewed_at, self_assessment, video] of payload.grading) {
      if (lesson_ref) applyGrading({ lesson_ref, status, score, snapshot, answer_rows, review_required, passing_score,
        attempt_id, testly_key, draft, reviewed_at, self_assessment, video })
    }
  } else try {
    const { data, error } = await supabase.from('lesson_progress')
      .select('lesson_ref, status, score, snapshot:attachments->v, answer_rows:attachments->rows, review_required:attachments->reviewRequired, passing_score:attachments->recommendationScore, attempt_id:attachments->attemptId, testly_key:attachments->testlyKey, draft:attachments->draft, reviewed_at:attachments->reviewedAt, self_assessment:attachments->selfAssessment, video:attachments->video')
      .in('student_id', scope.studentIds)
    if (error) reportDbError('fetchStudentTrack.grading', error)
    else for (const row of data ?? []) applyGrading(row as unknown as GradingRow)
  } catch (error) {
    reportDbError('fetchStudentTrack.grading', { message: String(error) })
  }

  await hydrateAttemptHistory(scope.studentIds, progress, historyP)

  return { scope, subjects: orderCourses(applyLessonParticipation(subjects, await participationP), positions), progress: Array.isArray(payload.progress) ? progress : null, partial: payload.partial === true }
}

/**
 * Вложения к прогрессу: фото, доска, разметка учителя и поблочные ответы по
 * сложным заданиям.
 *
 * Отдельным запросом, потому что это единственное тяжёлое место прогресса:
 * base64 в jsonb. По базе на 02.09.2026 — 349 КБ на все 818 строк, но ОДНА
 * строка доходит до 174 КБ. В общем ответе такая строка задержала бы первый
 * байт для ученика, который просто открыл кабинет. Здесь она не задерживает
 * ничего: экран уже нарисован, вложения только добавляются.
 */
export type ProgressAttachments = Record<string, {
  reviewAttachments: ReviewAttachments
  hardTaskBlocks: HardTaskStudentBlock[]
  hardReviewBlocks: HardTaskReviewBlock[]
}>

export async function fetchProgressAttachments(studentIds: string[]): Promise<ProgressAttachments> {
  const out: ProgressAttachments = {}
  const ids = studentIds.filter(isUuid)
  if (ids.length === 0) return out
  const { data, error } = await supabase
    .from('lesson_progress')
    .select('lesson_ref, attachments, review_attachments')
    .in('student_id', ids)
  if (error) reportDbError('fetchProgressAttachments', error)
  if (error || !data) return out
  for (const row of data as DbProgress[]) {
    // Пустые строки не кладём: у большинства уроков вложений нет вовсе, и класть
    // на каждый пустой объект значит заставить экран перерисоваться зря.
    const hasAny = !!row.attachments || !!row.review_attachments
    if (!hasAny) continue
    out[row.lesson_ref] = {
      reviewAttachments: {
        photos: Array.isArray(row.review_attachments?.photos) ? row.review_attachments!.photos! : [],
        board: row.review_attachments?.board ?? null,
        annotation: row.review_attachments?.annotation ?? null,
      },
      hardTaskBlocks: Array.isArray(row.attachments?.tasks) ? row.attachments!.tasks! : [],
      hardReviewBlocks: Array.isArray(row.review_attachments?.tasks) ? row.review_attachments!.tasks! : [],
    }
  }
  return out
}

/**
 * Порядок курсов ученика — как расставил учитель (course_enrollments.position).
 *
 * Одно место на оба пути загрузки: и на RPC student_track, и на запасную пару
 * запросов. Дальше порядок никто не пересобирает — треки, «Курсы», домашки,
 * переключатель предметов и мобильный кабинет читают массив subjects как есть,
 * поэтому сортировка здесь и есть «везде».
 *
 * Нерасставленные курсы (позиции нет) идут ПОСЛЕ расставленных, сохраняя
 * прежний порядок создания: новый курс не влезает в середину чужой программы.
 */
function orderCourses(subjects: Subject[], positions: Record<string, number | null>): Subject[] {
  if (Object.keys(positions).length === 0) return subjects
  const key = (s: Subject) => {
    const p = s.dbId ? positions[s.dbId] : null
    return typeof p === 'number' ? p : Number.MAX_SAFE_INTEGER
  }
  // Стабильная сортировка: у равных ключей порядок исходного массива (created_at).
  return subjects
    .map((s, i) => [s, i] as const)
    .sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1])
    .map(([s]) => s)
}

export async function fetchCourseStructure(rows: Array<{ id: string; groupId: string }>, options: { strict?: boolean } = {}): Promise<Subject[]> {
  // Guard: битые id (undefined / "undefined") в orParts дают 400 invalid uuid.
  const studentIds = [...new Set(rows.map(r => r.id))].filter(isUuid)
  const groupIds = [...new Set(rows.map(r => r.groupId))].filter(isUuid)
  // Any course published to ANY of the person's student rows OR groups. Guard
  // against empty arrays (Postgres `cs.{}` is invalid) so the OR never breaks.
  const orParts = [
    ...studentIds.map(id => `student_ids.cs.{${id}}`),
    ...groupIds.map(g => `group_ids.cs.{${g}}`),
  ]
  if (orParts.length === 0) return []
  // Сложные задания из банка («Создать домашку» → выбран урок → «Сложные
  // задания») нужны УЖЕ треку: хард, назначенный так, а не размеченный в
  // Конструкторе, в колонке lessons.has_hard не отражён, и без этого запроса
  // спутник-звезда у такого урока не зажглась бы. Запрос лёгкий — строка на
  // назначение — и идёт параллельно скелету, своего круга не добавляя.
  const hardTasksP = fetchLessonHardTasks(groupIds).catch(() => new Map<string, HardTaskDef[]>())
  const { data, error } = await retryTransient(() => supabase
    .from('courses')
    .select(`
      id, short_id, title, subject, student_ids, group_ids,
      course_modules (
        id, label, position,
        lessons ( id, short_id, title, lesson_number, shape, has_hard, youtube_url, timecodes, kind, test_tasks, scheduled_date, scheduled_time, rec_date, rec_time, lesson_sched_manual, materials )
      )
    `)
    .eq('status', 'published')
    .or(orParts.join(','))
    .order('created_at', { ascending: true }))

  if (error) reportDbError('fetchCourseStructure', error)
  // The calendar must distinguish a failed material projection from a free day.
  if (options.strict && (error || !data)) throw error ?? new Error('Course calendar response unavailable')
  if (error || !data || data.length === 0) return []

  const hardByLessonId = await hardTasksP

  // Per-student access mode (full / custom / by_date). Absent row → 'custom'
  // (only teacher-unlocked lessons open), preserving legacy behaviour.
  const courseIds = (data as unknown as DbCourse[]).map(c => c.id)
  const visibilityRequest = supabase.from('course_item_visibility')
    .select('course_id,item_kind,item_key,hidden').in('course_id', courseIds).then(result => result)
  const modeByCourse: Record<string, 'full' | 'custom' | 'by_date'> = {}
  const posByCourse: Record<string, number> = {}
  if (courseIds.length > 0 && studentIds.length > 0) {
    const { data: enr, error: enrErr } = await supabase
      .from('course_enrollments')
      .select('course_id, access_mode, position')
      .in('student_id', studentIds)
      .in('course_id', courseIds)
    if (enrErr) reportDbError('fetchCourseStructure.enrollments', enrErr)
    for (const row of (enr ?? []) as Array<{ course_id: string; access_mode: 'full' | 'custom' | 'by_date'; position: number | null }>) {
      modeByCourse[row.course_id] = row.access_mode
      if (typeof row.position === 'number') posByCourse[row.course_id] = row.position
    }
  }

  // Which of the person's rows owns each course's enrollment (the row the teacher
  // grades): first a direct student_ids match, else the row inside the course's
  // group. Progress writes for the course use this id, keeping a multi-row
  // person's submissions under the same row on both sides.
  const ownerFor = (course: DbCourse): string | undefined => {
    const sids = course.student_ids ?? []
    const gids = course.group_ids ?? []
    return rows.find(r => sids.includes(r.id))?.id
      ?? rows.find(r => gids.includes(r.groupId))?.id
  }
  const attendanceIdsFor = (course: DbCourse): string[] => [...new Set(rows
    .filter(r => (course.student_ids ?? []).includes(r.id) || (course.group_ids ?? []).includes(r.groupId))
    .map(r => r.id))]

  const { data: visibility, error: visibilityError } = await visibilityRequest
  if (visibilityError) {
    reportDbError('fetchCourseStructure.visibility', visibilityError)
    throw visibilityError
  }
  const visibilityRows = (visibility ?? []) as (CourseVisibilityRow & { course_id: string })[]
  return orderCourses((data as unknown as DbCourse[]).map(course => ({
    id: course.short_id,
    dbId: course.id,
    name: course.title,
    subject: course.subject,
    progress: 0,
    activeModuleId: 1,
    accessMode: modeByCourse[course.id] ?? 'custom',
    ownerStudentId: ownerFor(course),
    attendanceStudentIds: attendanceIdsFor(course),
    modules: visibleCourseModules(course.course_modules, visibilityRows.filter(row => row.course_id === course.id))
      .sort((a, b) => a.position - b.position)
      .map(mod => ({
        id: mod.position,
        label: mod.label.trim() ? mod.label : 'Уроки',
        loose: !mod.label.trim() || undefined,
        lessons: [...mod.lessons]
          .sort((a, b) => a.lesson_number - b.lesson_number)
          .flatMap(l => {
            const bankHard = hardByLessonId.get(l.id)
            const base = {
              dbId: l.id,
              title: l.title,
              number: l.lesson_number,
              numberShift: lessonNumberShift(course.number_start),
              status: 'locked' as LessonStatus,
              kind: l.kind === 'test' ? 'test' as const : 'lesson' as const,
              testTasks: Array.isArray(l.test_tasks) ? l.test_tasks : undefined,
              subject: course.short_id,
              // Конспект и домашка сюда НЕ едут — см. fetchLessonsHeavy ниже.
              heavyPending: true,
              // Хард-уровень трек берёт отсюда, а не из домашки: колонка
              // has_hard повторяет lessonHasHardLevel целиком (миграция 0067),
              // а назначенное из банка добавляется сверху.
              hasHard: l.has_hard !== false || !!bankHard?.length,
              // Едут вместе с уроком, чтобы при догрузке конспекта не спрашивать
              // назначения второй раз.
              bankHard: bankHard?.length ? bankHard : undefined,
              videoUrl: l.youtube_url ?? undefined,
              timecodes: Array.isArray(l.timecodes) && l.timecodes.length ? l.timecodes : undefined,
              files: parseLessonFiles(l.materials),
              scheduledDate: l.scheduled_date ?? undefined,
              scheduledTime: l.scheduled_time ?? undefined,
            }
            // Recording date diverged from the lesson date → split into two nodes:
            // a 🎥 «Запись» node (live session) and a 📖 «Урок» node, each tracked
            // independently (progress keyed by the synthetic `~rec` ref).
            const diverged = !!l.lesson_sched_manual && !!l.rec_date
              && (l.rec_date !== l.scheduled_date || l.rec_time !== l.scheduled_time)
            if (diverged) {
              return [
                { ...base, id: `${l.short_id}~rec`, shape: 'square' as LessonShape, nodeType: 'rec' as const, scheduledDate: l.rec_date ?? undefined, scheduledTime: l.rec_time ?? undefined },
                { ...base, id: l.short_id, shape: (l.shape as LessonShape) ?? 'circle', nodeType: 'lesson' as const, videoUrl: undefined },
              ]
            }
            return [{ ...base, id: l.short_id, shape: (l.shape as LessonShape) ?? 'circle' }]
          }),
      })),
  })), posByCourse)
}

/** Конспект и домашка урока — то, что не нужно треку и приезжает вторым заходом. */
export interface LessonHeavy {
  transcript?: import('./localTranscription').LessonTranscript
  edit?: import('./lessonEdit').LessonEdit
  content?: import('../data/lessonContent').LessonContentData
  homework?: import('../data/lessonContent').AuthoredHomework
  /** Краткое описание урока. Живёт здесь, а не в скелете: на треке его никто не
   *  показывает — оно читается только внутри урока (getLessonDetail), — а весило
   *  оно 277 КБ из 462 КБ всего скелета, то есть шесть десятых. */
  description?: string
}

/**
 * Влить сложные задания из банка в авторскую домашку урока.
 *
 * У харда должен остаться ОДИН источник правды — `hwTasks` урока: иначе трек
 * (спутник-звезда) и HomeworkFlow разойдутся в том, есть ли у урока сложный
 * уровень. Дедуп по id — назначение и авторская разметка могут описывать одно
 * и то же задание.
 */
export function withBankHard(
  authored: import('../data/lessonContent').AuthoredHomework | undefined,
  defs: HardTaskDef[] | undefined,
): import('../data/lessonContent').AuthoredHomework | undefined {
  if (!defs?.length) return authored
  const own = authored?.hwTasks ?? []
  return {
    ...(authored ?? {}),
    hwTasks: [...own, ...hardDefsToTasks(defs).filter(ht => !own.some(t => t.id === ht.id))],
  }
}

/**
 * ТЯЖЁЛАЯ ПОЛОВИНА: конспекты и домашки ПЕРЕЧИСЛЕННЫХ уроков.
 *
 * Спрашиваем ровно те уроки, которые ученику вот-вот понадобятся, а не курс
 * целиком: на ученике с пятью курсами `content` + `homework` — это 6 МБ и
 * полсекунды работы Postgres против 459 КБ и 2,6 мс у скелета. За сеанс ученик
 * открывает один-два урока, и возить ради них конспекты трёхсот — та же плата,
 * от которой мы уходили, только отложенная.
 *
 * Ключ и на входе, и на выходе — `short_id`, тот самый id, которым урок зовётся
 * на клиенте. Синтетический узел записи (`<урок>~rec`) сюда приходить не должен:
 * его тяжёлую половину берут у родного урока (см. applyHeavy в сторе).
 *
 * Назначенное из банка сюда НЕ едет — оно уже приехало со скелетом
 * (`Lesson.bankHard`) и вливается при раскладке, см. withBankHard.
 */
export async function fetchLessonsHeavy(shortIds: string[]): Promise<Map<string, LessonHeavy>> {
  const out = new Map<string, LessonHeavy>()
  const ids = [...new Set(shortIds)].filter(Boolean)
  if (ids.length === 0) return out

  const { data, error } = await supabase
    .from('lessons')
    .select('short_id, content, homework, description')
    .in('short_id', ids)
  if (error) reportDbError('fetchLessonsHeavy', error)
  if (error || !data) return out

  type Row = {
    short_id: string
    content?: { paragraphs?: unknown[]; selfCheck?: unknown[]; transcript?: unknown; edit?: unknown } | null
    homework?: import('../data/lessonContent').AuthoredHomework | null
    description?: string | null
  }
  for (const l of data as Row[]) {
    const homework = l.homework && (l.homework.hwTasks?.length || l.homework.recHwTasks?.length
      || l.homework.extraHw?.some(x => x?.tasks?.length))
      ? l.homework
      : undefined
    // «Проверь себя» из итогов урока бывает и без конспекта.
    const content = l.content && (l.content.paragraphs?.length || l.content.selfCheck?.length)
      ? ({ paragraphs: [], ...l.content } as import('../data/lessonContent').LessonContentData)
      : undefined
    out.set(l.short_id, { content, homework, transcript: readTranscript(l.content?.transcript), edit: readEdit(l.content?.edit), description: l.description ?? undefined })
  }
  return out
}

// ─── Subjects merged with progress ───────────────────────────────────────────

// Parse a DD.MM.YYYY date and test whether it is on or before today (date-only).
function scheduledOnOrBeforeToday(ddmmyyyy?: string): boolean {
  if (!ddmmyyyy) return false
  const m = ddmmyyyy.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) return false
  const [, d, mo, y] = m
  const when = new Date(Number(y), Number(mo) - 1, Number(d))
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return when.getTime() <= today.getTime()
}

export function mergeSubjectsWithProgress(catalog: Subject[], progress: ProgressMap): Subject[] {
  return catalog.map(subject => {
    // Auto-open lessons that have no explicit (unlocked) progress row, based on
    // the student's enrollment mode: 'full' opens everything, 'by_date' opens a
    // lesson once its scheduled date has passed, 'custom' opens nothing here.
    const mode = subject.accessMode ?? 'custom'
    const autoOpen = (lesson: { scheduledDate?: string }): boolean =>
      mode === 'full' || (mode === 'by_date' && scheduledOnOrBeforeToday(lesson.scheduledDate))

    const modules = subject.modules.map(module => ({
      ...module,
      lessons: module.lessons.map(lesson => {
        const p = progress[lesson.id]
        if (!p || p.status === 'locked') {
          const status: LessonStatus = autoOpen(lesson) ? 'current' : 'locked'
          return { ...lesson, status, points: undefined, comment: undefined, watch: progress[`video-${lesson.id}`]?.watch }
        }
        return { ...lesson, status: p.result?.passed ? 'completed' : p.status === 'completed' && p.result && !p.result.passed ? 'submitted' : p.status, points: p.result ? homeworkDisplayScore(p.result) ?? undefined : p.status === 'completed' ? p.score ?? undefined : undefined, comment: p.comment || undefined, result: p.result, watch: progress[`video-${lesson.id}`]?.watch }
      }),
    }))

    // Gate test nodes: a final test auto-unlocks once every non-test lesson
    // before it is completed. Already-taken tests keep their progress status.
    {
      const flat = modules.flatMap(m => m.lessons)
      let allPrevDone = true
      for (const l of flat) {
        if (l.kind === 'test') {
          // Always enforce the gate — even if a stale progress row gave the test
          // a non-locked status, re-lock it until all prior lessons are done.
          // Exception: keep completed/submitted/returned (student already acted).
          const done = l.status === 'completed' || l.status === 'submitted' || l.status === 'returned'
          if (!done) l.status = allPrevDone ? 'current' : 'locked'
        } else if (!(l.result ? l.result.passed : l.status === 'completed')) {
          allPrevDone = false
        }
      }
    }

    // Compute activeModuleId: first module with an active lesson, otherwise module 1
    const allLessons = modules.flatMap(m => m.lessons.map(l => ({ ...l, moduleId: m.id })))
    const currentLesson = allLessons.find(l => l.status === 'current' || l.status === 'submitted' || l.status === 'returned')
    const activeModuleId = currentLesson ? currentLesson.moduleId : (modules[0]?.id ?? 1)

    // Compute progress %
    const total = allLessons.length
    const completed = allLessons.filter(l => l.result ? l.result.passed : l.status === 'completed').length
    const progress_pct = total > 0 ? Math.round((completed / total) * 100) : 0

    return { ...subject, modules, activeModuleId, progress: progress_pct }
  }).filter(subject =>
    // Show the whole track as soon as the course has any lessons — locked nodes
    // included. The teacher unlocks individual lessons over time.
    subject.modules.some(m => m.lessons.length > 0)
  )
}

// ─── Student stats (computed from progress) ──────────────────────────────────

export interface StudentStats {
  performance: number
  completedTasks: number
  totalTasks: number
  avgScore: number
  streak: number
  totalPoints: number
  stars: number
}

export function computeStats(progress: ProgressMap): StudentStats {
  // Просмотр записи урока живёт в собственной строке `video-<урок>` (см.
  // lib/videoProgress.ts). Это не работа ученика: попав в знаменатель, такие
  // строки роняли бы «Успеваемость» тем сильнее, чем больше уроков он смотрит.
  const entries = Object.entries(progress)
    // Служебная отметка «курс обнулён» — тоже не работа ученика: в знаменателе
    // она давала бы вечно недовыполненное задание на каждый сброшенный курс.
    .filter(([ref]) => !isVideoWatchRef(ref) && !isCourseResetRef(ref))
    .map(([, p]) => p)
  const completed = entries.filter(p => p.result ? p.result.passed : p.status === 'completed')
  // Include submitted lessons in score stats — the student earned the score
  // even before the teacher finalises the review.
  const scored = entries.map(p => ({ ...p, score: p.result ? homeworkDisplayScore(p.result) : p.status === 'completed' ? p.score : null })).filter(p => p.score != null)
  const withScore = scored.filter(p => p.score != null)
  const totalPoints = scored.reduce((s, p) => s + (p.score ?? 0), 0)
  const avgScore = withScore.length > 0
    ? Math.round(withScore.reduce((s, p) => s + (p.score ?? 0), 0) / withScore.length)
    : 0
  const totalTasks = entries.length
  const performance = totalTasks > 0 ? Math.round((completed.length / totalTasks) * 100) : 0
  // Stars are earned for hard-level essays the teacher accepted — each lives in
  // its own `${lessonId}-hard` lesson_progress row with status 'completed'.
  const stars = Object.entries(progress).filter(([ref, p]) => ref.endsWith('-hard') && p.status === 'completed').length

  return {
    performance,
    completedTasks: completed.length,
    totalTasks,
    avgScore,
    // Серия дней — из дневника тренажёра (localStorage, см. trainerDay.ts):
    // это единственный источник, который реально знает даты активности.
    // В lesson_progress дат нет, так что считаем «дни подряд занимался»
    // по всем предметам сразу.
    streak: streakDays(),
    totalPoints,
    stars,
  }
}

/**
 * Та же статистика, но по ОДНОМУ курсу.
 *
 * `computeStats` складывает все строки `lesson_progress` человека сразу, а у
 * ученика их несколько курсов: успеваемость считалась от чужого знаменателя,
 * «общий балл» суммировал корейский с английским, а средний балл усреднял
 * предметы между собой. Для витрины на главной это враньё — там всегда выбран
 * конкретный курс.
 *
 * Считается по урокам курса (после `mergeSubjectsWithProgress` каждый уже несёт
 * свой статус и балл), поэтому «Успеваемость» здесь — ровно тот же процент, что
 * на вкладке курса в треке. Звёзды берутся из карты прогресса по ключам
 * `${lessonId}-hard`: у самого урока такого поля нет.
 */
export function computeSubjectStats(subject: Subject, progress: ProgressMap): StudentStats {
  const lessons = subject.modules.flatMap(m => m.lessons)
  const completed = lessons.filter(l => l.result ? l.result.passed : l.status === 'completed')
  // Сданное на проверку считаем наравне со зачтённым — балл ученик уже получил.
  const scored = lessons.filter(l => l.points != null)
  const totalPoints = scored.reduce((s, l) => s + (l.points ?? 0), 0)
  const avgScore = scored.length > 0 ? Math.round(totalPoints / scored.length) : 0
  const totalTasks = lessons.length
  const performance = totalTasks > 0 ? Math.round((completed.length / totalTasks) * 100) : 0
  const stars = lessons.filter(l => progress[`${l.id}-hard`]?.status === 'completed').length

  return {
    performance,
    completedTasks: completed.length,
    totalTasks,
    avgScore,
    // Серия — общая, не по курсу: «занимался N дней подряд» — свойство человека,
    // а ключи дневника тренажёра не обязаны совпадать с id курса.
    streak: streakDays(),
    totalPoints,
    stars,
  }
}

// ─── Content tables (quiz, facts, memes, reactions) ──────────────────────────

export async function fetchQuizQuestions(): Promise<QuizQuestion[]> {
  // Inner lesson join and existing RLS restrict authored widgets to this student's courses.
  const [widgetsResult, { data, error }] = await Promise.all([
    supabase.from('widgets').select('id, title, type, items, lessons!inner(id)').in('type', ['quiz', 'qod']),
    supabase.from('quiz_questions').select('id, title, subject, answers').order('created_at', { ascending: true }),
  ])
  if (widgetsResult.error) reportDbError('fetchAuthoredWidgetTasks', widgetsResult.error)
  let authored: QuizQuestion[] = []
  if (widgetsResult.data?.length) {
    const { quizQuestionsFromWidgets } = await import('./widgetTasks')
    authored = await quizQuestionsFromWidgets(widgetsResult.data as Array<{ id: string; title: string; type: string; items: TaskWidgetItem[] }>)
  }

  if (error) reportDbError('fetchQuizQuestions', error)
  if (error || !data || data.length === 0) return authored
  return [...authored, ...(data as Array<{ id: string; title: string; subject: string; answers: QuizAnswer[] }>).map(r => ({
    id: r.id,
    title: r.title,
    subject: r.subject,
    answers: r.answers,
  }))]
}

export async function fetchScienceFacts(): Promise<ScienceFact[]> {
  const { data, error } = await supabase
    .from('science_facts')
    .select('id, subject, emoji, body, gradient, image')
    .order('created_at', { ascending: true })

  if (error) reportDbError('fetchScienceFacts', error)
  if (error || !data || data.length === 0) return []
  return (data as Array<{ id: string; subject: string; emoji: string; body: string; gradient: string; image: string }>).map(r => ({
    id: r.id,
    subject: r.subject as 'Химия' | 'Биология',
    emoji: r.emoji,
    text: r.body,
    gradient: r.gradient,
    image: r.image,
  }))
}

export async function fetchScienceMemes(): Promise<ScienceMeme[]> {
  const { data, error } = await supabase
    .from('science_memes')
    .select('id, subject, emoji, setup, punchline, gradient')
    .order('created_at', { ascending: true })

  if (error) reportDbError('fetchScienceMemes', error)
  if (error || !data || data.length === 0) return []
  return data as ScienceMeme[]
}

/**
 * Предмет ученика из его строки `students`: предмет группы или карточки 1:1,
 * иначе собственная колонка `subject` (вариант Б, миграция 20261108130000).
 * Терпит базу без колонки и закрытую RLS: любой отказ — null, главная просто
 * не получит запасного предмета. Тихо, без reportDbError: это необязательный
 * слой поверх курсов.
 */
export async function fetchStudentOwnSubjects(studentId: string): Promise<string[]> {
  if (!studentId) return []
  const read = (plural: boolean) => supabase.from('students')
    .select(`subject, groups(subject)${plural ? ', subjects' : ''}`).eq('id', studentId).maybeSingle()
  let result = await read(true)
  if (result.error?.code === '42703') result = await read(false)
  if (!result.error) {
    const row = result.data as { subject?: string | null; subjects?: string[] | null; groups?: { subject?: string | null } | null } | null
    return resolveStudentSubjects({ groupSubject: row?.groups?.subject, ownSubject: row?.subject, ownSubjects: row?.subjects })
  }
  // Legacy RLS/relations may deny the group join; keep the existing scalar fallback.
  let own = await supabase.from('students').select('subject, subjects').eq('id', studentId).maybeSingle()
  if (own.error?.code === '42703') own = await supabase.from('students').select('subject').eq('id', studentId).maybeSingle()
  if (own.error) return []
  const row = own.data as { subject?: string | null; subjects?: string[] | null } | null
  return resolveStudentSubjects({ ownSubject: row?.subject, ownSubjects: row?.subjects })
}

export async function fetchStudentOwnSubject(studentId: string): Promise<string | null> {
  return (await fetchStudentOwnSubjects(studentId))[0] ?? null
}

export async function fetchCourseReactions(): Promise<CourseReaction[]> {
  const { data, error } = await supabase
    .from('course_reactions')
    .select('id, equation, name, lesson, module, emoji, gradient, paragraph')
    .order('created_at', { ascending: true })

  if (error) reportDbError('fetchCourseReactions', error)
  if (error || !data || data.length === 0) return []
  return data as CourseReaction[]
}

// ─── Catalog utilities (pure, work with live subjects) ───────────────────────

export function resolveScheduleLesson(
  s: ScheduleLesson,
  subjects: Subject[],
): { subjectId: string | null; lesson: Lesson | null } {
  // Linked events must never drift to a similarly named lesson in another course.
  if (s.lessonId) {
    for (const subject of subjects) {
      const match = subject.modules.flatMap(module => module.lessons).find(lesson =>
        lesson.dbId === s.lessonId && (s.kind === 'rec' ? lesson.nodeType === 'rec' || !lesson.nodeType : lesson.nodeType !== 'rec'))
      if (match) return { subjectId: subject.id, lesson: match }
    }
    return { subjectId: null, lesson: null }
  }
  // Several courses can share the same subject name (e.g. two "Химия"
  // courses), so a name→id map would collapse them and resolve to the wrong
  // course. Search every course whose name matches instead.
  const wantSubject = s.subject.toLowerCase().trim()
  const candidates = subjects.filter(su => su.name.toLowerCase().trim() === wantSubject)
  const pool = candidates.length > 0 ? candidates : subjects
  const fallbackSubjectId = candidates[0]?.id ?? null

  const wantTitle = s.lessonTitle.toLowerCase().trim()
  const isRec = s.kind === 'rec'

  for (const subject of pool) {
    const all = subject.modules.flatMap(m => m.lessons)
    // A diverged recording/lesson pair shares a title AND number, so every match
    // must respect the node kind.
    const kindOk = (l: Lesson) => isRec ? l.nodeType === 'rec' : l.nodeType !== 'rec'
    // Exact title is the strongest signal: schedule_lessons has no stable lesson
    // ref, and its lesson_number has historically drifted from lessons.lesson_number
    // (0- vs 1-based), so trusting the number first misrouted status to the wrong
    // lesson. Order: exact title → number → fuzzy title.
    const byTitleExact = wantTitle
      ? all.find(l => kindOk(l) && l.title.toLowerCase().trim() === wantTitle)
      : undefined
    const byNumber = all.find(l => kindOk(l) && l.number === s.lessonNumber)
    const byTitleFuzzy = wantTitle
      ? all.find(l => {
          const t = l.title.toLowerCase().trim()
          return kindOk(l) && (t.includes(wantTitle) || wantTitle.includes(t))
        })
      : undefined
    const match = byTitleExact ?? byNumber ?? byTitleFuzzy
    if (match) return { subjectId: subject.id, lesson: match }
  }
  return { subjectId: fallbackSubjectId, lesson: null }
}

export function findChemistryLessonByTitle(
  title: string,
  subjects: Subject[],
): { lesson: Lesson; moduleId: number } | null {
  const subject = subjects.find(s => s.id === 'chemistry')
  if (!subject) return null
  const want = title.trim().toLowerCase()
  for (const m of subject.modules) {
    const lesson = m.lessons.find(l => l.title.toLowerCase() === want)
    if (lesson) return { lesson, moduleId: m.id }
  }
  for (const m of subject.modules) {
    const lesson = m.lessons.find(l => {
      const t = l.title.toLowerCase()
      return t.includes(want) || want.includes(t)
    })
    if (lesson) return { lesson, moduleId: m.id }
  }
  return null
}

// ─── Teacher: student active courses ─────────────────────────────────────────
export interface StudentCourseInfo {
  id: string
  title: string
  subject: string
  totalLessons: number
  completedLessons: number
}

export async function fetchStudentActiveCourses(
  studentId: string,
  groupId: string,
): Promise<StudentCourseInfo[]> {
  const orClause = groupId
    ? `student_ids.cs.{${studentId}},group_ids.cs.{${groupId}}`
    : `student_ids.cs.{${studentId}}`

  const { data: courses } = await supabase
    .from('courses')
    .select('id, title, subject')
    .or(orClause)

  if (!courses || courses.length === 0) return []

  const results: StudentCourseInfo[] = []
  for (const course of courses) {
    const { data: lessonRefs } = await supabase
      .from('lessons')
      .select('short_id')
      .eq('course_id', course.id)
      .not('short_id', 'is', null)

    const shortIds = (lessonRefs ?? []).map((l: any) => l.short_id as string)
    const totalLessons = shortIds.length

    let completedLessons = 0
    if (shortIds.length > 0) {
      const { count } = await supabase
        .from('lesson_progress')
        .select('id', { count: 'exact', head: true })
        .eq('student_id', studentId)
        .in('status', ['done', 'submitted'])
        .in('lesson_ref', shortIds)
      completedLessons = count ?? 0
    }

    results.push({
      id: course.id,
      title: course.title,
      subject: course.subject ?? '',
      totalLessons,
      completedLessons,
    })
  }

  return results
}

// ─── Teacher: student HW history ─────────────────────────────────────────────
export interface StudentHwItem {
  title: string
  date: string
  score: number
  maxScore: number
  returned: boolean
}

export async function fetchStudentHwHistory(studentId: string): Promise<StudentHwItem[]> {
  // Назначенные ДЗ живут в lesson_progress под ключом `hw-<id>` (баллы 0–100).
  // Берём проверенные (принято/возвращено), названия — из homework по id.
  const { data } = await supabase
    .from('lesson_progress')
    .select('updated_at, status, score, lesson_ref')
    .eq('student_id', studentId)
    .like('lesson_ref', 'hw-%')
    .not('lesson_ref', 'like', '%-hard')
    .in('status', ['completed', 'returned'])
    .order('updated_at', { ascending: false })
    .limit(20)

  if (!data || data.length === 0) return []

  const hwIds = [...new Set((data as any[]).map(r => (r.lesson_ref as string).slice(3)))]
  const { data: hws } = await supabase.from('homework').select('id, title').in('id', hwIds)
  const titleById = new Map((hws ?? []).map((h: any) => [h.id, h.title]))

  return (data as any[]).map(row => {
    const hwId = (row.lesson_ref as string).slice(3)
    const dateObj = new Date(row.updated_at)
    const dateStr = dateObj.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')
    return {
      title: titleById.get(hwId) ?? `${t('ДЗ')} #${hwId.slice(0, 6)}`,
      date: dateStr,
      score: row.score ?? 0,
      maxScore: 100,
      returned: row.status === 'returned',
    }
  })
}

// ─── Teacher: student lesson attendance history ───────────────────────────────
export interface StudentLessonItem {
  date: string
  topic: string
  attended: boolean
}

export async function fetchStudentLessonHistory(studentId: string, groupId: string): Promise<StudentLessonItem[]> {
  const { data: attendance } = await supabase
    .from('lesson_attendance')
    .select('lesson_date, present, group_id')
    .eq('student_id', studentId)
    .order('lesson_date', { ascending: false })
    .limit(20)

  if (!attendance || attendance.length === 0) return []

  const dates = attendance.map((a: any) => a.lesson_date as string)
  const { data: scheduled } = await supabase
    .from('schedule_lessons')
    .select('date, lesson_title')
    .eq('group_id', groupId)
    .in('date', dates)

  const topicByDate = new Map<string, string>()
  for (const s of (scheduled ?? []) as any[]) {
    topicByDate.set(s.date, s.lesson_title)
  }

  return (attendance as any[]).map(a => {
    const dateObj = new Date(a.lesson_date)
    const dateStr = dateObj.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')
    return {
      date: dateStr,
      topic: topicByDate.get(a.lesson_date) ?? a.lesson_date,
      attended: a.present ?? false,
    }
  })
}

// ─── Teacher: score dynamics (avg HW score per submission) ───────────────────
export async function fetchStudentScoreDynamics(studentId: string): Promise<number[]> {
  // Динамика баллов по назначенным ДЗ (lesson_progress `hw-<id>`, 0–100),
  // только принятые работы, по возрастанию времени.
  const { data } = await supabase
    .from('lesson_progress')
    .select('score, updated_at, lesson_ref')
    .eq('student_id', studentId)
    .like('lesson_ref', 'hw-%')
    .not('lesson_ref', 'like', '%-hard')
    .eq('status', 'completed')
    .order('updated_at', { ascending: true })
    .limit(20)

  if (!data || data.length === 0) return []
  return (data as any[]).map(row => Math.max(0, Math.min(100, row.score ?? 0)))
}

// ─── Teacher: trainer topic sections from confidence_log ─────────────────────
export interface TrainerSection {
  section: string
  correct: number
  total: number
}

export interface WrongTask {
  id: number
  topic: string
  line: number
}

export async function fetchStudentTrainerSections(
  studentId: string,
  authUserId: string | null | undefined,
  signal: AbortSignal,
): Promise<TrainerSection[]> {
  // confidence_log.student_id is TEXT — may be auth_user_id or student UUID
  const ids = [studentId]
  if (authUserId && authUserId !== studentId) ids.push(authUserId)

  const { data } = await supabase
    .from('confidence_log')
    .select('source, correct')
    .in('student_id', ids)
    .abortSignal(signal)

  if (!data || data.length === 0) return []

  const bySource = new Map<string, { correct: number; total: number }>()
  for (const row of data as any[]) {
    const key = row.source ?? t('Другое')
    if (!bySource.has(key)) bySource.set(key, { correct: 0, total: 0 })
    const s = bySource.get(key)!
    s.total++
    if (row.correct) s.correct++
  }

  return Array.from(bySource.entries()).map(([section, { correct, total }]) => ({ section, correct, total }))
}

export async function fetchStudentWrongTasks(
  studentId: string,
  authUserId: string | null | undefined,
  signal: AbortSignal,
): Promise<WrongTask[]> {
  const ids = [studentId]
  if (authUserId && authUserId !== studentId) ids.push(authUserId)

  const { data } = await supabase
    .from('confidence_log')
    .select('id, subject, source')
    .in('student_id', ids)
    .eq('correct', false)
    .limit(10)
    .abortSignal(signal)

  if (!data || data.length === 0) return []

  return (data as any[]).map((row, i) => ({
    id: typeof row.id === 'number' ? row.id : i + 1000,
    topic: row.source ?? row.subject ?? t('Неизвестная тема'),
    line: 0,
  }))
}

// ─── Teacher: trainer activity heatmap (last 28 days) ────────────────────────
export async function fetchStudentActivity(
  studentId: string,
  authUserId: string | null | undefined,
  signal: AbortSignal,
): Promise<number[]> {
  const ids = [studentId]
  if (authUserId && authUserId !== studentId) ids.push(authUserId)

  const since = new Date()
  since.setDate(since.getDate() - 27)
  since.setHours(0, 0, 0, 0)

  const { data } = await supabase
    .from('confidence_log')
    .select('created_at')
    .in('student_id', ids)
    .gte('created_at', since.toISOString())
    .abortSignal(signal)

  // Build a map: YYYY-MM-DD → count
  const counts = new Map<string, number>()
  for (const row of (data ?? []) as any[]) {
    const day = new Date(row.created_at).toISOString().slice(0, 10)
    counts.set(day, (counts.get(day) ?? 0) + 1)
  }

  // Return array of 28 heat levels (0–3), index 0 = oldest day
  return Array.from({ length: 28 }, (_, i) => {
    const d = new Date(since)
    d.setDate(since.getDate() + i)
    const key = d.toISOString().slice(0, 10)
    const n = counts.get(key) ?? 0
    if (n === 0) return 0
    if (n <= 5) return 1
    if (n <= 15) return 2
    return 3
  })
}

// ─── Teacher: unique trainer session days (activity days count) ───────────────
export async function fetchStudentSessionDays(
  studentId: string,
  authUserId: string | null | undefined,
  signal: AbortSignal,
): Promise<number> {
  const ids = [studentId]
  if (authUserId && authUserId !== studentId) ids.push(authUserId)

  const { data } = await supabase
    .from('confidence_log')
    .select('created_at')
    .in('student_id', ids)
    .abortSignal(signal)

  const days = new Set(
    (data ?? []).map((row: any) => new Date(row.created_at).toISOString().slice(0, 10))
  )
  return days.size
}
