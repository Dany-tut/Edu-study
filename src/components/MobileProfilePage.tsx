import { textFadeLines, textFadeStyle } from '../lib/textFades'
import { LoopSelect } from './icons/LoopSelect'
import { motion } from 'framer-motion'
import { SubjectMark } from './icons/SubjectMark'
import { useState, useMemo, useEffect, useRef } from 'react'
import { Flame, CheckCircle2, Star, TrendingUp, TrendingDown, Zap, Moon, Sun, Download, ChevronRight, ChevronDown, Check, BookOpen, ListChecks, Camera, X } from './icons/appIcons'
import MobileScreen from './MobileScreen'
import MobileBottomNav from './MobileBottomNav'
import HScrollFade from './HScrollFade'
import { DynamicIsland } from './mobileChrome'
import MobileBell from './MobileBell'
import NotificationPopup from './NotificationPopup'
import { useNotificationsStore } from '../store/notificationsStore'
import { GLASS, useGlassBar, useNativeOverlay } from '../lib/nativeGlass'
import { PLATFORM } from '../lib/platform'
import FeedbackModal from './FeedbackModal'
import { useMyPayment } from '../lib/paymentClaims'
import { useStickyMenuFlag } from '../lib/stickyMenuFlag'
import CourseTintSheet, { useCurrentTintColor } from './CourseTintSheet'
import { CourseOrderSheet } from './CourseOrderModal'
import FeedGesturesSheet, { ACTION_LABEL } from './FeedGesturesSheet'
import { useFeedGestures } from '../store/feedGesturesStore'
import { getStudentSession } from '../lib/studentSession'
import MobileSheet from './MobileSheet'
import { StudentTelegramRow } from './StudentTelegram'
import { TasklyRow } from './TasklyConnect'
import { useSubjectCards, subjectCardLabel } from './SubjectSwitcher'
import { supabase } from '../lib/supabase'
import StudentLogoutButton from './StudentLogoutButton'
import { useStudentData } from '../store/studentDataStore'
import { useDashboard } from '../store/dashboardStore'
import { subjectRank, subjectIcon, resolveSubjectPalette } from '../lib/subjects'
import { useTheme } from '../store/themeStore'
import { useT, useLang, tc, tn, type Lang } from '../lib/i18n'
import { PAIR } from '../lib/mobileTokens'
import { tactile } from '../lib/feedback'
import { requestShowInstall, isStandalone } from '../lib/pwaInstall'
import AppVersionRow from './AppVersionRow'
import AppIconSheet, { AppIconTile } from './AppIconSheet'
import { APP_ICONS, useAppIcon } from '../lib/appIcon'
import type { LucideIcon } from './icons/appIcons'
import type { Subject } from '../data/mockData'
import { XP_PER_LEVEL } from '../lib/xp'
import { AvatarPhotoFill, AvatarCropModal, pickImageFile } from './AvatarPhoto'
import { useStudentAvatarPhoto } from '../lib/avatarPhoto'
import { useSeason, openSeasonPicker, variantsFor } from '../lib/season'
import { useStudentTz } from '../lib/studentTz'
import { TZ_OPTIONS, browserTz, tzShortLabel } from '../lib/teacherTz'

// MOBILE ONLY profile. Desktop has no profile screen. Floating glass chrome
// (Dynamic Island streak/XP) + identity + level/XP hero + stats + settings.


// Soft colour pairs cycled across the subject chips under the name.
const CHIP_PALETTE = [PAIR.focus, PAIR.accent2, PAIR.info, PAIR.warning, PAIR.rose, PAIR.success]

// Ряды карточки настроек — одной высоты и без разделителей: список читается
// ровной колонкой, а не лесенкой из полосок разной толщины.
const ROW_H = 56

// Русские числительные: «2 курса», а не «2 курсов». Формы: 1 / 2-4 / 5+.
function plural(n: number, ru: [string, string, string], en: [string, string], lang: string): string {
  if (lang !== 'ru') return n === 1 ? en[0] : en[1]
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return ru[0]
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return ru[1]
  return ru[2]
}

// Per-subject stats derived from the subject's own lessons (the global `stats`
// covers every subject at once). Streak/stars are account-wide, so the subject
// view swaps in progress % + lesson count instead.
function computeSubjectStats(subject: Subject) {
  const lessons = subject.modules.flatMap(m => m.lessons)
  const completed = lessons.filter(l => l.status === 'completed').length
  const graded = lessons.filter(l => typeof l.points === 'number')
  const avg = graded.length ? Math.round(graded.reduce((s, l) => s + (l.points ?? 0), 0) / graded.length) : 0
  return { completed, total: lessons.length, avg, progress: subject.progress }
}

export default function MobileProfilePage() {
  const t = useT()
  const { lang, setLang } = useLang()
  const name = tn(getStudentSession()?.name?.trim()) || t('Ученик')
  const initial = name.charAt(0).toUpperCase()
  const stats = useStudentData(s => s.stats)
  const subjects = useStudentData(s => s.subjects)
  const activeSubjectId = useDashboard(s => s.activeSubjectId)
  const { dark, toggle } = useTheme()
  const season = useSeason()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const paymentStudent = getStudentSession()?.id ?? null
  // «Оплата» есть, только если у учителя включена функция оплат.
  const paymentAvailable = useMyPayment(s => !!paymentStudent && s.studentId === paymentStudent && s.info !== null)
  useEffect(() => { if (paymentStudent) void useMyPayment.getState().load(paymentStudent) }, [paymentStudent])
  const paymentKnown = useMyPayment(s => !!paymentStudent && s.studentId === paymentStudent && s.loaded)
  const [adminAnswer, setAdminAnswer] = useState<boolean | null>(null)
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setAdminAnswer(data.user?.app_metadata?.role === 'admin'))
  }, [])
  // Строки, зависящие от сервера, до ответа берутся из памяти — профиль не растёт на глазах.
  const isAdmin = useStickyMenuFlag(paymentStudent, 'admin', adminAnswer === true, adminAnswer !== null)
  const showPayment = useStickyMenuFlag(paymentStudent, 'payment', paymentAvailable, paymentKnown)
  const { avatarPath, savePhoto, removePhoto } = useStudentAvatarPhoto()
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [tintOpen, setTintOpen] = useState(false)
  const [iconOpen, setIconOpen] = useState(false)
  const iconSupported = useAppIcon(s => s.supported)
  const iconCurrent = useAppIcon(s => s.current)
  const loadIcon = useAppIcon(s => s.load)
  useEffect(() => { void loadIcon() }, [loadIcon])
  const [courseOrderOpen, setCourseOrderOpen] = useState(false)
  const [feedOpen, setFeedOpen] = useState(false)
  // Карточки человека (разные группы под одним логином) — переход по тапу в
  // шапку. Отдельного блока-переключателя нет: он повторял «Мои курсы».
  const { cards, current: currentCard, switchTo, hasChoice } = useSubjectCards()
  const [cardsOpen, setCardsOpen] = useState(false)
  // Что стоит на самом ходовом жесте — прямо в ряду настроек: строка
  // «Лента и жесты → Нравится» отвечает на вопрос, ради которого её открыли бы.
  const swipeLeftAction = useFeedGestures(s => s.map.swipeLeft)
  const tintColor = useCurrentTintColor()
  // Stats scope: 'all' = account-wide totals, or a single subject's own numbers.
  const [statScope, setStatScope] = useState<'all' | string>('all')
  const studentTz = useStudentTz(s => s.tz)
  const studentTzMode = useStudentTz(s => s.mode)
  const loadStudentTz = useStudentTz(s => s.load)
  const setStudentTz = useStudentTz(s => s.setTz)
  const setStudentTzMode = useStudentTz(s => s.setMode)
  useEffect(() => { void loadStudentTz() }, [loadStudentTz])

  // Show the "install app" row only when not already running as an installed PWA.
  const canInstall = !isStandalone()

  const scopeSubject = statScope === 'all' ? null : subjects.find(s => s.id === statScope) ?? null
  const scopeLabel = scopeSubject ? tc(scopeSubject.name) : t('Все предметы')
  const subjectStats = useMemo(() => scopeSubject ? computeSubjectStats(scopeSubject) : null, [scopeSubject])

  // Recent graded scores → sparkline trend. In-order proxy for a time series
  // (lessons carry no timestamp): the last dozen graded lessons' points.
  const trend = useMemo(() => {
    const src = scopeSubject ? [scopeSubject] : subjects
    return src
      .flatMap(s => s.modules.flatMap(m => m.lessons))
      .filter(l => typeof l.points === 'number')
      .map(l => l.points as number)
      .slice(-12)
  }, [scopeSubject, subjects])

  const heroAvg = subjectStats ? subjectStats.avg : stats.avgScore
  // Дельта = насколько последняя работа лучше первой в видимом окне графика.
  const delta = trend.length >= 2 ? trend[trend.length - 1] - trend[0] : null

  const level = Math.floor(stats.totalPoints / XP_PER_LEVEL) + 1
  const xpInLevel = stats.totalPoints % XP_PER_LEVEL
  // Звание берётся из предмета, по которому смотрят статистику (а при «Все
  // предметы» — из активного курса): химические «Молекулы» ученику языка ничего
  // не говорят (lib/subjects.ts).
  const rankSubject = scopeSubject ?? subjects.find(s => s.id === activeSubjectId) ?? subjects[0]
  const rank = t(subjectRank(rankSubject?.subject, level))

  const nativeChrome = GLASS && PLATFORM === 'iphone'
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const notificationAnchor = useRef<HTMLSpanElement>(null)
  const unread = useNotificationsStore(s => s.notifications.some(notification => !notification.read))
  const streakLabel = `${stats.streak} ${plural(stats.streak, ['день', 'дня', 'дней'], ['day', 'days'], lang)}`
  useGlassBar(nativeChrome ? {
    top: [
      { id: 'profile-stats', kind: 'pill', passive: true, symbol: 'flame', title: `${streakLabel} · ${stats.totalPoints}` },
      { id: 'profile-notifications', kind: 'circle', position: 'trailing', symbol: 'bell', label: t('Уведомления'), unread },
    ],
  } : null, {
    onTap: id => {
      if (id === 'profile-notifications') setNotificationsOpen(open => !open)
    },
  })
  useNativeOverlay(nativeChrome && notificationsOpen)

  const topZone = nativeChrome ? (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <span ref={notificationAnchor} aria-hidden="true" style={{ width: 44, height: 44 }} />
      <NotificationPopup open={notificationsOpen} anchorRef={notificationAnchor} onClose={() => setNotificationsOpen(false)} />
    </div>
  ) : (
    <div className="flex items-center justify-between" style={{ gap: 8 }}>
      <div style={{ width: 38, flexShrink: 0 }} />
      <DynamicIsland>
        <Flame size={16} style={{ color: '#F8A23B' }} />
        <span>{streakLabel}</span>
        <span style={{ opacity: 0.35 }}>·</span>
        <Zap size={14} style={{ color: 'var(--color-accent)' }} />
        <span>{stats.totalPoints}</span>
      </DynamicIsland>
      <MobileBell />
    </div>
  )

  return (
    <>
      <MobileScreen topZone={topZone} topPad={72}>
        <div className="flex flex-col" style={{ gap: 16 }}>
          {/* Identity + уровень + XP — одна карточка. Раньше «Уровень 2 · Алфавит»
              печаталось дважды (подпись под именем и заголовок XP-плашки). */}
          <div style={{ borderRadius: 24, padding: 16, background: 'var(--color-bg-3)', border: '1px solid var(--color-border-soft)' }}>
            <div className="flex items-center" style={{ gap: 14 }}>
              {/* Тап по кружку — загрузить или сменить фото. Круг 58×58: minHeight 0
                  гасит общее правило «кнопка ≥ 44» (mobileInteraction.css), иначе
                  аватар сплющивался в 58×44, а бейдж камеры — в таблетку 22×44.
                  У бейджа видимые 22, область касания 44 — псевдоэлементом. */}
              <div className="flex-shrink-0" style={{ position: 'relative', width: 58, height: 58 }}>
                <button data-hover="layer"
                  type="button"
                  onClick={() => { tactile(); pickImageFile(setCropFile) }}
                  aria-label={avatarPath ? t('Сменить фото') : t('Загрузить фото')}
                  className="flex items-center justify-center"
                  style={{ position: 'relative', width: 58, height: 58, minHeight: 0, borderRadius: 999, padding: 0, border: 'none', cursor: 'pointer', background: 'var(--grad-purple)', color: '#fff', fontSize: 24, fontWeight: 700, boxShadow: 'var(--glow-accent)', fontFamily: 'inherit' }}
                >
                  {initial}
                  <AvatarPhotoFill path={avatarPath} />
                </button>
                <button data-hover="layer"
                  type="button"
                  onClick={() => { tactile(); if (avatarPath) void removePhoto(); else pickImageFile(setCropFile) }}
                  aria-label={avatarPath ? t('Убрать фото') : t('Загрузить фото')}
                  className="flex items-center justify-center"
                  data-hit-44 style={{ position: 'absolute', right: -3, bottom: -3, width: 22, height: 22, minHeight: 0, borderRadius: 999, padding: 0, cursor: 'pointer', border: '2px solid var(--color-bg-3)', background: 'var(--color-bg-5)', color: 'var(--color-text-2)' }}
                >
                  {avatarPath ? <X size={12} strokeWidth={2.5} /> : <Camera size={12} strokeWidth={2.5} />}
                </button>
              </div>
              <div className="min-w-0" style={{ flex: 1 }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.2 }}>{name}</div>
                <div className="flex items-center flex-wrap" style={{ gap: 6, marginTop: 8 }}>
                  {/* Строка уровня — она же вход в смену карточки, когда их
                      несколько: стрелка появляется только тогда, иначе это
                      обычная подпись без обещания тапа. */}
                  <span data-hover="layer"
                    className="flex items-center"
                    onClick={hasChoice ? () => { tactile(); setCardsOpen(true) } : undefined}
                    role={hasChoice ? 'button' : undefined}
                    style={{
                      gap: 4, background: PAIR.focus.bg, color: PAIR.focus.text, fontSize: 12,
                      fontWeight: 700, padding: '4px 10px', borderRadius: 999,
                      cursor: hasChoice ? 'pointer' : undefined,
                    }}
                  >
                    <Zap size={12} />{t('Уровень')} {level} · {rank}
                    {hasChoice && <ChevronDown size={12} style={{ marginLeft: 1, opacity: 0.75 }} />}
                  </span>
                  {subjects.length > 0 && (
                    <span className="flex items-center" style={{ gap: 4, background: 'var(--color-bg-5)', color: 'var(--color-muted)', fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 999 }}>
                      <BookOpen size={12} />{subjects.length}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 16 }}>
              <div className="flex items-center justify-between" style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                <span style={{ color: 'var(--color-text-3)' }}>{t('До уровня')} {level + 1}</span>
                <span style={{ color: 'var(--color-purple-text)' }}>{xpInLevel}/{XP_PER_LEVEL} XP</span>
              </div>
              <div style={{ height: 8, background: 'var(--color-bg-5)', borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ width: `${Math.round((xpInLevel / XP_PER_LEVEL) * 100)}%`, height: '100%', background: 'var(--grad-purple-bar)', borderRadius: 99 }} />
              </div>
            </div>
          </div>

          {/* Курсы — ОДНА строка с прокруткой вместо облака чипсов на шесть рядов
              (при восьми курсах оно съедало пол-экрана). Тап по карточке заодно
              скоупит статистику ниже — отдельный док-переключатель с теми же
              названиями больше не нужен. */}
          {subjects.length > 0 && (
            <div className="flex flex-col" style={{ gap: 10 }}>
              <div className="flex items-baseline justify-between" style={{ padding: '0 2px' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  {t('Мои курсы')} · {subjects.length}
                </span>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-text-4)' }}>{t('тап — статистика курса')}</span>
              </div>
              <HScrollFade gap={8} fade="var(--color-bg)" padBottom={2}>
                <CourseCard
                  title={t('Все курсы')}
                  icon={<Star size={20} />}
                  active={statScope === 'all'}
                  onClick={() => setStatScope('all')}
                  caption={`${subjects.length} ${plural(subjects.length, ['курс', 'курса', 'курсов'], ['course', 'courses'], lang)}`}
                />
                {subjects.map((s, i) => (
                  <CourseCard
                    key={s.id}
                    title={tc(s.name)}
                    icon={<SubjectMark subject={s.subject} size={20} />}
                    pair={CHIP_PALETTE[i % CHIP_PALETTE.length]}
                    progress={s.progress}
                    active={statScope === s.id}
                    onClick={() => setStatScope(statScope === s.id ? 'all' : s.id)}
                  />
                ))}
              </HScrollFade>
            </div>
          )}

          {/* Статистика — герой со средним баллом и полноценным графиком
              (сетка, заливка, точки, дельта), ниже компактные метрики. */}
          <div className="flex flex-col" style={{ gap: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', paddingLeft: 16 }}>
              {t('Статистика')} · {scopeLabel}
            </span>

            {/* Hero — средний балл + график последних работ */}
            <div style={{ borderRadius: 22, padding: 16, color: '#fff', background: 'var(--grad-purple)', boxShadow: 'var(--glow-accent)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, opacity: 0.85, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('Средний балл')}</div>
                  <div className="flex items-center" style={{ gap: 8, marginTop: 6 }}>
                    <span style={{ fontSize: 36, fontWeight: 800, lineHeight: 1 }}>{heroAvg !== 0 || trend.length > 0 ? `${heroAvg}%` : '—'}</span>
                    {delta !== null && (
                      <span className="flex items-center" style={{ gap: 2, fontSize: 12, fontWeight: 800, padding: '4px 8px', borderRadius: 999, background: 'rgba(255,255,255,0.18)' }}>
                        {delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                        {delta > 0 ? '+' : ''}{delta}
                      </span>
                    )}
                  </div>
                </div>
                {trend.length >= 2 && (
                  <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, textAlign: 'right', lineHeight: 1.3 }}>
                    {t('последние')}<br />{trend.length} {plural(trend.length, ['работа', 'работы', 'работ'], ['score', 'scores'], lang)}
                  </span>
                )}
              </div>

              <ScoreChart data={trend} empty={t('Пока нет оценок — график появится после первой проверки')} />

              {trend.length >= 2 && (
                <div className="flex" style={{ gap: 6, marginTop: 12 }}>
                  <HeroStat label={t('Лучший')} value={`${Math.max(...trend)}%`} />
                  <HeroStat label={t('Слабый')} value={`${Math.min(...trend)}%`} />
                  <HeroStat label={t('Последний')} value={`${trend[trend.length - 1]}%`} />
                </div>
              )}
            </div>

            {/* Secondary metrics — compact grid */}
            {subjectStats ? (
              <div className="flex" style={{ gap: 8 }}>
                <MiniStat icon={CheckCircle2} value={subjectStats.completed} label={t('Выполнено')} pair={PAIR.success} />
                <MiniStat icon={ListChecks} value={`${subjectStats.progress}%`} label={t('Пройдено')} pair={PAIR.focus} />
                <MiniStat icon={BookOpen} value={subjectStats.total} label={t('Всего уроков')} pair={PAIR.review} />
              </div>
            ) : (
              <div className="flex" style={{ gap: 8 }}>
                <MiniStat icon={CheckCircle2} value={stats.completedTasks} label={t('Заданий')} pair={PAIR.success} />
                <MiniStat icon={Flame} value={stats.streak} label={t('Дней')} pair={PAIR.warning} />
                <MiniStat icon={Star} value={stats.stars} label={t('Звёзды')} pair={PAIR.focus} />
              </div>
            )}
          </div>

          {/* Settings — grouped into one card with hairline dividers instead of
              separate full-width plates. */}
          <div className="flex flex-col" style={{ gap: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', padding: '4px 16px' }}>
              {t('Настройки')}
            </div>
            <div style={{ borderRadius: 18, background: 'var(--color-bg-3)', border: '1px solid var(--color-border-soft)', overflow: 'hidden' }}>
              {/* Тема — весь ряд кликабелен, один тап меняет тему */}
              <button data-hover="layer"
                onClick={() => { tactile(); toggle() }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none' }}
                aria-label={t('Переключить тему')}
              >
                <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{t('Тема оформления')}</span>
                <span className="flex items-center" style={{ gap: 6, height: 34, padding: '0 16px', borderRadius: 999, background: 'var(--color-bg-5)', color: 'var(--color-accent)', fontSize: 13, fontWeight: 600 }}>
                  {dark ? <Moon size={14} strokeWidth={2} /> : <Sun size={14} strokeWidth={2} />}
                  {dark ? t('Тёмная') : t('Светлая')}
                </span>
              </button>

              {/* Праздничная тема — только пока сезон идёт: открывает окно выбора
                  из трёх тем (или «Без темы»), справа — что выбрано сейчас. */}
              {PLATFORM !== 'iphone' && season.live && (
                <button data-hover="layer"
                  onClick={() => { tactile(); openSeasonPicker() }}
                  className="flex items-center justify-between cursor-pointer"
                  style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
                >
                  <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{t(season.season?.key === 'new-year' ? 'Новогодняя тема' : 'Хэллоуин-тема')}</span>
                  <span className="flex items-center" style={{ height: 34, padding: '0 16px', borderRadius: 999, background: 'var(--color-bg-5)', color: 'var(--color-accent)', fontSize: 13, fontWeight: 600 }}>
                    {t(season.active ? (variantsFor(season.season?.key).find(v => v.key === season.variant)?.title ?? '') : 'Выкл')}
                  </span>
                </button>
              )}

              {/* Каталог курсов площадки: готовые курсы авторов, не только от своего учителя. */}
              <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); window.location.hash = '#/catalog' }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                  {t('Каталог курсов')}
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
              </motion.button>

              {/* Цвет курса — глубина перекраски и личные цвета предметов */}
              {isAdmin && <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); window.location.hash = '#/teacher' }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
                  {t('В кабинет препода')}
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-accent)' }} />
              </motion.button>}

              <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); setTintOpen(true) }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                  {t('Цвет курса')}
                </span>
                <span className="flex items-center" style={{ gap: 8 }}>
                  {tintColor
                    ? <span style={{ width: 22, height: 22, borderRadius: 999, background: tintColor, boxShadow: '0 0 0 1px var(--color-border-medium)' }} />
                    : <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-3)' }}>{t('Выключено')}</span>}
                  <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
                </span>
              </motion.button>

              {/* Иконка приложения — только в приложении на iOS */}
              {iconSupported && (
                <motion.button
                  whileTap={{ scale: 0.99 }}
                  onClick={() => { tactile(); setIconOpen(true) }}
                  className="flex items-center justify-between cursor-pointer"
                  style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
                >
                  <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                    {t('Иконка приложения')}
                  </span>
                  <span className="flex items-center" style={{ gap: 8 }}>
                    <AppIconTile src={(APP_ICONS.find(o => o.id === iconCurrent) ?? APP_ICONS[0]).preview} size={28} />
                    <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
                  </span>
                </motion.button>
              )}

              {/* Порядок курсов — только тому, у кого их несколько */}
              {subjects.length > 1 && (
                <motion.button data-hover="layer"
                  whileTap={{ scale: 0.99 }}
                  onClick={() => { tactile(); setCourseOrderOpen(true) }}
                  className="flex items-center justify-between cursor-pointer"
                  style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
                >
                  <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                    {t('Порядок курсов')}
                  </span>
                  <span className="flex items-center" style={{ gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-3)' }}>{subjects.length}</span>
                    <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
                  </span>
                </motion.button>
              )}

              {/* Лента и жесты — раскладка свайпов по посту */}
              <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); setFeedOpen(true) }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                  {t('Лента и жесты')}
                </span>
                <span className="flex items-center" style={{ gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-3)' }}>
                    {t('Свайп влево')} · {t(ACTION_LABEL[swipeLeftAction])}
                  </span>
                  <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
                </span>
              </motion.button>

              {/* Язык — весь ряд кликабелен, один тап меняет язык */}
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--color-border-soft)' }}>
                <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-text)', marginBottom: 8 }}>{t('Часовой пояс')}</div>
                <LoopSelect value={studentTzMode} onChange={e => void setStudentTzMode(e.target.value as 'auto' | 'manual')} style={{ width: '100%', height: 40, borderRadius: 10, paddingLeft: 10, border: '1px solid var(--color-border-medium)', backgroundColor: 'var(--color-bg-5)', color: 'var(--color-text)', font: 'inherit', marginBottom: 8 }}>
                  <option value="auto">{t('Автоматически')} · {tzShortLabel(browserTz())}</option>
                  <option value="manual">{t('Выбрать вручную')}</option>
                </LoopSelect>
                <LoopSelect value={studentTz} disabled={studentTzMode === 'auto'} onChange={e => void setStudentTz(e.target.value)} style={{ width: '100%', height: 40, borderRadius: 10, paddingLeft: 10, border: '1px solid var(--color-border-medium)', backgroundColor: 'var(--color-bg-5)', color: 'var(--color-text)', font: 'inherit', opacity: studentTzMode === 'auto' ? 0.6 : 1 }}>
                  {TZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  {!TZ_OPTIONS.some(o => o.value === studentTz) && <option value={studentTz}>{tzShortLabel(studentTz)}</option>}
                </LoopSelect>
                <div style={{ fontSize: 11, color: 'var(--color-text-3)', marginTop: 6 }}>{t('Время урока показывается по этому поясу')}</div>
              </div>

              {/* Язык — весь ряд кликабелен, один тап меняет язык */}
              <button data-hover="layer"
                onClick={() => { tactile(); setLang((lang === 'ru' ? 'en' : 'ru') as Lang) }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
                aria-label={lang === 'ru' ? 'Switch to English' : 'Переключить на русский'}
              >
                <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{t('Язык')}</span>
                <span className="flex items-center" style={{ height: 34, padding: '0 16px', borderRadius: 999, background: 'var(--color-bg-5)', color: 'var(--color-accent)', fontSize: 13, fontWeight: 600 }}>
                  {lang === 'ru' ? 'Русский' : 'English'}
                </span>
              </button>

              {isAdmin && <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); window.location.hash = '#/teacher' }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
                  {t('В кабинет препода')}
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-accent)' }} />
              </motion.button>}

              {showPayment && <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); useMyPayment.getState().setOpen(true) }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                  {t('Оплата')}
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
              </motion.button>}

              <StudentTelegramRow rowHeight={ROW_H} />
              <TasklyRow role="student" rowHeight={ROW_H} />

              <motion.button data-hover="layer"
                whileTap={{ scale: 0.99 }}
                onClick={() => { tactile(); setFeedbackOpen(true) }}
                className="flex items-center justify-between cursor-pointer"
                style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
              >
                <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                  {t('Обратная связь')}
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
              </motion.button>

              {canInstall && (
                <motion.button data-hover="layer"
                  whileTap={{ scale: 0.99 }}
                  onClick={() => { tactile(); requestShowInstall() }}
                  className="flex items-center justify-between cursor-pointer"
                  style={{ width: '100%', height: ROW_H, padding: '0 16px', background: 'transparent', border: 'none', borderTop: '1px solid var(--color-border-soft)' }}
                >
                  <span className="flex items-center" style={{ gap: 10, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>
                    <Download size={18} style={{ color: 'var(--color-muted)' }} />{t('Установить приложение')}
                  </span>
                  <ChevronRight size={18} style={{ color: 'var(--color-text-3)' }} />
                </motion.button>
              )}

              {/* Версия сборки — она же кнопка «проверить/забрать обновление» */}
              <AppVersionRow />
            </div>

            <StudentLogoutButton onComplete={() => {
              window.location.hash = '#/'
              window.location.reload()
            }} />
          </div>
        </div>
      </MobileScreen>

      <MobileBottomNav />
      {feedbackOpen && <FeedbackModal role="student" onClose={() => setFeedbackOpen(false)} />}
      <CourseTintSheet open={tintOpen} onClose={() => setTintOpen(false)} />
      <AppIconSheet open={iconOpen} onClose={() => setIconOpen(false)} />
      <CourseOrderSheet open={courseOrderOpen} onClose={() => setCourseOrderOpen(false)} />
      <FeedGesturesSheet open={feedOpen} onClose={() => setFeedOpen(false)} />

      {/* Смена карточки: тот же список, что в выпадашке сайдбара, только
          шторкой. Переход перезагружает приложение — закрывать нечего. */}
      <MobileSheet open={cardsOpen} onClose={() => setCardsOpen(false)} title={t('Мой доступ')}>
        <div className="flex flex-col" style={{ gap: 6, padding: '0 0 8px' }}>
          {cards.map(c => {
            const active = c.groupId === currentCard?.groupId
            return (
              <button data-hover="layer"
                key={c.id}
                type="button"
                onClick={() => { tactile(); if (!switchTo(c)) setCardsOpen(false) }}
                className="flex items-center justify-between"
                style={{
                  gap: 10, width: '100%', minHeight: ROW_H, padding: '10px 14px', borderRadius: 16,
                  textAlign: 'left', cursor: 'pointer', fontSize: 14, fontWeight: active ? 700 : 500,
                  color: 'var(--color-text)',
                  background: active ? c.color + '18' : 'var(--color-bg-3)',
                  border: `1px solid ${active ? c.color + '44' : 'var(--color-border-soft)'}`,
                }}
              >
                <span className="min-w-0" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <SubjectMark subject={c.subject} size={16} />
                  <span style={{ minWidth: 0, ...textFadeLines(2) }}>{subjectCardLabel(c)}</span>
                </span>
                {active && <Check size={16} style={{ flexShrink: 0, color: 'var(--color-text)' }} />}
              </button>
            )
          })}
        </div>
      </MobileSheet>
      {cropFile && <AvatarCropModal file={cropFile} onCancel={() => setCropFile(null)} onSave={async b => { await savePhoto(b); setCropFile(null) }} />}
    </>
  )
}

// График баллов для стат-героя: шкала 0–100 с подписанной сеткой, заливка под
// линией, точка на каждой работе и подписанное последнее значение. Шкала всегда
// от 0 до 100 — «плавающий» минимум прошлого спарклайна раздувал разницу в пару
// баллов до целого экрана и врал о прогрессе.
// Пропорции держит viewBox с meet: круги точек не превращаются в эллипсы, как
// было бы при preserveAspectRatio="none".
function ScoreChart({ data, empty }: { data: number[]; empty: string }) {
  const W = 320, H = 132
  const padT = 10, padB = 14, padR = 30, padL = 0
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center"
        style={{ height: 96, marginTop: 14, borderRadius: 14, border: '1px solid transparent', background: 'var(--color-bg-3)', fontSize: 12, fontWeight: 600, opacity: 0.8, padding: '0 18px', textAlign: 'center', lineHeight: 1.3 }}
      >
        {empty}
      </div>
    )
  }
  const plotH = H - padT - padB
  const plotW = W - padL - padR
  const y = (v: number) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH
  const pts = data.map((v, i) => [padL + (data.length === 1 ? 0.5 : i / (data.length - 1)) * plotW, y(v)] as const)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z`
  const last = data[data.length - 1]
  const [ex, ey] = pts[pts.length - 1]
  const avg = Math.round(data.reduce((s, v) => s + v, 0) / data.length)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', marginTop: 14, display: 'block' }}>
      <defs>
        <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.34} />
          <stop offset="100%" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
      </defs>

      {/* Сетка 0/50/100 с подписями справа — без неё линия висела без масштаба */}
      {[0, 50, 100].map(v => (
        <g key={v}>
          <line x1={padL} x2={padL + plotW} y1={y(v)} y2={y(v)} stroke="#fff" strokeOpacity={v === 0 ? 0.28 : 0.14} strokeWidth={1} strokeDasharray={v === 0 ? undefined : '3 4'} />
          <text x={padL + plotW + 6} y={y(v) + 3.5} fill="#fff" fillOpacity={0.6} fontSize={9} fontWeight={700}>{v}</text>
        </g>
      ))}

      {/* Средний балл — пунктир, чтобы видеть, какие работы выше своей нормы */}
      <line x1={padL} x2={padL + plotW} y1={y(avg)} y2={y(avg)} stroke="#fff" strokeOpacity={0.45} strokeWidth={1} strokeDasharray="1 5" strokeLinecap="round" />

      <path d={area} fill="url(#scoreFill)" />
      <path d={line} fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      {pts.slice(0, -1).map(([px, py], i) => (
        <circle key={i} cx={px} cy={py} r={2.6} fill="#fff" fillOpacity={0.75} />
      ))}
      <circle cx={ex} cy={ey} r={6.5} fill="#fff" fillOpacity={0.28} />
      <circle cx={ex} cy={ey} r={3.6} fill="#fff" />
      <text x={Math.min(ex, padL + plotW - 4)} y={Math.max(ey - 11, 9)} fill="#fff" fontSize={11} fontWeight={800} textAnchor="end">{last}%</text>
    </svg>
  )
}

// Карточка курса в горизонтальной строке. Активная = выбранный скоуп статистики.
function CourseCard({ title, icon, caption, progress, pair, active, onClick }: {
  title: string
  icon: React.ReactNode
  caption?: string
  progress?: number
  pair?: { bg: string; text: string }
  active: boolean
  onClick: () => void
}) {
  const accent = pair?.text ?? 'var(--color-accent)'
  return (
    <motion.button data-hover="layer"
      whileTap={{ scale: 0.97 }}
      onClick={() => { tactile(); onClick() }}
      className="flex flex-col cursor-pointer text-left flex-shrink-0"
      style={{
        width: 158,
        gap: 8,
        padding: 12,
        borderRadius: 18,
        background: active ? (pair?.bg ?? 'var(--color-purple-soft)') : 'var(--color-bg-3)',
        border: `1.5px solid ${active ? accent : 'var(--color-border-soft)'}`,
      }}
    >
      <span className="flex items-center justify-center flex-shrink-0" style={{ width: 30, height: 30, borderRadius: 10, background: pair?.bg ?? 'var(--color-bg-5)', fontSize: 15 }}>{icon}</span>
      <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3, color: active ? accent : 'var(--color-text)',  ...textFadeLines(2),  overflow: 'hidden', minHeight: 32 }}>
        {title}
      </span>
      {typeof progress === 'number' ? (
        <span className="flex items-center" style={{ gap: 8 }}>
          <span style={{ flex: 1, height: 5, borderRadius: 99, background: 'var(--color-bg-5)', overflow: 'hidden' }}>
            <span style={{ display: 'block', width: `${Math.max(2, progress)}%`, height: '100%', borderRadius: 99, background: accent }} />
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-3)' }}>{progress}%</span>
        </span>
      ) : (
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)' }}>{caption}</span>
      )}
    </motion.button>
  )
}

// Мини-метрика внутри фиолетового героя (на градиенте, поэтому белым).
function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 13, background: 'rgba(255,255,255,0.16)' }}>
      <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{value}</div>
    </div>
  )
}

function MiniStat({ icon: Icon, value, label, pair }: { icon: LucideIcon; value: string | number; label: string; pair: { bg: string; text: string } }) {
  return (
    <div style={{ flex: 1, minWidth: 0, padding: '12px 12px', borderRadius: 16, background: pair.bg, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Icon size={16} style={{ color: pair.text }} />
      <div style={{ fontSize: 20, fontWeight: 800, color: pair.text, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 11, fontWeight: 600, color: pair.text, opacity: 0.85, lineHeight: 1.2 }}>{label}</div>
    </div>
  )
}
