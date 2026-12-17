// Модуль «Тестли» в кабинете учителя (Профиль → Модули).
//
// Тестли — отдельный продукт со своей базой. Учитель подключает его кодом из
// Тестли, сервер (функция testly-bridge) меняет код на ключ и хранит его у
// себя. Здесь — только то, что видит браузер: подключён ли модуль, к какому
// аккаунту, и список тестов. Пока модуль не подключён, кнопки «Из Тестли» в ДЗ,
// уроках курса и Конструкторе не рисуются (useTestlyModule().connected).
import { create } from 'zustand'
import { supabase } from './supabase'
import { getOwnerId, getViewAs } from './owner'
import { t } from './i18n'
import type { TestlyManualReview } from './basicAnswers'

/** Сайт Тестли: по нему ученик проходит тест, учитель открывает его в редакторе. */
export const TESTLY_SITE = 'https://testly-sigma.vercel.app'
export const testlyPlayUrl = (id: string) => `${TESTLY_SITE}/t/${id}`
export const testlyEditUrl = (id: string) => `${TESTLY_SITE}/app/tests/${id}`
export const testlyNewUrl = () => `${TESTLY_SITE}/app/tests/new`
export const testlyResultsUrl = (id: string) => `${TESTLY_SITE}/app/tests/${id}/results`

/** Тест из Тестли, как его отдаёт testly-bridge: без вопросов и ключей. */
export interface TestlyTest {
  id: string
  title: string
  status: 'draft' | 'published' | 'closed'
  questions: number
  points: number
  minutes: number | null
  /** есть развёрнутые ответы — их проверяет учитель в Тестли */
  manual: boolean
  updatedAt: string
}

interface TestlyModuleState {
  loaded: boolean
  /** учитель, чей это кабинет: пишется в TestlyRef.owner при выборе теста */
  teacherId: string
  connected: boolean
  email: string
  tests: number
  load: () => Promise<void>
}

export const useTestlyModule = create<TestlyModuleState>(set => ({
  loaded: false,
  teacherId: '',
  connected: false,
  email: '',
  tests: 0,
  load: async () => {
    const teacherId = await getOwnerId()
    if (!teacherId) { set({ loaded: true, connected: false }); return }
    if (getViewAs()) {
      const meta = await bridge<{ connected: boolean; email: string; tests: number }>({ action: 'module' })
      set({ loaded: true, teacherId, ...meta })
      return
    }
    const { data } = await supabase.from('teacher_modules').select('meta')
      .eq('teacher_id', teacherId).eq('module', 'testly').maybeSingle()
    const meta = (data?.meta ?? {}) as { email?: string; tests?: number }
    set({ loaded: true, teacherId, connected: !!data, email: meta.email ?? '', tests: meta.tests ?? 0 })
  },
}))

const ERRORS: Record<string, string> = {
  bad_code: 'Код не подошёл или истёк. Возьмите новый в Тестли: Профиль → «Подключить к Искре».',
  not_connected: 'Тестли не подключён. Подключите его в Профиль → Модули.',
  revoked: 'Доступ к Тестли отозван. Подключите модуль заново в Профиль → Модули.',
  not_configured: 'Модуль Тестли ещё не включён на сервере.',
  not_student: 'Сейчас выполнен вход в другой аккаунт. Войдите учеником, которому назначена домашка.',
  auth: 'Сессия истекла. Войдите учеником ещё раз, чтобы продолжить тест.',
  view_only: 'В режиме просмотра нельзя изменять данные преподавателя.',
}

export class TestlyBridgeError extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = 'TestlyBridgeError' }
}

export const needsStudentLogin = (error: unknown) => error instanceof TestlyBridgeError
  && (error.code === 'auth' || error.code === 'not_student')

/** Вызов testly-bridge. Ошибку функции отдаём человеческим текстом. */
async function bridge<T>(body: Record<string, unknown>): Promise<T> {
  const view = getViewAs()
  const { data, error } = await supabase.functions.invoke('testly-bridge', {
    body: { ...body, ...(view ? { viewTeacherId: view.id } : {}) },
  })
  if (error) {
    // Response лежит в context только у FunctionsHttpError — см. googleFormsImport.ts.
    const context = (error as { context?: unknown }).context
    const code = context instanceof Response
      ? await context.clone().json().then(b => b?.error as string | undefined).catch(() => undefined)
      : undefined
    const reason = context instanceof Response && context.status === 401 ? 'auth' : code ?? 'network'
    throw new TestlyBridgeError(reason, t(ERRORS[reason] ?? 'Не удалось связаться с Тестли. Попробуйте ещё раз.'))
  }
  return data as T
}

export async function connectTestly(code: string): Promise<void> {
  const meta = await bridge<{ email: string; tests: number }>({ action: 'connect', code })
  useTestlyModule.setState({ loaded: true, connected: true, email: meta.email, tests: meta.tests })
}

export async function disconnectTestly(): Promise<void> {
  await bridge({ action: 'disconnect' })
  useTestlyModule.setState({ connected: false, email: '', tests: 0 })
}

export async function fetchTestlyTests(): Promise<TestlyTest[]> {
  const { tests } = await bridge<{ tests: TestlyTest[] }>({ action: 'tests' })
  useTestlyModule.setState({ tests: tests.length })
  return tests
}

/** Попытка ученика в Тестли — как её отдаёт testly-bridge. */
export interface TestlyAttempt {
  state: 'none' | 'started' | 'submitted' | 'gone'
  total?: number
  answered?: number
  startedAt?: string | null
  submittedAt?: string | null
  updatedAt?: string | null
  /** балла нет, если Тестли не показывает его ученику (настройка теста) */
  got?: number
  max?: number
  pending?: boolean
  manualReview?: TestlyManualReview
  /** токен разбора /r/<token> */
  review?: string
}

export const testlyReviewUrl = (token: string) => `${TESTLY_SITE}/r/${token}`

/** Ученик: личная ссылка на тест (одна на ученика, заводится при первом открытии). */
export async function startTestlyTest(testId: string, owner?: string, lessonRef?: string): Promise<string> {
  const { path } = await bridge<{ path: string }>({ action: 'start', testId, owner, lessonRef })
  return TESTLY_SITE + path
}

/** Ученик: что с его попыткой. */
export function fetchTestlyStatus(testId: string, owner?: string, lessonRef?: string): Promise<TestlyAttempt> {
  return bridge<TestlyAttempt>({ action: 'status', testId, owner, lessonRef })
}

/** Учитель: свежие баллы своих учеников по тестам. */
export async function fetchTestlyResults(items: { testId: string; studentId: string; attemptKey?: string }[]): Promise<(TestlyAttempt & { testId: string; studentId: string })[]> {
  if (!items.length) return []
  const { items: out } = await bridge<{ items: (TestlyAttempt & { testId: string; studentId: string })[] }>({ action: 'results', items })
  return out
}

/** «14 / 19» — балл как в Тестли, без перевода в сотню; дробные с запятой. */
export function testlyPoints(got: number, max: number): string {
  const f = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
  return `${f(got)} / ${f(max)}`
}

/** Русская форма по числу: 1 тест, 3 теста, 5 тестов. */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
}

/** «15 вопросов · 20 баллов · 25 мин» — одна строка на все списки. */
export function testlyMeta(x: { questions: number; points: number; minutes: number | null }): string {
  const parts = [
    `${x.questions} ${t(plural(x.questions, 'вопрос', 'вопроса', 'вопросов'))}`,
    `${x.points} ${t(plural(x.points, 'балл', 'балла', 'баллов'))}`,
  ]
  if (x.minutes) parts.push(`${x.minutes} ${t('мин')}`)
  return parts.join(' · ')
}

/** Teacher: reopen the linked Testly attempts and return this homework together. */
export function returnTestlyHomework(progressId: string, comment = '', expectedAttemptId?: string): Promise<{ ok: boolean }> {
  return bridge({ action: 'return_homework', progressId, comment, expectedAttemptId })
}

/** Teacher: per-question breakdown of a student's Testly attempt. */
export async function fetchTestlyBreakdown(testId: string, studentId: string, attemptKey?: string): Promise<{
  testId: string; testTitle: string; got: number; max: number; submittedAt: string
  questions: { n: number; prompt: string; answer: string; correct: string; got: number; max: number; status: 'correct' | 'partial' | 'wrong' | 'unanswered'; image?: string; explanation?: string }[]
}> {
  return bridge({ action: 'breakdown', testId, studentId, ...(attemptKey ? { attemptKey } : {}) })
}

/** Student: own breakdown (correct answers stripped by the bridge). */
export async function fetchStudentBreakdown(testId: string, owner?: string, attemptKey?: string): Promise<{
  testId: string; testTitle: string; got: number; max: number; submittedAt: string
  questions: { n: number; prompt: string; answer: string; got: number; max: number; status: string }[]
}> {
  return bridge({ action: 'student_breakdown', testId, ...(owner ? { owner } : {}), ...(attemptKey ? { attemptKey } : {}) })
}

/** Student: start a retake with only wrong/unanswered questions. */
export async function startTestlyRetake(testId: string, questionNs: number[], owner?: string, attemptKey?: string): Promise<{ path: string }> {
  return bridge({ action: 'retake_mistakes', testId, questionNs, ...(owner ? { owner } : {}), ...(attemptKey ? { attemptKey } : {}) })
}

/** Сводка Тестли по ученику (action summary): цифры считает Тестли тем же кодом, что на своём сайте. */
export interface TestlySummaryWork {
  testId: string
  title: string
  submittedAt: string | null
  attempts: number
  got: number | null
  max: number | null
  percent: number | null
  pending: boolean
  /** токен разбора /r/<token> */
  review: string | null
}
export interface TestlySummaryGroup {
  key: string
  label: string
  /** заданий с этой меткой; вывод — при tasks ≥ 3 */
  tasks: number
  full: number
  part: number
  got: number
  max: number
  tests: number
}
export interface TestlySummaryRepeat { prompt: string; tests: number; tries: number; misses: number; fixedLast: boolean; testId: string }
export interface TestlySummaryAdvice { kind: string; title: string; why: string }
export interface TestlySummary {
  works: TestlySummaryWork[]
  avg: number | null
  checked: number
  trend: { from: number; to: number } | null
  topics: TestlySummaryGroup[]
  lines: TestlySummaryGroup[]
  kinds: TestlySummaryGroup[]
  repeats: TestlySummaryRepeat[]
  advice: TestlySummaryAdvice[]
}

/** Учитель: сводка Тестли по своему ученику (students.id), с даты from (YYYY-MM-DD) или за всё время. */
export async function fetchTestlyStudentSummary(studentId: string, from?: string): Promise<TestlySummary> {
  const r = await bridge<Partial<TestlySummary>>({ action: 'student_summary', studentId, ...(from ? { from } : {}) })
  return {
    works: r.works ?? [], avg: r.avg ?? null, checked: r.checked ?? 0, trend: r.trend ?? null,
    topics: r.topics ?? [], lines: r.lines ?? [], kinds: r.kinds ?? [], repeats: r.repeats ?? [], advice: r.advice ?? [],
  }
}
