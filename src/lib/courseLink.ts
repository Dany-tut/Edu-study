// Запись на курс по закрытой ссылке (вариант A, Figma «Искра» стр. 40).
//
// Учитель включает ссылку во вкладке «Ученики» редактора курса; человек
// открывает #/c/<token>, входит (Яндекс / VK / почта) и сразу получает курс
// или оставляет заявку. Сервер: миграция 20261201120000_course_join_links.
// Механика доступа общая с площадкой (course_entitlements, source='link').

import { supabase } from './supabase'
import { PD_CONSENT_VERSION } from './catalog'

export type LinkState = 'open' | 'closed' | 'expired' | 'full' | 'not_found'
export type LinkAccessMode = 'full' | 'by_date'

export type CourseLinkInfo = {
  state: LinkState
  title?: string
  subject?: string
  subtitle?: string
  outcomes?: string[]
  cover_tone?: string
  category?: string
  content_checked_on?: string | null
  author?: string
  modules?: number
  lessons?: number
  needs_approval?: boolean
  viewer?: { signed_in: boolean; is_owner: boolean; access: 'none' | 'preview' | 'full'; request_status: 'requested' | 'accepted' | 'declined' | null }
}

export type CourseLinkJoinResult = {
  access: 'none' | 'preview' | 'full'
  request_status: 'requested' | null
  student: { id: string; name: string; groupId: string }
  course_short_id: string | null
}

export type CourseJoinLink = {
  id: string
  course_id: string
  token: string
  label: string
  enabled: boolean
  access_mode: LinkAccessMode
  max_seats: number | null
  expires_at: string | null
  needs_approval: boolean
  created_at: string
  /** Из сводки: состояние и сколько пришло / ждёт по этой ссылке. */
  state?: LinkState
  learners?: number
  waiting?: number
}

type Person = { student_id: string; name: string; email: string | null; phone: string | null; link_id: string | null; link_label: string | null }
export type CourseLinkLearner = Person & { entitlement_id: string; granted_at: string; access_mode: string | null }
export type CourseLinkRequest = Person & { id: string; created_at: string }
export type CourseLinkOverview = { links: CourseJoinLink[]; learners: CourseLinkLearner[]; requests: CourseLinkRequest[] }

/** Хэш-маршрут страницы записи: #/c/<token>. */
export const COURSE_LINK_ROUTE = /^#\/c\/([A-Za-z0-9]{10,40})(?:[?/].*)?$/

export function parseCourseLinkHash(hash: string): string | null {
  return COURSE_LINK_ROUTE.exec(hash)?.[1] ?? null
}

/** Ссылка, которую учитель раздаёт ученикам: короткая https://iskra-study.ru/c/<токен>
 *  без «#». Часть после «#» до сервера не доходит, и мессенджеры не могли бы
 *  показать карточку с названием курса; /c/<токен> отдаёт служба iskra-course-card
 *  на iskra-study.ru (docs/infra/setup-course-card.sh), а без неё страницу
 *  уводит на #/c/<токен> main.tsx. Домен шаринга один — основной для РФ, даже
 *  если учитель открыл Искру на edu-study-app.vercel.app. Старые /#/c/… работают. */
export const COURSE_LINK_ORIGIN = 'https://iskra-study.ru'
export function courseLinkUrl(token: string): string {
  const local = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
  return `${local ? window.location.origin : COURSE_LINK_ORIGIN}/c/${token}`
}

/** Короткая подпись ссылки без протокола — для поля в карточке. */
export function courseLinkLabel(token: string): string {
  return courseLinkUrl(token).replace(/^https?:\/\//, '')
}

/** Стенд без базы (только dev): #/c/<token>?linkDemo=1[&state=full|closed|…][&approval=1][&requested=1]. */
export const COURSE_LINK_DEMO = import.meta.env.DEV && /[?&]linkDemo=1/.test(location.search + location.hash)
function demoInfo(): CourseLinkInfo {
  const q = new URLSearchParams((location.search + '&' + (location.hash.split('?')[1] ?? '')).replace(/^\?/, ''))
  return {
    state: (q.get('state') as LinkState) || 'open', title: 'Бухгалтерия: Excel, 1С и закон на практике', subject: 'Бухгалтерия',
    subtitle: 'Excel, 1С и закон для практикующего бухгалтера — на рабочих ситуациях',
    outcomes: ['Чистить и сверять выгрузки в Excel за минуты, а не часы', 'Собирать отчёты и автоматизировать рутину через формулы и Power Query', 'Уверенно вести операции в 1С: первичка, банк, зарплата, налоги'],
    cover_tone: 'green', category: 'accounting', content_checked_on: null, author: 'Наталья', modules: 34, lessons: 335,
    needs_approval: q.get('approval') === '1',
    viewer: { signed_in: false, is_owner: false, access: 'none', request_status: q.get('requested') === '1' ? 'requested' : null },
  }
}

export async function fetchCourseLinkInfo(token: string): Promise<CourseLinkInfo> {
  if (COURSE_LINK_DEMO) return demoInfo()
  const { data, error } = await supabase.rpc('course_link_info', { p_token: token })
  if (error) throw new Error(courseLinkErrorRu(error.message))
  return (data ?? { state: 'not_found' }) as CourseLinkInfo
}

export async function joinCourseByLink(token: string, person: { name?: string; phone?: string } = {}): Promise<CourseLinkJoinResult> {
  const { data, error } = await supabase.rpc('course_link_join', {
    p_token: token, p_pd_version: PD_CONSENT_VERSION, p_name: person.name?.trim() || null, p_phone: person.phone?.trim() || null,
  })
  if (error) throw new Error(courseLinkErrorRu(error.message))
  return data as CourseLinkJoinResult
}

export async function fetchCourseLinkOverview(courseId: string): Promise<CourseLinkOverview> {
  const { data, error } = await supabase.rpc('course_links_overview', { p_course: courseId })
  if (error) throw new Error(courseLinkErrorRu(error.message))
  const v = (data ?? {}) as Partial<CourseLinkOverview>
  return { links: v.links ?? [], learners: v.learners ?? [], requests: v.requests ?? [] }
}

export type CourseLinkSettings = Pick<CourseJoinLink, 'label' | 'enabled' | 'access_mode' | 'max_seats' | 'expires_at' | 'needs_approval'>

export async function createCourseLink(courseId: string, s: CourseLinkSettings): Promise<CourseJoinLink> {
  const { data, error } = await supabase.rpc('course_link_create', {
    p_course: courseId, p_label: s.label, p_access_mode: s.access_mode,
    p_max_seats: s.max_seats, p_expires_at: s.expires_at, p_needs_approval: s.needs_approval,
  })
  if (error) throw new Error(courseLinkErrorRu(error.message))
  return data as CourseJoinLink
}

export async function updateCourseLink(linkId: string, s: CourseLinkSettings): Promise<CourseJoinLink> {
  const { data, error } = await supabase.rpc('course_link_update', {
    p_link: linkId, p_label: s.label, p_enabled: s.enabled, p_access_mode: s.access_mode,
    p_max_seats: s.max_seats, p_expires_at: s.expires_at, p_needs_approval: s.needs_approval,
  })
  if (error) throw new Error(courseLinkErrorRu(error.message))
  return data as CourseJoinLink
}

/** Удалить ссылку: она перестаёт работать, пришедшие по ней остаются. */
export async function archiveCourseLink(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('course_link_archive', { p_link: linkId })
  if (error) throw new Error(courseLinkErrorRu(error.message))
}

export async function decideCourseLinkRequest(requestId: string, decision: 'accepted' | 'declined'): Promise<void> {
  const { error } = await supabase.rpc('course_link_decide', { p_request: requestId, p_decision: decision })
  if (error) throw new Error(courseLinkErrorRu(error.message))
}

export async function setCourseLinkLearnerMode(entitlementId: string, mode: LinkAccessMode): Promise<void> {
  const { error } = await supabase.rpc('course_link_set_mode', { p_entitlement: entitlementId, p_mode: mode })
  if (error) throw new Error(courseLinkErrorRu(error.message))
}

/** Снять доступ пришедшему по ссылке. Строка права и прогресс остаются. */
export async function revokeCourseLinkLearner(entitlementId: string): Promise<void> {
  const { error } = await supabase.rpc('catalog_revoke', { p_entitlement: entitlementId })
  if (error) throw new Error(courseLinkErrorRu(error.message))
}

export function courseLinkStateRu(state: LinkState): string {
  switch (state) {
    case 'closed': return 'Запись по этой ссылке закрыта.'
    case 'expired': return 'Срок записи по этой ссылке закончился.'
    case 'full': return 'Места на курсе закончились.'
    case 'not_found': return 'Ссылка не найдена или её заменили на новую.'
    default: return ''
  }
}

export function courseLinkErrorRu(message: string): string {
  if (/LINK_SIGN_IN_REQUIRED/.test(message)) return 'Войдите, чтобы записаться на курс.'
  if (/LINK_CONSENT_REQUIRED/.test(message)) return 'Нужно согласие на обработку персональных данных.'
  if (/LINK_NOT_FOUND/.test(message)) return courseLinkStateRu('not_found')
  if (/LINK_CLOSED/.test(message)) return courseLinkStateRu('closed')
  if (/LINK_EXPIRED/.test(message)) return courseLinkStateRu('expired')
  if (/LINK_FULL/.test(message)) return courseLinkStateRu('full')
  if (/LINK_OWN_COURSE/.test(message)) return 'Это ваш курс: записываться на него не нужно.'
  if (/LINK_REVOKED/.test(message)) return 'Автор закрыл вам доступ к курсу. Напишите ему, если это ошибка.'
  if (/LINK_DECLINED/.test(message)) return 'Автор отклонил заявку. Напишите ему, если это ошибка.'
  if (/LINK_TOO_MANY/.test(message)) return 'У курса уже 50 ссылок. Удалите ненужные.'
  if (/LINK_FORBIDDEN|CATALOG_FORBIDDEN|42501/.test(message)) return 'Недостаточно прав.'
  if (/course_link_|Could not find the function|PGRST202/.test(message)) return 'Запись по ссылке ещё не включена на сервере.'
  return 'Не получилось. Попробуйте ещё раз.'
}
