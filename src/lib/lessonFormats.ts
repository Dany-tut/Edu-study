// Форматы занятий: групповые / 1 на 1 / поток (docs/analysis/lesson-formats-2026-12-17.md).
// Серверная часть — supabase/migrations/20261217103629_lesson_formats.sql.
import { supabase } from './supabase'

export type LessonFormat = 'group' | 'individual' | 'stream'

/** Формат курса. Колонка courses.format есть только у новых курсов: у старых
 *  выводим по составу, ничего в базе не дописывая. */
export function courseFormatOf(course: {
  format?: string | null
  groupIds?: string[] | null
  studentIds?: string[] | null
  hasLink?: boolean
  listed?: boolean
}): LessonFormat | null {
  if (course.format === 'group' || course.format === 'individual' || course.format === 'stream') return course.format
  if (course.listed || course.hasLink) return 'stream'
  if ((course.groupIds?.length ?? 0) > 0) return 'group'
  if ((course.studentIds?.length ?? 0) === 1) return 'individual'
  return null
}

export type QuickAddResult = {
  course_id: string
  course_short_id: string
  course_title: string
  created_course: boolean
  lesson_id: string
  lesson_short_id: string
  lesson_number: number
  schedule_id: string | null
}

export type SeriesResult = {
  created: number
  skipped: number
  course_id: string | null
  course_title: string | null
  created_course: boolean
  first_schedule_id: string | null
  items: QuickAddResult[]
}

type Target = { group?: string | null; student?: string | null }

/** DD.MM.YYYY → YYYY-MM-DD; иначе как есть. */
export function isoFromDot(date: string): string {
  const p = date.split('.')
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : date
}

/** Понятный текст вместо кода сервера. */
export function lessonFormatError(error: { message?: string } | null | undefined): string {
  const m = error?.message ?? ''
  if (m.includes('ISKRA_SLOT_TAKEN')) return 'В это время у ученика или группы уже есть урок.'
  if (m.includes('ISKRA_SLOT_HAS_LESSON')) return 'У этого занятия урок уже есть — обновите страницу.'
  if (m.includes('ISKRA_TARGET_NOT_OWNED')) return 'Эта группа или ученик недоступны.'
  if (m.includes('ISKRA_COURSE_NOT_FOR_TARGET')) return 'Курс не выдан этой группе или ученику.'
  if (m.includes('ISKRA_TIME_REQUIRED')) return 'Укажите время урока.'
  if (m.includes('ISKRA_RANGE_INVALID')) return 'Проверьте даты серии: «до» не раньше начала и не дальше 200 дней.'
  if (m.includes('ISKRA_SERIES_TOO_LONG')) return 'За раз можно расписать до 60 уроков.'
  if (m.includes('ISKRA_WEEKDAYS_REQUIRED')) return 'Выберите дни недели.'
  return 'Не удалось создать урок — попробуйте ещё раз.'
}

/** Урок с содержимым и строкой календаря. Для 1 на 1 папка создаётся сама. */
export async function quickAddLesson(args: Target & {
  date?: string | null; timeStart?: string | null; timeEnd?: string | null
  title?: string | null; course?: string | null; schedule?: string | null
}): Promise<QuickAddResult> {
  const { data, error } = await supabase.rpc('lesson_quick_add', {
    p_group: args.group ?? null, p_student: args.student ?? null,
    p_date: args.date ?? null, p_time_start: args.timeStart || null, p_time_end: args.timeEnd || null,
    p_title: args.title ?? null, p_course: args.course ?? null, p_schedule: args.schedule ?? null,
  })
  if (error || !data) throw new Error(lessonFormatError(error))
  return data as QuickAddResult
}

/** «Расписать до…»: уроки по дням недели (1 = пн … 7 = вс). */
export async function addLessonSeries(args: Target & {
  weekdays: number[]; timeStart: string; timeEnd?: string | null
  from: string; until: string; course?: string | null
}): Promise<SeriesResult> {
  const { data, error } = await supabase.rpc('lesson_series_add', {
    p_group: args.group ?? null, p_student: args.student ?? null,
    p_weekdays: args.weekdays, p_time_start: args.timeStart, p_time_end: args.timeEnd || null,
    p_from: args.from, p_until: args.until, p_course: args.course ?? null,
  })
  if (error || !data) throw new Error(lessonFormatError(error))
  return data as SeriesResult
}

/** ISO-день недели (1 = пн … 7 = вс) для DD.MM.YYYY. */
export function isoWeekdayOfDot(date: string): number | null {
  const p = date.split('.')
  if (p.length !== 3) return null
  const d = new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]))
  if (Number.isNaN(d.getTime())) return null
  return ((d.getDay() + 6) % 7) + 1
}

/** Последний день текущего месяца, DD.MM.YYYY — «до конца месяца» по умолчанию. */
export function endOfMonthDot(from: string): string {
  const p = from.split('.')
  const d = p.length === 3 ? new Date(Number(p[2]), Number(p[1]), 0) : new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}
