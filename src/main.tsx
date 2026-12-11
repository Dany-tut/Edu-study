import {captureClassCompose} from './lib/tgClassComposeLink'
import './lib/polyfills' // первым: заплатки API для старых iOS до Supabase и приложения
import './lib/platform' // data-platform на <html>: iphone | ipad | android | pc
import { initialRouteTarget } from './lib/initialRoute'
import { captureTgJoin } from './lib/tgJoin'
import { initNativeCrashReporting } from './lib/nativeCrashReporting'
import { initWebCrashReporting } from './lib/webCrashReporting'
import { initAnalytics } from './lib/analytics'
import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import './index.css'
import { startTextFades } from './lib/textFades'
import { installTableHeaderWheel } from './lib/tableHeaderWheel'
import App from './App.tsx'
import MfaGate from './components/mfa/MfaGate'
import ErrorBoundary from './components/ErrorBoundary'
import OfflineBanner from './components/OfflineBanner'
import { WindowSoftEdges } from './components/SoftEdge'
import { IS_IOS } from './lib/platform'
import { startSoftEdges } from './lib/softEdges'
import { recoverFromChunkError } from './lib/chunkError'
import { guardStylesheet } from './lib/cssGuard'
import './lib/pwaInstall' // register beforeinstallprompt listener ASAP (fires once)
import { Capacitor } from '@capacitor/core'
import { initAppLock } from './lib/appLock'
import './styles/android.css' // Android: таблетки с заливкой и Roboto — только под [data-platform="android"]
import { initAndroidBack } from './lib/androidBack'

const NativeTitleTooltips = lazy(() => import('./components/NativeTitleTooltips'))

// В приложении (Capacitor) service worker не нужен: ассеты и так в бандле, а
// автообновляемый SW только вредит — он держит предзагруженную оболочку и после
// переустановки отдавал ДРЕВНИЙ app-shell (чанк, которого в новой сборке уже
// нет) мимо свежего бандла: экран входа застревал на старой версии. Снимаем
// любые зарегистрированные SW и чистим их кеши; vite-plugin-pwa (injectRegister
// auto) иначе зарегистрирует новый, поэтому делаем это и на load.
if (Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  const killSW = () => {
    navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {})
    if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {})
  }
  killSW()
  window.addEventListener('load', killSW)
}

// ── Адрес без решётки ────────────────────────────────────────────────────────
//
// Маршруты живут в hash (#/teacher), а руками набирают /teacher — Vercel отдаёт
// тот же index.html, и открывался кабинет ученика. Путь переносим в hash до
// того, как его кто-то прочтёт.
// Мини-апп Telegram по ссылке группы: ?tgjoin + #tgWebAppData → #/tg-join (lib/tgJoin).
{
  const tgTarget = captureTgJoin(window.location) ?? captureClassCompose(window.location)
  if (tgTarget) window.history.replaceState(null, '', tgTarget)
}
{
  const target = initialRouteTarget(window.location, import.meta.env.DEV)
  if (target) window.history.replaceState(null, '', target)
}

// ── PostHog — после первого кадра, отдельным чанком ──────────────────────────
//
// Библиотека весит ~200 КБ и в главном чанке стояла впереди приложения: её
// нужно было скачать и выполнить до того, как человек увидит хоть что-то.
// Ничего срочного она не делает — первый pageview спокойно уходит на пару
// сотен миллисекунд позже. Переходы, случившиеся до загрузки, копятся в
// очереди, чтобы ни один не потерялся.
const phKey = import.meta.env.VITE_POSTHOG_KEY
if (phKey) {
  const pending: string[] = []
  const path = () => window.location.hash || '/'
  let track = (p: string) => { pending.push(p) }
  const onHash = () => track(path())
  window.addEventListener('hashchange', onHash)
  track(path())

  const boot = () => {
    void import('posthog-js').then(({ default: posthog }) => {
      posthog.init(phKey, {
        api_host: 'https://eu.i.posthog.com',
        capture_pageview: false, // управляем вручную через hashchange
        session_recording: { maskAllInputs: true },
      })
      track = p => posthog.capture('$pageview', { path: p })
      for (const p of pending.splice(0)) track(p)
    }).catch(() => { /* аналитика не обязана взлететь */ })
  }
  // requestIdleCallback есть не везде (в Safari до 18 — нет), поэтому таймер
  // как запасной путь: важно лишь не соревноваться с первой отрисовкой.
  if ('requestIdleCallback' in window) window.requestIdleCallback(boot, { timeout: 3000 })
  else setTimeout(boot, 1200)
}

// After a new deploy, a client running the old HTML asks for a JS chunk whose
// hashed filename no longer exists → white screen. Recover by force-reloading
// ONCE to pull the fresh index.html and its current chunk hashes. Приметы и
// гард от цикла живут в lib/chunkError (тот же список читает WidgetBoundary).
;(() => {
  const recover = (msg: string) => { void recoverFromChunkError(msg) }
  // preventDefault() здесь НЕ вызывается, хотя соблазн есть: событие cancelable,
  // и отмена гасит красную ошибку в консоли. Но у Vite отменённый preloadError
  // означает «ошибку обработали» — `baseModule().catch(handlePreloadError)`
  // возвращает undefined, и промис import() РЕЗОЛВИТСЯ пустотой вместо отказа.
  // Дальше на месте вызова получаем `Cannot read properties of undefined
  // (reading 'COURSE_SUMMARY')` вместо честного «чанк не доехал», а retryImport
  // не срабатывает вовсе: его .catch по резолву не зовётся.
  window.addEventListener('vite:preloadError', (e) => {
    recover(String((e as unknown as { payload?: { message?: string } }).payload?.message ?? 'dynamically imported module'))
  })
  window.addEventListener('error', (e) => recover(String(e?.message ?? '')))
  window.addEventListener('unhandledrejection', (e) => {
    const r = (e as PromiseRejectionEvent).reason
    recover(String(r instanceof Error ? r.message : r ?? ''))
  })
})()

// Пропавший CSS ошибок не даёт: страница живая, но без единого стиля.
// Отдельный сторож — см. lib/cssGuard.
guardStylesheet()

// Global scroll-aware scrollbar: show thumb only while scrolling, hide after idle.
;(() => {
  const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>()
  window.addEventListener('scroll', e => {
    const el = e.target as Element | Document
    if (!el || !(el instanceof Element)) return
    el.classList.add('is-scrolling')
    const prev = timers.get(el)
    if (prev) clearTimeout(prev)
    timers.set(el, setTimeout(() => { el.classList.remove('is-scrolling') }, 800))
  }, { capture: true, passive: true })
})()

// Пословный словарь (см. lexicon.ts) грузится отдельным чанком и нужен на
// уроке, в карточках и в тренажёре — то есть почти всем, но не для первого
// кадра. Просим его на простое: к моменту, когда ученик откроет урок, он уже
// на месте, а первую отрисовку он не задержал.
//
// ТОЛЬКО ученику. Чанк весит 933 КБ (≈300 КБ сжатым) и качается почти секунду —
// замер на проде. Гостю на лендинге и учителю в кабинете он не нужен ни на
// одном экране, а канал делит с теми запросами, которые нужны.
;(() => {
  const hasStudent = (() => {
    try { return !!localStorage.getItem('student_session') } catch { return false }
  })()
  if (!hasStudent) return
  const warm = () => { void import('./lib/lexicon').then(m => m.ensureGloss()).catch(() => { /**/ }) }
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 5000 })
  else setTimeout(warm, 2000)
})()

const StudentTrackStand = window.location.pathname.replace(/\/+$/, '') === '/student-track-stand'
  ? lazy(() => import('./components/studentTrackStand/StudentTrackStand')) : null

const StudentWidgetStand = window.location.pathname.replace(/\/+$/, '') === '/student-widget-stand'
  ? lazy(() => import('./components/studentWidgetStand/StudentWidgetStand')) : null

const RecordingMontageStand = import.meta.env.DEV && window.location.pathname.replace(/\/+$/, '') === '/recording-montage-stand'
  ? lazy(() => import('./components/recordingMontageStand/RecordingMontageStand')) : null
const LessonMontageStand = import.meta.env.DEV && window.location.pathname.replace(/\/+$/, '') === '/lesson-montage-stand'
  ? lazy(() => import('./components/lessonMontageStand/LessonMontageStand')) : null

// ИСК-4: прототип «Стереть монеткой». В DEV — по /#/scratch-stand; в тестовой
// сборке с VITE_SCRATCH_PREVIEW=1 — сразу при запуске, «В приложение» уходит
// в обычный кабинет до следующего холодного старта. В прод-сборке флага нет.
const scratchPreviewBuild = import.meta.env.VITE_SCRATCH_PREVIEW === '1'
const ScratchStand = (import.meta.env.DEV && (window.location.pathname.replace(/\/+$/, '') === '/scratch-stand' || window.location.hash === '#/scratch-stand'))
  || (scratchPreviewBuild && (() => { try { return sessionStorage.getItem('scratch-preview-skip') !== '1' } catch { return true } })())
  ? lazy(() => import('./components/scratchStand/ScratchStand')) : null
const leaveScratchPreview = () => {
  try { sessionStorage.setItem('scratch-preview-skip', '1') } catch { /* нет хранилища — просто перезагрузка */ }
  if (window.location.hash === '#/scratch-stand') window.location.hash = ''
  window.location.reload()
}

const FeedbackTriageStand = import.meta.env.DEV && (window.location.pathname.replace(/\/+$/, '') === '/feedback-triage-stand' || window.location.hash === '#/feedback-triage-stand')
  ? lazy(() => import('./components/teacher/feedbackTriageStand/FeedbackTriageStand')) : null

startTextFades()
installTableHeaderWheel()
if (IS_IOS) startSoftEdges()

// Короткая ссылка на курс /c/<token> (её отдаёт api/course-card с превью для
// мессенджеров). Если до приложения дошёл index.html — без функции: dev, зеркало
// без прокси — переводим на хэш-маршрут, где живёт страница записи.
{
  const short = /^\/c\/([A-Za-z0-9]{10,40})\/?$/.exec(window.location.pathname)
  if (short) window.history.replaceState(null, '', `/#/c/${short[1]}${window.location.search}`)
}
// Install diagnostics before rendering; App's later call is idempotent.
initAnalytics()
void initNativeCrashReporting()
initWebCrashReporting()
// Старый браузер: index.html уже показал экран «обновите iOS» — не затираем его.
initAppLock()
initAndroidBack()
if (!(window as Window & { __iskraUnsupported?: boolean }).__iskraUnsupported) createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Системная настройка «уменьшить движение» — для всего framer-motion
        сразу: без неё бесконечные repeat: Infinity её не слушали. */}
    <MotionConfig reducedMotion="user">
      <OfflineBanner />
      <Suspense fallback={null}><NativeTitleTooltips /></Suspense>
      {IS_IOS && <WindowSoftEdges />}
      <ErrorBoundary>
        {ScratchStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><ScratchStand onExit={leaveScratchPreview} /></Suspense> : FeedbackTriageStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><FeedbackTriageStand /></Suspense> : LessonMontageStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><LessonMontageStand /></Suspense> : RecordingMontageStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><RecordingMontageStand /></Suspense> : StudentWidgetStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><StudentWidgetStand /></Suspense> : StudentTrackStand ? <Suspense fallback={<div role="status">Загружаем стенд Искры…</div>}><StudentTrackStand /></Suspense> : <MfaGate><App /></MfaGate>}
      </ErrorBoundary>
    </MotionConfig>
  </StrictMode>,
)
