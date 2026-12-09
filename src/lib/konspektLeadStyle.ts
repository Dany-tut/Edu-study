import type { LeadStyle } from './konspekt'

/**
 * Оформление смысловых блоков конспекта по курсу (Figma стр. 45: A — заголовки,
 * B — карточки). Пока выбор задаётся в коде по short_id курса; настройка в
 * Конструкторе — следующий шаг (нужна колонка курса). Остальные курсы — как было.
 * «Бухгалтерия» — A: в уроках уже много карточек (выноски, истории, «Быстрее
 * с ИИ»), карточка на каждый абзац давала бы рябь.
 */
const COURSE_LEAD_STYLE: Record<string, LeadStyle> = {
  'acc-ru': 'headings',
}

export function courseLeadStyle(courseShortId?: string | null, lessonId?: string | null): LeadStyle {
  const byCourse = courseShortId ? COURSE_LEAD_STYLE[courseShortId] : undefined
  if (byCourse) return byCourse
  // Демо и стенд: курс узнаём по префиксу id урока («acc-ru-188»).
  const hit = lessonId ? Object.keys(COURSE_LEAD_STYLE).find(k => lessonId.startsWith(k + '-')) : undefined
  return hit ? COURSE_LEAD_STYLE[hit] : 'inline'
}
