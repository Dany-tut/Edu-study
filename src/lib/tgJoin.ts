// Ссылка группы в Telegram (Figma «Искра», стр. 49, путь B). Бот открывает
// мини-апп <сайт>/?tgjoin=<токен>, Telegram дописывает #tgWebAppData=… с
// подписанными данными пользователя. Маршруты Искры живут в hash, поэтому до
// роутера забираем оба значения, кладём в localStorage (вход через Яндекс/VK
// уходит со страницы и возвращается) и ставим адрес #/tg-join.
// Контекст сохраняем и в памяти: iOS WebView может запретить Web Storage.

const KEY = 'iskra:tgJoin'
const TTL_MS = 2 * 60 * 60 * 1000

export type TgJoin = { token: string; initData: string; at: number }
let current: TgJoin | null = null
function valid(raw: unknown): raw is TgJoin {
  const r = raw as Partial<TgJoin> | null
  return !!r && typeof r.token === 'string' && /^g_[0-9a-f]{24}$/.test(r.token)
    && typeof r.initData === 'string' && typeof r.at === 'number'
    && r.at <= Date.now() + 60_000 && Date.now() - r.at < TTL_MS
}
function save(join: TgJoin) {
  current = join
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try { window[name].setItem(KEY, JSON.stringify(join)) } catch { /* memory is sufficient for this launch */ }
  }
}

/** Вызывается из main.tsx до роутера. Возвращает адрес для replaceState или null. */
export function captureTgJoin(loc: { pathname: string; search: string; hash: string }): string | null {
  const q = new URLSearchParams(loc.search)
  const token = q.get('tgjoin')
  if (!token || !/^g_[0-9a-f]{24}$/.test(token)) return null
  const incoming = new URLSearchParams(loc.hash.replace(/^#/, '')).get('tgWebAppData') ?? ''
  const previous = pendingTgJoin()
  const initData = incoming || (previous?.token === token ? previous.initData : '')
  save({ token, initData, at: incoming || !previous ? Date.now() : previous.at })
  // The group token is not a login credential. Keep it so reload can recover the target.
  // Signed Telegram initData stays out of the URL and is always verified by the server.
  const rest = q.toString()
  return `${loc.pathname}${rest ? '?' + rest : ''}#/tg-join`
}

export function pendingTgJoin(): TgJoin | null {
  if (valid(current)) return current
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try {
      const raw: unknown = JSON.parse(window[name].getItem(KEY) ?? 'null')
      if (valid(raw)) { current = raw; return raw }
    } catch { /* try next store */ }
  }
  return null
}

export function clearTgJoin() {
  current = null
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try { window[name].removeItem(KEY) } catch { /* no-op */ }
  }
  const url = new URL(window.location.href)
  if (url.searchParams.has('tgjoin')) {
    url.searchParams.delete('tgjoin')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  }
}

/** Закрыть мини-апп без telegram-web-app.js: мобильные клиенты и Telegram Web. */
export function closeTelegramApp(): boolean {
  const w = window as unknown as { TelegramWebviewProxy?: { postEvent: (e: string, d: string) => void }; external?: { notify?: (s: string) => void } }
  try {
    if (w.TelegramWebviewProxy) { w.TelegramWebviewProxy.postEvent('web_app_close', '{}'); return true }
    if (window.parent !== window) { window.parent.postMessage(JSON.stringify({ eventType: 'web_app_close', eventData: {} }), '*'); return true }
    if (w.external?.notify) { w.external.notify(JSON.stringify({ eventType: 'web_app_close', eventData: {} })); return true }
  } catch { /* не в Telegram */ }
  return false
}
