import {classComposeReturn,rememberClassCompose,clearClassCompose} from './lib/tgClassComposeLink'
import JournalSkeleton from './components/teacher/JournalSkeleton'
import ConstructorLoadingState from './components/teacher/ConstructorLoadingState'
import { fetchScheduleDays } from './lib/db'
import { applyLessonParticipation, fetchLessonParticipation } from './lib/lessonParticipation'
import { useState, useEffect, lazy, Suspense, startTransition } from 'react'
import { LoopIconProvider } from './components/icons/LoopIcon'
import { retryImport } from './lib/chunkError'
import { isStudentWorkspaceRoute } from './lib/workspaceRoute'
import { hasStoredAuth, lastCabinet, likelyStaff, rememberCabinet } from './lib/cabinetChoice'
import { performanceStage } from './lib/platformPerformance'
import { hasSavedJournalWorkTab, prefetchTeacherJournalSnapshot } from './lib/journalSnapshotStartup'
import { getViewAs } from './lib/teacherView'
const StudentLoginPage = lazy(() => retryImport(() => import('./pages/StudentLoginPage')))
const NativeEntryPage = lazy(() => retryImport(() => import('./pages/NativeEntryPage')))
const LandingPage = lazy(() => retryImport(() => import('./pages/LandingPage')))

// ── Кабинет учителя и разовые экраны — отдельными чанками ────────────────────
//
// Эти страницы висели обычными импортами, то есть ехали в главный чанк всем
// подряд. Один кабинет учителя — это 2,1 МБ из 12 (Конструктор, редакторы
// курса и урока, админка), которые ученик на телефоне качал и разбирал, ни
// разу их не увидев. Точки входа взаимоисключающие (или #/teacher, или
// кабинет ученика), так что ленивая загрузка не отнимает ничего у первого
// кадра ни у той стороны, ни у другой.
// The student workspace is mutually exclusive with native entry and teacher sign-in.
// Keep its lesson, course-track and widget code out of those startup paths.
const DashboardPage = lazy(() => retryImport(() => import('./pages/DashboardPage')))
const FriendProfilePage = lazy(() => retryImport(() => import('./pages/FriendProfilePage')))
const loadTeacherWorkspace = () => retryImport(() => import('./components/teacher/journalStand/JournalStand'))
const TeacherWorkspace = lazy(loadTeacherWorkspace)
const JournalStand = import.meta.env.DEV ? lazy(() => retryImport(() => import('./components/teacher/journalStand/JournalStand'))) : null
const ExampleGroups = import.meta.env.DEV ? lazy(() => retryImport(() => import('./components/teacher/journalStand/ExampleGroups'))) : null
const TeacherLoginPage = lazy(() => retryImport(() => import('./pages/teacher/TeacherLoginPage')))
const TeacherRouteGate = lazy(() => retryImport(() => import('./components/teacher/TeacherRouteGate')))
const JoinPage = lazy(() => retryImport(() => import('./pages/JoinPage')))
const CatalogPage = lazy(() => retryImport(() => import('./pages/catalog/CatalogPage')))
import { pendingTgJoin, clearTgJoin } from './lib/tgJoin'
const TeacherChatMiniAppPage = lazy(() => retryImport(() => import('./pages/teacher/TeacherChatMiniAppPage')))
const TelegramJoinPage = lazy(() => retryImport(() => import('./pages/TelegramJoinPage')))
const CourseLinkJoinPage = lazy(() => retryImport(() => import('./pages/courseLink/CourseLinkJoinPage')))
const JoinTeacherPage = lazy(() => retryImport(() => import('./pages/JoinTeacherPage')))
const DiagnosticTestPage = lazy(() => retryImport(() => import('./pages/DiagnosticTestPage')))
const ReviewSession = lazy(() => retryImport(() => import('./components/ReviewSession')))
// Гостевой тренажёр тянет за собой весь LanguageTrainer — во входной чанк ему
// нельзя (см. reference-bundle-weight): гостей единицы, а платят за вес все.
const GuestTrainerPage = lazy(() => retryImport(() => import('./pages/GuestTrainerPage')))
const OAuthConsentPage = lazy(() => retryImport(() => import('./pages/teacher/OAuthConsentPage')))
const ParentReportPage = lazy(() => retryImport(() => import('./pages/ParentReportPage')))
import { supabase } from './lib/supabase'
import { getStudentSession, STUDENT_SESSION_EVENT } from './lib/studentSession'
import { initAnalytics, trackPath } from './lib/analytics'
import ConsentOverlay, { hasStudentConsent } from './components/ConsentOverlay'
const StickerRevealGate = lazy(() => retryImport(() => import('./components/StickerRevealGate')))
import InstallPrompt from './components/InstallPrompt'
import ConfirmHost from './components/ConfirmHost'
import type { Session } from '@supabase/supabase-js'
import { Capacitor } from '@capacitor/core'
import './store/themeStore' // initialise theme + apply data-theme before first render
import { useStudentData } from './store/studentDataStore'
import { finishSocialLogin, initializeNativeOAuth, hasPendingSocialAuth, isCustomOAuthCallback, takePendingLink, confirmSocialLink } from './lib/socialAuth'
import SocialCallbackPage from './components/SocialCallbackPage'
import { parseCourseLinkHash } from './lib/courseLink'
import {
  bootTrainerLink, parseTrainerLink, queueTrainerLink, stashTrainerLink, takeStashedTrainerLink,
  trainerHash,
} from './lib/trainerLink'

// ── Присланная ссылка переживает вход ────────────────────────────────────────
//
// Ссылку на экран тренажёра чаще всего открывает тот, у кого в этой вкладке нет
// сессии. Кабинет показывает ему лендинг — и это правильно, — но адрес при
// первом же переходе на «Войти» стирается, и после входа человек оказывается на
// своей главной, без следа того, ради чего пришёл. Ссылка откладывается ДО
// лендинга и возвращается сразу после входа.
//
// НА УРОВНЕ МОДУЛЯ, А НЕ В ЭФФЕКТЕ. Адрес обязан встать на место до первого
// рендера кабинета: DashboardPage читает его один раз, на монтировании, и hash,
// поставленный эффектом выше по дереву, до него уже не доедет — экран останется
// главной, а адрес будет утверждать обратное. Тот же приём, что у темы
// (см. импорт themeStore выше): подготовка до первого кадра.
void (() => {
  const link = bootTrainerLink()
  if (!getStudentSession()) {
    if (link) stashTrainerLink(link)
    return
  }
  // Адрес уже на месте (вошедший открыл ссылку сам) — отложенному тут делать
  // нечего, иначе он увёл бы человека со свежей ссылки на позавчерашнюю.
  if (link) return
  const back = takeStashedTrainerLink()
  if (!back) return
  // Оба канала сразу: hash — чтобы кабинет открыл вкладку тренажёра и адрес не
  // врал, очередь — чтобы сам тренажёр знал, какой экран показать.
  queueTrainerLink(back)
  window.history.replaceState(null, '', trainerHash(back))
})()
// Пока чанк страницы едет, показываем пустой экран цвета фона, а не белый
// провал: страницы ниже сами рисуют свою загрузку, а мигание белым между
// кадрами заметнее, чем лишние 150 мс тишины.
function Chunk({ children, fallback }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return (
    <Suspense fallback={fallback ?? <div style={{ minHeight: '100vh', background: 'var(--color-bg)' }} />}>
      {children}
    </Suspense>
  )
}

// В приложении (обёртка Capacitor, ios/) лендинг с заявкой не нужен: его
// скачали, чтобы войти. Пустой адрес = экран входа, а учитель с живой сессией
// сразу попадает в кабинет — иначе после каждого холодного запуска он шёл
// «Войти → Я преподаватель», хотя давно вошёл.
const IS_NATIVE = Capacitor.isNativePlatform()

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const handler = (event: HashChangeEvent) => {
      const next = window.location.hash
      if (next === '#/' && new URL(event.oldURL || window.location.href).hash.startsWith('#/teacher') && getStudentSession()) startTransition(() => setHash(next))
      else setHash(next)
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  return hash
}

export default function App() {
  // Хост подтверждений — один на всё приложение, выше любого роута: спросить
  // могут и из кабинета, и из лендинга, и во время редиректа.
  return (
    <LoopIconProvider>
      <AppRoutes />
      <ConfirmHost />
    </LoopIconProvider>
  )
}

function AppRoutes() {
  const hash = useHashRoute()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)
  const [consented, setConsented] = useState(hasStudentConsent())
  const loadStudentData = useStudentData(s => s.load)
  // Карточка ученика (смена предмета в профиле идёт без перезагрузки): по ней
  // кабинет пересобирается, а эффекты загрузки перезапускаются.
  const [studentCard, setStudentCard] = useState(() => { const s = getStudentSession(); return s ? `${s.id}:${s.groupId}` : '' })
  useEffect(() => {
    const onSwitch = () => { const s = getStudentSession(); setStudentCard(s ? `${s.id}:${s.groupId}` : '') }
    window.addEventListener(STUDENT_SESSION_EVENT, onSwitch)
    return () => window.removeEventListener(STUDENT_SESSION_EVENT, onSwitch)
  }, [])
  const progressScope = useStudentData(s => s.scopeStudentIds.join(','))
  const studentWorkspace = isStudentWorkspaceRoute(hash, window.location.pathname)
  const directJournalRoute = hash.split('?')[0] === '#/teacher/gradebook'

  // Голый адрес = выбор кабинета ДО первого кадра (lib/cabinetChoice.ts).
  // Раньше корень сразу рисовал кабинет ученика по сохранённой карточке, а
  // после Google/Apple роль проверялась уже потом — учитель видел пару секунд
  // чужого кабинета. Теперь, пока ответ не ясен, держим пустой фон и не
  // начинаем грузить данные ученика.
  const [authWaitOver, setAuthWaitOver] = useState(false)
  const [, setAuthTick] = useState(0)
  const rootRoute = (hash === '' || hash === '#' || hash === '#/') && window.location.pathname !== '/oauth/consent' && !recovery
  const sessionResolving = session === undefined && (hasStoredAuth() || hasPendingSocialAuth())
  const finishingSocialAuth = rootRoute && !authWaitOver && hasPendingSocialAuth() && session !== null
  const wantsTeacher = rootRoute && (!getStudentSession() || lastCabinet() === 'teacher')
  const teacherHome = wantsTeacher && likelyStaff(session)
  const holdRoot = finishingSocialAuth || teacherHome || (wantsTeacher && sessionResolving)

  useEffect(() => {
    if (teacherHome && !finishingSocialAuth) window.location.replace('#/teacher')
  }, [teacherHome, finishingSocialAuth])
  // Завершение входа само сменит адрес. Ошибка адрес не меняет — будим рендер
  // по событию; зависший ответ не держит заставку дольше 10 секунд.
  useEffect(() => {
    if (!finishingSocialAuth) return
    const wake = () => setAuthTick(n => n + 1)
    const timer = window.setTimeout(() => setAuthWaitOver(true), 10_000)
    window.addEventListener('iskra:auth-error', wake)
    window.addEventListener('iskra:auth-cancelled', wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('iskra:auth-error', wake)
      window.removeEventListener('iskra:auth-cancelled', wake)
    }
  }, [finishingSocialAuth])
  // Ученический кабинет запоминают кнопки переключения и вход ученика.
  useEffect(() => {
    if (hash.startsWith('#/teacher') && likelyStaff(session)) rememberCabinet('teacher')
  }, [hash, session])

  // Behavioural telemetry: init once, then log every route change.
  useEffect(() => { performanceStage('app-mounted'); initAnalytics() }, [])
  useEffect(() => { performanceStage('route-ready'); trackPath(hash || '#/') }, [hash])

  // A cold direct journal link otherwise waits for the route gate and the large
  // lazy journal chunk before it can even begin the snapshot request. Start both
  // in parallel as soon as a locally recognized staff session is restored.
  useEffect(() => {
    if (!directJournalRoute || !likelyStaff(session) || !session) return
    performanceStage('journal-startup-prefetch-start')
    void loadTeacherWorkspace().then(() => performanceStage('journal-module-preloaded')).catch(() => {})
    // Viewing another teacher's journal needs the owner resolved by owner.ts;
    // let the normal hook handle it rather than prefetching for the admin id.
    if (getViewAs()) return
    const complete = hasSavedJournalWorkTab(session.user.id)
    void prefetchTeacherJournalSnapshot(session.user.id, complete)
      .then(() => performanceStage('journal-snapshot-prefetched'))
      .catch(() => performanceStage('journal-snapshot-prefetch-failed'))
  }, [directJournalRoute, session])

  useEffect(() => {
    let sessionMarked = false
    const markSessionReady = () => {
      if (sessionMarked) return
      sessionMarked = true
      performanceStage('session-ready')
    }
    supabase.auth.getSession().then(({ data }) => { markSessionReady(); setSession(data.session) })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((e, s) => {
      markSessionReady()
      if (e === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    // Re-check the session when the tab regains focus: if the token silently
    // expired while backgrounded, this refreshes it (or flips to logged-out)
    // instead of leaving a "dead" cabinet that 401s on the next request.
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        supabase.auth.getSession().then(({ data }) => setSession(data.session))
      }
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => { subscription.unsubscribe(); document.removeEventListener('visibilitychange', onFocus) }
  }, [])

  useEffect(() => {
    if(hash==='#/teacher/chat')clearTgJoin() // An explicit teacher action replaces an unfinished student invite.
    if(hash.startsWith('#/login')){clearClassCompose();return}
    if(hash==='#/teacher/chat'&&(!session||session.user.is_anonymous)){rememberClassCompose();return}
    if(IS_NATIVE||!session||session.user.is_anonymous)return
    const target=classComposeReturn(hash)
    if(target)window.location.replace(target)
  },[hash,session])

  // Мини-апп Telegram: вход через Яндекс/VK уходит со страницы и возвращает на
  // кабинет — если подключение по ссылке группы ещё не закончено, ведём обратно.
  useEffect(() => {
    if (IS_NATIVE || !session || session.user.is_anonymous || !pendingTgJoin()?.initData) return
    const route = hash.split('?')[0]
    if (route === '#/tg-join' || route.startsWith('#/login') || route.startsWith('#/entry')) return
    window.location.replace('#/tg-join')
  }, [hash, session])

  // Приложение (Capacitor) — кабинет преподавателя: пустой адрес всегда уводит
  // на #/teacher, где и вход учителя («Платформа учителя»), и сам кабинет.
  // Студенческий вход в приложении не показываем (у ученика своя PWA/веб).
  useEffect(() => {
    if (!IS_NATIVE || holdRoot || window.location.pathname === '/oauth/consent' || getStudentSession()) return
    if (hash === '' || hash === '#' || hash === '#/') window.location.replace('#/entry')
  }, [hash, holdRoot])

  // Social sign-in returns to the iOS app through iskra://auth/callback. The
  // PKCE exchange restores the same Supabase session used by the web client.
  useEffect(() => {
    let completed = false
    const notifyError = (message: string) => window.dispatchEvent(new CustomEvent('iskra:auth-error', { detail: message }))
    let dispose: (() => void) | undefined
    void initializeNativeOAuth(notifyError).then(cleanup => { dispose = cleanup })

    const finishWebOAuth = async () => {
      if (IS_NATIVE || completed || !hasPendingSocialAuth()) return
      // Identity-link failures return as URL query parameters and do not emit
      // SIGNED_IN. Handle this callback without requiring an active session.
      const query = new URLSearchParams(window.location.search)
      const fragment = new URLSearchParams(window.location.hash.slice(1))
      const callbackHasError = Boolean(
        query.get('error') || query.get('error_code') || query.get('error_description') ||
        fragment.get('error') || fragment.get('error_code') || fragment.get('error_description'),
      )
      completed = true
      if (!callbackHasError) {
        const { data } = await supabase.auth.getSession()
        if (!data.session) { completed = false; return }
      }
      // Роль попытки нужна ДО finishSocialLogin: он её чистит, а при отказе мы
      // хотим увести на вход ИМЕННО той роли (препод → #/teacher, ученик → #/login),
      // чтобы сообщение не висело на чужом экране.
      let attemptedRole: string | null = null
      try { attemptedRole = localStorage.getItem('iskra:oauth-role') } catch { /* no-op */ }
      try { completed = await finishSocialLogin() }
      catch (error) {
        completed = false
        const message = error instanceof Error ? error.message : 'Не удалось завершить вход'
        // Отказ роли и прочие сбои ПОСЛЕ установки сессии (finishSocialLogin делает
        // signOut) раньше молча роняли на лендинг — обработчик ошибки там не
        // смонтирован. Кладём причину (с ролью и временем) и уводим на вход нужной
        // роли, где SocialLoginButtons её покажет один раз. Событие — для случая,
        // когда экран входа уже открыт.
        try { sessionStorage.setItem('iskra:social-error', JSON.stringify({ message, role: attemptedRole ?? 'student', at: Date.now() })) } catch { /* no-op */ }
        notifyError(message)
        const target = attemptedRole === 'teacher' ? '#/teacher' : '#/login'
        if (!isCustomOAuthCallback() && !window.location.hash.startsWith(target)) window.location.hash = target
      }
    }
    // VK-привязка: пользователь вошёл в существующий аккаунт на #/login (ticket
    // лежит в pending-link ≤5 мин). На SIGNED_IN завершаем привязку — edge
    // проверит, что его сессия == ticket.user_id, и запишет связь VK→аккаунт.
    // Молча: вход уже состоялся, непривязка не должна его ронять.
    const resumePendingLink = async () => {
      const ticket = takePendingLink()
      if (!ticket) return
      try { await confirmSocialLink(ticket) } catch { /* связь не записана — пользователь всё равно вошёл */ }
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') window.setTimeout(() => { void finishWebOAuth(); void resumePendingLink() }, 0)
    })
    if (!IS_NATIVE) {
      // Свой OAuth (Яндекс/VK): обмен кода и его UI держит SocialCallbackPage на
      // /auth/<provider> (чтобы не было белого экрана). Здесь — только общий путь
      // google/apple: SIGNED_IN после verifyOtp сам поднимет finishWebOAuth.
      void supabase.auth.getSession().then(({ data }) => {
        if (hasPendingSocialAuth() && (data.session || window.location.search.includes('error') || window.location.hash.includes('error'))) {
          void finishWebOAuth()
        }
      })
    }
    return () => { subscription.unsubscribe(); dispose?.() }
  }, [])

  // A saved student account must not hydrate behind the teacher cabinet.
  useEffect(() => {
    if (!studentWorkspace || holdRoot) return
    const sess = getStudentSession()
    if (!sess) return
    // Спиннер снимается ДАЖЕ если загрузка упала.
    //
    // `loaded` ставится последней строкой load(), поэтому любой бросок по пути
    // оставлял кабинет в «Загрузка…» навсегда — до перезагрузки страницы, о
    // которой ученик не догадается. Внутри load() восемь запросов уже прикрыты
    // allSettled, но всё, что вокруг них (охват человека, сверка сброса курса),
    // — нет, и одного отвалившегося токена хватало на мёртвый экран.
    //
    // Пустой кабинет вместо спиннера — не победа, но он живой: пересинхронизация
    // по возврату на вкладку и realtime зовут load() снова.
    loadStudentData().catch(e => {
      console.error('[studentData.load]', e)
      useStudentData.setState({ loaded: true })
    })
    // Возврат на вкладку = пересинхронизация. Realtime не закрывает удаление:
    // таблица живёт с REPLICA IDENTITY DEFAULT, и в DELETE-событии приходит
    // только id — фильтр по student_id его не пропускает. Значит обнуление
    // курса учителем до уже открытого экрана ученика само не доедет, и домашка
    // осталась бы «сданной» до перезагрузки. Не чаще раза в 20 секунд: возврат
    // на вкладку случается десятки раз за занятие, а загрузка — восемь запросов.
    let lastSync = Date.now()
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastSync < 20_000) return
      lastSync = Date.now()
      void loadStudentData().catch(e => console.error('[studentData.refresh]', e))
    }
    document.addEventListener('visibilitychange', onVisible)
    // Teacher-only sessions cannot be subscribed to by students. Refresh just
    // the calendar and lesson credit so late/corrected marks reach an open page.
    let syncingAttendance = false
    let disposed = false
    const attendanceTimer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible' || syncingAttendance) return
      syncingAttendance = true
      try {
        const catalog = useStudentData.getState().subjects
        const [calendar, participation] = await Promise.allSettled([
          fetchScheduleDays(sess.groupId, sess.id, undefined, { catalog }),
          fetchLessonParticipation(catalog),
        ])
        // Публикуем только настоящие изменения: новый массив каждую минуту
        // заставлял ленту месяца и дневник заново грузить всё своё.
        if (!disposed && getStudentSession()?.id === sess.id) useStudentData.setState(state => {
          const patch: Partial<typeof state> = {}
          if (calendar.status === 'fulfilled' && calendar.value.length
            && JSON.stringify(calendar.value) !== JSON.stringify(state.scheduleDays)) patch.scheduleDays = calendar.value
          if (participation.status === 'fulfilled') {
            const next = applyLessonParticipation(state.subjects, participation.value)
            if (JSON.stringify(next) !== JSON.stringify(state.subjects)) patch.subjects = next
          }
          return patch
        })
      } catch (error) { console.error('[attendance sync]', error) }
      finally { syncingAttendance = false }
    }, 60_000)
    return () => {
      disposed = true
      window.clearInterval(attendanceTimer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadStudentData, studentWorkspace, holdRoot, studentCard])

  // One person can own several student rows. Subscribe only in their cabinet.
  useEffect(() => {
    if (!studentWorkspace || holdRoot) return
    const sess = getStudentSession()
    if (!sess) return
    const ids = progressScope ? progressScope.split(',') : [sess.id]
    const channel = supabase.channel('student-lesson-progress')
    for (const id of ids) {
      channel.on('postgres_changes', {
        event: '*', schema: 'public', table: 'lesson_progress', filter: `student_id=eq.${id}`,
      }, () => { void loadStudentData().catch(e => console.error('[studentData.realtime]', e)) })
    }
    channel.on('postgres_changes', {
      event: '*', schema: 'public', table: 'course_item_visibility',
    }, payload => {
      // Подписка видит изменения видимости во ВСЕХ курсах; перезагружаемся
      // только ради своих, иначе любой учитель дёргал все открытые кабинеты.
      const row = (payload.new && Object.keys(payload.new).length ? payload.new : payload.old) as { course_id?: string } | null
      const mine = useStudentData.getState().subjects
      if (row?.course_id && mine.length && !mine.some(s => s.dbId === row.course_id)) return
      void loadStudentData().catch(e => console.error('[studentData.visibility]', e))
    })
    channel.subscribe(status => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.error('[realtime] lesson_progress subscription:', status)
    })
    return () => { void supabase.removeChannel(channel) }
  }, [loadStudentData, progressScope, studentWorkspace, holdRoot, studentCard])

  // Supabase Auth redirects MCP clients to the app's consent path (without a
  // hash fragment). Keep this route independent from the cabinet hash router.
  if (window.location.pathname === '/oauth/consent') {
    return <Chunk><OAuthConsentPage /></Chunk>
  }

  // Системный колбэк своего OAuth (Яндекс/VK). Свой экран «Завершаем вход…» /
  // ошибки — на нём же идёт обмен кода, иначе страница /auth/* оставалась белой
  // (кнопки входа с обработчиком ошибки тут не смонтированы).
  if (isCustomOAuthCallback()) return <SocialCallbackPage />

  // Отчёт родителю по личной ссылке — без входа, вне кабинетов.
  if (hash.startsWith('#/r/')) return <Chunk><ParentReportPage token={hash.slice(4).split(/[?#/]/)[0]} /></Chunk>

  if (holdRoot) return <div style={{ minHeight: '100dvh', background: 'var(--color-bg)' }} />

  const studentSession = getStudentSession()
  const isRoot = hash === '' || hash === '#' || hash === '#/'
  if (IS_NATIVE && (hash.startsWith('#/entry') || (isRoot && !studentSession))) {
    return <Chunk><NativeEntryPage /></Chunk>
  }

  // Лендинг доступен по явному адресу даже при активном входе (для просмотра)
  if (hash.startsWith('#/landing')) return <Chunk><LandingPage /></Chunk>
  // Витрина курсов — открыта всем, включая гостя и вошедшего ученика/учителя.
  if (hash === '#/catalog' || hash.startsWith('#/catalog/') || hash.startsWith('#/catalog?')) {
    const slug = decodeURIComponent(hash.slice('#/catalog/'.length).split(/[?#/]/)[0] || '')
    return <Chunk><CatalogPage key={slug || 'list'} slug={hash.startsWith('#/catalog/') && slug ? slug : null} /></Chunk>
  }
  // Запись на курс по закрытой ссылке учителя — открыта гостю и вошедшему.
  const courseLinkToken = parseCourseLinkHash(hash)
  if (courseLinkToken) return <Chunk><CourseLinkJoinPage key={courseLinkToken} token={courseLinkToken} /></Chunk>
  if (hash === '#/teacher/chat') return <Chunk><TeacherRouteGate session={session} allowStudentFallback={false}><TeacherChatMiniAppPage userId={session?.user.id??''}/></TeacherRouteGate></Chunk>

  // Мини-апп Telegram: подключение уведомлений по ссылке группы.
  if (hash.split('?')[0] === '#/tg-join') return <Chunk><TelegramJoinPage session={session} /></Chunk>
  if (hash.startsWith('#/join-teacher')) return <Chunk><JoinTeacherPage /></Chunk>
  if (hash.startsWith('#/join')) return <Chunk><JoinPage /></Chunk>
  if (hash.startsWith('#/diagnostic')) return <Chunk><DiagnosticTestPage /></Chunk>
  if (hash.startsWith('#/review')) {
    const q = new URLSearchParams(hash.split('?')[1] ?? '')
    const sid = getStudentSession()?.id
    const owner = sid ? { studentId: sid } : { anonName: q.get('name') ?? undefined }
    return (
      <div style={{ minHeight: '100vh', background: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 16px' }}>
        <Chunk><ReviewSession owner={owner} onDone={() => { window.location.hash = '#/' }} /></Chunk>
      </div>
    )
  }

  // Ссылка из письма «сброс пароля» приходит с токеном вместо пути
  // (/#access_token=…&type=recovery); supabase-js съедает его и шлёт
  // PASSWORD_RECOVERY, а адрес остаётся пустым. Поэтому форма нового пароля
  // не ждёт #/teacher, а встаёт поверх любого маршрута.
  // Протухшая или уже использованная ссылка из письма: Supabase возвращает
  // /#error=access_denied&error_code=otp_expired… — ни один маршрут это не
  // ловил, и человек оказывался на лендинге без объяснений.
  if (hash.startsWith('#error=')) return localStorage.getItem('iskra:password-recovery-role') === 'student'
    ? <Chunk><StudentLoginPage linkExpired /></Chunk>
    : <Chunk><TeacherLoginPage onLogin={() => { window.location.hash = '#/teacher' }} linkExpired /></Chunk>

  if (recovery) return localStorage.getItem('iskra:password-recovery-role') === 'student'
    ? <Chunk><StudentLoginPage recovery onRecoveryComplete={() => { setRecovery(false); window.location.hash = '#/login' }} /></Chunk>
    : <Chunk><TeacherLoginPage onLogin={() => { setRecovery(false); localStorage.removeItem('iskra:password-recovery-role'); window.location.hash = '#/teacher' }} recovery /></Chunk>

  if (hash.split('?')[0] === '#/friend') {
    if (session === undefined) return null
    if (!session || session.user.is_anonymous) return <Chunk><TeacherLoginPage onLogin={() => {}} /></Chunk>
    const token = new URLSearchParams(hash.split('?')[1]).get('token') ?? ''
    return <Chunk><FriendProfilePage key={session.user.id + token} account={session.user.id} token={token}
      home={session.user.user_metadata?.role === 'student' ? '#/' : '#/teacher'}/></Chunk>
  }

  // Local previews allow a guest teacher cabinet. Keep the real sign-in form
  // explicitly reachable so development can exercise authenticated RLS too.
  if (import.meta.env.DEV && hash === '#/teacher/login') return <Chunk><TeacherLoginPage onLogin={() => { window.location.hash = '#/teacher/gradebook' }} /></Chunk>

  if (JournalStand && window.location.pathname.replace(/\/$/, '') === '/journal-stand') {
    if (ExampleGroups && new URLSearchParams(window.location.search).get('example') === 'groups') return <Chunk><ExampleGroups /></Chunk>
    if (session === undefined) return null
    if (!session || session.user.user_metadata?.role === 'student') return <Chunk><TeacherLoginPage onLogin={() => { window.location.hash = '#/teacher/gradebook' }} /></Chunk>
    return <Chunk><JournalStand key={session.user.id} owner={session.user.id} /></Chunk>
  }

  if (hash.startsWith('#/teacher')) {
    const groupsFallback = hash.startsWith('#/teacher/groups') ? <JournalSkeleton page table groups /> : undefined
    const routeFallback = hash.startsWith('#/teacher/constructor') ? <ConstructorLoadingState standalone />
      : hash.startsWith('#/teacher/gradebook') || hash === '#/teacher/homework' ? <JournalSkeleton page /> : groupsFallback
    const workspace = (
      <>
        <Chunk fallback={routeFallback}><TeacherWorkspace key={session?.user.id ?? 'local'} user={session?.user} owner={session?.user.id ?? 'local'} production /></Chunk>
        <InstallPrompt />
      </>
    )
    // Preserve the explicit guest-only development demo. Signed-in accounts
    // always pass the server check; no role lookup runs on student routes.
    if (import.meta.env.DEV && session === null) return workspace
    return <Chunk fallback={routeFallback}><TeacherRouteGate session={session}>{workspace}</TeacherRouteGate></Chunk>
  }

  // Explicit reauthentication must be reachable even with a stale student card.
  if (hash.startsWith('#/login')) return <Chunk><StudentLoginPage /></Chunk>

  // Public landing (главная для гостя) + student routes
  if (!studentSession) {
    // Гость с присланной ссылкой идёт в тренажёр, а не на лендинг: материал
    // языка общий, и держать его за турникетом значит, что ссылка работает
    // только между теми, у кого кабинет уже есть (см. GuestTrainerPage).
    // Ссылка при этом остаётся отложенной — гость может уйти на вход, и после
    // него попадёт ровно на этот же экран, уже своим учеником.
    //
    // ТОЛЬКО ТЕКУЩИЙ АДРЕС. Запасной `bootTrainerLink()` был бы здесь ловушкой:
    // ссылку загрузки помнит модуль, и гость, ушедший с материала на лендинг,
    // получал бы обратно материал вместо лендинга.
    const guestLink = parseTrainerLink(hash)
    if (guestLink) return <Chunk><GuestTrainerPage link={guestLink} /></Chunk>
    // В приложении пустой адрес уже уводится на #/teacher (эффект выше) —
    // здесь только пустой кадр, чтобы не мигнуть лендингом/студвходом.
    if (IS_NATIVE) return null
    return <Chunk><LandingPage /></Chunk>
  }
  // 152-ФЗ consent gate: overlay ON TOP of the cabinet (dashboard stays mounted
  // behind it) so a fault in the gate can never blank the app.
  return (
    <>
      <Chunk><DashboardPage key={studentCard} /></Chunk>
      {!consented && <ConsentOverlay onAccept={() => setConsented(true)} />}
      {/* Install banner shows only once consent is given (student) */}
      {consented && <InstallPrompt />}
      {/* Новые стикеры за принятые задания — после согласия, поверх кабинета */}
      {consented && <Suspense fallback={null}><StickerRevealGate /></Suspense>}
    </>
  )
}
