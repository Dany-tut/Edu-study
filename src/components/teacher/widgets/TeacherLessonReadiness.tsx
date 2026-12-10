import { useEffect, useRef, useState } from 'react'
import { CalendarCheck, ChevronDown, Send } from '../../icons/appIcons'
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

export default function TeacherLessonReadiness({ embedded = false }: { embedded?: boolean }) {
  const t = useT()
  const timezone = useTeacherTz(s => s.tz)
  const openCourseEditor = useTeacher(s => s.openCourseEditor)
  const openLessonEditor = useTeacher(s => s.openLessonEditor)
  const [day, setDay] = useState<Day>(() => requestedDay() ?? 'today')
  const [expanded, setExpanded] = useState(true)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<{ day: Day; timezone: string; rows: Readiness[]; failed: boolean }>()
  const [connected, setConnected] = useState<boolean>()
  const [telegramUrl, setTelegramUrl] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const feed = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  useScrollFades(feed, embedded && expanded)
  const rows = data?.day === day && data.timezone === timezone ? data.rows : undefined

  useEffect(() => {
    const refresh = () => setRevision(value => value + 1)
    const show = () => {
      setDay(requestedDay() ?? 'today')
      setExpanded(true)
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

  async function connectTelegram() {
    setBusy(true)
    setActionError('')
    try {
      const { data: link, error } = await supabase.functions.invoke('tg-link', { body: { teacher: true } })
      if (error || typeof link?.url !== 'string' || !/^https:\/\/t\.me\/[a-zA-Z0-9_]+\?start=t_[a-f0-9]{32}$/.test(link.url)) {
        setActionError(t('Не удалось получить ссылку Telegram.'))
        return
      }
      setTelegramUrl(link.url)
    } finally { setBusy(false) }
  }

  async function disconnectTelegram() {
    setBusy(true)
    setActionError('')
    try {
      const { error } = await supabase.rpc('teacher_lesson_telegram_stop')
      if (error) setActionError(t('Не удалось отключить сводки в Telegram.'))
      else {
        setConnected(false)
        setTelegramUrl(undefined)
      }
    } finally { setBusy(false) }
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

  return <section ref={section} className={`teacher-preparation${embedded ? ' teacher-preparation--embedded' : ''}`} aria-label={t('Подготовка к урокам')}>
    <button className="teacher-preparation-heading" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      <CalendarCheck size={17} aria-hidden />
      <span>{t('Подготовка к урокам')}</span>
      <ChevronDown size={16} aria-hidden />
    </button>
    {expanded && <>
      <div className="teacher-preparation-days" role="group" aria-label={t('День')}>
        <button type="button" aria-pressed={day === 'today'} onClick={() => setDay('today')}>{t('Сегодня')}</button>
        <button type="button" aria-pressed={day === 'tomorrow'} onClick={() => setDay('tomorrow')}>{t('Завтра')}</button>
      </div>
      <div className="teacher-preparation-feed no-scrollbar" ref={feed} aria-live="polite">
        {rows === undefined ? <p>{t('Загрузка…')}</p> : data?.failed ? <p role="alert">{t('Не удалось загрузить уроки.')} <button type="button" onClick={() => setRevision(value => value + 1)}>{t('Повторить')}</button></p>
          : rows.length === 0 ? <p>{t('Нет занятий по курсам в расписании.')}</p>
          : <ul>{rows.map(row => {
            const ready = [row.notebook && t('Конспект'), row.workbook && t('Рабочая тетрадь'), row.materials && t('Материалы'), row.recording && t('Запись')].filter(Boolean)
            return <li key={row.schedule_id}>
              <time dateTime={row.starts_at}>{time(row.starts_at)}</time>
              <div>
                <strong>{row.title}</strong>
                {!row.lesson_id && <div>{t('Без привязки к уроку курса')}</div>}
                {row.is_test && <div>{t('Тест')}</div>}
                {ready.length > 0 && <div className="teacher-preparation-ready">{ready.join(' · ')}</div>}
                <div className="teacher-preparation-actions">
                  {row.materials_missing && <button type="button" data-missing onClick={() => void openLesson(row, false)}>{t('Добавить материалы')}</button>}
                  {(row.recording_missing || row.recording_after) && <button type="button" data-missing={row.recording_missing || undefined} onClick={() => void openLesson(row, true)}>
                    {t(row.recording_after ? 'Запись после урока' : 'Добавить запись')}
                  </button>}
                  {!row.materials_missing && !row.recording_missing && !row.recording_after && <button type="button" onClick={() => void openLesson(row, row.recording_lesson)}>{t(!row.lesson_id ? 'Открыть в расписании' : row.is_test ? 'Открыть тест' : 'Открыть урок')}</button>}
                  {!row.recording_lesson && (row.recording_missing || row.recording_after || row.recording_optional) && <button type="button" disabled={busy} onClick={() => void toggleOptional(row, 'recording')}>
                    {t(row.recording_optional ? 'Снова напоминать о записи' : 'Запись не требуется')}
                  </button>}
                  {(row.materials_missing || row.materials_optional) && <button type="button" disabled={busy} onClick={() => void toggleOptional(row, 'materials')}>
                    {t(row.materials_optional ? 'Снова напоминать о материалах' : 'Материалы не требуются')}
                  </button>}
                </div>
              </div>
            </li>
          })}</ul>}
      </div>
      {connected !== undefined && <div className="teacher-preparation-telegram">
        <Send size={15} aria-hidden />
        {connected ? <><span>{t('Сводки в Telegram подключены')}</span><button type="button" disabled={busy} onClick={() => void disconnectTelegram()}>{t('Отключить')}</button></>
          : telegramUrl ? <a href={telegramUrl} target="_blank" rel="noopener noreferrer">{t('Открыть Telegram и нажать Start')}</a>
          : <button type="button" disabled={busy} onClick={() => void connectTelegram()}>{t('Подключить сводки в Telegram')}</button>}
      </div>}
      {actionError && <p role="alert">{actionError}</p>}
    </>}
  </section>
}
