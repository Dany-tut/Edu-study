import { openStudentWork, studentWorkFromLink } from '../lib/studentWorkNavigation'
import { useStudentData } from '../store/studentDataStore'
import { flushSync } from 'react-dom'
import './quizDialog.css'
import WidgetFrame from './WidgetFrame'
import { animate, motion, AnimatePresence, useMotionValue, useReducedMotion, type PanInfo } from 'framer-motion'
import { useState, useCallback, useRef, useEffect, useLayoutEffect, lazy, Suspense, type ReactNode } from 'react'
import Modal from './Modal'
import { WIDGET_META } from '../data/widgets'
import { type HomeWidgetTask } from '../lib/homeWidgetTasks'
import { retryImport } from '../lib/chunkError'
import { ChevronLeft, ChevronRight } from './icons/appIcons'
// ── Виджеты — по одному чанку на виджет ─────────────────────────────────────
//
// ЗАЧЕМ. Одиннадцать виджетов ехали во входном чанке разом, а на экране их
// стоит один-два: карусель рисует ОДНУ страницу. Причём каждый тянет своё
// содержимое — «Доза дня» библиотеку текстов, «Лента» реестр изданий, — и в
// сумме это уезжало каждому ученику до первого кадра, включая те виджеты,
// которые он спрятал в настройках.
//
// ПОЧЕМУ ПОП-АП НЕ ВИДЕН. Место виджета держит стойка (высота стола задана
// сеткой), и на время загрузки в нём пусто — как в первые кадры кабинета, пока
// едут курсы. Соседняя страница карусели заказывается по перелистыванию: чанк
// маленький и приезжает быстрее, чем доигрывает пружина.
const StudentHomeWidget = lazy(() => retryImport(() => import('./StudentHomeWidget')))
const HomeTasksDetail = lazy(() => retryImport(() => import('./StudentHomeWidget').then(m => ({ default: m.HomeTasksDetail }))))
const QuizWidget = lazy(() => retryImport(() => import('./QuizWidget')))
const StatsWidget = lazy(() => retryImport(() => import('./StatsWidget')))
const ScienceFactsWidget = lazy(() => retryImport(() => import('./ScienceFactsWidget')))
const ReactionsWidget = lazy(() => retryImport(() => import('./ReactionsWidget')))
const PomodoroWidget = lazy(() => retryImport(() => import('./PomodoroWidget')))
const MemesWidget = lazy(() => retryImport(() => import('./MemesWidget')))
const QuestionOfDayWidget = lazy(() => retryImport(() => import('./QuestionOfDayWidget')))
const TrainerProgressWidget = lazy(() => retryImport(() => import('./TrainerProgressWidget')))
const StickersWidget = lazy(() => retryImport(() => import('./StickersWidget')))
const DailyDoseWidget = lazy(() => retryImport(() => import('./DailyDoseWidget')))
const FeedWidget = lazy(() => retryImport(() => import('./FeedWidget')))
import { useDashboard } from '../store/dashboardStore'
import { useWidgetRelevance } from '../lib/widgetVisibility'
import { useT } from '../lib/i18n'

const WIDGETS = ['Статистика', 'Научные факты', 'Реакции', 'Фокус', 'Мемы', 'Вопрос дня'] as const
const COUNT = WIDGETS.length
const wrapPage = (page: number, count: number) => ((page % count) + count) % count

// Off-screen slides sit well past the stage edge (130%) so the stage's
// shadow-friendly clip margin never reveals the neighbouring widget mid-swipe.
const variants = {
  enter: (dir: number) => ({ x: dir > 0 ? '130%' : '-130%', opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? '-130%' : '130%', opacity: 0 }),
}

export default function WidgetCarousel({ columnsOverride, previewWidgets, leadingWidgets, swipeOnly = false }: {
  columnsOverride?: number
  swipeOnly?: boolean
  /** Leading widget IDs use their original renderer unless custom content is supplied. */
  leadingWidgets?: { id: number; content?: ReactNode }[]
  /** In-memory stand content, in the home page's original carousel geometry. */
  previewWidgets?: { id: number; content: ReactNode }[]
} = {}) {
  const t = useT()
  const home = useDashboard(s => s.activePage === 'home')
  const [openWidget, setOpenWidget] = useState<number | null>(null)
  const openTask = (task: HomeWidgetTask) => {
    setOpenWidget(null)
    const dashboard = useDashboard.getState()
    const entry = studentWorkFromLink(useStudentData.getState().subjects.filter(course => course.id === task.subjectId), task.lesson.id)
    if (entry) openStudentWork(entry, dashboard, task.homework ? 'work' : 'lesson')
  }
  const [[page, dir], setPage] = useState<[number, number]>([0, 0])
  const [dotsVisible, setDotsVisible] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // How many widget blocks sit in one row (set from the avatar settings menu).
  // `page` now indexes pages of `perPage` widgets rather than single widgets.
  // Mobile passes columnsOverride={1} → one full-width widget per page; desktop
  // omits it and keeps the user's stored column preference.
  const storeColumns = useDashboard(s => s.widgetColumns)
  const carouselRef = useRef<HTMLDivElement>(null)
  const [availableWidth, setAvailableWidth] = useState(0)
  useLayoutEffect(() => {
    const el = carouselRef.current
    if (!el) return
    const measure = () => {
      const style = getComputedStyle(el)
      setAvailableWidth(el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const requestedColumns = Math.max(1, columnsOverride ?? storeColumns)
  const fittingColumns = availableWidth ? Math.max(1, Math.floor((availableWidth + 16) / 296)) : requestedColumns
  const perPage = Math.min(requestedColumns, fittingColumns)
  const rawOrder = useDashboard(s => s.widgetOrder)
  const hiddenWidgets = useDashboard(s => s.hiddenWidgets)
  // Два фильтра поверх сохранённого порядка, оба — только на показ:
  //   • teacher-enforced hard-hide (учитель убрал виджет этому ученику);
  //   • уместность (чужой предмет / пустой контент) — lib/widgetVisibility.ts.
  // Ни один не переписывает настройки ученика: сменится курс — виджет вернётся.
  const relevant = useWidgetRelevance()
  const widgetOrder = previewWidgets ? previewWidgets.map(widget => widget.id) : [...(leadingWidgets ?? []).map(widget => widget.id), ...rawOrder.filter(id => (home || id !== 11) && !leadingWidgets?.some(widget => widget.id === id) && !hiddenWidgets.includes(id) && relevant(id))]
  // Page count follows the number of *visible* widgets (hidden ones are simply
  // absent from widgetOrder), so a hidden widget leaves no empty trailing page.
  const pageCount = Math.max(1, Math.ceil(widgetOrder.length / perPage))

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
  }, [])

  // On narrower windows preserve the first visible widget's page rather than
  // resetting the carousel. Relevance changes only clamp a now missing page.
  const prevPerPage = useRef(perPage)
  useEffect(() => {
    if (swipeOnly) return
    if (prevPerPage.current !== perPage) {
      const previous = prevPerPage.current
      prevPerPage.current = perPage
      setPage(([current]) => [Math.min(pageCount - 1, Math.floor(current * previous / perPage)), 0])
      return
    }
    // Тот же кортеж возвращаем намеренно: React на неизменной ссылке
    // перерисовку не запускает, и «набор не поменял страницу» стоит ноль.
    setPage(prev => (prev[0] < pageCount ? prev : [Math.max(0, pageCount - 1), prev[1]]))
  }, [perPage, pageCount, swipeOnly])

  // Keep the dots on screen while the user is flipping, hide them again once idle.
  const revealDots = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    setDotsVisible(true)
  }, [])
  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setDotsVisible(false), 1100)
  }, [])

  const goTo = (next: number, direction: number) => {
    // Wrap around both ends so the carousel loops infinitely.
    const wrapped = wrapPage(next, pageCount)
    if (wrapped === page) return
    setPage([wrapped, direction])
    revealDots()
    scheduleHide()
  }
  const goLeft = () => goTo(page - 1, -1)
  const goRight = () => goTo(page + 1, 1)

  const onDragEnd = (_e: unknown, info: PanInfo) => {
    const swipe = info.offset.x + info.velocity.x * 120
    if (swipe < -80) goRight()
    else if (swipe > 80) goLeft()
    scheduleHide()
  }

  const renderWidget = (p: number, isActive: boolean, columns = perPage, dialog = false) => {
    const leading = leadingWidgets?.find(widget => widget.id === p)
    if (leading?.content !== undefined) return leading.content
    if (previewWidgets) return previewWidgets.find(widget => widget.id === p)?.content ?? null
    if (p === 6) return <QuizWidget active={isActive} columns={columns} dialog={dialog} />
    if (p === 0) return <StatsWidget columns={columns} />
    if (p === 7) return <TrainerProgressWidget columns={columns} />
    if (p === 8) return <StickersWidget />
    if (p === 9) return <DailyDoseWidget columns={columns} />
    if (p === 10) return <FeedWidget columns={columns} />
    if (p === 1) return <ScienceFactsWidget active={isActive} columns={columns} />
    if (p === 2) return <ReactionsWidget active={isActive} columns={columns} />
    if (p === 3) return <PomodoroWidget columns={columns} />
    if (p === 4) return <MemesWidget active={isActive} columns={columns} />
    return <QuestionOfDayWidget active={isActive} columns={columns} />
  }

  const stripX = useMotionValue(0)
  const reduceMotion = useReducedMotion()
  const strip = useRef<HTMLDivElement>(null)
  const panStep = useRef(0)
  const panOrigin = useRef(0)
  const pending = useRef<{ stop: () => void; finish: (keepPosition?: boolean) => void } | null>(null)
  useEffect(() => () => {
    pending.current?.stop()
    pending.current = null
    panStep.current = 0
    stripX.set(0)
  }, [stripX, swipeOnly, pageCount, availableWidth])

  const finishPending = () => {
    const running = pending.current
    running?.stop()
    running?.finish(true)
  }

  const slide = (direction: number) => {
    const width = strip.current?.firstElementChild?.clientWidth
    if (!width || pageCount < 2) return
    const destination = -direction * (width + 8)
    const finish = (keepPosition = false) => {
      const remaining = keepPosition ? stripX.get() - destination : 0
      pending.current = null
      // Recenter the strip and keep the same card in the same screen position.
      // Logical slot keys survive the wrap, even when there are only two widgets.
      if (direction) flushSync(() => setPage(([current]) => [current + direction, direction]))
      stripX.set(remaining)
    }
    if (reduceMotion) {
      finish()
      return
    }
    const controls = animate(stripX, destination, {
      duration: 0.24,
      ease: [0.22, 1, 0.36, 1],
      onComplete: () => finish(),
    })
    pending.current = { stop: () => controls.stop(), finish }
  }

  const safePage = swipeOnly ? wrapPage(page, pageCount) : Math.min(page, pageCount - 1)
  const start = safePage * perPage
  const pageWidgets = widgetOrder.slice(start, start + perPage)

  const renderFrame = (idx: number, active: boolean, style?: React.CSSProperties) => (
    <WidgetFrame
      id={idx}
      adaptive={!previewWidgets && !leadingWidgets?.some(widget => widget.id === idx && widget.content !== undefined)}
      key={idx}
      style={{ minWidth: 0, height: '100%', ...style }}
    >
      <Suspense fallback={<div style={{ width: '100%', height: '100%' }} />}>
        {leadingWidgets?.some(widget => widget.id === idx && widget.content !== undefined) ? renderWidget(idx, active) : home && !previewWidgets ? <StudentHomeWidget id={idx} onOpen={() => { if (idx === 7) useDashboard.getState().setActivePage('trainer'); else setOpenWidget(idx) }} onTask={openTask} /> : renderWidget(idx, active)}
      </Suspense>
    </WidgetFrame>
  )

  return (
    <div ref={carouselRef} className="widget-carousel relative" data-widget={safePage} data-widget-columns={pageWidgets.length}>
      {!swipeOnly && <motion.button
        whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }}
        onClick={goLeft}
        style={{ y: '-50%' }}
        className="carousel-nav carousel-nav--left"
        aria-label={t('Предыдущий виджет')}
      >
        <ChevronLeft size={16} />
      </motion.button>}

      {swipeOnly ? (
        <motion.div
          ref={strip}
          className="iphone-widget-strip"
          style={{ x: stripX }}
          onPanStart={(_, { offset }) => {
            panStep.current = 0
            if (pageCount < 2 || Math.abs(offset.x) <= Math.abs(offset.y)) return
            finishPending()
            panOrigin.current = stripX.get()
            panStep.current = (strip.current?.firstElementChild?.clientWidth ?? 0) + 8
            revealDots()
          }}
          onPan={(_, { offset }) => {
            const step = panStep.current
            if (step) stripX.set(Math.max(-step, Math.min(step, panOrigin.current + offset.x)))
          }}
          onPanEnd={(event, { offset, velocity }) => {
            if (!panStep.current) return
            panStep.current = 0
            const projected = offset.x + velocity.x * 0.12
            const direction = event.type === 'pointercancel' || Math.abs(projected) < 64
              ? 0 : projected < 0 ? 1 : -1
            slide(direction)
            scheduleHide()
          }}
        >
          {(widgetOrder.length > 1 ? [-2, -1, 0, 1, 2] : widgetOrder.length ? [0] : []).map(offset => {
            const slot = page + offset
            const id = widgetOrder[wrapPage(slot, pageCount)]
            return (
              <div key={slot} className="iphone-widget-slot" data-offset={offset} style={{ '--widget-offset': offset } as React.CSSProperties}>
                <div inert={offset !== 0} style={{ height: '100%' }}>{renderFrame(id, offset === 0)}</div>
                {Math.abs(offset) === 1 && <button type="button" className="iphone-widget-peek"
                  aria-label={t(offset < 0 ? 'Предыдущий виджет' : 'Следующий виджет')}
                  onClick={() => {
                    if (pending.current || panStep.current) return
                    slide(offset)
                    revealDots()
                    scheduleHide()
                  }}
                />}
              </div>
            )
          })}
        </motion.div>
      ) : <>
      {/* Real padding reserves room for artwork and shadows in Safari too.
          overflow-clip-margin is not supported consistently across browsers. */}
      <div className="relative h-full w-full">
      <div style={{ position: 'absolute', inset: -56, padding: 56, overflow: 'hidden', pointerEvents: 'none' }}>
      <div
        className="relative h-full w-full"
        style={{ pointerEvents: 'auto' }}
      >
        <AnimatePresence custom={dir} initial={false}>
          <motion.div
            key={page}
            custom={dir}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ x: { type: 'spring', stiffness: 320, damping: 34 }, opacity: { duration: 0.22 } }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragStart={revealDots}
            onDragEnd={onDragEnd}
            className="absolute inset-0 flex"
            style={{ gap: 16 }}
          >
            {pageWidgets.map(idx => renderFrame(idx, true, {
              flex: pageWidgets.length < perPage
                ? '1 1 0'
                : `0 0 calc((100% - ${(perPage - 1) * 16}px) / ${perPage})`,
            }))}
          </motion.div>
        </AnimatePresence>
      </div>
      </div>
      </div>

      {/* Right nav */}
      <motion.button
        whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }}
        onClick={goRight}
        style={{ y: '-50%' }}
        className="carousel-nav carousel-nav--right"
        aria-label={t('Следующий виджет')}
      >
        <ChevronRight size={16} />
      </motion.button>
      </>}

      {/* Dots — hidden while idle, revealed while flipping */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2"
        style={{
          bottom: -18,
          opacity: dotsVisible ? 1 : 0,
          pointerEvents: dotsVisible && !swipeOnly ? 'auto' : 'none',
          transition: 'opacity 0.22s ease',
        }}
      >
        {Array.from({ length: pageCount }, (_, i) => (
          <button data-hover="layer"
            key={i}
            disabled={swipeOnly}
            onClick={() => goTo(i, i > page ? 1 : -1)}
            aria-label={`${t('Страница')} ${i + 1}`}
            className="cursor-pointer"
            style={{
              width: i === safePage ? 22 : 7,
              height: 7,
              borderRadius: 999,
              background: i === safePage ? 'var(--color-accent)' : 'var(--color-text-4)',
              transition: 'width 0.38s ease, background 0.38s ease',
            }}
          />
        ))}
      </div>
      {openWidget !== null && (
        <Modal
          title={t(WIDGET_META.find(w => w.id === openWidget)?.label ?? 'Виджеты')}
          width={openWidget === 6 ? 720 : 760}
          cardStyle={openWidget === 6 ? { height: 'min(600px, calc(100dvh - 32px))', maxHeight: 'calc(100dvh - 32px)' } : undefined}
          bodyStyle={openWidget === 6 ? { display: 'flex', flexDirection: 'column', overflow: 'hidden' } : undefined}
          onClose={() => setOpenWidget(null)}
        >
          <Suspense fallback={<div className={openWidget === 6 ? 'quiz-dialog-host quiz-dialog-loading' : 'ihw-detail-empty'} role="status">{t('Загрузка')}</div>}>
            {openWidget === 6 ? (
              <div className="quiz-dialog-host">{renderWidget(6, true, 1, true)}</div>
            ) : openWidget === 11 ? (
              <HomeTasksDetail onTask={openTask} />
            ) : (
              <div className="ihw-detail"><WidgetFrame id={openWidget} adaptive style={{ height: '100%', minWidth: 0 }}>{renderWidget(openWidget, true, 1)}</WidgetFrame></div>
            )}
          </Suspense>
        </Modal>
      )}

    </div>
  )
}
