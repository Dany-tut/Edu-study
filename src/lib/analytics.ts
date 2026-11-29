import { setJourneyReporter, observeReloadedJourneys } from './diagnosticJourney'
import { installUnloadMarker, isAppReloading, telemetrySource } from './telemetrySource'
// Lightweight behavioural telemetry beacon. Automatic — no consent gate.
// Records ids + behaviour only (no names/emails/PII). RLS enforces admin-only read.
import { supabase, SUPABASE_URL, SUPABASE_KEY } from './supabase'
import { INCIDENT_EVENTS, sanitizeIncidentMeta, incidentContext, rememberDiagnosticEvent, installRuntimeDiagnostics } from './incidentTelemetry'
import { setRequestReporter } from './diagnosticFetch'
import { getStudentSession } from './studentSession'
import { getSessionUser } from './owner'

type Identity = { user_id: string | null; student_id: string | null; role: string }

type PendingEvent = {
  event: string
  path: string | null
  meta: Record<string, unknown>
  created_at: string
  identity: Identity
  session_id: string
}

const SESSION_KEY = 'analytics_session'
const FLUSH_INTERVAL = 10_000
const HEARTBEAT_INTERVAL = 60_000
const MAX_BUFFER = 25

let sessionId = ''
let identity: Identity = { user_id: null, student_id: null, role: 'anon' }
let buffer: PendingEvent[] = []
let started = false
const incidentOutbox = new Map<string, PendingEvent>()
function persistIncidents() {
  try { localStorage.setItem('iskra:incident-outbox:' + getSessionId(), JSON.stringify([...incidentOutbox.values()].slice(-50))) } catch { /* full/private storage */ }
}
function restoreIncidents() {
  try {
    const pending = JSON.parse(localStorage.getItem('iskra:incident-outbox:' + getSessionId()) || '[]')
    if (!Array.isArray(pending)) return
    for (const e of pending.slice(-50)) {
      if (typeof e?.meta?.incident_id !== 'string' || !e.identity || !e.session_id || !e.event || Date.now() - Date.parse(e.created_at) > 86400000 || !Number.isFinite(Date.parse(e.created_at))) continue
      e.path = analyticsPath(e.path)
      if (Array.isArray(e.meta.breadcrumbs)) {
        for (const crumb of e.meta.breadcrumbs) {
          if (crumb && typeof crumb === 'object') crumb.path = analyticsPath(crumb.path)
        }
      }
      incidentOutbox.set(e.meta.incident_id, e); buffer.push(e)
    }
    persistIncidents()
  } catch { /* stale outbox */ }
}


// dwell tracking
let dwellPath = ''
let dwellStart = 0

// Телеметрия дев-сборки — это разработчик, а не пользователь: свои же заходы
// раздували визиты («Конструктор», 224 визита), а ошибки инструментария вроде
// `process is not defined` из .vite/deps заняли 130 строк из 185 на вкладке
// «Проблемы». Дев-события не пишем вовсе; когда телеметрию нужно проверить
// локально — `localStorage.analytics_force = '1'` и перезагрузка.
// Поисковые роботы рендерят сайт без живого человека: Googlebot (WRS) запрещает
// сервис-воркер («Rejected» из registerSW.js) и душит таймеры, отсюда «сбои» и
// «зависания» гостя на Android в инцидентах 28–29.11.2026. Роботов не пишем.
const IS_CRAWLER: boolean = typeof navigator !== 'undefined'
  && /Googlebot|bingbot|YandexBot|YandexRenderResources|Google-InspectionTool|AdsBot|Applebot|crawler|spider/i.test(navigator.userAgent)
const TELEMETRY_ON: boolean = !IS_CRAWLER && (!import.meta.env.DEV || (() => {
  try { return localStorage.getItem('analytics_force') === '1' } catch { return false }
})())

function uuid(): string {
  try { return crypto.randomUUID() } catch { /**/ }
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'sess-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') + Date.now().toString(36)
}

export function getSessionId(): string {
  if (sessionId) return sessionId
  try {
    const existing = sessionStorage.getItem(SESSION_KEY)
    if (existing) { sessionId = existing; return sessionId }
    sessionId = uuid()
    sessionStorage.setItem(SESSION_KEY, sessionId)
  } catch { sessionId = uuid() }
  return sessionId
}

async function resolveIdentity() {
  // A live Supabase session (teacher/admin) wins over a legacy student_session —
  // otherwise a stale student_session left in localStorage from prior testing
  // mislabels every teacher/admin click as role='student'.
  try {
    // Сохранённая сессия, а не getUser(): телеметрии нужна подпись события, а
    // не проверка права, и платить за неё сетевым кругом на каждом входе
    // (в том числе ученическом) незачем — см. lib/owner.ts.
    const u = await getSessionUser()
    if (u) {
      // Respect the role stamped at sign-up (admin/student/teacher); default to
      // teacher for legacy sessions with no role metadata.
      const metaRole = u.app_metadata?.role ?? u.user_metadata?.role
      const role = metaRole === 'admin' || metaRole === 'student' ? metaRole : 'teacher'
      identity = { user_id: u.id, student_id: metaRole === 'student' ? u.id : null, role }
      return
    }
  } catch { /**/ }
  const student = getStudentSession()
  if (student) {
    identity = { user_id: null, student_id: student.id, role: 'student' }
    return
  }
  identity = { user_id: null, student_id: null, role: 'anon' }
}

// Последняя пачка перед закрытием вкладки. Обычный запрос клиента браузер
// отменяет вместе со страницей, поэтому уходы (page_leave) до сервера почти не
// доезжали: на #/trainer/en/decks на 23 захода пришлось 2 записи ухода — и
// среднее время на экране считалось по ним, то есть по шуму. keepalive как раз
// про этот случай: запрос переживает выгрузку страницы. Ответ читать уже некому,
// поэтому пачку не возвращаем в очередь — иначе следующий запуск слал бы её
// заново поверх уже сохранённой (в базе от этого лежат парные дубли).
function flushFinal(rows: unknown[]) {
  try {
    void fetch(`${SUPABASE_URL}/rest/v1/analytics_events`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(rows),
    }).catch(() => { /* offline unload: incident outbox remains for retry */ })
  } catch { /* уходящей странице уже не помочь */ }
}

let flushPromise: Promise<void> | null = null
async function flush(final = false): Promise<void> {
  if (final) { await performFlush(true); return }
  if (flushPromise) {
    await flushPromise
    if (buffer.length) await flush()
    return
  }
  flushPromise = performFlush(false)
  try { await flushPromise } finally { flushPromise = null }
}
async function performFlush(final: boolean) {
  if (buffer.length === 0) return
  const batch = buffer
  buffer = []
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : null
  const rows = batch.map(e => ({
    created_at: e.created_at,
    user_id: e.identity.user_id,
    student_id: e.identity.student_id,
    role: e.identity.role,
    session_id: e.session_id,
    event: e.event,
    path: e.path,
    meta: e.meta,
    ua,
  }))
  if (final) { flushFinal(rows); return }
  try {
    // Diagnostics must survive the very Auth lock/session stall they report.
    // Same anonymous insert contract as flushFinal; never wait for getSession.
    const response = await fetch(`${SUPABASE_URL}/rest/v1/analytics_events`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) buffer = [...batch, ...buffer].slice(-500)
    else {
      for (const e of batch) if (typeof e.meta.incident_id === 'string') incidentOutbox.delete(e.meta.incident_id)
      persistIncidents()
    }
  } catch { buffer = [...batch, ...buffer].slice(-500) }
}

// Где мы сейчас — так же, как это понимает роутер. Корень без якоря — «#/»,
// а не «/»: иначе пульсы и ошибки с главной ложились отдельной строкой «/»,
// где ноль визитов (визит-то записан роутером как «#/»), и на вкладке
// «Проблемы» она выглядела страницей-призраком.
function analyticsPath(path: unknown): string | null {
  if (typeof path !== 'string') return null
  if (path.startsWith('#') && !path.startsWith('#/')) return '#/'
  // Токен личной ссылки на отчёт родителю в телеметрию не пишем.
  if (path.startsWith('#/r/')) return '#/r'
  return path.replace(/(?!^)[?#&].*$/s, '')
}

function currentPath(): string | null {
  if (typeof location === 'undefined') return null
  if (location.hash.startsWith('#/')) return analyticsPath(location.hash)
  if (location.hash) return '#/'
  return location.pathname === '/' ? '#/' : location.pathname
}

// Keep user actions separately so bursts of background requests cannot evict them.
const actions: { at: string; event: string; screen?: string }[] = []
const actionEvents = new Set(['page_view', 'click', 'homework_submit', 'lesson_open', 'trainer_open',
  'course_create', 'auth_started', 'network_offline', 'network_online'])
let actionOwner = ''

function waitedInForeground(meta: Record<string, unknown>) {
  return meta.start_visibility !== 'hidden' && meta.end_visibility !== 'hidden' && meta.visibility_changed !== true && meta.page_leaving !== true
}

export function trackEvent(event: string, meta: Record<string, unknown> = {}, path?: string) {
  // Единственная дверь для ВСЕХ событий: и автоматических, и бизнесовых
  // (trackNow на входе/выходе), поэтому дев-заслонка стоит здесь, а не только
  // в initAnalytics — иначе роутер и логин продолжали бы писать с localhost.
  if (!TELEMETRY_ON) return
  if (buffer.length >= 500) buffer.shift()
  const eventPath = analyticsPath(path ?? currentPath())
  const owner = JSON.stringify([identity.user_id, identity.student_id])
  if (actionOwner !== owner) { actions.length = 0; actionOwner = owner }
  if (actionEvents.has(event)) {
    const screen = eventPath?.match(/^#?\/((?:(?:student|teacher)\/)?(?:homework-review|homework|trainer|lesson|gradebook|courses|constructor|groups|diary|schedule|profile)|teacher|student)(?:[/?#]|$)/)?.[1]
    actions.push({ at: new Date().toISOString(), event, ...(screen ? { screen } : {}) })
    if (actions.length > 12) actions.shift()
  }
  if (event === 'api_request' && meta.status === 0) {
    const since = Date.now() - 30 * 60_000
    meta = { ...meta, action_trail: actions.filter(action => Date.parse(action.at) >= since) }
  }
  rememberDiagnosticEvent(event, eventPath, meta)
  // Медленным считаем только запрос, который человек ждал на открытом экране.
  // В фоновой вкладке браузер придерживает сеть и таймеры: is_staff, который
  // база выполняет за 11 мс, «шёл» 5–46 с, пока вкладка спала (24.11.2026).
  const isIncident = INCIDENT_EVENTS.has(event) || (event === 'api_request' && (Number(meta.status) === 0 || Number(meta.status) >= 400 || (Number(meta.duration_ms) >= 3000 && waitedInForeground(meta))))
  // Перезагрузку начали мы сами (обновление, лечение чанка) — всё, что упало
  // после этого, лишь обломки разрыва: db_error запросов, resource_error
  // стилей, «Load failed» в промисах. Причина уже известна (см. telemetrySource).
  if (isIncident && isAppReloading()) return
  // Удачный быстрый запрос в базу не пишем: это было ~68 % всех строк
  // analytics_events при лимите базы 500 МБ. Ошибки, обрывы и медленные
  // запросы остаются; локальная диагностика выше их всё равно помнит.
  if (event === 'api_request' && !isIncident) return
  const needsDelivery = isIncident || event === 'diagnostic_recovery'
  buffer.push({
    event,
    path: eventPath,
    meta: { ...(needsDelivery ? sanitizeIncidentMeta(meta) : meta), ...(needsDelivery ? incidentContext() : {}), ...telemetrySource(), app_version: __APP_VERSION__, online: navigator.onLine, viewport: `${window.innerWidth}×${window.innerHeight}` },
    created_at: new Date().toISOString(),
    identity: { ...identity },
    session_id: getSessionId(),
  })
  if (needsDelivery) {
    const pending = buffer[buffer.length - 1]
    incidentOutbox.set(String(pending.meta.incident_id), pending)
    if (incidentOutbox.size > 50) incidentOutbox.delete(incidentOutbox.keys().next().value!)
    persistIncidents()
  }
  if (needsDelivery || buffer.length >= MAX_BUFFER) void flush()
}

export function trackPageView(path: string, meta: Record<string, unknown> = {}) {
  trackEvent('page_view', meta, path)
}

/**
 * Track a business event and flush immediately. Use for actions that navigate
 * away or reload right after (login/logout/register) — a plain buffered
 * trackEvent would be lost before the next interval flush.
 */
export async function trackNow(event: string, meta: Record<string, unknown> = {}, path?: string) {
  trackEvent(event, meta, path)
  await flush()
}

// Уход короче секунды — не уход. Так выглядят две вещи, и ни одна из них не
// «пользователь ушёл»: цепочка редиректов при открытии экрана (адрес меняется
// дважды за миллисекунды) и мигание видимости на iOS — переключатель приложений
// шлёт hidden/visible по нескольку раз за анимацию. Их дважды-по-6-мс и давали
// «0 с на экране» там, где по пульсам человек сидел часами.
const MIN_DWELL_MS = 1000

/** Записать время на экране, если оно осмысленное. Обнуляет отсчёт. */
function recordDwell() {
  if (!dwellPath || !dwellStart) return
  const ms = Date.now() - dwellStart
  dwellStart = 0
  if (ms < MIN_DWELL_MS) return
  trackEvent('page_leave', { dwell_ms: ms }, dwellPath)
}

let lastPath = ''
let interactedSince = 0
let navigatedBack = false
/** Call on every route change — records dwell time for the previous page. */
export function trackPath(path: string, meta: Record<string, unknown> = {}) {
  // Якорь внутри страницы («#modes», «#tariffs» в навигации лендинга) — не
  // переход: адрес меняется, а экран тот же. Роутер их и так не разбирает —
  // маршруты все вида «#/…». А телеметрия считала каждый такой клик уходом:
  // «#/landing» закрывался визитом на пару секунд (до первого клика по меню),
  // и заводилась страница-призрак «#modes» с нулевым временем — обе как раз
  // висели в bounce-риске.
  if (path.startsWith('#') && !path.startsWith('#/')) return

  path = analyticsPath(path) ?? '#/'
  if (path === lastPath) return
  // Экран сменился, а человек на прошлом ни разу не нажал, не провёл и не
  // нажал клавишу — это редирект приложения, а не уход: учитель на «#/» ждёт
  // проверку доступа и уезжает в «#/teacher», админа уводит с «#/landing».
  // Такие «визиты по 2,8 с» стояли первыми в bounce-риске (отчёт 24.11.2026).
  // «Назад» браузера (popstate) — действие человека, его время пишем.
  if (interactedSince >= dwellStart || navigatedBack) recordDwell()
  else dwellStart = 0
  navigatedBack = false

  lastPath = path
  dwellPath = path
  dwellStart = Date.now()
  trackPageView(path, meta)
}

// Браузерное предупреждение, а не ошибка: ResizeObserver не успел разослать
// уведомления за кадр и досылает их следующим. Ничего не ломается, но событие
// приходит на каждый ресайз — за месяц оно дало 3000+ строк и вытеснило со
// вкладки «Проблемы» все настоящие ошибки. Не пишем его вовсе.
// «Script error.» — чужой скрипт с другого домена: браузер прячет и текст, и
// место, разбирать в ней нечего. Регистрация воркера падает, когда sw.js
// на миг недоступен во время выкладки, — офлайн-кеш встанет при следующем
// заходе, человек ничего не замечает.
const IGNORED_ERROR = /^ResizeObserver loop|^Script error\.?$|^Failed to register a ServiceWorker/
const NETWORK_ECHO = /^(Load failed|Failed to fetch|NetworkError when attempting to fetch resource|The network connection was lost)|Lock was stolen|stole it|with the 'steal' option/

// Ошибки самого инструментария разработки: оптимизатор зависимостей Vite
// (`process is not defined` в .vite/deps), HMR-клиент, react-refresh. В проде
// такого кода нет вовсе, а на вкладке «Проблемы» они дали 130 записей из 185 и
// закрыли собой настоящие поломки. Не пишем их — ни в лог, ни в счётчики.
const DEV_SRC = /\/node_modules\/\.vite\/|\/@vite\/client|\/@react-refresh|[?&]t=\d{10,}/

function installErrorTracking() {
  // JS runtime errors
  window.addEventListener('error', (e) => {
    if (IGNORED_ERROR.test(String(e.message ?? ''))) return
    const src = String(e.filename ?? '').replace(location.origin, '')
    if (DEV_SRC.test(src)) return
    trackEvent('js_error', {
      msg: String(e.message ?? '').slice(0, 200),
      src: src.slice(0, 120),
      line: e.lineno,
      col: e.colno,
      stack: e.error instanceof Error ? e.error.stack?.slice(0, 3000) : undefined,
    })
    void flush()
  })

  // Unhandled promise rejections
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason
    const msg = reason instanceof Error
      ? reason.message
      : (typeof reason === 'string' ? reason : 'Unhandled rejection')
    // Сетевой обрыв уже записан diagnosticFetch — с адресом, длительностью и
    // признаком online. Здесь от него остаётся только эхо без места: одна
    // вкладка 16.11 дала 151 «Load failed (iskra-study.ru)» за три минуты, и на
    // главной ученика это выглядело как 153 JS-ошибки. Перехват замка входа
    // между вкладками supabase-js переигрывает сам (lib/supabase.ts).
    if (NETWORK_ECHO.test(String(msg ?? '')) || IGNORED_ERROR.test(String(msg ?? ''))) return
    trackEvent('promise_rejection', {
      msg: String(msg ?? '').slice(0, 200),
      stack: reason instanceof Error ? reason.stack?.slice(0, 3000) : undefined,
    })
    void flush()
  })
}

/**
 * Слежение за адресом. Обязательно СВОЁ, а не только эффект по хешу в App.tsx.
 *
 * Половина экранов переписывает адрес через `history.replaceState` — намеренно:
 * переход между темами тренажёра или открытие домашки не должны копиться в
 * «Назад» (см. lib/trainerLink и DashboardPage). Но replaceState и pushState
 * НЕ поднимают `hashchange`, а useHashRoute в App.tsx слушает только его —
 * поэтому trackPath на этих экранах не вызывался вовсе. В базе это выглядело
 * так: у #/homework/seed-kohg-84fe210b-2 двести тридцать один клик и НОЛЬ
 * page_view, а «кликов на просмотр» доходило до 437.
 *
 * Здесь патчатся оба метода истории — но только чтобы разослать событие; сама
 * навигация не меняется, роутинг по-прежнему живёт на hashchange, и «Назад»
 * работает как раньше. trackPath сам отбрасывает повтор того же адреса, так что
 * эффект в App.tsx и этот слушатель друг друга не задваивают.
 */
function installRouteTracking() {
  const EVENT = 'app:locationchange'
  const notify = () => window.dispatchEvent(new Event(EVENT))

  for (const name of ['pushState', 'replaceState'] as const) {
    const original = history[name]
    history[name] = function (this: History, ...args: Parameters<History['pushState']>) {
      const result = original.apply(this, args)
      notify()
      return result
    }
  }

  const record = () => trackPath(location.hash || location.pathname || '#/')
  window.addEventListener(EVENT, record)
  window.addEventListener('hashchange', record)
  window.addEventListener('popstate', () => { navigatedBack = true; record() })
  for (const type of ['pointerdown', 'keydown', 'wheel'] as const)
    window.addEventListener(type, () => { interactedSince = Date.now() }, { capture: true, passive: true })
}

function installClickTracking() {
  // Normalised click coordinates per screen — feeds the spatial heatmaps.
  // Records only viewport-relative fractions (0..1) + viewport size; no target
  // identity, no PII. Aggregated into a density grid server-side.
  document.addEventListener('click', (e) => {
    const w = window.innerWidth, h = window.innerHeight
    if (!w || !h) return
    // Клик ровно в (0,0) — не палец: так приходят программные element.click(),
    // активация кнопки с клавиатуры и проброс label → input. Координат у них
    // нет, и все такие события ложились одной клеткой в левый верхний угол —
    // 36% всех кликов, из-за чего на картах там горело красное пятно.
    if (e.clientX === 0 && e.clientY === 0) return
    const xr = Math.min(1, Math.max(0, e.clientX / w))
    const yr = Math.min(1, Math.max(0, e.clientY / h))
    trackEvent('click', {
      xr: Math.round(xr * 1000) / 1000,
      yr: Math.round(yr * 1000) / 1000,
      w, h,
    })
  }, { passive: true })
}

// Подпись места, куда долбят пальцем. Три ловушки — все три видны в отчёте:
//   • у SVG className не строка, а SVGAnimatedString, и в лог падало
//     «[object SVGAnimatedString]»;
//   • innerText у SVG вовсе undefined — подпись пустая;
//   • у крупного контейнера innerText — простыня в несколько строк (условие
//     задания целиком), и она же становилась «названием элемента».
// Берём ближайшего интерактивного предка — по нему и кликают, а событие
// приходит от вложенной иконки или строки текста, — и сжимаем подпись в строку.
function rageLabel(target: EventTarget | null): Record<string, unknown> {
  const start = target instanceof Element ? target : null
  if (!start) return {}
  const el = start.closest('button, a, [role="button"], input, select, label, summary') ?? start
  const raw = el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.textContent || ''
  const text = raw.replace(/\s+/g, ' ').trim().slice(0, 60)
  const cls = (typeof el.className === 'string' ? el.className : el.getAttribute('class') ?? '').slice(0, 80)
  return {
    tag: el.tagName.toLowerCase(),
    text: text || undefined,
    cls: cls || undefined,
  }
}

// Отпечаток того, что человек видит вокруг кнопки: текст строки, в которой она
// стоит, и её собственные состояния. Rage — это клики, на которые экран НЕ
// ответил. Серия «Удалить главу 1» удаляла по главе на клик (на место
// удалённой вставала следующая), «1.0.3230 Актуальна» каждый раз показывала
// «Проверяем…», «Скорость воспроизведения» перебирала 1×→1,5×→2× — всё это
// записывалось как ярость, хотя каждый клик сработал (отчёт 24.11.2026).
function reactionPrint(target: EventTarget | null): string {
  const start = target instanceof Element ? target : null
  if (!start) return ''
  const el = start.closest('button, a, [role="button"], input, select, label, summary') ?? start
  const around = (el.parentElement ?? el).textContent ?? ''
  const own = ['disabled', 'aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'data-state']
    .map(a => el.getAttribute(a) ?? '').join('|')
  return `${around.length}:${around.slice(0, 300)}|${(el as HTMLInputElement).value ?? ''}|${own}`
}

function installRageClickTracking() {
  // 4+ clicks on the same element within 800ms, and the screen did not react
  // to any of them = rage click (user frustration signal)
  let clicks: number[] = []
  let lastTarget: EventTarget | null = null
  let lastPrint = ''
  document.addEventListener('click', (e) => {
    const now = Date.now()
    if (e.target !== lastTarget) { clicks = []; lastTarget = e.target; lastPrint = '' }
    // Сравниваем состояние на момент этого клика с моментом прошлого:
    // изменение между ними — ответ экрана на прошлый клик, серия сбрасывается.
    const print = reactionPrint(e.target)
    if (lastPrint && print !== lastPrint) clicks = []
    lastPrint = print
    clicks = clicks.filter(t => now - t < 800)
    clicks.push(now)
    if (clicks.length >= 4) {
      trackEvent('rage_click', rageLabel(e.target))
      clicks = []
      void flush()
    }
  }, { passive: true })
}

export function initAnalytics() {
  if (started || typeof window === 'undefined') return
  if (!TELEMETRY_ON) return
  started = true
  getSessionId()
  restoreIncidents()
  setJourneyReporter(trackEvent, () => identity.user_id)
  setRequestReporter(({ event, ...meta }) => trackEvent(typeof event === 'string' ? event : 'api_request', meta))
  installRuntimeDiagnostics(trackEvent)
  installUnloadMarker()
  window.dispatchEvent(new Event('iskra:diagnostics-ready'))
  window.addEventListener('offline', () => trackEvent('network_offline'))
  window.addEventListener('online', () => trackEvent('network_online'))

  void resolveIdentity().then(() => {
    observeReloadedJourneys()
    let tz: string | null = null
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { /**/ }
    trackEvent('session_start', {
      ref: document.referrer ? new URL(document.referrer).origin : null,
      w: window.innerWidth,
      h: window.innerHeight,
      tz,
    })
    void flush()
  })

  supabase.auth.onAuthStateChange(() => { void resolveIdentity() })

  setInterval(() => void flush(), FLUSH_INTERVAL)
  setInterval(() => { trackEvent('heartbeat') }, HEARTBEAT_INTERVAL)

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      recordDwell()
      void flush(true)
    } else {
      dwellStart = Date.now()
    }
  })
  window.addEventListener('pagehide', () => { recordDwell(); void flush(true) })

  installErrorTracking()
  installRageClickTracking()
  installClickTracking()
  installRouteTracking()
}
