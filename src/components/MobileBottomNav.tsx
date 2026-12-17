import { textFadeStyle } from '../lib/textFades'
import { motion, useReducedMotion } from 'framer-motion'
import { createPortal } from 'react-dom'
import { TaskliIcon, type TaskliIconName } from './icons/TaskliIcon'
import { useState, useEffect } from 'react'
import { playTransitionDrop } from '../lib/sound'
import { useDashboard } from '../store/dashboardStore'
import { useStudentData } from '../store/studentDataStore'
import { useNavCollapse } from '../lib/useNavCollapse'
import { useKeyboardOpen } from '../lib/useKeyboardInset'
import { useT } from '../lib/i18n'
import { useFeedGlance } from '../lib/feedRead'
import { tactile } from '../lib/feedback'
import { MOBILE_DOCK_EDGE } from '../lib/mobileTokens'
import { MOBILE_SCROLL_ATTR } from './MobileScreen'
import { useDockLayer } from '../lib/dockLayer'
import { useIsDesktop } from '../lib/useIsDesktop'
import { GLASS } from '../lib/nativeGlass'
import { PLATFORM } from '../lib/platform'
import MobileStudentGlassTabs from './MobileStudentGlassTabs'
import CountBadge from './CountBadge'
import { usePcNarrow, useWidthTier } from '../lib/pcNarrow'
import './teacher/teacherIpadRail.css'

// Shared ease/duration for the collapse so the dock shrinks and the labels
// fade as one synchronized motion.
const COLLAPSE = { duration: 0.22, ease: [0.32, 0.72, 0, 1] as const }

const items = [
  { id: 'home',     label: 'Главная',  icon: 'home' },
  { id: 'courses',  label: 'Дневник',  icon: 'courses' },
  { id: 'trainer',  label: 'Тренажёр', icon: 'trainer' },
  { id: 'homeworkList', label: 'ДЗ',   icon: 'review' },
  { id: 'profile',  label: 'Профиль',  icon: 'profile' },
]

// Meaning-led tap gestures stay within the icon slot, leaving the dock and
// labels still: home pops, the book opens, the weight lifts, the check lands,
// and the profile nods.
function clickIconMotion(icon: string) {
  const gestures: Record<string, { y: number[]; scale: number[]; rotate?: number[]; rotateY?: number[] }> = {
    home:     { y: [0, -5, 0], scale: [1, 1.12, 1], rotate: [0, -5, 0] },
    courses:  { y: [0, 0, 0], scale: [1, 1.04, 1], rotateY: [0, -24, 8, 0] },
    trainer:  { y: [0, -7, 1, 0], scale: [1, 1.1, 0.98, 1], rotate: [0, 9, -3, 0] },
    review:   { y: [0, -2, 0], scale: [1, 1.16, 0.96, 1], rotate: [0, -10, 4, 0] },
    profile:  { y: [0, -4, 1, 0], scale: [1, 1.04, 1, 1], rotate: [0, 7, -3, 0] },
  }
  return gestures[icon] ?? { y: [0, -3, 0], scale: [1, 1.1, 1] }
}

export default function MobileBottomNav() {
  const t = useT()
  const [active, setActive] = useState('home')
  const [iconClicks, setIconClicks] = useState<Record<string, number>>({})
  const reduceMotion = useReducedMotion()
  const scheduleTodayIndex = useStudentData(s => s.scheduleTodayIndex)
  const subjects = useStudentData(s => s.subjects)
  const setScheduleIndex = useDashboard(state => state.setScheduleIndex)
  const activePage = useDashboard(state => state.activePage)
  const setActivePage = useDashboard(state => state.setActivePage)
  const openCourses = useDashboard(state => state.openCourses)
  // Scroll-driven collapse on every mobile screen (incl. the trainer): the dock
  // shrinks in height + length and the labels fade on scroll-down, and it all
  // expands back on scroll-up / at the top.
  const collapsed = useNavCollapse()
  // When the on-screen keyboard opens (search, any focused input) slide the
  // nav straight down out of view so it never crowds the field; it springs
  // back up when the keyboard dismisses.
  const kbOpen = useKeyboardOpen()
  const isDesktop = useIsDesktop()
  // ПК в узком окне (Split View, Figma «Искра», стр. 52, вариант C): разделы —
  // в капсуле справа, как у учителя, а не в нижнем доке телефона.
  const pcNarrow = usePcNarrow()
  const tier = useWidthTier()
  // Отступ снизу — константа, а не живой env(): см. lib/mobileTokens.ts.

  // Badge: count lessons with status that implies pending homework (current / returned)
  const hwBadge = subjects.flatMap(s => s.modules.flatMap(m => m.lessons))
    .filter(l => l.status === 'current' || l.status === 'returned').length

  // Новое в ленте — на «Тренажёре». Это единственный раздел кабинета, который
  // наполняется сам, и единственная причина зайти туда без своего плана.
  const feedBadge = useFeedGlance(1500).unread.length

  // Sync highlight when the page is changed from elsewhere.
  useEffect(() => { setActive(activePage) }, [activePage])

  const handleClick = (id: string) => {
    setIconClicks(previous => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }))
    // ПОВТОРНЫЙ ТАП ПО СВОЕЙ ВКЛАДКЕ = НАВЕРХ. Уйдя далеко в ленту, вернуться
    // к началу главной больше нечем: своей кнопки «вверх» на телефоне нет, а
    // соседняя вкладка теперь возвращает на то же место, откуда ушёл.
    if (id === activePage) {
      const box = document.querySelector(`[${MOBILE_SCROLL_ATTR}]`) as HTMLElement | null
      if (box && box.scrollTop > 0) box.scrollTo({ top: 0, behavior: 'smooth' })
      else window.scrollTo({ top: 0, behavior: 'smooth' })
      tactile()
      return
    }
    playTransitionDrop()
    setActive(id)
    if (id === 'home') {
      // "Главная" returns to the dashboard and jumps the schedule back to today.
      setActivePage('home')
      setScheduleIndex(scheduleTodayIndex)
    } else if (id === 'courses') {
      openCourses()
    } else if (id === 'trainer') {
      setActivePage('trainer')
    } else if (id === 'homeworkList') {
      setActivePage('homeworkList')
    } else if (id === 'profile') {
      setActivePage('profile')
    }
  }

  // Док рисуется в слое высотой 100dvh (index.html), а не fixed: fixed
  // обрезается по короткому вьюпорту холодного запуска PWA — lib/dockLayer.ts.
  const layer = useDockLayer()
  if (isDesktop) return null
  if (pcNarrow) return createPortal(
    <div className="tir-rail" data-shell="pc" data-student="" data-tier={tier}>
      <div className="tir-capsule" role="toolbar" aria-orientation="vertical" aria-label={t('Разделы')}>
        {items.map(item => {
          const isActive = active === item.id
          const badge = item.id === 'homeworkList' ? hwBadge : item.id === 'trainer' ? feedBadge : 0
          return (
            <button key={item.id} type="button" className="tir-cell" data-nav="" data-tip={t(item.label)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={badge > 0 ? `${t(item.label)}, ${badge}` : t(item.label)}
              onClick={() => handleClick(item.id)}>
              <TaskliIcon name={item.icon as TaskliIconName} size={22} strokeWidth={isActive ? 2.1 : 1.8} tone={isActive ? 'accent' : 'neutral'} />
              {badge > 0 && <CountBadge count={badge} tone={item.id === 'trainer' ? 'accent' : 'danger'} ring="var(--color-bg)" className="tir-badge" />}
            </button>
          )
        })}
      </div>
    </div>, document.body)
  // В приложении на iPhone навигацию рисует система (UITabBar со стеклом).
  // Только iPhone: на iPad своя капсула справа (чат «iPad версия»), на Android —
  // свои таблетки; там веб-док ниже остаётся как есть.
  if (GLASS && PLATFORM === 'iphone') return <MobileStudentGlassTabs items={items} active={active} onSelect={handleClick} hwBadge={hwBadge} feedBadge={feedBadge} />
  // Портал уносит навигацию наружу скрытой мобильной обёртки, поэтому ширину
  // она проверяет сама. Раньше это делал класс md:hidden — но у него порог 768,
  // а разметка переключается на 1024: в этой полосе мобильный экран оставался
  // без нижней навигации.

  const nav = (
    <motion.div
      className={`${layer ? 'absolute' : 'fixed'} bottom-0 left-0 right-0 z-50`}
      // Навигация одна и та же на всех экранах, поэтому на свайпе «назад» она
      // не едет со страницей, а стоит: страница проходит ПОД ней
      // (lib/useSwipeBack.ts, PIN_ATTR).
      data-swipe-pin="bottom"
      initial={false}
      animate={{ y: kbOpen ? 140 : 0, opacity: kbOpen ? 0 : 1 }}
      transition={COLLAPSE}
      // Отступ снизу — константа MOBILE_DOCK_EDGE, а не сырой env(): и Safari,
      // и WKWebView какое-то время кладут в safe-area-inset-bottom свою нижнюю
      // панель, и док садился на глазах у ученика уже после загрузки.
      style={{ paddingBottom: MOBILE_DOCK_EDGE, pointerEvents: kbOpen ? 'none' : 'auto' }}
    >
      <motion.div
        className="mb-2 flex items-center justify-around px-2"
        initial={false}
        // Collapse morphs three axes together: height (62→50), symmetric
        // vertical padding, and the horizontal margin so the dock also shrinks
        // in length and packs the icons closer. Расправленные бока равны
        // видимому зазору снизу (MOBILE_DOCK_EDGE + mb-2), чтобы рамка воздуха
        // вокруг дока была одинаковой со всех трёх сторон.
        animate={{
          height: collapsed ? 50 : 62,
          paddingTop: collapsed ? 8 : 10,
          paddingBottom: collapsed ? 8 : 10,
          marginLeft: collapsed ? 52 : MOBILE_DOCK_EDGE + 8,
          marginRight: collapsed ? 52 : MOBILE_DOCK_EDGE + 8,
        }}
        transition={COLLAPSE}
        style={{
          borderRadius: '28px',
          background: 'rgba(var(--glass-rgb), var(--glass-fill))',
          backdropFilter: 'var(--blur-solid)',
          WebkitBackdropFilter: 'var(--blur-solid)',
          border: '1px solid var(--color-border-glass)',
          // Обводка та же, что у верхней таблетки (DynamicIsland): свою тень с
          // жёстким белым inset здесь держать нельзя — в тёмной теме
          // rgba(255,255,255,0.5) по верхнему краю рисует яркий контур, из-за
          // которого нижний бар выглядел обведённым, а шапка — нет.
          boxShadow: 'var(--shadow-bar)',
        }}
      >
        {items.map(item => {
          const isActive = active === item.id
          return (
            <motion.button data-hover="layer"
              key={item.id}
              whileTap={{ scale: 0.9 }}
              onClick={() => handleClick(item.id)}
              className="flex flex-col items-center justify-center cursor-pointer py-2"
              // Equal-width slots (flex:1) so icons stay put regardless of label
              // length — RU/EN labels no longer shift the dock around.
              style={{ flex: '1 1 0', minWidth: 0, minHeight: 44, position: 'relative' }}
              aria-label={t(item.label)}
            >
              <motion.span
                key={`${item.id}-${iconClicks[item.id] ?? 0}`}
                initial={reduceMotion || !iconClicks[item.id] ? false : { y: 0, scale: 1, rotate: 0 }}
                animate={reduceMotion ? undefined : clickIconMotion(item.icon)}
                transition={{ duration: item.icon === 'courses' ? 0.5 : 0.48, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: 'block', transformOrigin: 'center', transformStyle: 'preserve-3d' }}
              >
                <TaskliIcon
                  name={item.icon as TaskliIconName}
                  size={20}
                  strokeWidth={isActive ? 2 : 1.8}
                  tone={isActive ? 'accent' : 'neutral'}
                />
              </motion.span>
              {item.id === 'trainer' && feedBadge > 0 && (
                <span style={{
                  position: 'absolute', top: 0, left: '50%', transform: 'translateX(2px)',
                  minWidth: 16, height: 16, padding: '0 6px',
                  borderRadius: 999, background: 'var(--grad-purple)',
                  color: '#fff', fontSize: 10, fontWeight: 700, lineHeight: 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(var(--accent-rgb), 0.45)',
                }}>{feedBadge > 99 ? '99+' : feedBadge}</span>
              )}
              {item.id === 'homeworkList' && hwBadge > 0 && (
                // Сплошная заливка — только --grad-purple: в тёмной теме
                // --color-accent светло-лавандовый, белые цифры на нём терялись.
                // Якорь от центра иконки, чтобы трёхзначное число росло вправо,
                // а не наползало на соседний пункт.
                <span style={{
                  position: 'absolute', top: 0, left: '50%', transform: 'translateX(2px)',
                  minWidth: 16, height: 16, padding: '0 6px',
                  borderRadius: 999, background: 'var(--grad-purple)',
                  color: '#fff', fontSize: 10, fontWeight: 700, lineHeight: 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 2px 6px rgba(var(--accent-rgb), 0.45)',
                }}>{hwBadge > 99 ? '99+' : hwBadge}</span>
              )}
              <motion.span
                initial={false}
                animate={{ height: collapsed ? 0 : 12, opacity: collapsed ? 0 : 1, marginTop: collapsed ? 0 : 4 }}
                transition={COLLAPSE}
                style={{
                  fontSize: 10,
                  lineHeight: '12px',
                  overflow: 'hidden',
                  maxWidth: '100%',
                  whiteSpace: 'nowrap',
                  ...textFadeStyle,
                  fontWeight: isActive ? 600 : 500,
                  color: isActive ? 'var(--color-accent)' : 'var(--color-muted)',
                }}>
                {t(item.label)}
              </motion.span>
            </motion.button>
          )
        })}
      </motion.div>
    </motion.div>
  )

  return layer ? createPortal(nav, layer) : nav
}
