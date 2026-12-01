// Ученики курса в записи — те, кто учится в своём темпе (вариант A,
// Figma «Искра» стр. 44, docs/analysis/self-paced-learners-2026-12-01.md).
//
// Кто это: строки students(source='purchase') автора курса без группы,
// с правом course_entitlements — по ссылке (source='link') или из Витрины.
// В «Группах», посещаемости, финансах и лимите тарифа их нет (useGroups
// их скрывает) — и не должно быть. Здесь их собираем отдельным чтением:
// никакой записи, никакой новой схемы. Хватает того, что учитель и так
// видит по RLS: права своих курсов, своих учеников и их lesson_progress.
//
// Этап воронки считается сам — по активности, без ручных отметок.

import { supabase } from './supabase'
import { getOwnerId } from './owner'
import { withCompletion, type VideoWatch } from './videoProgress'

export type LearnerStage = 'not_started' | 'active' | 'stuck' | 'gone' | 'done'
export const STAGE_ORDER: LearnerStage[] = ['not_started', 'active', 'stuck', 'gone', 'done']
/** Порядок показа в списке: сначала те, кому нужен учитель. */
export const STAGE_ATTENTION: LearnerStage[] = ['stuck', 'active', 'not_started', 'gone', 'done']
export const STAGE_LABEL: Record<LearnerStage, string> = {
  not_started: 'Не начали', active: 'Идут', stuck: 'Застряли', gone: 'Пропали', done: 'Закончили',
}
export const STAGE_HINT: Record<LearnerStage, string> = {
  not_started: 'ни одного урока', active: 'были за 7 дней', stuck: '7–30 дней тишины', gone: 'больше 30 дней', done: 'весь курс',
}
/** Пороги тишины, дней. */
export const STUCK_AFTER = 7
export const GONE_AFTER = 30

export type LearnerSource = 'link' | 'catalog' | 'manual'

export interface SPLesson { id: string; ref: string; title: string; moduleIndex: number; index: number }
export interface SPModule { id: string | null; label: string; lessons: SPLesson[] }
export interface SPCourse { id: string; shortId: string; title: string; modules: SPModule[]; lessons: SPLesson[] }

export type HwMark = 'passed' | 'pending' | 'returned'
export interface ModuleCell { done: number; touched: number; total: number; hw: HwMark | null; current: boolean }

export interface SPLearner {
  studentId: string
  courseId: string
  name: string
  email: string | null
  source: LearnerSource
  joinedAt: string
  /** Последняя активность: lesson_progress или вход в Искру. ISO или null. */
  lastActivity: string | null
  daysIdle: number | null
  done: number
  percent: number
  current: SPLesson | null
  stage: LearnerStage
  /** Самое старое ДЗ, ждущее проверки: когда сдано. */
  hwPendingSince: string | null
  /** ДЗ на доработке: когда вернули. */
  hwReturnedSince: string | null
  modules: ModuleCell[]
}

export interface SelfPacedData { courses: SPCourse[]; learners: SPLearner[] }

export interface ProgressRow { student_id: string; lesson_ref: string; status: string | null; updated_at: string | null; video?: Partial<VideoWatch> | null }

const DAY = 86_400_000

/** students.last_visit бывает «ДД.ММ.ГГГГ» или ISO. */
export function parseVisit(v: string | null | undefined): number | null {
  if (!v || v === '—') return null
  const m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(v)
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime()
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : null
}

function sourceOf(s: string): LearnerSource {
  return s === 'link' ? 'link' : s === 'manual' || s === 'admin' ? 'manual' : 'catalog'
}

/**
 * Свести прогресс одного ученика по одному курсу. Чистая функция — её
 * проверяет scripts/checkSelfPaced.mjs и стенд ?selfPacedDemo=1.
 */
export function summarizeLearner(
  course: SPCourse,
  base: { studentId: string; name: string; email: string | null; source: LearnerSource; joinedAt: string; lastVisit: string | null },
  rows: ProgressRow[],
  now = Date.now(),
): SPLearner {
  const byRef = new Map(course.lessons.map(l => [l.ref, l]))
  const done = new Set<string>()
  const touched = new Set<string>()
  const hw = new Map<string, { mark: HwMark; at: string | null }>()
  let last = parseVisit(base.lastVisit)
  let pendingSince: string | null = null
  let returnedSince: string | null = null
  for (const row of rows) {
    const ref = row.lesson_ref
    const isVideo = ref.startsWith('video-')
    const lessonRef = isVideo ? ref.slice(6) : ref.endsWith('-hard') ? ref.slice(0, -5) : ref
    const lesson = byRef.get(lessonRef)
    if (!lesson) continue
    const at = row.updated_at ? Date.parse(row.updated_at) : NaN
    if (Number.isFinite(at) && (last === null || at > last)) last = at
    if (isVideo) {
      touched.add(lesson.ref)
      const w = row.video
      if (w && withCompletion({ position: 0, duration: 0, ranges: [], completed: false, updatedAt: '', ...w } as VideoWatch).completed) done.add(lesson.ref)
      continue
    }
    const status = row.status ?? 'locked'
    if (status === 'locked') continue
    touched.add(lesson.ref)
    if (status === 'completed') done.add(lesson.ref)
    const mark: HwMark | null = status === 'completed' ? 'passed' : status === 'submitted' ? 'pending' : status === 'returned' ? 'returned' : null
    if (mark) {
      const prev = hw.get(lesson.ref)
      // Самое «тревожное» состояние урока побеждает: доработка > ждёт > зачтено.
      const rank = (m: HwMark) => (m === 'returned' ? 2 : m === 'pending' ? 1 : 0)
      if (!prev || rank(mark) > rank(prev.mark)) hw.set(lesson.ref, { mark, at: row.updated_at })
      if (mark === 'pending' && row.updated_at && (!pendingSince || row.updated_at < pendingSince)) pendingSince = row.updated_at
      if (mark === 'returned' && row.updated_at && (!returnedSince || row.updated_at < returnedSince)) returnedSince = row.updated_at
    }
  }
  let current: SPLesson | null = null
  for (const l of course.lessons) if (touched.has(l.ref)) current = l
  const modules: ModuleCell[] = course.modules.map((m, mi) => {
    let d = 0, tch = 0
    let mark: HwMark | null = null
    for (const l of m.lessons) {
      if (done.has(l.ref)) d++
      if (touched.has(l.ref)) tch++
      const h = hw.get(l.ref)?.mark
      if (h === 'returned' || (h === 'pending' && mark !== 'returned') || (h === 'passed' && !mark)) mark = h
    }
    return { done: d, touched: tch, total: m.lessons.length, hw: mark, current: current?.moduleIndex === mi }
  })
  const total = course.lessons.length
  const doneCount = done.size
  const daysIdle = last === null ? null : Math.max(0, Math.floor((now - last) / DAY))
  const returnedIdle = returnedSince ? Math.floor((now - Date.parse(returnedSince)) / DAY) : 0
  const noOpenWork = !pendingSince && !returnedSince
  let stage: LearnerStage
  if (!touched.size) stage = 'not_started'
  else if (total > 0 && noOpenWork && (doneCount >= total || current?.index === total - 1)) stage = 'done'
  else if (daysIdle !== null && daysIdle > GONE_AFTER) stage = 'gone'
  else if ((daysIdle !== null && daysIdle > STUCK_AFTER) || returnedIdle > STUCK_AFTER) stage = 'stuck'
  else stage = 'active'
  return {
    studentId: base.studentId, courseId: course.id, name: base.name, email: base.email, source: base.source, joinedAt: base.joinedAt,
    lastActivity: last === null ? null : new Date(last).toISOString(), daysIdle,
    done: doneCount, percent: total ? Math.round((doneCount / total) * 100) : 0,
    current, stage, hwPendingSince: pendingSince, hwReturnedSince: returnedSince, modules,
  }
}

/** Порядок в списке: этап по вниманию, внутри — дольше всех молчит выше. */
export function sortLearners(list: SPLearner[]): SPLearner[] {
  return [...list].sort((a, b) =>
    STAGE_ATTENTION.indexOf(a.stage) - STAGE_ATTENTION.indexOf(b.stage)
    || (b.daysIdle ?? -1) - (a.daysIdle ?? -1)
    || a.name.localeCompare(b.name, 'ru'))
}

export function stageCounts(list: SPLearner[]): Record<LearnerStage, number> {
  const c = { not_started: 0, active: 0, stuck: 0, gone: 0, done: 0 }
  for (const l of list) c[l.stage]++
  return c
}

/** «сегодня», «вчера», «9 дн. назад», «входа не было». */
export function idleLabel(l: Pick<SPLearner, 'daysIdle'>): string {
  if (l.daysIdle === null) return 'входа не было'
  if (l.daysIdle === 0) return 'сегодня'
  if (l.daysIdle === 1) return 'вчера'
  return `${l.daysIdle} дн. назад`
}

export function waitLabel(since: string, now = Date.now()): string {
  const h = Math.max(0, Math.floor((now - Date.parse(since)) / 3_600_000))
  return h < 24 ? `${Math.max(1, h)} ч` : `${Math.floor(h / 24)} д`
}

// ── Загрузка ────────────────────────────────────────────────────────────────

async function chunked<T>(ids: string[], size: number, run: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += size) out.push(...await run(ids.slice(i, i + size)))
  return out
}

async function pages<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data: raw, error } = await build(from, from + 999)
    if (error) throw new Error(error.message)
    const data = raw as T[] | null
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

/**
 * Слушатели всех курсов учителя. Пусто — если по ссылке и из Витрины ещё
 * никто не пришёл (тогда «В записи» в «Группах» не показывается).
 */
export async function loadSelfPaced(): Promise<SelfPacedData> {
  if (import.meta.env.DEV && typeof location !== 'undefined' && /[?&]selfPacedDemo=1/.test(location.search + location.hash)) {
    return (await import('./selfPacedDemo')).selfPacedDemo()
  }
  const owner = await getOwnerId()
  if (!owner) return { courses: [], learners: [] }
  const { data: own, error: ownErr } = await supabase.from('courses').select('id, short_id, title').eq('created_by', owner)
  if (ownErr) throw new Error(ownErr.message)
  const ownIds = (own ?? []).map(c => c.id as string)
  if (!ownIds.length) return { courses: [], learners: [] }
  type Ent = { id: string; course_id: string; student_id: string; source: string; access: string; granted_at: string }
  const ents = await chunked<Ent>(ownIds, 100, async part => pages<Ent>((from, to) => supabase.from('course_entitlements')
    .select('id, course_id, student_id, source, access, granted_at').in('course_id', part).is('revoked_at', null)
    .order('granted_at').range(from, to)))
  if (!ents.length) return { courses: [], learners: [] }
  const studentIds = [...new Set(ents.map(e => e.student_id))]
  type Stu = { id: string; name: string; email: string | null; last_visit: string | null }
  const students = await chunked<Stu>(studentIds, 100, async part => {
    const { data, error } = await supabase.from('students').select('id, name, email, last_visit').in('id', part).eq('created_by', owner)
    if (error) throw new Error(error.message)
    return (data ?? []) as Stu[]
  })
  const studentById = new Map(students.map(s => [s.id, s]))
  const courseIds = [...new Set(ents.filter(e => studentById.has(e.student_id)).map(e => e.course_id))]
  if (!courseIds.length) return { courses: [], learners: [] }
  type Mod = { id: string; course_id: string; label: string | null; position: number | null }
  type Les = { id: string; short_id: string | null; course_id: string; title: string | null; position: number | null; module_id: string | null }
  const [mods, lessons, progress] = await Promise.all([
    pages<Mod>((from, to) => supabase.from('course_modules').select('id, course_id, label, position').in('course_id', courseIds).order('position').range(from, to)),
    pages<Les>((from, to) => supabase.from('lessons').select('id, short_id, course_id, title, position, module_id').in('course_id', courseIds).order('position').range(from, to)),
    chunked<ProgressRow>([...studentById.keys()], 50, async part => pages<ProgressRow>((from, to) => supabase.from('lesson_progress')
      .select('student_id, lesson_ref, status, updated_at, video:attachments->video').in('student_id', part).order('id').range(from, to))),
  ])
  const courses: SPCourse[] = courseIds.map(id => {
    const c = (own ?? []).find(x => x.id === id)!
    const cm = mods.filter(m => m.course_id === id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    const cl = lessons.filter(l => l.course_id === id)
    const modules: SPModule[] = cm.map(m => ({ id: m.id, label: m.label || 'Без названия', lessons: [] }))
    const loose: SPModule = { id: null, label: 'Без модуля', lessons: [] }
    const modIndex = new Map(cm.map((m, i) => [m.id, i]))
    for (const l of cl.sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
      const mi = l.module_id ? modIndex.get(l.module_id) : undefined
      ;(mi === undefined ? loose : modules[mi]).lessons.push({ id: l.id, ref: l.short_id || l.id, title: l.title || 'Урок', moduleIndex: 0, index: 0 })
    }
    if (loose.lessons.length) modules.push(loose)
    const flat: SPLesson[] = []
    modules.forEach((m, mi) => m.lessons.forEach(l => { l.moduleIndex = mi; l.index = flat.length; flat.push(l) }))
    return { id, shortId: (c.short_id as string) ?? '', title: (c.title as string) || 'Курс', modules: modules.filter(m => m.lessons.length), lessons: flat }
  }).map(c => {
    // Индексы модулей после отбрасывания пустых.
    c.modules.forEach((m, mi) => m.lessons.forEach(l => { l.moduleIndex = mi }))
    return c
  })
  const rowsByStudent = new Map<string, ProgressRow[]>()
  for (const r of progress) (rowsByStudent.get(r.student_id) ?? rowsByStudent.set(r.student_id, []).get(r.student_id)!).push(r)
  const learners: SPLearner[] = []
  for (const e of ents) {
    const s = studentById.get(e.student_id)
    const course = courses.find(c => c.id === e.course_id)
    if (!s || !course) continue
    learners.push(summarizeLearner(course, {
      studentId: s.id, name: s.name, email: s.email, source: sourceOf(e.source), joinedAt: e.granted_at, lastVisit: s.last_visit,
    }, rowsByStudent.get(s.id) ?? []))
  }
  return { courses: courses.filter(c => learners.some(l => l.courseId === c.id)), learners }
}

/**
 * «Напомнить»: уведомление в Искре со ссылкой на урок, где ученик
 * остановился (RPC teacher_nudge_learners, миграция 20261201123859).
 * Сервер сам не даёт напоминать одному ученику по курсу чаще раза в 3 дня.
 * Пока миграция не применена — 'unavailable', и интерфейс предлагает письмо.
 */
export async function nudgeLearners(courseId: string, learners: SPLearner[]): Promise<{ sent: number; skipped: number } | 'unavailable'> {
  const { data, error } = await supabase.rpc('teacher_nudge_learners', {
    p_course: courseId, p_students: learners.map(l => l.studentId), p_lesson_refs: learners.map(l => l.current?.ref ?? null),
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return 'unavailable'
    throw new Error(error.message)
  }
  const v = (data ?? {}) as { sent?: number; skipped?: number }
  return { sent: v.sent ?? 0, skipped: v.skipped ?? 0 }
}

/** Письмо выбранным: запасной путь «Напомнить» и кнопка «Написать». */
export function mailtoFor(learners: SPLearner[], course: SPCourse | undefined, reminder: boolean): string | null {
  const emails = [...new Set(learners.map(l => l.email).filter((e): e is string => !!e))]
  if (!emails.length) return null
  const subject = course ? `Курс «${course.title}»` : 'Курс в Искре'
  const where = learners.length === 1 && learners[0].current ? ` Вы остановились на уроке «${learners[0].current.title}».` : ''
  const body = reminder ? `Здравствуйте! Продолжим курс${course ? ` «${course.title}»` : ''}?${where} Он ждёт вас в Искре: https://iskra-study.ru` : ''
  const to = emails.length === 1 ? emails[0] : ''
  const bcc = emails.length > 1 ? `&bcc=${encodeURIComponent(emails.join(','))}` : ''
  return `mailto:${to}?subject=${encodeURIComponent(subject)}${bcc}${body ? `&body=${encodeURIComponent(body)}` : ''}`
}
