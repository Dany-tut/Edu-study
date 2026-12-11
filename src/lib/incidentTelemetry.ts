// Список совпадает с частичным индексом analytics_events_incident_created_idx
// (supabase/migrations/20261124003000_analytics_incident_index.sql) — меняете список, обновите индекс.
// Diagnostic context contains technical breadcrumbs, never form values or OAuth URLs.
export const INCIDENT_EVENTS = new Set(['db_error', 'js_error', 'promise_rejection', 'react_crash', 'widget_crash',
  'native_crash', 'bootstrap_error', 'api_slow', 'api_stalled', 'ui_freeze', 'ui_loading_stalled', 'ui_blank', 'operation_failed', 'auth_failed', 'auth_stalled', 'resource_error',
  'video_buffering_start', 'video_buffering_end', 'video_unexpected_seek', 'video_playback_error', 'video_playback_retry', 'video_dropped_frames'])
type Breadcrumb = { at: string; event: string; path: string | null; endpoint?: string; status?: number }
const breadcrumbs: Breadcrumb[] = []
export function rememberDiagnosticEvent(event: string, path: string | null, meta: Record<string, unknown>) {
  if (!['page_view', 'api_request', 'auth_started', 'auth_cancelled', 'auth_completed', 'login', 'logout'].includes(event)) return
  breadcrumbs.push({ at: new Date().toISOString(), event, path,
    ...(typeof meta.endpoint === 'string' ? { endpoint: meta.endpoint } : {}),
    ...(typeof meta.status === 'number' ? { status: meta.status } : {}) })
  if (breadcrumbs.length > 30) breadcrumbs.shift()
}
export function sanitizeIncidentMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const clean = (value: unknown, depth = 0): unknown => {
    if (depth > 5) return '[depth limit]'
    if (typeof value === 'string') return value.slice(0, 4000)
      .replace(/([?&](?:access_token|refresh_token|token|code|apikey|key|password)=)[^&#\s]+/gi, '$1[redacted]')
      .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]')
      .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[jwt]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    if (Array.isArray(value)) return value.slice(0, 30).map(v => clean(v, depth + 1))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 40)
      .map(([k, v]) => [k, /password|secret|token|authorization|cookie/i.test(k) ? '[redacted]' : clean(v, depth + 1)]))
    return value
  }
  return clean(meta) as Record<string, unknown>
}
/** Device and clock context for troubleshooting, without geolocation or media identity. */
export function clientDiagnostics() {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean }; connection?: { effectiveType?: string; rtt?: number; downlink?: number; type?: string } }
  const platformHint = nav.userAgentData?.platform ?? navigator.platform ?? ''
  const ua = navigator.userAgent
  const platform = /android/i.test(platformHint + ' ' + ua) ? 'Android'
    : /iphone|ipad|ipod/i.test(ua) ? (/ipad/i.test(ua) ? 'iPad' : 'iPhone')
      : /mac/i.test(platformHint) && navigator.maxTouchPoints > 1 ? 'iPad'
      : /mac/i.test(platformHint) ? 'Mac'
        : /win/i.test(platformHint) ? 'Windows'
          : /linux/i.test(platformHint) ? 'Linux'
            : 'Браузер'
  const now = new Date()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'
  const connection = nav.connection
  return {
    client_platform: platform,
    client_timezone: timeZone,
    client_local_time: new Intl.DateTimeFormat('sv-SE', { timeZone, hour12: false, dateStyle: 'short', timeStyle: 'medium' }).format(now),
    client_utc_offset_min: -now.getTimezoneOffset(),
    ...(connection ? { network_effective_type: connection.effectiveType ?? null, network_rtt_ms: connection.rtt ?? null,
      network_downlink_mbps: connection.downlink ?? null, network_type: connection.type ?? null } : {}),
  }
}
export function incidentContext() {
  return { incident_id: crypto.randomUUID(), breadcrumbs: [...breadcrumbs],
    language: navigator.language, visibility: document.visibilityState,
    screen: `${screen.width}×${screen.height}`, pixel_ratio: window.devicePixelRatio,
    ...clientDiagnostics() }
}
/** Visible-window checks: sleep/background suspension must not look like a freeze. */
export function installRuntimeDiagnostics(report: (event: string, meta: Record<string, unknown>) => void) {
  let previous = performance.now()
  let wasVisible = document.visibilityState === 'visible'
  let loadingSince = 0
  let blankSince = 0
  let lastLoadingReport = -Infinity
  let lastBlankReport = -Infinity
  let lastPath = location.hash
  // Пауза таймера в простаивающей вкладке — не зависание: браузер (Edge
  // «эффективность», macOS App Nap) душит таймеры окна без ввода, даже когда
  // оно «visible». 28.11.2026 так набралось 8 «зависаний» админа в Конструкторе
  // за вечер — вкладка стояла, в крошках только фоновый опрос. Зависание
  // засчитываем, только если человек трогал страницу в последние 30 с.
  let lastInput = -Infinity
  const touched = () => { lastInput = performance.now() }
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const)
    window.addEventListener(type, touched, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => { previous = performance.now(); wasVisible = false; loadingSince = 0; blankSince = 0 })
  setInterval(() => {
    const now = performance.now()
    const visible = document.visibilityState === 'visible'
    if (visible && wasVisible && now - previous > 3000 && now - previous < 60000 && previous - lastInput < 30000)
      report('ui_freeze', { duration_ms: Math.round(now - previous - 1000), detection: 'event_loop_gap' })
    previous = now; wasVisible = visible
    if (!visible) return
    if (location.hash !== lastPath) { loadingSince = 0; blankSince = 0; lastPath = location.hash }
    // Explicit loading semantics only: role=status may be a permanent announcement.
    // A progressbar with aria-valuenow is a determinate meter (course progress,
    // lesson watched 40%) that stays on screen by design — not a loader. Counting
    // it reported a «stalled loader» every minute on the constructor.
    // data-diagnostic-loading="false": долгая работа со своим прогрессом
    // (расшифровка урока идёт минутами) — это не зависшая загрузка.
    const loaders = [...document.querySelectorAll('[aria-busy="true"]:not([data-diagnostic-loading="false"]), [role="progressbar"]:not([aria-valuenow]), [data-diagnostic-loading="true"]')]
      .filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0)
    loadingSince = loaders.length ? loadingSince || now : 0
    if (loadingSince && now - loadingSince >= 15000 && now - lastLoadingReport > 60000) {
      // Name the loader: without it the report says «something spins» and the
      // stalled widget cannot be found.
      // Optional chaining: a diagnostic must never throw out of the interval,
      // whatever the matched node turns out to be.
      const first = loaders[0] as Partial<Element> | undefined
      const cls = typeof first?.className === 'string' ? first.className : first?.getAttribute?.('class') ?? ''
      const loader = [first?.tagName?.toLowerCase(), first?.getAttribute?.('aria-label'), cls.slice(0, 60)]
        .filter(Boolean).join(' · ') || undefined
      report('ui_loading_stalled', { duration_ms: Math.round(now - loadingSince), loaders: loaders.length, loader })
      lastLoadingReport = now
    }
    const root = document.getElementById('root')
    const emptyRoot = root && !root.textContent?.trim() && !root.querySelector('canvas,video,img,svg,input')
    // Modal/MobileSheet render into document.body. The teacher chat launch page
    // can legitimately have an empty React root while its whole UI is a portal.
    // Hidden or empty dialogs must not mask a genuinely blank page.
    const visibleDialog = emptyRoot && [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some(el => {
      const box = el.getBoundingClientRect()
      return box.width > 0 && box.height > 0 && !el.closest('[hidden], [aria-hidden="true"]')
        && getComputedStyle(el).visibility !== 'hidden'
        && (!!el.textContent?.trim() || !!el.querySelector('canvas,video,img,svg,input'))
    })
    const blank = emptyRoot && !visibleDialog
    blankSince = blank ? blankSince || now : 0
    if (blankSince && now - blankSince >= 10000 && now - lastBlankReport > 60000) {
      report('ui_blank', { duration_ms: Math.round(now - blankSince) }); lastBlankReport = now
    }
  }, 1000)
  // Старая вкладка после выката теряет сразу все свои чанки: раньше это давало
  // 30–70 событий за одну миллисекунду (30.11.2026). Пачку отказов за полсекунды
  // пишем одним событием: первый файл, сколько всего и первые имена.
  let missing: string[] = []
  let missingTimer: ReturnType<typeof setTimeout> | undefined
  window.addEventListener('error', e => {
    if (e.target instanceof HTMLScriptElement || e.target instanceof HTMLLinkElement) {
      // Preserve only the asset filename; URL tokens and user paths stay private.
      const asset = e.target instanceof HTMLScriptElement ? e.target.src : e.target.href
      let name: string | undefined
      try { name = new URL(asset).pathname.split('/').pop() } catch { /* invalid URL */ }
      if (!name) return
      missing.push(name)
      if (missingTimer) return
      missingTimer = setTimeout(() => {
        const batch = missing; missing = []; missingTimer = undefined
        report('resource_error', { asset: batch[0], ...(batch.length > 1 ? { assets: batch.length, more: batch.slice(1, 6) } : {}) })
      }, 500)
    }
  }, true)
}
