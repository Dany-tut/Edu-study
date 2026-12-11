import TeacherChatAction from '../TeacherChatAction'
import TestDataCalendarTask from '../TestDataCalendarTask'
import OpticalText from '../../OpticalText'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import MobileScreen from '../../MobileScreen'
import NativeSelectField from '../../NativeSelectField'
import FadeText from '../../FadeText'
import MobileSheet from '../../MobileSheet'
import BackCircle from '../../BackCircle'
import { GlassPill, GlassIconButton } from '../../mobileChrome'
import { useNotificationsStore } from '../../../store/notificationsStore'
import { Alert } from '../../Alert'
import TeacherSchedule from '../schedule/TeacherSchedule'
import { TaskliIcon } from '../../icons/TaskliIcon'
import { AlertCircle, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Loader2, Plus, SlidersHorizontal, X } from '../../icons/appIcons'
import { confirmDialog } from '../../ConfirmHost'
import { btn, softBtn } from '../../../lib/pillStyles'
import { FIELD } from '../../../lib/fieldStyle'
import { PAIR } from '../../../lib/mobileTokens'
import { tactile } from '../../../lib/feedback'
import { useT, useTc, useLang } from '../../../lib/i18n'
import { useSwipeBack } from '../../../lib/useSwipeBack'
import { GLASS, glassMenu, useGlassBar, useGlassSheet, type GlassBar } from '../../../lib/nativeGlass'
import { PLATFORM } from '../../../lib/platform'
import { useHomework } from '../../../lib/useHomework'
import { useAllStudents, useJournalPending } from '../../../lib/useGroups'
import { useFinanceSummary } from '../../../lib/useFinances'
import { getViewAs } from '../../../lib/owner'
import { supabase } from '../../../lib/supabase'
import { sanitizeHtml } from '../../../lib/sanitizeHtml'
import { addDays, scheduleHasEnded, todayMsk, weekStart, useTeacherWeek, type SchedItem } from '../../../lib/teacherSchedule'
import { loadTeacherLesson, saveTeacherLesson, publishTeacherLesson, lessonSessionError,
  type LessonDetail, type LessonAttendance, type LessonHomeworkDraft, type TeacherLessonSession } from '../../../lib/teacherLessonSession'
import { useTeacherSession } from '../../../lib/useTeacherSession'
import { TeacherDayHours } from './MobileTeacherCalendar'
import TeacherDayCalendar, { type CalendarView } from './TeacherDayCalendar'
import type { MTab } from './MobileTeacherNav'

const stack: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12 }
const cardStyle: CSSProperties = { ...stack, background: 'var(--color-surface)', border: '1px solid var(--color-border-soft)', borderRadius: 24, padding: 16 }
const muted: CSSProperties = { fontSize: 13, color: 'var(--color-muted)', lineHeight: 1.45, margin: 0 }
const heading: CSSProperties = { margin: 0, fontSize: 19, lineHeight: 1.3, fontWeight: 700, textAlign: 'center', overflowWrap: 'anywhere' }
type View = 'detail' | 'attendance' | 'finish' | 'homework' | 'materials' | 'receipt'

const CALENDAR_TITLES = ['Моя неделя', 'Мой месяц', 'Мой день'] as const
const DAY_PREFS_KEY = 'teacher.iphone.my-day.view'
const HOME_WIDGETS = ['schedule', 'overdue', 'expected', 'received', 'lessons', 'attention', 'journal'] as const
type HomeWidget = typeof HOME_WIDGETS[number]
type WidgetSize = 'compact' | 'detailed' | 'large'
type DayPreferences = {
  calendar: CalendarView
  calendarVisible: boolean
  layout: 'cards' | 'agenda'
  widgets: HomeWidget[]
  widgetOrder: HomeWidget[]
  columns: 1 | 2
  widgetSizes: Partial<Record<HomeWidget, WidgetSize>>
}
const DEFAULT_WIDGETS: HomeWidget[] = ['schedule', 'overdue']
const WIDGET_TITLES: Record<HomeWidget, string> = {
  schedule: 'Ближайшее занятие', overdue: 'Просрочка', expected: 'Ожидаемые оплаты', received: 'Подтверждённые поступления',
  lessons: 'Занятия за день', attention: 'Нужна реакция', journal: 'Очередь журнала',
}
const WIDGET_SIZES: WidgetSize[] = ['compact', 'detailed', 'large']
const WIDGET_SIZE_TITLES: Record<WidgetSize, string> = { compact: 'Кратко', detailed: 'Подробно', large: 'Большой' }
const defaultWidgetSize = (widget: HomeWidget): WidgetSize => widget === 'schedule' ? 'large' : 'compact'
function defaultDayPreferences(): DayPreferences {
  return { calendar: 0, calendarVisible: true, layout: 'cards', widgets: [...DEFAULT_WIDGETS], widgetOrder: [...HOME_WIDGETS], columns: 1, widgetSizes: {} }
}
function readDayPreferences(): DayPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(DAY_PREFS_KEY) ?? '{}')
    const widgets: HomeWidget[] = Array.isArray(saved.widgets) ? saved.widgets.filter((id: unknown): id is HomeWidget => HOME_WIDGETS.includes(id as HomeWidget)) : [...DEFAULT_WIDGETS]
    const widgetOrder: HomeWidget[] = Array.isArray(saved.widgetOrder) ? saved.widgetOrder.filter((id: unknown): id is HomeWidget => HOME_WIDGETS.includes(id as HomeWidget)) : [...HOME_WIDGETS]
    const widgetSizes: Partial<Record<HomeWidget, WidgetSize>> = {}
    for (const id of HOME_WIDGETS) {
      const size = saved.widgetSizes?.[id]
      if (WIDGET_SIZES.includes(size)) widgetSizes[id] = size
    }
    return {
      calendar: saved.calendar === 1 || saved.calendar === 2 ? saved.calendar : 0,
      calendarVisible: saved.calendarVisible !== false,
      layout: saved.layout === 'agenda' ? 'agenda' : 'cards',
      widgets: [...new Set<HomeWidget>(widgets)],
      widgetOrder: [...new Set<HomeWidget>([...widgetOrder, ...HOME_WIDGETS])],
      columns: saved.columns === 2 ? 2 : 1,
      widgetSizes,
    }
  } catch { return defaultDayPreferences() }
}

function Card({ children, tone }: { children: ReactNode; tone?: 'focus' | 'success' | 'warning' }) {
  const pair = tone === 'focus' ? PAIR.focus : tone === 'success' ? PAIR.success : tone === 'warning' ? PAIR.review : null
  return <section style={{ ...cardStyle, ...(pair ? { background: pair.bg } : {}) }}>{children}</section>
}
function Action({ children, onClick, secondary = false, disabled = false }: { children: ReactNode; onClick: () => void; secondary?: boolean; disabled?: boolean }) {
  return <button data-hover="layer" type="button" disabled={disabled} onClick={() => { tactile(); onClick() }} style={{ ...btn('L', secondary ? 'secondary' : 'primary'), ...(secondary ? softBtn : {}), width: '100%', minHeight: 48, height: 'auto', padding: '13px 16px', borderRadius: 999, whiteSpace: 'normal', opacity: disabled ? .5 : 1 }}>{children}</button>
}
function PersonLine({ children, icon }: { children: ReactNode; icon: 'schedule' | 'review' | 'students' | 'courses' | 'done' }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><TaskliIcon name={icon} size={26} tone="accent" style={{ flexShrink: 0 }} /><div style={{ flex: 1, minWidth: 0 }}>{children}</div></div>
}
function PhoneDayWidgets({ ids, order, columns, sizes, items, locale, onNavigate, onOpenLesson }: {
  ids: HomeWidget[]; order: HomeWidget[]; columns: 1 | 2; sizes: DayPreferences['widgetSizes']; items: SchedItem[]
  locale: string; onNavigate: (tab: MTab) => void; onOpenLesson: (item: SchedItem) => void
}) {
  const t = useT()
  const { tn, tc } = useTc()
  const students = useAllStudents()
  const finance = useFinanceSummary()
  const journal = useJournalPending(null)
  const today = todayMsk()
  const overdueStudents = useMemo(() => students.filter(student => !!student.paymentDue && student.paymentDue.slice(0, 10) < today), [students, today])
  const overdueTotal = overdueStudents.reduce((sum, student) => sum + Math.max(0, student.paymentAmount ?? 0), 0)
  const atRisk = students.filter(student => {
    const due = student.paymentDue?.slice(0, 10)
    const days = due ? Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : Infinity
    return (student.lessonBalance ?? 0) < 0 || (Number.isFinite(days) && days <= 3)
  }).length
  const number = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
  const activeIds = order.filter(id => ids.includes(id))
  const sizeHeight: Record<WidgetSize, number> = { compact: 64, detailed: 86, large: 112 }
  return <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 10 }}>
    {activeIds.map(id => {
      const size = sizes[id] ?? defaultWidgetSize(id)
      const full = id === 'schedule' || (id === 'overdue' && columns === 1)
      const tile: CSSProperties = { minWidth: 0, minHeight: sizeHeight[size], gridColumn: full ? '1 / -1' : undefined, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 5, padding: size === 'large' ? '16px 18px' : '12px 14px', textAlign: 'left', borderRadius: 22, border: '1px solid var(--color-border-medium)', color: 'var(--color-text)', background: 'rgba(var(--glass-rgb), 0.62)', backdropFilter: 'var(--blur-glass)', WebkitBackdropFilter: 'var(--blur-glass)' }
      if (id === 'schedule') return <section key={id} style={{ ...tile, justifyContent: 'flex-start' }}>
        <strong style={{ fontSize: size === 'large' ? 17 : 14 }}>{t('Ближайшее занятие')}</strong>
        {items.length ? items.slice(0, size === 'compact' ? 1 : size === 'detailed' ? 2 : items.length).map(item => <button key={item.id} type="button" data-hover="row" onClick={() => { tactile(); onOpenLesson(item) }} style={{ display: 'flex', gap: 10, minWidth: 0, width: '100%', alignItems: 'baseline', padding: '4px 0', border: 0, borderTop: '1px solid var(--color-border-soft)', background: 'transparent', color: 'inherit', textAlign: 'left' }}><strong style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{item.time}</strong><FadeText style={{ minWidth: 0, flex: 1 }}>{tn(item.who) || tc(item.title) || t('Занятие')}</FadeText><ChevronRight size={15} style={{ flexShrink: 0, marginLeft: 'auto' }} /></button>) : <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('На этот день занятий нет')}</span>}
      </section>
      const values: Record<Exclude<HomeWidget, 'schedule'>, { value: string; detail: string; icon: ReactNode; action?: () => void }> = {
        overdue: { value: `${number(overdueTotal)} ₽`, detail: `${overdueStudents.length} ${t('учеников')}`, icon: <AlertCircle size={18} color="var(--color-red-text)" />, action: () => onNavigate('students') },
        expected: { value: `${number(finance.expected)} ₽`, detail: t('не оплачено'), icon: <CalendarDays size={18} color="var(--color-peach-text)" /> },
        received: { value: `${number(finance.received)} ₽`, detail: t('в этом месяце'), icon: <TaskliIcon name="done" size={18} tone="success" /> },
        lessons: { value: String(items.length), detail: t('занятий в выбранный день'), icon: <CalendarDays size={18} color="var(--color-purple-text)" /> },
        attention: { value: String(atRisk), detail: t(atRisk ? 'ученики требуют внимания' : 'Все ученики в норме'), icon: <AlertCircle size={18} color="var(--color-yellow-text)" />, action: () => onNavigate('students') },
        journal: { value: String(journal.length), detail: t('записей ждут заполнения'), icon: <TaskliIcon name="review" size={18} tone="accent" />, action: () => onNavigate('review') },
      }
      const metric = values[id]
      const content = <>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: 'var(--color-muted)', fontSize: 12, fontWeight: 650 }}><span>{t(WIDGET_TITLES[id])}</span>{metric.icon}</span>
        <strong style={{ fontSize: size === 'large' ? 23 : size === 'detailed' ? 19 : 16, lineHeight: 1.15 }}>{metric.value}</strong>
        {size !== 'compact' && <span style={{ color: 'var(--color-muted)', fontSize: 12 }}>{metric.detail}</span>}
      </>
      return metric.action
        ? <button key={id} type="button" data-hover="layer" onClick={() => { tactile(); metric.action?.() }} style={{ ...tile, cursor: 'pointer' }}>{content}</button>
        : <div key={id} role="group" aria-label={`${t(WIDGET_TITLES[id])}: ${metric.value}`} style={tile}>{content}</div>
    })}
  </div>
}
function AttendancePicker({ name, value, onChange, disabled }: { name: string; value: boolean | null; onChange: (v: boolean | null) => void; disabled: boolean }) {
  const t = useT()
  const options = [t('Не отмечен'), t('Был'), t('Не был')]
  const index = value === null ? 0 : value ? 1 : 2
  const pair = value === null ? null : value ? PAIR.success : PAIR.error
  const style: CSSProperties = { ...FIELD, minHeight: 44, width: 128, flexShrink: 0, gap: 8, borderRadius: 14, background: pair?.bg ?? 'var(--color-bg-3)', color: pair?.text ?? 'var(--color-muted)' }
  if (GLASS) return <button data-hover="layer" type="button" disabled={disabled} aria-label={`${t('Посещаемость')}: ${name}`} style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }} onClick={async e => {
    const selected = await glassMenu(e.currentTarget, options.map((label, i) => ({ label, checked: i === index })), name)
    if (selected >= 0) onChange(selected === 0 ? null : selected === 1)
  }}><FadeText style={{ flex: 1 }}>{options[index]}</FadeText><ChevronDown size={16} style={{ flexShrink: 0 }} /></button>
  return <NativeSelectField displayValue={options[index]} disabled={disabled} aria-label={`${t('Посещаемость')}: ${name}`} value={index} onChange={e => onChange(e.target.value === '0' ? null : e.target.value === '1')} style={style}>{options.map((label, i) => <option key={i} value={i}>{label}</option>)}</NativeSelectField>
}

/** The lesson workflow is mobile-only. All durable changes are owner-checked
 * transactions; the native title/back controls use the existing UIKit bridge. */
export default function MobileTeacherDay({ onNavigate, onDetailChange, onOpenNotifications }: {
  onNavigate: (tab: MTab) => void; onDetailChange: (open: boolean) => void
  /** Шторка уведомлений: колокольчик справа от названия экрана. */
  onOpenNotifications?: () => void
}) {
  const unreadNotifs = useNotificationsStore(s => s.notifications.filter(n => !n.read).length)
  const t = useT()
  const { tn, tc } = useTc()
  const { lang } = useLang()
  const locale = lang === 'en' ? 'en-GB' : 'ru-RU'
  const signedIn = useTeacherSession()
  const today = todayMsk()
  const [day, setDay] = useState(todayMsk)
  const iphone = PLATFORM === 'iphone'
  const [preferences, setPreferences] = useState(readDayPreferences)
  const [calendarMode, setCalendarMode] = useState<CalendarView>(() => preferences.calendar)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [calendarHost, setCalendarHost] = useState<HTMLDivElement | null>(null)
  const [calendarReset, setCalendarReset] = useState(0)
  const updatePreferences = (next: DayPreferences) => {
    setPreferences(next)
    try { localStorage.setItem(DAY_PREFS_KEY, JSON.stringify(next)) } catch { /* Storage is optional. */ }
  }
  const changeCalendarMode = (mode: CalendarView) => {
    if (mode !== calendarMode) tactile()
    setCalendarMode(mode)
    if (iphone && (preferences.calendar !== mode || !preferences.calendarVisible)) updatePreferences({ ...preferences, calendar: mode, calendarVisible: true })
  }
  const nextCalendarMode = () => {
    changeCalendarMode(calendarMode === 0 ? 1 : 0)
  }
  const start = weekStart(day)
  const { items, reload, error: scheduleError } = useTeacherWeek(start)
  const { homework, reload: reloadHomework } = useHomework()
  const [sessions, setSessions] = useState<Record<string, TeacherLessonSession>>({})
  const [tick, setTick] = useState(0)
  const [selected, setSelected] = useState<SchedItem | null>(null)
  const [view, setView] = useState<View>('detail')
  const [detail, setDetail] = useState<LessonDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [note, setNote] = useState('')
  const savedNote = useRef('')
  const selectedId = useRef<string | undefined>(undefined)
  selectedId.current = selected?.id
  const [attendance, setAttendance] = useState<LessonAttendance>({})
  const [draft, setDraft] = useState<LessonHomeworkDraft>({ title: '', tasks: [] })
  const savedDraft = useRef('')
  const [dueDate, setDueDate] = useState('')
  const [publishOpen, setPublishOpen] = useState(false)
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [taskText, setTaskText] = useState('')
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const alive = useRef(true)
  const readOnly = !!getViewAs()
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { onDetailChange(!!selected); return () => onDetailChange(false) }, [!!selected, onDetailChange])

  // Набор занятий дня — ключ по СОДЕРЖИМОМУ (список id через запятую), не по
  // ссылке массива. Эффект ниже перезапрашивает сессии только при реальной
  // смене состава занятий (или по tick/входу), а не на каждый рендер.
  const scheduleIdsKey = (items ?? []).map(i => i.id).join(',')

  useEffect(() => {
    let current = true
    if (!scheduleIdsKey || (import.meta.env.DEV && signedIn === false)) { setSessions({}); return }
    supabase.from('teacher_lesson_sessions').select('schedule_id, started_at, completed_at, homework_id')
      .in('schedule_id', scheduleIdsKey.split(',')).then(({ data, error: e }) => {
        if (!current) return
        // Кладём русский ключ, а не t(...): сообщение переводит рендер через
        // t(error). Если звать t() здесь, t пришлось бы держать в зависимостях,
        // а useT() отдаёт НОВУЮ функцию каждый рендер — отсюда был бесконечный
        // цикл запросов (setSessions → ре-рендер → новый t → эффект снова).
        if (e) { setError('Не удалось загрузить данные занятий. Попробуйте ещё раз.'); return }
        setSessions(Object.fromEntries((data ?? []).map(s => [s.schedule_id, s as TeacherLessonSession])))
      })
    return () => { current = false }
  }, [scheduleIdsKey, tick, signedIn])

  useEffect(() => {
    let current = true
    if (!selected) return
    setLoading(true); setDetail(null); setError(''); setInfo('')
    loadTeacherLesson(selected).then(data => {
      if (!current) return
      setDetail(data); setNote(data.note); savedNote.current = data.note
      setAttendance(data.attendance)
      const initial = { ...data.draft, dueDate: data.draft.dueDate || addDays(todayMsk(), 2) }
      setDraft(initial); setDueDate(initial.dueDate); savedDraft.current = JSON.stringify(initial)
    }).catch(e => { if (current) setError(lessonSessionError(e)) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [selected?.id])

  // Background note writes don't disable navigation. Foreground actions join
  // the same per-event queue, so they always persist the latest text last.
  useEffect(() => {
    if (!selected || !detail || readOnly || note === savedNote.current) return
    const id = selected.id
    const timer = window.setTimeout(() => {
      void saveTeacherLesson(id, { note }).then(session => {
        if (!alive.current || selectedId.current !== id) return
        savedNote.current = note
        setDetail(d => d ? { ...d, session, note } : d)
      }).catch(e => { if (alive.current && selectedId.current === id) setError(lessonSessionError(e)) })
    }, 800)
    return () => window.clearTimeout(timer)
  }, [note, selected?.id, !!detail, readOnly])

  const open = (item: SchedItem, screen: View = 'detail') => {
    setScheduleOpen(false); setView(screen); setSelected(item)
  }
  const run = async (task: () => Promise<void>) => {
    if (busyRef.current || readOnly) return false
    busyRef.current = true; setBusy(true); setError('')
    try { await task(); return true }
    catch (e) { if (alive.current) setError(lessonSessionError(e)); return false }
    finally { busyRef.current = false; if (alive.current) setBusy(false) }
  }
  const mutate = async (patch: Parameters<typeof saveTeacherLesson>[1], next: View = view) => {
    if (!selected) return false
    return run(async () => {
      const session = await saveTeacherLesson(selected.id, patch)
      if (!alive.current) return
      setDetail(d => d ? { ...d, session, note: session.private_note, attendance: { ...d.attendance, ...session.attendance } } : d)
      if (patch.note !== undefined) savedNote.current = patch.note
      if (patch.draft) savedDraft.current = JSON.stringify(patch.draft)
      if (session.journalSkipped) setInfo(t('Отметки этого занятия сохранены отдельно. Запись другого урока в дневном журнале не изменена.'))
      if (patch.action === 'start' || patch.action === 'complete') {
        setSelected(s => s ? { ...s, status: patch.action === 'start' ? 'live' : 'completed' } : s)
      }
      setView(next); setTick(n => n + 1); reload()
    })
  }
  const back = async () => {
    if (busyRef.current) return
    if (view === 'attendance' && detail && JSON.stringify(attendance) !== JSON.stringify(detail.attendance)) {
      if (!await confirmDialog({ title: t('Выйти без сохранения отметок?'), message: t('Чтобы сохранить изменения, останьтесь и нажмите «Сохранить отметки».'), confirmLabel: t('Не сохранять'), cancelLabel: t('Остаться') })) return
      setAttendance(detail.attendance)
    }
    if (view === 'homework' && savedDraft.current !== JSON.stringify({ ...draft, dueDate })) {
      if (!await mutate({ draft: { ...draft, dueDate } }, 'detail')) return
    }
    if (savedNote.current !== note && !await mutate({ note })) return
    if (view === 'detail' || view === 'receipt') setSelected(null)
    else setView('detail')
  }
  useSwipeBack(selected ? () => { void back() } : null)

  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start])
  const list = (items ?? []).filter(i => i.date === day)
  const markedDays = useMemo(() => new Set((items ?? []).filter(item => !item.cancelled).map(item => item.date)), [items])
  const status = (item: SchedItem) => sessions[item.id]?.completed_at ? 'completed' : sessions[item.id]?.started_at ? 'live' : item.status ?? (item.cancelled ? 'cancelled' : 'upcoming')
  const next = list.find(i => status(i) === 'live') ?? list.find(i => status(i) === 'upcoming' && !i.recording)
  const groupLessons = list.filter(item => item.groupId && !item.studentId && !item.isIndividual && !item.cancelled && status(item) !== 'cancelled')
  const chatLesson = groupLessons.find(item => status(item) === 'live') ??
    groupLessons.find(item => status(item) === 'upcoming' && !scheduleHasEnded(day, item.time, item.endTime)) ??
    groupLessons[groupLessons.length-1]
  const reviewCount = homework.filter(h => h.status !== 'closed').reduce((n, h) => n + Math.max(0, h.submittedCount - h.reviewedCount), 0)
  const dateLabel = (value: string) => { const label = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date(`${value}T12:00:00`)); return label.charAt(0).toUpperCase() + label.slice(1) }
  const selectedStatus = selected ? detail?.session?.completed_at ? 'completed' : detail?.session?.started_at ? 'live' : selected.status ?? 'upcoming' : 'upcoming'
  const presentCount = Object.values(detail?.attendance ?? {}).filter(v => v === true).length
  const absentCount = Object.values(detail?.attendance ?? {}).filter(v => v === false).length
  const rosterCount = detail?.roster.length ?? 0
  const unmarked = rosterCount - presentCount - absentCount
  const attSummary = `${t('Были')}: ${presentCount} · ${t('Не были')}: ${absentCount}`
  const isPublished = !!detail?.published || !!detail?.session?.homework_id
  const pageTitle = !selected ? t(iphone && preferences.calendarVisible ? CALENDAR_TITLES[calendarMode] : 'Мой день') : view === 'attendance' ? t('Посещаемость') : view === 'finish' ? t('Завершить занятие?') : view === 'homework' ? t('Домашняя работа') : view === 'materials' ? t('Материалы занятия') : view === 'receipt' ? t('ДЗ выдано') : tn(selected.who) || t('Занятие')
  const nativeBar = GLASS && iphone
  const unifiedHome = iphone && !selected
  const calendarOptions = [
    { value: 'week', title: t('Неделя'), checked: preferences.calendarVisible && calendarMode === 0 },
    { value: 'month', title: t('Месяц'), checked: preferences.calendarVisible && calendarMode === 1 },
    { value: 'day', title: t('По часам'), checked: preferences.calendarVisible && calendarMode === 2 },
    { value: 'hidden', title: t('Скрыть календарь'), checked: !preferences.calendarVisible },
  ]
  const selectCalendarChoice = (value: string) => {
    if (value === 'hidden') { updatePreferences({ ...preferences, calendarVisible: false }); return }
    const mode = value === 'month' ? 1 : value === 'day' ? 2 : 0
    updatePreferences({ ...preferences, calendar: mode as CalendarView, calendarVisible: true })
    if (calendarMode !== mode) { tactile(); setCalendarMode(mode as CalendarView) }
  }
  const controls = unifiedHome ? (
    <div className="teacher-day-controls" aria-hidden={nativeBar || undefined} style={{ visibility: nativeBar ? 'hidden' : undefined }}>
      <GlassIconButton icon={<SlidersHorizontal size={18} />} ariaLabel={t('Настройки вида')} onClick={() => setSettingsOpen(true)} />
      <button data-hover="layer" type="button" aria-label={`${pageTitle} · ${t('Выбрать вид календаря')}`} onClick={nextCalendarMode}>
        <GlassPill>{pageTitle}<ChevronDown size={13} /></GlassPill>
      </button>
      {onOpenNotifications && <GlassIconButton icon={<Bell size={18} />} dot={unreadNotifs > 0} dotTone="alert" ariaLabel={t('Уведомления')} onClick={onOpenNotifications} />}
    </div>
  ) : (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 48px' }}>
      {selected && <BackCircle onClick={() => { void back() }} label="Мой день" style={{ position: 'absolute', left: 0, width: 44, height: 44 }} />}
      <GlassPill><h1 style={{ margin: 0, font: 'inherit', textAlign: 'center', overflowWrap: 'anywhere' }}>{pageTitle}</h1></GlassPill>
      {!selected && onOpenNotifications && <div style={{ position: 'absolute', right: 0, display: 'inline-flex' }}>
        <GlassIconButton icon={<Bell size={18} />} dot={unreadNotifs > 0} dotTone="alert" ariaLabel={t('Уведомления')} onClick={() => { tactile(); onOpenNotifications() }} />
      </div>}
    </div>
  )
  // Действия нижнего дока — единым списком: из него рисуется и веб-футер, и
  // нативный стеклянный бар (ряд пилюль над вкладками) в приложении на iPhone.
  type DayAct = { id: string; label: string; run: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean }
  const dayActs: DayAct[] = []
  if (selected && detail && !loading) {
    if (view === 'detail' && selectedStatus === 'upcoming' && !selected.cancelled && !selected.recording) dayActs.push({ id: 'start', label: t('Начать занятие'), run: () => { void mutate({ action: 'start', note }, 'detail') }, disabled: busy || readOnly })
    if (view === 'detail' && selectedStatus === 'live') dayActs.push({ id: 'finish', label: t('Завершить занятие'), run: () => setView('finish'), disabled: busy || readOnly })
    if (view === 'detail' && selectedStatus === 'completed') dayActs.push({ id: 'ready', label: t(isPublished ? 'Сводка выдачи' : 'Подготовить ДЗ'), run: () => setView(isPublished ? 'receipt' : 'homework'), disabled: busy || readOnly })
    if (view === 'attendance') dayActs.push({ id: 'save', label: t('Сохранить отметки'), run: () => { void mutate({ attendance }, 'detail') }, disabled: busy || readOnly, busy })
    if (view === 'finish') {
      dayActs.push({ id: 'complete', label: t(unmarked ? 'Завершить без отметок' : 'Завершить занятие'), run: () => { void mutate({ action: 'complete', note }, 'detail') }, disabled: busy || readOnly })
      dayActs.push({ id: 'continue', label: t('Продолжить занятие'), run: () => setView('detail'), disabled: busy, secondary: true })
    }
    if (view === 'homework') dayActs.push({ id: 'prepare', label: t('Проверить перед выдачей'), run: () => setPublishOpen(true), disabled: busy || readOnly || !draft.tasks.length || !rosterCount || !dueDate || dueDate < todayMsk() })
    if (view === 'receipt') dayActs.push({ id: 'toDay', label: t('К моему дню'), run: () => setSelected(null) })
  }
  const dayBar: GlassBar = unifiedHome ? {
    top: [
      { id: 'day-settings', kind: 'circle', position: 'leading', symbol: 'slider.horizontal.3', label: t('Настройки вида') },
      { id: 'day-mode', kind: 'pill', title: pageTitle, label: pageTitle, menuTitle: t('Вид календаря'), menuChevron: 'down', menuOnTap: false, menu: calendarOptions },
      ...(onOpenNotifications ? [{ id: 'day-notifications', kind: 'circle' as const, position: 'trailing' as const, symbol: 'bell', label: t('Уведомления'), unread: unreadNotifs > 0 }] : []),
    ],
  } : { bottom: dayActs.map(a => ({ id: a.id, kind: 'pill', title: a.label })) }
  useGlassBar(nativeBar && (unifiedHome || dayActs.length > 0) ? dayBar : null, {
    onTap: id => {
      if (id === 'day-settings') setSettingsOpen(true)
      else if (id === 'day-mode') nextCalendarMode()
      else if (id === 'day-notifications') onOpenNotifications?.()
      else {
        const action = dayActs.find(item => item.id === id)
        if (action && !action.disabled) { tactile(); action.run() }
      }
    },
    onMenu: (id, value) => { if (id === 'day-mode') selectCalendarChoice(value) },
  })
  const closeSettings = () => setSettingsOpen(false)
  const goToToday = () => {
    setDay(todayMsk())
    setCalendarReset(value => value + 1)
    closeSettings()
  }
  const openScheduleSettings = () => {
    closeSettings()
    setScheduleOpen(true)
  }
  const selectLayout = (layout: DayPreferences['layout']) => updatePreferences({ ...preferences, layout })
  const toggleWidget = (widget: HomeWidget) => updatePreferences({ ...preferences, widgets: preferences.widgets.includes(widget) ? preferences.widgets.filter(id => id !== widget) : [...preferences.widgets, widget] })
  const selectColumns = (columns: 1 | 2) => updatePreferences({ ...preferences, columns })
  const selectWidgetSize = (widget: HomeWidget, size: WidgetSize) => updatePreferences({ ...preferences, widgetSizes: { ...preferences.widgetSizes, [widget]: size } })
  const moveWidget = (widget: HomeWidget, direction: -1 | 1) => {
    const order = [...preferences.widgetOrder]
    const visible = order.filter(id => preferences.widgets.includes(id))
    const index = visible.indexOf(widget), target = index + direction
    if (index < 0 || target < 0 || target >= visible.length) return
    ;[visible[index], visible[target]] = [visible[target], visible[index]]
    let visibleIndex = 0
    updatePreferences({ ...preferences, widgetOrder: order.map(id => preferences.widgets.includes(id) ? visible[visibleIndex++] : id) })
  }
  const layoutOptions = [
    { id: 'cards', title: t('Карточки') },
    { id: 'agenda', title: t('Повестка') },
  ] as const
  const calendarSettingsRows = calendarOptions.filter(option => option.value !== 'hidden').map(option => ({ id: `calendar:${option.value}`, title: option.title, checked: option.checked }))
  const widgetCatalogRows = HOME_WIDGETS.map(widget => ({ id: `catalog:${widget}`, title: t(WIDGET_TITLES[widget]), detail: t(preferences.widgets.includes(widget) ? 'Показывается на главной' : 'Скрыто'), checked: preferences.widgets.includes(widget) }))
  const widgetOrderRows = preferences.widgetOrder.filter(widget => preferences.widgets.includes(widget)).flatMap((widget, index, visible) => [
    ...(index > 0 ? [{ id: `order-up:${widget}`, title: t('Переместить выше'), detail: `${t(WIDGET_TITLES[widget])} · ${t('Позиция')} ${index + 1} / ${visible.length}` }] : []),
    ...(index < visible.length - 1 ? [{ id: `order-down:${widget}`, title: t('Переместить ниже'), detail: `${t(WIDGET_TITLES[widget])} · ${t('Позиция')} ${index + 1} / ${visible.length}` }] : []),
  ])
  const widgetSizeSections = preferences.widgetOrder.filter(widget => preferences.widgets.includes(widget)).map(widget => ({
    title: t(WIDGET_TITLES[widget]), layout: 'segments' as const,
    rows: WIDGET_SIZES.map(size => ({ id: `size:${widget}:${size}`, title: t(WIDGET_SIZE_TITLES[size]), checked: (preferences.widgetSizes[widget] ?? defaultWidgetSize(widget)) === size })),
  }))
  const webSettings = useGlassSheet(iphone && settingsOpen, {
    title: t('Настройки вида'),
    sections: [
      { title: t('Календарь'), layout: 'segments', rows: calendarSettingsRows },
      { layout: 'actions', rows: [{ id: 'calendar-visibility', title: t('Показывать календарь'), checked: preferences.calendarVisible }] },
      { title: t('Лента занятий'), layout: 'segments', rows: layoutOptions.map(option => ({ ...option, checked: preferences.layout === option.id })) },
      { title: t('Колонки виджетов'), layout: 'segments', rows: [
        { id: 'columns:1', title: t('Одна'), checked: preferences.columns === 1 },
        { id: 'columns:2', title: t('Две'), checked: preferences.columns === 2 },
      ] },
      { title: t('Каталог виджетов'), layout: 'actions', rows: widgetCatalogRows },
      ...(widgetOrderRows.length ? [{ title: t('Порядок виджетов'), layout: 'actions' as const, rows: widgetOrderRows }] : []),
      ...widgetSizeSections,
      { layout: 'actions', rows: [{ id: 'today', title: t('К текущей дате') }, { id: 'schedule', title: t('Расписание и переносы'), disclosure: true }] },
    ],
  }, id => {
    if (id.startsWith('calendar:')) selectCalendarChoice(id.slice('calendar:'.length))
    else if (id === 'calendar-visibility') updatePreferences({ ...preferences, calendarVisible: !preferences.calendarVisible })
    else if (id === 'cards' || id === 'agenda') selectLayout(id)
    else if (id === 'columns:1' || id === 'columns:2') selectColumns(Number(id.slice(-1)) as 1 | 2)
    else if (id.startsWith('catalog:')) toggleWidget(id.slice('catalog:'.length) as HomeWidget)
    else if (id.startsWith('order-up:')) moveWidget(id.slice('order-up:'.length) as HomeWidget, -1)
    else if (id.startsWith('order-down:')) moveWidget(id.slice('order-down:'.length) as HomeWidget, 1)
    else if (id.startsWith('size:')) { const [, widget, size] = id.split(':'); selectWidgetSize(widget as HomeWidget, size as WidgetSize) }
    else if (id === 'today') goToToday()
    else if (id === 'schedule') openScheduleSettings()
  }, closeSettings)
  const footer = !nativeBar && dayActs.length ? <div style={stack}>
    {dayActs.map(a => <Action key={a.id} secondary={a.secondary} disabled={a.disabled} onClick={a.run}>{a.busy ? <Loader2 size={18} className="animate-spin" /> : null}{a.label}</Action>)}
  </div> : undefined

  const scheduleSize = preferences.widgetSizes.schedule ?? defaultWidgetSize('schedule')
  const scheduleItems = list.slice(0, scheduleSize === 'compact' ? 1 : scheduleSize === 'detailed' ? 2 : list.length)
  const lessonSummary = (
    <div className="teacher-day-lessons" data-agenda={preferences.layout === 'agenda' || undefined}>
      {scheduleItems.map(item => {
        const state = status(item)
        const session = sessions[item.id]
        const label = state === 'cancelled' ? 'Отменено' : item.recording ? 'Запись' : state === 'live' ? 'Идёт сейчас' : state === 'completed' ? 'Завершено' : item.id === next?.id ? 'Ближайшее занятие' : ''
        return <button data-hover="row" key={item.id} type="button" className="teacher-day-lesson"
          data-next={item.id === next?.id || undefined} disabled={item.cancelled}
          onClick={() => { tactile(); open(item) }}>
          <time dateTime={item.time}>{item.time}{item.recording ? <small>{t('запись')}</small> : item.endTime && <small>{item.endTime}</small>}</time>
          <span>
            <strong>{tn(item.who) || tc(item.title) || t('Занятие')}</strong>
            {label && <small className="teacher-day-lesson-status">{t(label)}</small>}
            {session?.completed_at && <small>{t(session.homework_id ? 'Домашняя работа выдана' : 'Домашняя работа пока не выдана')}</small>}
          </span>
          {!item.cancelled && <ChevronRight size={16} aria-hidden />}
        </button>
      })}
    </div>
  )

  return <>
    <MobileScreen topZone={controls} glassHeader={unifiedHome ? undefined : { leading: pageTitle, onBack: selected ? () => { void back() } : undefined, backLabel: t('Мой день') }} topPad={64}
      pinnedBelowTop={unifiedHome && preferences.calendarVisible ? <div ref={setCalendarHost} /> : undefined}
      scrollKey={selected ? `${selected.id}-${view}` : unifiedHome ? 'my-day' : `my-day-${day}`} bottomDock={footer} bottomDockRaise={selected ? 16 : 0}>
      <div data-teacher-day-home={unifiedHome || undefined} style={stack}>
        {error && <Alert tone="danger" text={t(error)} />}
        {scheduleError && !selected && <Alert tone="danger" text={t('Не удалось загрузить расписание')} action={{ label: t('Повторить'), onClick: reload }} />}
        {info && <Alert tone="info" text={info} />}
        {readOnly && <Alert tone="info" text={t('Просмотр кабинета: изменения недоступны')} />}
        {!selected ? <>
          <TeacherChatAction disabled={readOnly} context={chatLesson?.groupId ? {scheduleId:chatLesson.id,groupId:chatLesson.groupId,title:chatLesson.title||t('Занятие')} : undefined}/>
          <TestDataCalendarTask start={day} />
          {unifiedHome && preferences.calendarVisible ? <TeacherDayCalendar key={calendarReset} day={day} today={today} mode={calendarMode} locale={locale}
            markedDays={markedDays} onPick={setDay} onMode={changeCalendarMode} summary={preferences.widgets.includes('schedule') ? lessonSummary : null} pinnedHost={calendarHost}
            hours={items !== null && !scheduleError && <TeacherDayHours
              day={day} today={today} items={list} locale={locale} onPick={open} />} /> : !unifiedHome ? <>
            <p style={{ ...muted, textAlign: 'center' }}>{dateLabel(day)}</p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <button data-hover="layer" type="button" aria-label={t('Предыдущая неделя')} style={btn('M', 'quiet')} onClick={() => setDay(addDays(day, -7))}><ChevronLeft size={20} /></button>
              <button data-hover="layer" type="button" style={btn('M', 'quiet')} onClick={() => setDay(todayMsk())}><OpticalText as="iskra-button-label">{t('Сегодня')}</OpticalText></button>
              <button data-hover="layer" type="button" aria-label={t('Следующая неделя')} style={btn('M', 'quiet')} onClick={() => setDay(addDays(day, 7))}><ChevronRight size={20} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
              {week.map(d => <button data-hover="layer" type="button" key={d} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} aria-label={dateLabel(d)} onClick={() => { tactile(); setDay(d) }} style={{ border: 'none', borderRadius: 20, minHeight: 64, padding: '8px 0', background: d === day ? PAIR.focus.bg : 'var(--color-surface)', color: d === day ? PAIR.focus.text : 'var(--color-text)', boxShadow: d === today && d !== day ? 'inset 0 0 0 2px var(--color-purple)' : undefined }}>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--color-muted)' }}>{new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(`${d}T12:00:00`))}</span><strong style={{ fontSize: 21 }}>{Number(d.slice(-2))}</strong>
              </button>)}
            </div>
          </> : <p style={{ ...muted, textAlign: 'center' }}>{dateLabel(day)}</p>}
          {items === null && <p style={{ ...muted, textAlign: 'center' }} role="status">{t('Загружаем занятия…')}</p>}
          {unifiedHome && <PhoneDayWidgets
            ids={preferences.widgets.filter(widget => !(preferences.calendarVisible && widget === 'schedule'))}
            order={preferences.widgetOrder} columns={preferences.columns} sizes={preferences.widgetSizes}
            items={list} locale={locale} onNavigate={onNavigate} onOpenLesson={open} />}
          {items !== null && !scheduleError && (!unifiedHome || calendarMode !== 2) && !list.length && <Card><TaskliIcon name="schedule" size={36} style={{ alignSelf: 'center' }} /><h2 style={heading}>{t('На этот день занятий нет')}</h2><p style={{ ...muted, textAlign: 'center' }}>{t('Выберите другую дату или добавьте занятие в расписании.')}</p></Card>}
          {!unifiedHome && [...(next ? [next] : []), ...list.filter(i => i.id !== next?.id)].map(item => {
            const state = status(item)
            const session = sessions[item.id]
            const missingHw = !!session?.completed_at && !session.homework_id
            return <Card key={item.id} tone={state === 'live' || item.id === next?.id ? 'focus' : state === 'completed' ? 'success' : undefined}>
              <p style={{ ...muted, textAlign: 'center', fontWeight: 600 }}>{t(state === 'cancelled' ? 'Отменено' : item.recording ? 'Запись' : state === 'live' ? 'Идёт сейчас' : state === 'completed' ? 'Завершено' : item.id === next?.id ? 'Ближайшее занятие' : 'Занятие')}</p>
              <h2 style={{ ...heading, fontSize: item.id === next?.id ? 25 : 20 }}>{item.recording ? `${t('с')} ${item.time}` : `${item.time}${item.endTime ? ` — ${item.endTime}` : ''}`}</h2>
              <PersonLine icon="schedule"><strong style={{ fontSize: 16 }}>{tn(item.who)}</strong><p style={muted}>{tc(item.title) || t('Тема не указана')}</p></PersonLine>
              {session?.homework_id && <p style={{ ...muted, color: PAIR.success.text }}>{t('Домашняя работа выдана')}</p>}
              {missingHw && <p style={{ ...muted, color: PAIR.review.text }}>{t('Домашняя работа пока не выдана')}</p>}
              {!item.cancelled && <Action secondary={item.id !== next?.id} onClick={() => open(item)}>{t(state === 'live' ? 'Вернуться к занятию' : state === 'completed' ? 'Открыть итог занятия' : 'Открыть занятие')}</Action>}
            </Card>
          })}
          {!unifiedHome && <button data-hover="layer" type="button" onClick={() => onNavigate('review')} style={{ ...cardStyle, width: '100%', textAlign: 'left' }}><PersonLine icon="review"><strong>{t('Работы на проверке')}: {reviewCount}</strong><p style={muted}>{t('Открыть очередь проверки')}</p></PersonLine></button>}
          {!unifiedHome && <Action secondary onClick={() => setScheduleOpen(true)}><CalendarDays size={18} />{t('Расписание и переносы')}</Action>}
        </> : <>
          <p style={{ ...muted, textAlign: 'center' }}>{selected.date && dateLabel(selected.date)} · {selected.time}{selected.endTime ? `–${selected.endTime}` : ''}</p>
          {loading && <p role="status" style={{ ...muted, textAlign: 'center' }}>{t('Загружаем занятие…')}</p>}
          {!loading && !detail && <Action secondary onClick={() => { const item = selected; setSelected(null); window.setTimeout(() => setSelected(item), 0) }}>{t('Повторить загрузку')}</Action>}
          {detail && !loading && view === 'detail' && <>
            <Card tone={selectedStatus === 'completed' ? 'success' : 'focus'}>
              <p style={{ ...muted, textAlign: 'center' }}>{t(selectedStatus === 'live' ? 'Занятие идёт' : selectedStatus === 'completed' ? 'Занятие завершено' : 'Тема занятия')}</p>
              <h2 style={heading}>{tc(selected.title) || t('Тема не указана')}</h2>
              <Action secondary onClick={() => setView('materials')}>{t('Открыть материалы')}</Action>
              {selected.groupId&&!selected.isIndividual&&<TeacherChatAction disabled={busy||readOnly} context={{scheduleId:selected.id,groupId:selected.groupId,title:selected.title}}/>}
            </Card>
            <Card><PersonLine icon="students"><strong>{t('Посещаемость')}: {presentCount + absentCount} / {rosterCount}</strong><p style={muted}>{attSummary}{unmarked ? ` · ${t('Без отметки')}: ${unmarked}` : ''}</p></PersonLine><Action secondary disabled={!rosterCount} onClick={() => { setAttendance(detail.attendance); setView('attendance') }}>{t('Отметить посещаемость')}</Action></Card>
            {selectedStatus === 'completed' ? <Card tone={!isPublished ? 'warning' : undefined}><PersonLine icon="courses"><strong>{t(isPublished ? 'Домашняя работа выдана' : 'Домашняя работа пока не выдана')}</strong><p style={muted}>{isPublished ? detail.published?.title : `${t('Заданий в черновике')}: ${draft.tasks.length}`}</p></PersonLine><Action secondary onClick={() => setView(isPublished ? 'receipt' : 'homework')}>{t(isPublished ? 'Сводка выдачи' : 'Подготовить ДЗ')}</Action></Card> : <Card><PersonLine icon="courses"><strong>{t('Черновик ДЗ')}</strong><p style={muted}>{t('Заданий')}: {draft.tasks.length} · {t('Пока виден только вам')}</p></PersonLine></Card>}
            <Card><h2 style={heading}>{t('Заметка для себя')}</h2><textarea aria-label={t('Заметка для себя')} maxLength={10000} disabled={busy || readOnly} value={note} onChange={e => setNote(e.target.value)} placeholder={t('Что повторить на следующем уроке…')} style={{ ...FIELD, minHeight: 88, width: '100%', resize: 'vertical' }} /><p style={muted}>{t('Не видна ученикам')} · {t(note === savedNote.current ? 'Сохранено' : 'Не сохранено')}</p></Card>
          </>}
          {detail && view === 'attendance' && <>
            <Card tone="focus"><h2 style={heading}>{t('Отмечено')}: {Object.values(attendance).filter(v => v !== null).length} / {rosterCount}</h2><p style={{ ...muted, textAlign: 'center' }}>{t('Без отметки — не значит пропуск')}</p></Card>
            <Action secondary disabled={busy || readOnly} onClick={() => setAttendance(a => ({ ...a, ...Object.fromEntries(detail.roster.filter(p => a[p.id] == null).map(p => [p.id, true])) }))}>{t(detail.roster.some(p => attendance[p.id] === false) ? 'Остальные были' : 'Все были')}</Action>
            <Card>{detail.roster.map(person => <div key={person.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}><span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{tn(person.name)}</span><div style={{ width: 128, flexShrink: 0 }}><AttendancePicker name={tn(person.name)} value={attendance[person.id] ?? null} disabled={busy || readOnly} onChange={value => setAttendance(a => ({ ...a, [person.id]: value }))} /></div></div>)}</Card>
          </>}
          {detail && view === 'finish' && <>
            <Card tone="focus"><h2 style={heading}>{unmarked ? t('Есть ученики без отметок') : attSummary}</h2><p style={{ ...muted, textAlign: 'center' }}>{unmarked ? `${t('Без отметки')}: ${unmarked}. ${t('Они не будут считаться отсутствовавшими.')}` : t('Все ученики отмечены')}</p><Action secondary onClick={() => setView('attendance')}>{t('Исправить посещаемость')}</Action></Card>
            <Card><h2 style={heading}>{t('Заметка для себя')}</h2><p style={muted}>{note || t('Заметки нет')}</p></Card>
            <Card tone="warning"><h2 style={heading}>{t('Домашка отправляется отдельно')}</h2><p style={{ ...muted, textAlign: 'center' }}>{t('После завершения можно подготовить ДЗ или выдать его позже.')}</p></Card>
          </>}
          {detail && view === 'homework' && <>
            {isPublished ? <Card tone="success"><h2 style={heading}>{t('Домашняя работа уже выдана')}</h2><Action secondary onClick={() => setView('receipt')}>{t('Сводка выдачи')}</Action></Card> : <>
              <Card><h2 style={heading}>{t('Черновик ДЗ')}</h2><input aria-label={t('Название домашней работы')} value={draft.title} maxLength={240} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} style={FIELD} /><p style={muted}>{t('Пока виден только вам')}</p></Card>
              <Card><PersonLine icon="students"><strong>{selected.groupId ? t('Вся группа') : t('Индивидуальное направление')} · {rosterCount}</strong><p style={muted}>{t('Включая отсутствовавших. Посещаемость не меняет получателей.')}</p></PersonLine><label style={stack}><span style={{ fontSize: 14, fontWeight: 600, textAlign: 'center' }}>{t('Сдать до')}</span><input type="date" aria-label={t('Сдать до')} min={todayMsk()} value={dueDate} onChange={e => setDueDate(e.target.value)} style={{ ...FIELD, minHeight: 44 }} /></label></Card>
              <Card><h2 style={heading}>{t('Задания')}: {draft.tasks.length}</h2>{draft.tasks.map((task, i) => <div key={task.id} style={{ borderBottom: '1px solid var(--color-border-soft)', padding: '8px 0' }}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><strong style={{ fontSize: 13 }}>{t('Задание')} {i + 1}</strong><button data-hover="layer" type="button" aria-label={t('Убрать задание')} disabled={busy} style={btn('M', 'quiet')} onClick={() => setDraft(d => ({ ...d, tasks: d.tasks.filter((_, index) => index !== i) }))}><X size={18} /></button></div><div className="rich-answer" style={{ fontSize: 14, overflowWrap: 'anywhere' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(task.question ?? '') }} />{task.image && /^(https?:|data:image\/)/i.test(task.image) && <img src={task.image} alt={t('Задание')} style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12, marginTop: 8 }} />}</div>)}{!draft.tasks.length && <p style={{ ...muted, textAlign: 'center' }}>{t('Добавьте задание с развёрнутым ответом или используйте задания, подготовленные в уроке.')}</p>}<Action secondary disabled={busy || draft.tasks.length >= 80} onClick={() => { setTaskText(''); setNewTaskOpen(true) }}><Plus size={18} />{t('Добавить задание')}</Action></Card>
              <Action secondary disabled={busy || readOnly} onClick={() => { void mutate({ draft: { ...draft, dueDate } }, 'homework') }}>{t('Сохранить черновик')}</Action>
            </>}
          </>}
          {detail && view === 'materials' && <>
            <Card><h2 style={heading}>{tc(selected.title) || t('Материалы занятия')}</h2>{detail.materials.description ? <div className="rich-answer" style={{ overflowWrap: 'anywhere' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(detail.materials.description) }} /> : <p style={{ ...muted, textAlign: 'center' }}>{t('Конспект к этому занятию пока не добавлен.')}</p>}
              {detail.materials.youtube_url && /^https?:\/\//i.test(detail.materials.youtube_url) && <a data-hover="link" href={detail.materials.youtube_url} target="_blank" rel="noopener noreferrer" style={{ ...btn('L', 'secondary'), borderRadius: 999 }}>{t('Открыть видео')}</a>}
            </Card>
            <Card><h2 style={heading}>{t('Задания урока')}: {detail.draft.tasks.length}</h2>{detail.draft.tasks.map((task, i) => <div key={task.id} className="rich-answer" style={{ fontSize: 14, overflowWrap: 'anywhere' }}><strong>{i + 1}. </strong><span dangerouslySetInnerHTML={{ __html: sanitizeHtml(task.question ?? '') }} />{task.image && /^(https?:|data:image\/)/i.test(task.image) && <img src={task.image} alt={t('Задание')} style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12, marginTop: 8 }} />}</div>)}</Card>
          </>}
          {detail && view === 'receipt' && <Card tone="success"><TaskliIcon name="done" size={36} tone="success" style={{ alignSelf: 'center' }} /><h2 style={heading}>{t(detail.published?.status === 'closed' ? 'Домашняя работа закрыта' : 'Домашняя работа доступна ученикам')}</h2><p style={{ ...muted, textAlign: 'center' }}>{detail.published?.title || draft.title}</p><p style={{ ...muted, textAlign: 'center' }}>{t('Получателей')}: {detail.published?.total_students ?? rosterCount}{detail.published?.due_date ? ` · ${t('Сдать до')} ${dateLabel(detail.published.due_date)}` : ''}</p></Card>}
        </>}
      </div>
    </MobileScreen>
    {iphone && <MobileSheet open={webSettings} title={t('Настройки вида')} onClose={closeSettings}>
      <div className="teacher-view-settings">
        <div role="group" aria-label={t('Календарь')}>
          <p>{t('Календарь')}</p>
          <div className="teacher-view-segments">
            {calendarOptions.filter(option => option.value !== 'hidden').map(option => <button key={option.value} data-hover="own" type="button" aria-pressed={option.checked}
              onClick={() => selectCalendarChoice(option.value)}><OpticalText as="iskra-button-label">{option.title}</OpticalText></button>)}
          </div>
          <button type="button" data-hover="row" aria-pressed={preferences.calendarVisible} onClick={() => updatePreferences({ ...preferences, calendarVisible: !preferences.calendarVisible })} style={{ width: '100%', minHeight: 44, marginTop: 7, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', border: '1px solid var(--color-border-soft)', borderRadius: 14, background: 'var(--color-surface)', color: 'var(--color-text)', textAlign: 'left' }}>
            <span>{t('Показывать календарь')}</span>{preferences.calendarVisible && <TaskliIcon name="done" size={17} tone="accent" aria-hidden="true" />}
          </button>
        </div>
        <div role="group" aria-label={t('Лента занятий')}>
          <p>{t('Лента занятий')}</p>
          <div className="teacher-view-segments">
            {layoutOptions.map(option => <button key={option.id} data-hover="own" type="button" aria-pressed={preferences.layout === option.id}
              onClick={() => selectLayout(option.id)}><OpticalText as="iskra-button-label">{option.title}</OpticalText></button>)}
          </div>
        </div>
        <div role="group" aria-label={t('Колонки виджетов')}>
          <p>{t('Колонки виджетов')}</p>
          <div className="teacher-view-segments">{([1, 2] as const).map(columns => <button key={columns} data-hover="own" type="button" aria-pressed={preferences.columns === columns} onClick={() => selectColumns(columns)}><OpticalText as="iskra-button-label">{t(columns === 1 ? 'Одна' : 'Две')}</OpticalText></button>)}</div>
        </div>
        <div role="group" aria-label={t('Виджеты')}>
          <p>{t('Каталог виджетов')}</p>
          {HOME_WIDGETS.map(widget => <button key={widget} type="button" data-hover="row" aria-pressed={preferences.widgets.includes(widget)} onClick={() => toggleWidget(widget)} style={{ width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '0 12px', border: '1px solid var(--color-border-soft)', borderRadius: 14, background: 'var(--color-surface)', color: 'var(--color-text)', textAlign: 'left' }}>
            <span>{t(WIDGET_TITLES[widget])}</span>{preferences.widgets.includes(widget) && <TaskliIcon name="done" size={17} tone="accent" aria-hidden="true" />}
          </button>)}
        </div>
        {preferences.widgets.length > 1 && <div role="group" aria-label={t('Порядок виджетов')}>
          <p>{t('Порядок виджетов')}</p>
          {preferences.widgetOrder.filter(widget => preferences.widgets.includes(widget)).map((widget, index, visible) => <div key={widget} style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--color-border-soft)' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{index + 1}. {t(WIDGET_TITLES[widget])}</span>
            <button type="button" data-hover="layer" aria-label={`${t('Переместить выше')}: ${t(WIDGET_TITLES[widget])}`} disabled={index === 0} onClick={() => moveWidget(widget, -1)} style={btn('M', 'quiet')}><ChevronUp size={17} /></button>
            <button type="button" data-hover="layer" aria-label={`${t('Переместить ниже')}: ${t(WIDGET_TITLES[widget])}`} disabled={index === visible.length - 1} onClick={() => moveWidget(widget, 1)} style={btn('M', 'quiet')}><ChevronDown size={17} /></button>
          </div>)}
        </div>}
        {preferences.widgets.length > 0 && <div role="group" aria-label={t('Размер карточек')}>
          <p>{t('Размер карточек')}</p>
          {preferences.widgetOrder.filter(widget => preferences.widgets.includes(widget)).map(widget => <div key={widget} style={{ display: 'grid', gap: 5, marginBottom: 10 }}>
            <span style={{ padding: '0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-muted)' }}>{t(WIDGET_TITLES[widget])}</span>
            <div className="teacher-view-segments">{WIDGET_SIZES.map(size => <button key={size} data-hover="own" type="button" aria-pressed={(preferences.widgetSizes[widget] ?? defaultWidgetSize(widget)) === size} onClick={() => selectWidgetSize(widget, size)}><OpticalText as="iskra-button-label">{t(WIDGET_SIZE_TITLES[size])}</OpticalText></button>)}</div>
          </div>)}
        </div>}
        <div className="teacher-view-actions">
          <button data-hover="row" type="button" onClick={goToToday}><OpticalText as="iskra-button-label">{t('К текущей дате')}</OpticalText></button>
          <button data-hover="row" type="button" onClick={openScheduleSettings}><OpticalText as="iskra-button-label">{t('Расписание и переносы')}</OpticalText><ChevronRight size={16} aria-hidden /></button>
        </div>
      </div>
    </MobileSheet>}
    <MobileSheet open={scheduleOpen} title={t('Расписание')} onClose={() => setScheduleOpen(false)}><TeacherSchedule mobile onOpen={item => open(item)} onAttendance={item => open(item, 'attendance')} /></MobileSheet>
    <MobileSheet open={newTaskOpen} title={t('Новое задание')} onClose={() => setNewTaskOpen(false)} footer={<Action disabled={!taskText.trim()} onClick={() => { setDraft(d => ({ ...d, tasks: [...d.tasks, { id: crypto.randomUUID(), type: 'extended', isHard: true, question: taskText.trim() }] })); setNewTaskOpen(false) }}>{t('Добавить')}</Action>}>
      <p style={muted}>{t('Ученик отправит развёрнутый ответ. Вы проверите его в разделе «Проверка».')}</p><textarea autoFocus aria-label={t('Текст задания')} maxLength={20000} value={taskText} onChange={e => setTaskText(e.target.value)} style={{ ...FIELD, width: '100%', minHeight: 160, marginTop: 12 }} />
    </MobileSheet>
    <MobileSheet open={publishOpen} title={t('Выдать домашнюю работу?')} onClose={() => { if (!busy) setPublishOpen(false) }} footer={<Action disabled={busy || readOnly} onClick={() => { if (!selected) return; void run(async () => {
      await saveTeacherLesson(selected.id, { draft: { ...draft, dueDate } })
      await publishTeacherLesson(selected.id, dueDate)
      const fresh = await loadTeacherLesson(selected)
      if (!alive.current) return
      setDetail(fresh); savedDraft.current = JSON.stringify({ ...draft, dueDate }); setPublishOpen(false); setView('receipt'); setTick(n => n + 1); reload(); void reloadHomework()
    }) }}>{busy ? <Loader2 size={18} className="animate-spin" /> : null}{t('Выдать ученикам')}: {rosterCount}</Action>}>
      <div style={stack}>{error && <Alert tone="danger" text={t(error)} />}<h2 style={heading}>{draft.title || selected?.title}</h2><p style={{ ...muted, textAlign: 'center' }}>{t('Заданий')}: {draft.tasks.length} · {t('Получателей')}: {rosterCount}</p><p style={{ ...muted, textAlign: 'center' }}>{t('Сдать до')}: {dueDate ? dateLabel(dueDate) : '—'}</p><p style={muted}>{t('После выдачи задание появится у всей группы, включая отсутствовавших.')}</p></div>
    </MobileSheet>
  </>
}
