// Возврат на экран согласия MCP после входа через соцсеть.
//
// Claude (и другие ИИ-помощники) открывают /oauth/consent?authorization_id=…
// на основном адресе Искры. Если учитель там не вошёл, страница показывает вход.
// Вход по паролю/коду/ключу перезагружает ту же страницу, а вход через
// Google/Apple/Яндекс/VK уходит к провайдеру и возвращается в корень — запрос
// подключения терялся, учитель просто попадал в кабинет (29.11.2026).
// Поэтому перед уходом к провайдеру адрес согласия запоминаем, а после
// успешного входа учителя возвращаемся на него.

const KEY = 'iskra:oauth-consent-return'
const TTL_MS = 10 * 60 * 1000 // запрос авторизации Supabase живёт 10 минут
const SAFE = /^\/oauth\/consent\?authorization_id=[A-Za-z0-9_-]{8,128}$/

/** Вызвать перед уходом к провайдеру входа. Сохраняет только адрес согласия. */
export function rememberOAuthConsentReturn(location: { pathname: string; search: string } = window.location) {
  const url = `${location.pathname}${location.search}`
  if (!SAFE.test(url)) return
  try { localStorage.setItem(KEY, JSON.stringify({ url, at: Date.now() })) } catch { /* приватный режим */ }
}

/** Забрать сохранённый адрес (один раз). Чужие и просроченные значения отбрасываются. */
export function takeOAuthConsentReturn(now = Date.now()): string | null {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY); localStorage.removeItem(KEY) } catch { return null }
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as { url?: unknown; at?: unknown }
    if (typeof v.url !== 'string' || !SAFE.test(v.url)) return null
    if (typeof v.at !== 'number' || now - v.at > TTL_MS || v.at > now + 60_000) return null
    return v.url
  } catch { return null }
}
