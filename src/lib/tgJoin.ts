// Ссылка группы в Telegram (Figma «Искра», стр. 49, путь B). Бот открывает
// мини-апп <сайт>/?tgjoin=<токен>, Telegram дописывает #tgWebAppData=… с
// подписанными данными пользователя. Маршруты Искры живут в hash, поэтому до
// роутера забираем оба значения, кладём в localStorage (вход через Яндекс/VK
// уходит со страницы и возвращается) и ставим адрес #/tg-join.
// Скрипт telegram-web-app.js не подключаем: initData читаем из адреса сами.

const KEY = 'iskra:tgJoin'
const TTL_MS = 2 * 60 * 60 * 1000

export type TgJoin = { token: string; initData: string; at: number }

/** Вызывается из main.tsx до роутера. Возвращает адрес для replaceState или null. */
export function captureTgJoin(loc: { pathname: string; search: string; hash: string }): string | null {
  const q = new URLSearchParams(loc.search)
  const token = q.get('tgjoin')
  if (!token || !/^g_[0-9a-f]{24}$/.test(token)) return null
  const initData = new URLSearchParams(loc.hash.replace(/^#/, '')).get('tgWebAppData') ?? ''
  try { localStorage.setItem(KEY, JSON.stringify({ token, initData, at: Date.now() } satisfies TgJoin)) } catch { /* приватный режим */ }
  q.delete('tgjoin')
  const rest = q.toString()
  return `${loc.pathname}${rest ? '?' + rest : ''}#/tg-join`
}

export function pendingTgJoin(): TgJoin | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TgJoin | null
    if (!raw?.token || Date.now() - raw.at > TTL_MS) return null
    return raw
  } catch { return null }
}

export function clearTgJoin() { try { localStorage.removeItem(KEY) } catch { /* no-op */ } }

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
