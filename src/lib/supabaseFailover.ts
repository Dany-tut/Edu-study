// Российский резерв доступа к Supabase (вариант Б, docs/infra/ru-proxy.md §3.3).
//
// Проблема: из РФ запросы к `*.supabase.co` режутся провайдерами и не доходят
// (вход «Сервер не ответил»). Решение: обратный прокси на российском домене
// (api.iskra-study.ru). Этот модуль автоматически уходит на прокси, КОГДА прямой
// адрес недоступен, и только тогда.
//
// Принципы:
// - Прямой адрес — ОСНОВНОЙ. Не-РФ пользователи (и все, у кого прямой доступен)
//   прокси вообще не касаются: лишнего хопа и таймаута у них нет.
// - `createClient` остаётся на ПРЯМОМ URL → `storageKey` (`sb-<ref>-auth-token`)
//   и сессии НЕ меняются, никого не разлогинивает (builds.md §4.1).
// - Короткий таймаут на пробу прямого пути, затем фейловер на прокси.
// - Рабочий эндпоинт кэшируется на сессию (sessionStorage): РФ-пользователь не
//   ждёт таймаут на каждом запросе. Если прокси тоже отвалился — кэш сбрасываем
//   и в следующий раз снова пробуем прямой (самолечение).
// - Прямой `*.supabase.co` НИКОГДА не отключаем.
//
// Включается наличием env `VITE_SUPABASE_PROXY_URL`. Без неё поведение ровно как
// раньше — чистый прямой доступ (флаг по умолчанию выключен).

/** Прокси-адрес из окружения; пусто → резерв выключен, поведение не меняется. */
export const PROXY_URL = (import.meta.env.VITE_SUPABASE_PROXY_URL as string | undefined) || undefined

// Прокси реально обслуживает ТОЛЬКО свой origin: nginx на api.iskra-study.ru
// отдаёт `Access-Control-Allow-Origin` для РФ-домена iskra-study.ru (и своим же
// нативным сборкам на capacitor://localhost / localhost — у них свой dist с этим
// env). На edu-study-app.vercel.app прямой Supabase доступен всегда, а прокси
// для origin *.vercel.app CORS НЕ разрешает → любой фейловер туда ловит 503 и
// ошибку CORS в консоли и роняет вставку (аналитика, телеметрия). env
// `VITE_SUPABASE_PROXY_URL` выставлен и в Vercel Production (боевой бандл), так
// что одного наличия env мало: резерв держим выключенным на *.vercel.app, даже
// если env протёк в сборку. РФ-домен и нативка работают как раньше.
// docs/infra/domain-migration.md, ru-proxy.md.
function failoverAllowedHere(): boolean {
  if (typeof location === 'undefined') return true // нет window (native prerender/SSR) — доверяем сборке
  return !location.hostname.endsWith('.vercel.app')
}

export const ruFailoverEnabled = !!PROXY_URL && failoverAllowedHere()

/** Короткий потолок на пробу прямого пути перед уходом на прокси. */
const DIRECT_PROBE_MS = 2500
const CACHE_KEY = 'iskra:supabase-endpoint'

type Endpoint = 'direct' | 'proxy'
let chosen: Endpoint | null = null

// «Прокси» помним и между запусками (12 ч): иначе ученик из РФ при каждом
// открытии сайта/приложения сначала ждал 2,5 с пробы заблокированного прямого
// адреса. «Прямой» — только на вкладку: если его начнут резать, следующий
// запуск снова пробует и уходит на прокси. Сбой прокси стирает оба кэша.
const PROXY_MEMORY_MS = 12 * 60 * 60_000
function readCache(): Endpoint | null {
  try {
    const v = sessionStorage.getItem(CACHE_KEY)
    if (v === 'proxy' || v === 'direct') return v
    const saved = Number(localStorage.getItem(CACHE_KEY + ':proxy-at'))
    return Number.isFinite(saved) && saved > 0 && Date.now() - saved < PROXY_MEMORY_MS ? 'proxy' : null
  } catch { return null }
}
function writeCache(e: Endpoint) {
  try {
    sessionStorage.setItem(CACHE_KEY, e)
    if (e === 'proxy') localStorage.setItem(CACHE_KEY + ':proxy-at', String(Date.now()))
    else localStorage.removeItem(CACHE_KEY + ':proxy-at')
  } catch { /* приватный режим */ }
}
function clearCache() { try { sessionStorage.removeItem(CACHE_KEY); localStorage.removeItem(CACHE_KEY + ':proxy-at') } catch { /* ignore */ } }

function hrefOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}
/**
 * Origin Supabase для адресов, которые браузер грузит САМ, мимо fetch
 * (`<video src>`, `<img src>`). Резерв выше перехватывает только fetch: ссылка,
 * собранная на прямом `*.supabase.co`, у ученика из РФ уйдёт мимо прокси и не
 * дойдёт, хотя всё остальное в Искре работает. Поэтому такие ссылки строим на
 * узле, который уже выбран в этой сессии (или на прокси, если явно попросили —
 * например, прямой поток только что упал).
 */
export function supabaseMediaOrigin(directUrl: string, preferProxy = false): string {
  if (ruFailoverEnabled && PROXY_URL) {
    if (chosen === null) chosen = readCache()
    if (preferProxy || chosen === 'proxy') return new URL(PROXY_URL).origin
  }
  return new URL(directUrl).origin
}

/**
 * Готовая ссылка Supabase (подписанный адрес Storage, адрес функции) для тега,
 * который грузит её сам — `<img>`, `<audio>`, `<video>`. Ссылку на прямом
 * `*.supabase.co` переносим на выбранный в сессии узел; чужие ссылки не трогаем.
 */
export function supabaseMediaUrl(
  href: string,
  directUrl: string | undefined = import.meta.env.VITE_SUPABASE_URL as string | undefined,
): string {
  if (!directUrl) return href
  let directOrigin: string
  try { directOrigin = new URL(directUrl).origin } catch { return href }
  if (!href.startsWith(directOrigin + '/')) return href
  const origin = supabaseMediaOrigin(directUrl)
  return origin === directOrigin ? href : swapOrigin(href, directOrigin, origin)
}

/** Заменяем только origin (протокол+хост+порт), путь и query сохраняем. */
function swapOrigin(href: string, fromOrigin: string, toOrigin: string): string {
  return toOrigin + href.slice(fromOrigin.length)
}

// Хук: когда впервые выбран прокси, поднимаем на прокси и Realtime (websocket).
// Регистрирует supabase.ts после создания клиента (ему доступны ключ и URL).
let onProxyChosen: (() => void) | null = null
let proxyHookFired = false
export function registerProxyFailoverHook(fn: () => void) { onProxyChosen = fn }
function fireProxyHook() {
  if (proxyHookFired) return
  proxyHookFired = true
  try { onProxyChosen?.() } catch (e) { console.warn('[ru-proxy] realtime failover hook failed', e) }
}

/**
 * Оборачивает базовый fetch: для запросов к прямому origin Supabase пробует
 * прямой путь и при сетевой недоступности уходит на прокси. Ставится САМЫМ
 * НИЖНИМ в цепочке (под authTransport/withRestDeadline), чтобы их логика по
 * origin уже отработала на прямом адресе, а подмена origin случилась у сети.
 */
export function ruFailoverFetch(base: typeof fetch, directUrl: string, proxyUrl: string): typeof fetch {
  const directOrigin = new URL(directUrl).origin
  const proxyOrigin = new URL(proxyUrl).origin
  if (chosen === null) chosen = readCache()

  const toProxy = (input: RequestInfo | URL, init?: RequestInit): [RequestInfo | URL, RequestInit | undefined] => {
    const newHref = swapOrigin(hrefOf(input), directOrigin, proxyOrigin)
    // Request клонируем на новый URL (сохранит метод/заголовки/тело); строку/URL оставляем с init.
    return (typeof input === 'string' || input instanceof URL) ? [newHref, init] : [new Request(newHref, input), init]
  }

  // Bound database reads only. Storage downloads can legitimately take longer;
  // auth already supplies its own deadline in authTransport.
  async function proxyRead(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const own = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const [pi, pinit] = toProxy(input, init)
    if (!new URL(hrefOf(input)).pathname.startsWith('/rest/v1/')) return base(pi, pinit)
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(new DOMException('Proxy read timed out', 'TimeoutError')), 8_000)
    try {
      return await base(pi, { ...pinit, signal: own ? AbortSignal.any([own, deadline.signal]) : deadline.signal })
    } finally { clearTimeout(timer) }
  }

  return async function failover(input, init) {
    let ours = false
    try { ours = new URL(hrefOf(input)).origin === directOrigin } catch { /* относительный адрес — не наш */ }
    if (!ours) return base(input, init)

    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    // Every non-read: REST, Storage uploads, edge functions, auth. A 2.5s abort
    // would cut slow uploads and replay function calls that already ran.
    const write = method !== 'GET' && method !== 'HEAD'
    if (write) {
      // Probe a safe read before the FIRST write, never the mutation itself.
      // Aborting a POST does not prove its transaction was rolled back: replay
      // through another origin could apply the same action twice.
      if (chosen === null) await failover(`${directOrigin}/rest/v1/`, {
        method: 'HEAD', headers: init?.headers ?? (input instanceof Request ? input.headers : undefined),
        signal: init?.signal ?? (input instanceof Request ? input.signal : undefined),
      })
      try {
        if (chosen === 'proxy') {
          fireProxyHook()
          const [pi, pinit] = toProxy(input, init)
          return await base(pi, pinit)
        }
        // Keep the caller's normal REST deadline; the 2.5s route probe is not
        // a database transaction deadline. A failed write is NEVER replayed.
        return await base(input, init)
      } catch (error) {
        clearCache(); chosen = null; proxyHookFired = false
        throw error
      }
    }

    const own = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    // Only safe reads can move between endpoints. Never replay a mutation.
    const reset = () => { clearCache(); chosen = null; proxyHookFired = false }
    if (chosen === 'proxy') {
      fireProxyHook()
      try {
        const res = await proxyRead(input, init)
        if (res.status < 500) return res
        // A gateway outage must not pin this tab to a broken cached endpoint.
      } catch (error) {
        if (own?.aborted) throw error
      }
      reset()
      // Retry this read on the direct path once, under the caller's deadline.
      // Do not send it straight back to the proxy that just failed.
      try {
        const res = await base(input, init)
        chosen = 'direct'; writeCache('direct')
        return res
      } catch (error) { reset(); throw error }
    }

    // The short timeout discovers connectivity, not query execution speed.
    // Once direct access has answered, a legitimate >2.5s read must retain the
    // caller's normal deadline rather than being aborted and sent to Moscow.
    const probe = new AbortController()
    const timer = chosen === 'direct' ? undefined : setTimeout(
      () => probe.abort(new DOMException('RU proxy: direct probe timed out', 'TimeoutError')),
      DIRECT_PROBE_MS,
    )
    const signal = own ? AbortSignal.any([own, probe.signal]) : probe.signal
    try {
      const res = await base(input, { ...init, signal })
      if (chosen !== 'direct') { chosen = 'direct'; writeCache('direct') }
      return res
    } catch (e) {
      clearTimeout(timer)
      if (own?.aborted) throw e
      if (!(typeof input === 'string' || input instanceof URL)) throw e
      try {
        const res = await proxyRead(input, init)
        // A gateway error does not prove this endpoint is usable.
        if (res.status < 500) { chosen = 'proxy'; writeCache('proxy'); fireProxyHook() }
        else reset()
        return res
      } catch (e2) { reset(); throw e2 }
    } finally { clearTimeout(timer) }
  }
}
