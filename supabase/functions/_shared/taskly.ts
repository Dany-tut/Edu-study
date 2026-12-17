// Канал отчётов Taskly (контракт — Taskly/server/HUB.md): адрес, ключ продукта, виды
// событий и отправка. Здесь нет базы: что делать с закрытым подключением, решает
// функция taskly. Ключ продукта — секрет функций TASKLY_HUB_KEY: он подтверждает
// «это Искра», а не чью-то личность.

const env = (k: string) => (typeof Deno === 'undefined' ? undefined : Deno.env.get(k))

export const HUB_SRC = 'iskra'
export const HUB_URL = (env('TASKLY_HUB_URL') ?? 'https://taskly-api-production-9469.up.railway.app').replace(/\/$/, '')
export const HUB_KEY = env('TASKLY_HUB_KEY') ?? ''
/** Сервер Taskly принимает ключи от 32 знаков; короче — канал не настроен. */
export const hubReady = () => HUB_KEY.length >= 32

export type HubRole = 'student' | 'teacher'
/** Виды событий по ролям — те же id, что в iskra_private.taskly_types (миграция 20261217105750). */
export const HUB_TYPES: Record<HubRole, { id: string; title: string }[]> = {
  student: [
    { id: 'homework', title: 'Задания и оценки' },
    { id: 'lessons', title: 'Уроки и расписание' },
    { id: 'reminders', title: 'Напоминания' },
  ],
  teacher: [
    { id: 'works', title: 'Сданные работы' },
    { id: 'lessons', title: 'Уроки и журнал' },
    { id: 'students', title: 'Новые ученики' },
    { id: 'payments', title: 'Оплаты' },
    { id: 'service', title: 'Курсы и сервис' },
  ],
}
export const HUB_ROLE_TITLE: Record<HubRole, string> = { student: 'Ученик', teacher: 'Учитель' }

/** Ссылка для кнопки и QR: страница Taskly перебрасывает в приложение. */
export const connectUrl = (code: string) => `${HUB_URL}/hub/connect?src=${HUB_SRC}&code=${encodeURIComponent(code)}`

export type HubEvent = {
  /** id события в Искре: повтор с тем же id ничего не создаёт */
  id: string
  type: string
  title: string
  text: string
  url?: string
  at?: string | Date | null
  silent?: boolean
}

const cut = (s: string, n: number) => { const t = s.trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t }
/** ISO 8601 с явным поясом (+00:00, не Z). */
const iso = (d: string | Date | null | undefined) => {
  const t = d ? new Date(d) : new Date()
  return (Number.isNaN(t.getTime()) ? new Date() : t).toISOString().replace('Z', '+00:00')
}

/** Тело для POST /hub/in: лимиты контракта (заголовок 80, текст 600). */
export function hubBody(link: string, e: HubEvent) {
  return {
    link, id: e.id.slice(0, 120), type: e.type, title: cut(e.title, 80) || '—', text: cut(e.text, 600) || '—',
    ...(e.url?.startsWith('https://') ? { url: e.url.slice(0, 600) } : {}),
    at: iso(e.at),
    ...(e.silent ? { silent: true } : {}),
  }
}

export type HubResult = 'ok' | 'closed' | 'failed'
type Opts = { url?: string; key?: string; fetch?: typeof fetch }

async function call(method: string, path: string, body: unknown, o: Opts): Promise<number> {
  const res = await (o.fetch ?? fetch)(`${o.url ?? HUB_URL}${path}`, {
    method, signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${o.key ?? HUB_KEY}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await res.body?.cancel().catch(() => {})
  return res.status
}

/**
 * Отправить событие. Не бросает. closed — сервер ответил 410: подключение закрыто,
 * его помечают отключённым и больше не шлют. Остальное — failed: очередь повторит,
 * повтор с тем же id на сервере Taskly ничего не задвоит.
 */
export async function hubSend(link: string, e: HubEvent, o: Opts = {}): Promise<HubResult> {
  try {
    const status = await call('POST', '/hub/in', hubBody(link, e), o)
    if (status === 200) return 'ok'
    if (status === 410) return 'closed'
    // текстов событий в журнале нет — только вид, id и код ответа
    console.error('taskly hub', status, e.type, e.id)
  } catch (err) {
    console.error('taskly hub', e.type, e.id, err instanceof Error ? err.name : 'error')
  }
  return 'failed'
}

/** Отключение со стороны Искры. true — сервер Taskly знает, что подключение закрыто (или у него такого нет). */
export async function hubClose(link: string, o: Opts = {}): Promise<boolean> {
  try {
    const status = await call('DELETE', `/hub/links/${encodeURIComponent(link)}`, undefined, o)
    if (status === 200 || status === 404 || status === 410) return true
    console.error('taskly hub close', status)
  } catch (err) {
    console.error('taskly hub close', err instanceof Error ? err.name : 'error')
  }
  return false
}

/** Сравнение секретов за постоянное время. */
export function sameSecret(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/** Строка очереди taskly_outbox, как её отдаёт taskly_outbox_claim. */
export type OutRow = {
  id: string; hub_link: string; role: HubRole; type: string; event: string; title: string; body: string
  link: Record<string, unknown> | null; student_id: string | null; silent: boolean; happened_at: string; dedupe_key: string
}

/** Куда ведёт тап: ученику — к уроку или работе (тот же ?open=, что в кнопках Telegram), учителю — в кабинет. */
export function eventUrl(app: string, r: Pick<OutRow, 'role' | 'event' | 'link' | 'student_id'>): string {
  if (r.role !== 'student') return `${app}/`
  const ref = typeof r.link?.lessonRef === 'string' ? r.link.lessonRef : null
  if (!ref || r.event === 'lesson_moved' || r.event === 'lesson_cancelled' || r.event === 'test') return `${app}/?open=home`
  const query = new URLSearchParams({ open: ref, view: r.event === 'lesson_unlocked' ? 'lesson' : 'work' })
  if (r.student_id) query.set('student', r.student_id)
  return `${app}/?${query}`
}

export function rowEvent(app: string, r: OutRow): HubEvent {
  return {
    id: r.dedupe_key.replace(':', '-'), type: r.type, title: r.title || 'Искра', text: r.body || r.title,
    url: eventUrl(app, r), at: r.happened_at, silent: r.silent,
  }
}
