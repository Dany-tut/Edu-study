import { createClient } from '@supabase/supabase-js'
import { diagnosticFetch } from './diagnosticFetch'
import { teacherViewFetch } from './teacherView'
import { withRequestTiming } from './platformPerformance'
import { authTransport } from './authTransport'
import { ruFailoverFetch, ruFailoverEnabled, PROXY_URL, registerProxyFailoverHook } from './supabaseFailover'
import { withWriteActivity } from './sync/writeActivity'

// Public client used from the browser. The publishable key is safe to ship —
// all access is enforced server-side by Row Level Security policies.
// Secrets (service_role / DB password) never live here; they stay server-only.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

if (!url || !key) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY. ' +
    'Copy .env.example → .env.local and fill them in.',
  )
}

// Потолок для запросов к базе (/rest/v1). У самой базы statement_timeout 8 с,
// так что ответ дольше минуты — это повисшая мобильная сеть, а не работа. Без
// потолка сохранение крутилось бесконечно и не показывало ошибку. Ставим с
// запасом на медленный 3G и большие курсы; Auth держит свой срок в
// authTransport, функции и хранилище (загрузки, ИИ) не трогаем.
const REST_DEADLINE_MS = 60_000
function withRestDeadline(base: typeof fetch, backend: string): typeof fetch {
  const origin = new URL(backend).origin
  return (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    let rest = false
    try { const u = new URL(href); rest = u.origin === origin && u.pathname.startsWith('/rest/v1/') } catch { /* относительный адрес — не наш */ }
    if (!rest) return base(input, init)
    const deadline = new AbortController()
    setTimeout(() => deadline.abort(new DOMException('Timed out', 'TimeoutError')), REST_DEADLINE_MS)
    const own = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    return base(input, { ...init, signal: own ? AbortSignal.any([own, deadline.signal]) : deadline.signal })
  }
}

// Российский резерв (docs/infra/ru-proxy.md §3.3). Клиент ОСТАЁТСЯ на прямом URL
// (storageKey/сессии не трогаем), а самый нижний слой fetch при недоступности
// прямого адреса из сети клиента уходит на прокси. Без VITE_SUPABASE_PROXY_URL —
// обычный teacherViewFetch, поведение не меняется.
const networkFetch = ruFailoverEnabled ? ruFailoverFetch(teacherViewFetch, url, PROXY_URL!) : teacherViewFetch

// OAuth returns a one-time query code, leaving the application's hash router intact.
export const supabase = createClient(url, key, {
  auth: {
    flowType: 'pkce',
    // Вход по ключу доступа (lib/passkey.ts). Кнопка видна, только когда ключи
    // включены в Supabase (/auth/v1/settings → passkeys_enabled).
    experimental: { passkey: true },
    // auth-js 2.118 coordinates refreshes across tabs without a shared lock.
    // Opting into the legacy navigatorLock blocks every authenticated request
    // behind stalled tabs and creates repeated 5s lock-stealing failures.
    // Keep the SDK default, including its guard against stale refresh commits.
  // withWriteActivity — внешним слоем и ТОЛЬКО наблюдает: передаёт input/init
  // дальше теми же объектами и возвращает тот же промис (docs/saving.md §7).
  }, global: { fetch: withWriteActivity(withRequestTiming(diagnosticFetch(authTransport(withRestDeadline(networkFetch, url), url), url)), url) },
})

// Когда fetch впервые ушёл на прокси (прямой недоступен — РФ), переключаем на
// прокси и Realtime: его websocket строится из прямого URL клиента и через
// fetch-обёртку НЕ фейловерится. storageKey это НЕ затрагивает (он в auth-
// хранилище, не в realtime endpoint). Пересобираем realtime-клиент на
// wss://<proxy>/realtime/v1 публичным конструктором, старый отключаем.
// ВНИМАНИЕ РЕВЬЮ: внутренний setAuth при рефреше токена supabase-js шлёт на
// исходный realtime-клиент; здесь токен берётся колбэком accessToken на connect.
// Realtime некритичен для входа — если пересборка окажется ненадёжной на новой
// версии realtime-js, он просто не поднимется в РФ, вход при этом работает.
if (ruFailoverEnabled) {
  registerProxyFailoverHook(() => {
    const prev = supabase.realtime
    // Тот же класс, что уже использует клиент (его точная версия) — без прямой
    // зависимости на @supabase/realtime-js (она транзитивная).
    const Ctor = prev.constructor as new (
      endpoint: string,
      options: { params?: Record<string, string>; accessToken?: () => Promise<string> },
    ) => typeof supabase.realtime
    const wss = `${PROXY_URL!.replace(/^http/, 'ws')}/realtime/v1`
    const next = new Ctor(wss, {
      params: { apikey: key },
      accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? key,
    })
    ;(supabase as unknown as { realtime: typeof supabase.realtime }).realtime = next
    void prev.disconnect()
  })
}

// Адрес и ключ отдельно: на выгрузке страницы обычный клиент не годится —
// его fetch умирает вместе со страницей. Телеметрия досылает последнюю пачку
// сырым fetch с keepalive (см. lib/analytics.ts), и ему нужны те же URL и ключ.
export const SUPABASE_URL = url
export const SUPABASE_KEY = key
