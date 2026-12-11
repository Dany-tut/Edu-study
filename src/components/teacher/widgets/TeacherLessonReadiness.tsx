import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MobileSheet from '../../MobileSheet'
import { viewportDropdownPosition, watchDropdownViewport } from '../../../lib/dropdownPosition'
import { PLATFORM } from '../../../lib/platform'
import { useIpadScreenActions } from '../../../store/ipadRailActionsStore'
import { CalendarCheck, Check, ChevronDown, FileText, NotebookPen, Send, Video, X } from '../../icons/appIcons'
import { useT } from '../../../lib/i18n'
import { supabase } from '../../../lib/supabase'
import { openLessonInCourseEditor } from '../../../lib/teacherNav'
import { useTeacherTz } from '../../../lib/teacherTz'
import { useScrollFades } from '../../../lib/useScrollFades'
import { useTeacher } from '../../../store/teacherStore'
import './teacherLessonReadiness.css'

type Day = 'today' | 'tomorrow'
type Readiness = {
  schedule_id: string
  lesson_id: string | null
  is_test?: boolean
  starts_at: string
  title: string
  recording_lesson: boolean
  workbook: boolean
  notebook: boolean
  materials: boolean
  recording: boolean
  materials_optional: boolean
  recording_optional: boolean
  recording_after: boolean
  materials_missing: boolean
  recording_missing: boolean
}

function requestedDay(): Day | null {
  const linkedDay = new URLSearchParams(window.location.search).get('lessonPreparation')
  let saved: string | null = null
  try { saved = sessionStorage.getItem('teacher-lesson-readiness-day') } catch { /* storage unavailable */ }
  const day = saved ?? linkedDay
  return day === 'tomorrow' || day === 'today' ? day : null
}

function needsPreparation(row: Readiness) {
  return row.materials_missing || row.recording_missing
}

export default function TeacherLessonReadiness({ embedded = false, standalone = false, compact = false, telegramDock }: { embedded?: boolean; standalone?: boolean; compact?: boolean; telegramDock?: HTMLElement | null }) {
  const t = useT()
  const timezone = useTeacherTz(s => s.tz)
  const openCourseEditor = useTeacher(s => s.openCourseEditor)
  const openLessonEditor = useTeacher(s => s.openLessonEditor)
  const [day, setDay] = useState<Day>(() => requestedDay() ?? 'today')
  const [expanded, setExpanded] = useState(true)
  const [openSchedule, setOpenSchedule] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [telegramOpen, setTelegramOpen] = useState(false)
  const [confirmTelegramStop, setConfirmTelegramStop] = useState(false)
  const [telegramBusy, setTelegramBusy] = useState(false)
  const [telegramError, setTelegramError] = useState('')
  const telegramId = useId()
  const telegramTrigger = useRef<HTMLButtonElement>(null)
  const telegramPopover = useRef<HTMLDivElement>(null)
  const telegramContent = useRef<HTMLDivElement>(null)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<{ day: Day; timezone: string; rows: Readiness[]; failed: boolean }>()
  const [connected, setConnected] = useState<boolean>()
  const [telegramUrl, setTelegramUrl] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const feed = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  useScrollFades(feed, (embedded || standalone) && expanded)
  useScrollFades(telegramContent, PLATFORM === 'pc' && telegramOpen)
  const rows = data?.day === day && data.timezone === timezone ? data.rows : undefined

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1)
    const show = () => {
      setDay(requestedDay() ?? 'today')
      setExpanded(true)
      setOpenSchedule(null)
      setShowAll(true)
      refresh()
      section.current?.scrollIntoView({ block: 'nearest' })
    }
    const initial = requestedDay()
    const scroll = initial ? requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest' })) : null
    window.addEventListener('focus', refresh)
    window.addEventListener('iskra:lesson-readiness', show)
    return () => {
      if (scroll !== null) cancelAnimationFrame(scroll)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('iskra:lesson-readiness', show)
    }
  }, [])

  useEffect(() => {
    let active = true
    void supabase.rpc('teacher_lesson_readiness', { p_tomorrow: day === 'tomorrow', p_timezone: timezone })
      .then(({ data: result, error }) => {
        if (active) setData({ day, timezone, rows: Array.isArray(result) ? result as Readiness[] : [], failed: !!error })
      })
    return () => { active = false }
  }, [day, timezone, revision])

  useEffect(() => {
    let active = true
    void supabase.rpc('teacher_lesson_telegram_status').then(({ data: linked, error }) => {
      if (!active || error) return
      setConnected(linked === true)
      if (linked) setTelegramUrl(undefined)
    })
    return () => { active = false }
  }, [revision])

  function telegramVisibility(open: boolean) {
    setTelegramOpen(open)
    if (!open) setConfirmTelegramStop(false)
  }

  function toggleTelegram() {
    const popover = telegramPopover.current
    if (popover) popover.togglePopover()
    else telegramVisibility(!telegramOpen)
  }

  useIpadScreenActions(PLATFORM === 'ipad' ? [{
    id: 'lesson-preparation-telegram',
    icon: Send,
    label: connected === undefined ? t('Сводки в Telegram') : connected ? t('Сводки в Telegram подключены') : t('Сводки в Telegram не подключены'),
    disabled: connected === undefined,
    onClick: toggleTelegram,
  }] : null)

  useLayoutEffect(() => {
    if (PLATFORM !== 'pc' || !telegramOpen) return
    const trigger = telegramTrigger.current
    const panel = telegramPopover.current
    if (!trigger || !panel) return
    function place() {
      if (!trigger || !panel) return
      const rect = trigger.getBoundingClientRect()
      const width = Math.min(326, (window.visualViewport?.width ?? window.innerWidth) - 16)
      const { left, top, bottom, up, maxHeight } = viewportDropdownPosition({
        left: rect.right - width, top: rect.top, bottom: rect.bottom, width,
      }, panel.scrollHeight, width)
      Object.assign(panel.style, {
        left: `${left}px`, top: up ? 'auto' : `${top}px`,
        bottom: up ? `${bottom}px` : 'auto', width: `${width}px`,
      })
      panel.style.setProperty('--telegram-panel-height', `${maxHeight}px`)
    }
    place()
    panel.dataset.positioned = 'true'
    panel.querySelector('button')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(place)
    if (telegramContent.current?.firstElementChild) observer.observe(telegramContent.current.firstElementChild)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const unwatch = watchDropdownViewport(place)
    return () => {
      observer.disconnect()
      delete panel.dataset.positioned
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      unwatch()
    }
  }, [telegramOpen])

  async function connectTelegram() {
    setTelegramBusy(true)
    setTelegramError('')
    try {
      const { data: link, error } = await supabase.functions.invoke('tg-link', { body: { teacher: true } })
      if (error || typeof link?.url !== 'string' || !/^https:\/\/t\.me\/[a-zA-Z0-9_]+\?start=t_[a-f0-9]{32}$/.test(link.url)) {
        setTelegramError(t('Не удалось получить ссылку Telegram.'))
        return
      }
      setTelegramUrl(link.url)
    } catch {
      setTelegramError(t('Не удалось получить ссылку Telegram.'))
    } finally { setTelegramBusy(false) }
  }

  async function disconnectTelegram() {
    setTelegramBusy(true)
    setTelegramError('')
    try {
      const { error } = await supabase.rpc('teacher_lesson_telegram_stop')
      if (error) {
        setTelegramError(t('Не удалось отключить сводки в Telegram.'))
        return
      }
      setConnected(false)
      setTelegramUrl(undefined)
      setConfirmTelegramStop(false)
    } catch {
      setTelegramError(t('Не удалось отключить сводки в Telegram.'))
    } finally { setTelegramBusy(false) }
  }

  async function toggleOptional(row: Readiness, item: 'materials' | 'recording') {
    if (!row.lesson_id) return
    setBusy(true)
    setActionError('')
    try {
      const { error } = await supabase.rpc('teacher_lesson_readiness_optional', {
        p_lesson: row.lesson_id, p_item: item,
        p_optional: item === 'materials' ? !row.materials_optional : !row.recording_optional,
      })
      if (error) setActionError(t('Не удалось сохранить настройку.'))
      else setRevision(value => value + 1)
    } finally { setBusy(false) }
  }

  async function openLesson(row: Readiness, recording: boolean) {
    setActionError('')
    if (!row.lesson_id) { openLessonEditor(row.schedule_id); return }
    const result = await openLessonInCourseEditor(row.lesson_id, openCourseEditor, recording ? 'recording' : 'lesson')
    if (result === false) setActionError(t('Не удалось открыть урок.'))
  }

  const time = (value: string) => new Intl.DateTimeFormat('ru', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))

  const pending = rows?.filter(needsPreparation) ?? []
  const ordered = standalone && rows ? [...pending, ...rows.filter(row => !needsPreparation(row))] : rows

  const visibleRows = compact && !showAll ? ordered?.slice(0, 1) : ordered

  const telegramTriggerButton = connected === undefined || PLATFORM === 'ipad' ? null :
    <button ref={telegramTrigger} type="button" className="teacher-preparation-telegram-toggle" data-hover="layer"
      aria-label={connected ? t('Сводки в Telegram подключены') : t('Сводки в Telegram не подключены')}
      aria-controls={PLATFORM === 'pc' ? telegramId : undefined} aria-expanded={telegramOpen}
      popoverTarget={PLATFORM === 'pc' ? telegramId : undefined}
      onClick={PLATFORM === 'pc' ? undefined : toggleTelegram}>
      <Send size={16} aria-hidden />
      <span className="teacher-preparation-telegram-label">Telegram</span>
      {connected && <span className="teacher-preparation-telegram-dot" aria-hidden />}
    </button>

  const telegramBody = <div className="teacher-preparation-telegram-body" aria-busy={telegramBusy}>
    <span className="teacher-preparation-telegram-state" data-connected={connected || undefined} role="status">
      {t(connected ? 'Подключено' : telegramUrl ? 'Ожидает подключения' : 'Не подключено')}
    </span>
    <p>{t(confirmTelegramStop ? 'Бот перестанет присылать сводки по подготовке к урокам.'
      : telegramUrl ? 'Откройте бота и нажмите Start. Затем вернитесь в Искру.'
      : connected ? 'Бот присылает сводки по занятиям и материалам к урокам.'
      : 'Получайте в боте сводки по занятиям и материалам к урокам.')}</p>
    {telegramError && <p className="teacher-preparation-telegram-error" role="alert">{telegramError}</p>}
    <div className="teacher-preparation-telegram-actions">
      {connected ? confirmTelegramStop ? <>
        <button type="button" data-tone="danger" disabled={telegramBusy} onClick={() => void disconnectTelegram()}>{t('Отключить')}</button>
        <button type="button" disabled={telegramBusy} onClick={() => { setConfirmTelegramStop(false); setTelegramError('') }}>{t('Отмена')}</button>
      </> : <button type="button" data-tone="danger" disabled={telegramBusy} onClick={() => setConfirmTelegramStop(true)}>{t('Отключить сводки')}</button>
      : telegramUrl ? <a data-tone="primary" href={telegramUrl} target="_blank" rel="noopener noreferrer">{t('Открыть Telegram')}</a>
      : <button type="button" data-tone="primary" disabled={telegramBusy} onClick={() => void connectTelegram()}>
        {t(telegramBusy ? 'Загрузка…' : telegramError ? 'Повторить' : 'Подключить')}
      </button>}
    </div>
  </div>

  return <section ref={section} data-embedded-preparation={embedded || undefined} className={`teacher-preparation${embedded ? ' teacher-preparation--embedded' : ''}${standalone ? ' teacher-preparation--standalone' : ''}`} aria-label={t('Подготовка к урокам')}>
    <div className="teacher-preparation-header">
      <button className="teacher-preparation-heading" type="button" aria-expanded={expanded} onClick={() => { if (expanded) telegramPopover.current?.hidePopover(); setExpanded(value => !value) }}>
        <CalendarCheck size={17} aria-hidden />
        <span>{t('Подготовка к урокам')}</span>
        <ChevronDown size={15} aria-hidden />
      </button>
      {expanded && (PLATFORM === 'pc' || !telegramDock) && telegramTriggerButton}
    </div>
    {expanded && <>
      <div className="teacher-preparation-toolbar">
        <div className="teacher-preparation-days" role="group" aria-label={t('День')}>
          {(['today', 'tomorrow'] as const).map(value => <button key={value} type="button" aria-pressed={day === value} onClick={() => {
            if (day !== value) setOpenSchedule(null)
            setDay(value)
          }}>{t(value === 'today' ? 'Сегодня' : 'Завтра')}</button>)}
        </div>
        <div className="teacher-preparation-count" aria-live="polite">
          {!!rows?.length && <span>{t('Всего занятий:')} {rows.length}</span>}
          {pending.length > 0 && <span className="teacher-preparation-status" data-tone="attention">{pending.length} {t('к подготовке')}</span>}
        </div>
      </div>
      <div className="teacher-preparation-feed no-scrollbar" ref={feed}>
        {ordered === undefined ? <p role="status">{t('Загрузка…')}</p> : data?.failed ? <p role="alert">{t('Не удалось загрузить уроки.')} <button type="button" onClick={() => setRevision(value => value + 1)}>{t('Повторить')}</button></p>
          : ordered.length === 0 ? <p>{t('Нет занятий по курсам в расписании.')}</p>
          : <ul>{visibleRows?.map(row => {
            const open = openSchedule === row.schedule_id
            const needsWork = needsPreparation(row)
            const status = !row.lesson_id ? 'В расписании' : row.is_test ? 'Тест'
              : row.materials_missing && row.recording_missing ? 'Видео и материалы'
              : row.materials_missing ? 'Добавить материалы' : row.recording_missing ? 'Добавить видео'
              : row.recording_after ? 'Запись после урока' : 'Готово'
            const materials = [
              { label: 'Видео', Icon: Video, ready: row.recording, deferred: row.recording_after, recording: true },
              { label: 'Презентация и файлы', Icon: FileText, ready: row.materials, deferred: false, recording: false },
              { label: 'Конспект', Icon: NotebookPen, ready: row.notebook, deferred: false, recording: false },
            ]
            return <li key={row.schedule_id}>
              <button type="button" className="teacher-preparation-lesson" aria-expanded={open} onClick={() => {
                setOpenSchedule(open ? null : row.schedule_id)
                setActionError('')
              }}>
                <time dateTime={row.starts_at}>{time(row.starts_at)}</time>
                <strong>{row.title}</strong>
                <span className="teacher-preparation-status" data-tone={needsWork ? 'attention' : status === 'Готово' || row.is_test ? 'ready' : undefined}>{t(status)}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
              {open && <div className="teacher-preparation-details">
                {row.lesson_id && !row.is_test && <ul className="teacher-preparation-materials" aria-label={t('Материалы к занятию')}>
                  {materials.map(({ label, Icon, ready, deferred, recording }) => <li key={label}>
                    <Icon size={16} aria-hidden />
                    <span>{t(label)}{deferred && <small>{t('После урока')}</small>}</span>
                    <button type="button" aria-label={`${t(ready ? 'Открыть' : 'Добавить')} · ${t(label)}`} onClick={() => void openLesson(row, recording)}>
                      {ready && <Check size={13} aria-hidden />}
                      {t(ready ? (label === 'Презентация и файлы' ? 'Есть файлы' : 'Добавлено') : 'Добавить')}
                    </button>
                  </li>)}
                </ul>}
                {!row.lesson_id && <p>{t('Без привязки к уроку курса')}</p>}
                <div className="teacher-preparation-actions">
                  <button type="button" onClick={() => void openLesson(row, false)}>{t(!row.lesson_id ? 'Открыть в расписании' : row.is_test ? 'Открыть тест' : 'Открыть урок')}</button>
                  {!row.recording_lesson && (row.recording_missing || row.recording_after || row.recording_optional) && <button type="button" disabled={busy} onClick={() => void toggleOptional(row, 'recording')}>
                    {t(row.recording_optional ? 'Снова напоминать о записи' : 'Запись не требуется')}
                  </button>}
                  {(row.materials_missing || row.materials_optional) && <button type="button" disabled={busy} onClick={() => void toggleOptional(row, 'materials')}>
                    {t(row.materials_optional ? 'Снова напоминать о материалах' : 'Материалы не требуются')}
                  </button>}
                </div>
              </div>}
            </li>
          })}</ul>}
      </div>
      {compact && ordered && ordered.length > 1 && <button type="button" className="teacher-preparation-more"
        aria-expanded={showAll} onClick={() => {
          if (showAll) setOpenSchedule(current => current === ordered[0]?.schedule_id ? current : null)
          setShowAll(value => !value)
        }}>{showAll ? t('Свернуть') : `${t('Все занятия')} · ${ordered.length}`}</button>}
      {actionError && <p role="alert">{actionError}</p>}
    </>}
    {telegramDock && PLATFORM !== 'pc' && telegramTriggerButton && createPortal(telegramTriggerButton, telegramDock)}
    {PLATFORM === 'pc' ? <div ref={telegramPopover} id={telegramId} className="teacher-preparation-telegram-popover"
      popover="auto" role="dialog" aria-labelledby={`${telegramId}-title`}
      onToggle={event => telegramVisibility(event.currentTarget.matches(':popover-open'))}>
      <div className="teacher-preparation-telegram-head">
        <span className="teacher-preparation-telegram-icon"><Send size={17} aria-hidden /></span>
        <strong id={`${telegramId}-title`}>{t('Сводки в Telegram')}</strong>
        <button type="button" data-hover="layer" aria-label={t('Закрыть')} popoverTarget={telegramId} popoverTargetAction="hide">
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="teacher-preparation-telegram-scroll no-scrollbar" ref={telegramContent}>{telegramBody}</div>
    </div> : <MobileSheet open={telegramOpen} onClose={() => telegramVisibility(false)} title={t('Сводки в Telegram')} softEdge>
      {telegramBody}
    </MobileSheet>}
  </section>
}
