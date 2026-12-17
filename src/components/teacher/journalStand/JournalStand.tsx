import { usePointerFocus } from '../../../lib/usePointerFocus'
import OpticalText from '../../OpticalText'
import Modal from '../../Modal'
import { type StudentPerson } from '../../../lib/studentPersonRoster'
import { journalSubjectSlots, journalPersonRows } from '../../../lib/journalSubjectScope'
import { StudentPersonHint } from '../StudentPersonSubjects'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import ScrollFade from '../../ScrollFade'
import CountBadge from '../../CountBadge'
import { COMPLETE_RATIO } from '../../../lib/videoProgress'
import { useJournalPending, type PendingJournal } from '../../../lib/useGroups'
import AttendanceEditor, { type AttendancePreset } from './AttendanceEditor'
import JournalImport from '../JournalImport'
import { LessonDateDialog, TransferBanner, TransferMenu } from './TransferTools'
import './transferTools.css'
import JournalSkeleton from '../JournalSkeleton'
import { useScrollFades } from '../../../lib/useScrollFades'
import { useIsDesktop } from '../../../lib/useIsDesktop'
import type { User } from '@supabase/supabase-js'
import { TeacherGuides, useTeacherGuides } from '../guides/TeacherGuides'
import type { GuideId } from '../../../../design/contextual-onboarding/guides.mjs'
import { getViewAs } from '../../../lib/teacherView'
import { t, useT } from '../../../lib/i18n'
import { useTeacherAccess } from '../../../lib/teacherAccess'
import TeacherDashboardPage from '../../../pages/teacher/TeacherDashboardPage'
import TeacherGroupsPage from '../../../pages/teacher/TeacherGroupsPage'
import { loadSelfPaced, type SelfPacedData } from '../../../lib/selfPaced'
import { SelfPacedJournalSection } from '../selfPaced/SelfPacedJournal'
import { printStudentCard, StudentDashboardReport } from '../../../pages/teacher/TeacherStudentDashboardPage'
import { useTeacher } from '../../../store/teacherStore'
import { useCourseJournal } from '../../../lib/useCourseJournal'
import { journalCell, OUTSIDE_COURSES, scheduleAttendanceCells, type JournalCell, type JournalColumn, type CourseJournalData } from '../../../lib/courseJournal'
import { JOURNAL_SCHEDULE_EVENT, JOURNAL_SCHEDULE_KEY } from '../../../store/notificationsStore'
import type { Group, Student } from '../../../data/teacherMockData'
import { wallDateTimeInTz } from '../../../lib/teacherTz'
import { useNow } from '../../../lib/useNow'
import { performanceDiagnostics, performanceStage } from '../../../lib/platformPerformance'
import { PLATFORM } from '../../../lib/platform'
import { usePcNarrow, useRailShell, useWidthTier, type WidthTier } from '../../../lib/pcNarrow'
import { useIpadScreenActions } from '../../../store/ipadRailActionsStore'
import TestlyMark from '../../TestlyMark'
import TeacherSelect from '../TeacherSelect'
import { ArrowLeft, BookOpen, CalendarCheck, Check, CheckCheck, ChevronLeft, ChevronRight, ClipboardList, ClipboardPaste, LayoutGrid, Play, RefreshCw, RotateCcw, Search, SlidersHorizontal, X } from '../../icons/appIcons'
import { useScrollEdges } from './useScrollEdges'
import { matrixRuns } from './matrixRuns'
import { todayBoundary } from './matrixTimeline'
import { columnSpacers } from './columnWindow'
import { useColumnWindow } from './useColumnWindow'
import { LessonStatusCard } from './LessonStatusCard'
import type { RosterPaymentInfo } from '../../../lib/rosterPayments'
import StudentReportDrawer from './StudentReportDrawer'
import GroupOverview, { StudentOverviewCard } from './GroupOverview'
import { studentOverview, type RosterEntry } from './overviewStats'
import HomeworkList from './HomeworkList'
import { HomeworkTasks, useHomeworkHub } from './HomeworkHub'
import { applyStandReview, nativeHomeworkReviewId, type HomeworkEntry, type ReviewDecision } from './homeworkStand'
import { handoffHomeworkReview } from './homeworkReviewHandoff'
import { reviewHomework } from '../../../lib/useHomework'
import { parseBasicAnswers } from '../../../lib/basicAnswers'
import {
  ALL_COURSES,
  buildStandIndex,
  hasCourseTests,
  hasCourseHomework,
  hasCourseAttendance,
  coursePaymentStudent,
  hasCourseTrials,
  scopeSlots,
  sameLearner,
  studentWorks,
  workStats,
  type Scope,
  type StudentWork,
  type WorkSource,
} from './studentWorks'
import { teacherStudentHash } from '../../../lib/teacherStudentRoute'
import '../courseJournal.css'
import './journalStand.css'
import '../teacherTable.css'

type StandView = 'Обзор' | 'Работы' | 'Посещаемость'
export type StandSelection = Scope & {
  student: string
  workRef?: string
  origin: 'groups' | 'gradebook'
  tab: StandView
  strip: 'groups' | 'students'
  search: string
}
export const initial: StandSelection = {
  course: '',
  module: '',
  student: '',
  origin: 'gradebook',
  tab: 'Обзор',
  strip: 'students',
  search: '',
}
/** Порог зачёта по просмотру записи (videoProgress). */
const WATCH_PERCENT = Math.round(COMPLETE_RATIO * 100) + ' %'
const fraction = (a: number, b: number) => (b ? a + ' / ' + b : '—')
function Source({ value }: { value: WorkSource }) {
  return (
    <span className="js-source">
      {value.includes('Тестли') && <TestlyMark size={12} />}
      {value}
    </span>
  )
}
function Badge({ work }: { work: StudentWork }) {
  const tone =
    work.status === 'Зачтено'
      ? 'passed'
      : work.status === 'На проверке' || work.status === 'На доработке'
      ? 'pending'
      : work.status === 'Просрочено' || work.status === 'Ниже порога'
      ? 'low'
      : ''
  return (
    <span className={'cj-badge cj-' + tone}>
      {work.score === null || ['На проверке', 'На доработке'].includes(work.status)
        ? work.status
        : work.score +
          '%' +
          (['Пересдача', 'На проверке', 'На доработке'].includes(work.status) ? ' · ' + work.status : '')}
    </span>
  )
}
function Metrics({ stats }: { stats: ReturnType<typeof workStats> }) {
  return (
    <dl className="js-metrics">
      <div>
        <dt>Работы с зачётом</dt>
        <dd>{fraction(stats.passed, stats.graded)}</dd>
        <small>из проверенных работ</small>
      </div>
      <div>
        <dt>Учебный ритм</dt>
        <dd>{fraction(stats.active, stats.weeks)}</dd>
        <small>учебных недель со сдачами</small>
      </div>
      <div>
        <dt>После замечаний</dt>
        <dd>{fraction(stats.resubmitted, stats.returned)}</dd>
        <small>возвращённых работ сданы повторно</small>
      </div>
    </dl>
  )
}
// TeacherSelect отбрасывает вариант с пустым value — «все модули» живёт под своим ключом.
const ALL_MODULES = '__all_modules'
const SCOPE_TRIGGER: CSSProperties = {
  border: 'none', background: 'transparent', padding: '4px 0', fontSize: 'inherit', color: 'var(--color-text)',
}
export function ScopePicker({
  data,
  value,
  onChange,
}: {
  data: CourseJournalData
  value: Scope
  onChange: (scope: Scope) => void
}) {
  const t = useT()
  const modules = data.modules.filter((m) => m.course_id === value.course).sort((a, b) => a.position - b.position)
  return (
    <div className="js-scope">
      {/* Свой дропдаун вместо системного <select>: рамка и иконка — у label,
          триггер прозрачный и растягивается на всю коробку. */}
      <label className="js-scope-course" data-dropdown-anchor="">
        <BookOpen size={15} />
        <TeacherSelect
          value={value.course}
          onChange={(course) => onChange({ course, module: '' })}
          options={[
            { value: ALL_COURSES, label: 'Все курсы и работы' },
            ...data.courses.map((c) => ({ value: c.id, label: c.title })),
            { value: OUTSIDE_COURSES, label: 'Вне курсов' },
          ]}
          placeholder={t('Найти курс…')}
          clearable={false}
          triggerStyle={SCOPE_TRIGGER}
        />
      </label>
      {modules.length > 0 && (
        <label className="js-scope-module" data-dropdown-anchor="">
          <TeacherSelect
            value={value.module || ALL_MODULES}
            onChange={(module) => onChange({ ...value, module: module === ALL_MODULES ? '' : module })}
            options={[
              { value: ALL_MODULES, label: 'Все модули' },
              ...modules.map((m) => ({ value: m.id, label: m.label })),
            ]}
            placeholder={t('Найти модуль…')}
            clearable={false}
            triggerStyle={SCOPE_TRIGGER}
          />
        </label>
      )}
    </div>
  )
}
const HW_DONE = ['Зачтено', 'Сдано без балла', 'На проверке']
const HW_DEBT = ['Просрочено', 'Ниже порога', 'На доработке']
/** Значок ДЗ в углу клетки посещаемости: ✓ сдано, ! долг; иначе ничего. */
function homeworkMark(work: StudentWork): 'done' | 'debt' | null {
  return HW_DONE.includes(work.status) ? 'done' : HW_DEBT.includes(work.status) ? 'debt' : null
}
/** Подпись клетки посещаемости словами: для aria-label и подсказки. */
function attendanceWords(work: StudentWork): string[] {
  if (!work.slot.lesson) return []
  const recording = work.attendanceReason === 'Запись урока'
  const words = recording
    ? [work.present === true ? 'Был на уроке в записи' : work.present === false ? 'Не был' : 'Урок в записи',
      ...(work.grade != null ? ['Оценка ' + work.grade] : []),
      work.watched ? 'Запись просмотрена' : 'Запись не просмотрена']
    : [work.present === null ? 'Нет отметки' : work.present ? 'Был' : 'Пропуск',
      ...(work.grade != null ? ['Оценка ' + work.grade] : []),
      ...(work.present && work.watched ? ['Пересматривал запись'] : [])]
  if (work.transferred) words.push('Перенесено, без списания')
  const hw = homeworkMark(work)
  if (hw) words.push((hw === 'debt' ? t('Восклицательный знак — долг по ДЗ:') : t('Галочка — ДЗ:')) + ' ' + t(work.status).toLowerCase())
  return words
}
/** Цветная клетка посещаемости: заливка по оценке, «Н» — пропуск, штриховка — запись урока. */
function Attendance({ work, unavailable }: { work: StudentWork; unavailable: boolean }) {
  if (!work.slot.lesson) return <small>—</small>
  const recording = work.attendanceReason === 'Запись урока'
  if (unavailable && !recording && work.present == null && work.grade == null && !work.watched)
    return <small>{work.attendanceReason}</small>
  const hw = homeworkMark(work)
  const grade = work.present && work.grade != null ? Math.max(2, Math.min(5, Math.round(work.grade))) : null
  // Запись: «Был» — учитель провёл её вживую (зачёт сразу), без отметки — штриховка
  // и зачёт по просмотру. Отметка у записи необязательна.
  const tone = work.present === false ? 'absent'
    : work.present ? (grade != null ? 'grade-' + grade : 'present')
    : recording ? (work.watched ? 'recording' : 'recording-idle')
    : 'empty'
  const replay = !recording && work.present && work.watched
  return (
    <span className="js-mark" data-tone={tone} data-recording={recording || undefined} data-transferred={work.transferred || undefined} aria-hidden>
      {recording && work.present !== false && <i className="js-mark-play" title={work.watched ? t('Урок в записи · просмотрено от') + ' ' + WATCH_PERCENT : t('Урок в записи · запись ещё не просмотрена')}><Play size={work.present ? 8 : 11} /></i>}
      {work.present === false ? 'Н'
        : work.present ? (work.grade ?? 'Был')
        : recording ? (work.watched ? WATCH_PERCENT : '—')
        : null}
      {(hw || replay) && <span className="js-mark-badges">
        {hw && <span data-badge={hw} title={(hw === 'debt' ? t('Долг по ДЗ:') : t('ДЗ:')) + ' ' + t(work.status).toLowerCase()}>{hw === 'done' ? <Check size={11} /> : '!'}</span>}
        {replay && <span data-badge="replay" title={t('Ученик пересматривал запись урока')}><Play size={9} /></span>}
      </span>}
    </span>
  )
}
/** ДЗ в клетке переноса: «ДЗ 4» / «ДЗ 80 %» / «ДЗ ✓» / «ДЗ —». */
function TransferHomework({ work }: { work: StudentWork }) {
  const hw = homeworkMark(work)
  const grade = (work.submission?.attachments as { transfer?: { grade?: number } } | null)?.transfer?.grade
  const text = hw === 'done' ? 'ДЗ ' + (grade ?? (work.score !== null ? work.score + ' %' : '✓')) : hw === 'debt' ? 'ДЗ —' : 'ДЗ'
  return <span className="js-cell-hw" data-hw={hw ?? 'none'} aria-hidden>{text}</span>
}
export function ProfileWorks({
  list,
  today,
  scope,
  onReload,
  onWork,
  refreshing,
  collapsibleHistory = false,
}: {
  list: StudentWork[]
  today: string
  scope: React.ReactNode
  onWork?: (work: StudentWork) => void
  onReload?: () => void
  refreshing?: boolean
  collapsibleHistory?: boolean
}) {
  const stats = workStats(list, today)
  const history = list.filter((w) => w.slot.required || w.submitted || w.status !== 'Без ДЗ')
  const History = collapsibleHistory ? 'details' : 'div'
  const Heading = collapsibleHistory ? 'summary' : 'h3'
  return (
    <section className="course-journal js-profile-panel" aria-label="Общая статистика работ">
      <div className="js-row">
        <h2>Работы и прогресс</h2>
        {scope}
        {onReload && (
          <button
            className="cj-icon-button"
            aria-label="Обновить статистику"
            disabled={refreshing}
            onClick={onReload}
          >
            <RefreshCw size={15} />
          </button>
        )}
      </div>
      <Metrics stats={stats} />
      <div className="js-facts">
        <span>
          Средний результат <b>{stats.average === null ? '—' : stats.average + '%'}</b>
        </span>
        <span>
          Сдано в срок <b>{fraction(stats.timely, stats.due)}</b>
        </span>
        <span>
          Посещено <b>{fraction(stats.attended, stats.marked)}</b>
        </span>
      </div>
      {stats.unknownDates && (
        <p className="cj-note">
          Для части старых сдач время первой отправки неизвестно. Они не входят в расчёт сроков.
        </p>
      )}
      <History className="js-work-history">
        <Heading>
          <span>История работ</span> <small>· {history.length}</small>
          {collapsibleHistory && <ChevronRight className="js-history-chevron" size={16} aria-hidden="true" />}
        </Heading>
        {history.length ? (
          <div className="js-history">
            {history.map((w) => (
              <div key={w.slot.ref} className="js-work-row">
                <div>
                  {onWork ? (
                    <button className="js-work-link" onClick={() => onWork(w)}>
                      <OpticalText as="iskra-button-label">{w.slot.title}</OpticalText> <ChevronRight size={12} />
                    </button>
                  ) : (
                    <strong>{w.slot.title}</strong>
                  )}
                  <small>
                    {[w.slot.due && 'до ' + w.slot.due, w.dates[0] && 'первая сдача ' + w.dates[0]]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
                <Source value={w.source} />
                <Badge work={w} />
                {w.points.length > 0 && <small>Тестли · {w.points.join(', ')} б.</small>}
              </div>
            ))}
          </div>
        ) : (
          <p className="cj-note">В этом разделе пока нет работ.</p>
        )}
      </History>
    </section>
  )
}
interface MatrixProps {
  lessonPayment?: (student: Student, course: string) => RosterPaymentInfo | null
  canOpenFinances?: boolean
  testLessonPayment?: (student: Student) => 'paid' | 'due' | 'debt' | undefined
  renderInlineMarks?: (cell: JournalCell) => ReactNode
  personByRow?: Map<string, StudentPerson>
  allSubjects?: boolean
  profileId?: (student: Student) => string
  pendingAttendance?: PendingJournal[]
  onOpenAttendance?: (cells: JournalCell[], preset?: AttendancePreset) => void
  /** Режим «Перенос прошлого»: отметки без списания, ДЗ без сдачи, меню столбца и строки. */
  transfer?: boolean
  onTransfer?: (on: boolean) => void
  onImport?: (students: Student[], columns: JournalColumn[]) => void
  onSetDate?: (column: JournalColumn, students: Student[]) => void
  onOpenWork?: (studentId: string, workRef: string) => void
  onOpenAssignment?: (workRef: string) => void
  groups: Group[]
  entries: RosterEntry[]
  slots: ReturnType<typeof scopeSlots>
  selected: StandSelection
  picker: React.ReactNode
  groupLabel: string
  scopeLabel: string
  example?: boolean
  set: (v: Partial<StandSelection>) => void
  today: string
  renderReport: (s: Student, works: React.ReactNode) => React.ReactNode
  onReload?: () => void
  refreshing?: boolean
  position: React.MutableRefObject<{ top: number; left: number }>
}
const views = [
  ['Обзор', LayoutGrid], ['Работы', ClipboardList], ['Посещаемость', CalendarCheck],
] as const
const dateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
function shortDate(value: string | null) {
  const ms = value ? Date.parse(value) : NaN
  return Number.isFinite(ms) ? dateLabel.format(ms).replace(/\s*г\.$/, '') : 'Без даты'
}
function monogram(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(v => v[0]).join('')
}
function pendingMatrixCell(work: StudentWork, withWork: boolean) {
  return withWork ? work.status === 'На проверке' : !!work.attendanceCell?.needsAttendance
}
function MatrixTools({ selected, set, picker, attention, toggle, pendingCount, attentionCount, workViews, transferButton, attendanceHelp }: Pick<MatrixProps, 'selected' | 'set' | 'picker'> & {
  attention: boolean; toggle: () => void; pendingCount: number; attentionCount: number
  transferButton?: ReactNode
  attendanceHelp?: ReactNode
  /** «По ученикам / По домашкам» — в той же строке, сразу за вкладками. */
  workViews?: ReactNode
}) {
  const [filters, setFilters] = useState(false)
  const area = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null)
  // Курс, модуль и предмет сворачиваются в «Фильтры», когда строка не влезает
  // по факту, а не по заранее посчитанному порогу: в строку добавляются кнопки
  // («Перенос прошлого», предмет), и пороги отставали — поле модуля уезжало
  // за край. Ширину строки без сворачивания запоминаем, пока она развёрнута.
  const bar = useRef<HTMLDivElement>(null)
  const naturalWidth = useRef(0)
  const [squeeze, setSqueeze] = useState(false)
  useLayoutEffect(() => {
    const el = bar.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const check = () => {
      if (!el.hasAttribute('data-squeeze')) naturalWidth.current = el.scrollWidth
      setSqueeze(naturalWidth.current > el.clientWidth + 1)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  })
  const id = useId()
  useEffect(() => {
    if (!filters) return
    const outside = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || area.current?.contains(e.target)) return
      // Список модуля/курса открыт в портале — выбор пункта не закрывает панель.
      if (e.target instanceof Element && e.target.closest('[data-dropdown-menu]')) return
      setFilters(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [filters])
  return (
    <div className="js-toolbar teacher-table-toolbar" ref={bar} data-squeeze={squeeze || undefined}>
      <div className="cj-tabs js-tabs" role="group" aria-label="Раздел журнала">
        {views.map(([tab, Icon]) => {
          const count = tab === 'Посещаемость' ? pendingCount : 0
          const label = count ? `${tab} · незаполненные занятия · ${count}` : tab
          return (
            <button data-hover="layer" type="button" key={tab} aria-label={label} title={label}
              aria-pressed={selected.tab === tab} onClick={() => set(tab === 'Обзор' ? { tab, student: '', workRef: '' } : { tab })}>
              <Icon size={15} /><span><OpticalText as="iskra-button-label">{tab}</OpticalText></span>{count > 0 && <CountBadge count={count} tone="danger" className="js-pending-count" />}
            </button>
          )
        })}
      </div>
      {selected.tab !== 'Обзор' && <button data-hover="layer" type="button" className="cj-button js-pending-filter"
        aria-pressed={attention} onClick={toggle}>
        <OpticalText as="iskra-button-label">{selected.tab === 'Работы' ? 'На проверке' : 'Без отметок'}</OpticalText>
        {attentionCount > 0 && <CountBadge count={attentionCount} tone={attention ? 'accent' : 'danger'} />}
      </button>}
      {workViews}
      {attendanceHelp}
      {transferButton}
      <div className="js-filter-area" ref={area} onKeyDown={e => {
        if (e.key === 'Escape' && filters) { e.stopPropagation(); setFilters(false); trigger.current?.focus() }
      }} onBlur={e => {
        const next = e.relatedTarget
        if (next && !e.currentTarget.contains(next) && !next.closest('[data-dropdown-menu]')) setFilters(false)
      }}>
        <button type="button" className="cj-button js-filter-trigger" aria-label="Фильтры журнала" title="Фильтры журнала"
          ref={trigger} aria-controls={id} aria-expanded={filters} data-filtered={!!selected.module || undefined}
          onClick={() => setFilters(v => !v)}><SlidersHorizontal size={15}/><span><OpticalText as="iskra-button-label">Фильтры</OpticalText></span></button>
        <div id={id} className="js-filter-items" data-open={filters || undefined}>
          {picker}
        </div>
      </div>
      <label className="js-search teacher-table-search" data-filtered={!!selected.search || undefined} title="Поиск ученика">
        <Search size={15} /><input aria-label="Поиск ученика" placeholder="Поиск ученика…" value={selected.search}
          onChange={e => set({ search: e.target.value, student: '', workRef: '' })}
          onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur() }} />
      </label>
    </div>
  )
}
function StudentPill({ entry, work, open, close }: {
  entry: RosterEntry; work?: StudentWork; open: () => void; close: () => void
}) {
  const { student, stats } = entry
  const summary = [
    ['Зачтено', fraction(stats.passed, stats.graded), 'Работы с зачётом из проверенных'],
    ['Ритм', fraction(stats.active, stats.weeks), 'Учебные недели со сдачами'],
    ['Пересдано', fraction(stats.resubmitted, stats.returned), 'Повторно сдано после замечаний'],
  ]
  return (
    <aside className="js-float" aria-label="Статистика выбранного ученика">
      <div className="js-pill">
        <span className="cj-avatar" aria-hidden>{monogram(student.name)}</span>
        <div className="js-pill-person">
          <strong title={student.name}>{student.name}</strong>
          {work && <small title={[work.slot.title, work.source, ...work.points].join(' · ')}>
            {work.slot.title}{' · '}{work.source}{work.points.length > 0 && ' · ' + work.points.join(', ') + ' б.'}
          </small>}
        </div>
        {work && <span className="js-pill-result"><Badge work={work}/></span>}
        <dl className="js-pill-metrics">
          {summary.map(([label, value, hint]) => <div key={label} title={hint}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <button type="button" className="cj-button cj-primary js-pill-open" aria-label="Обзор ученика" title="Обзор ученика" onClick={open}>
          <span><OpticalText as="iskra-button-label">Обзор ученика</OpticalText></span><ChevronRight size={15} />
        </button>
        <button type="button" className="cj-icon-button js-pill-close" aria-label="Закрыть панель" onClick={close}><X size={14}/></button>
      </div>
    </aside>
  )
}
export function Matrix(props: MatrixProps) {
  const { entries, selected, picker, groupLabel, scopeLabel, groups, set, today, example, renderReport, onReload, refreshing } = props
  const host = useRef<HTMLElement>(null)
  useScrollFades(host, true, '.js-tabs, .js-filter-items, .jh-homework-list')
  const [reportHost, setReportHost] = useState<HTMLElement | null>(null)
  const [attention, setAttention] = useState(false)
  const [attendanceHelpOpen, setAttendanceHelpOpen] = useState(false)
  const [workView, setWorkView] = useState<'students' | 'assignments'>('students')
  // iPad (platforms.md §1.1): «Перенос прошлого» и «Вставить» живут в капсуле
  // справа, а не в тулбаре и не на плашке — без дублей.
  // ПК в узком окне (lib/pcNarrow) — та же капсула справа, что на iPad.
  const ipad = useRailShell()
  const pcNarrow = usePcNarrow()
  const toggleTransfer = () => { const next = !props.transfer; props.onTransfer?.(next); if (next) set({ tab: 'Посещаемость', workRef: '' }) }
  const importScope = () => props.onImport?.(entries.map(e => e.student), props.slots.flatMap(s => s.lesson?.lesson ? [s.lesson] : []))
  const showAttendanceHelp = selected.tab === 'Посещаемость' && !props.transfer
  const openAttendanceHelp = () => setAttendanceHelpOpen(true)
  // «Отметить всех «Был»» — главное действие узкого окна ПК (стр. 52, B):
  // LessonMatrix сообщает последний прошедший урок, кнопка открывает его
  // отметки с «Был» у всех — сохраняет преподаватель в окне отметок.
  const [markAll, setMarkAll] = useState<(() => void) | null>(null)
  useIpadScreenActions(!ipad ? null : [
    ...(markAll && selected.tab === 'Посещаемость' && !props.transfer
      ? [{ id: 'journal-mark-all', icon: CheckCheck, label: 'Отметить всех «Был»', onClick: () => markAll() }] : []),
    ...(props.onTransfer && selected.tab !== 'Обзор' ? [
      { id: 'journal-transfer', icon: RotateCcw, label: 'Перенос прошлого', pressed: !!props.transfer, onClick: toggleTransfer },
      ...(props.transfer && props.onImport ? [{ id: 'journal-paste', icon: ClipboardPaste, label: 'Вставить из таблицы', onClick: importScope }] : []),
    ] : []),
    ...(showAttendanceHelp ? [{ id: 'journal-help', icon: CalendarCheck, label: 'Отметки', onClick: openAttendanceHelp }] : []),
  ])
  const overview = selected.tab === 'Обзор'
  const attentionCount = useMemo(() => {
    if (overview) return 0
    const refs = new Set(props.slots.map(slot => slot.ref))
    const query = selected.search.trim().toLocaleLowerCase('ru')
    const byAssignment = selected.tab === 'Работы' && workView === 'assignments'
    return entries.reduce((count, entry) => count + entry.works.filter(work =>
      refs.has(work.slot.ref) && pendingMatrixCell(work, selected.tab === 'Работы') &&
      (!byAssignment || work.slot.required || work.submitted) &&
      (byAssignment ? entry.student.name + ' ' + work.slot.title : entry.student.name).toLocaleLowerCase('ru').includes(query)
    ).length, 0)
  }, [entries, overview, props.slots, selected.search, selected.tab, workView])
  const entry = entries.find(e => e.student.id === selected.student)
  const drawerOpen = !!(reportHost && entry && overview)
  useEffect(() => { if (!showAttendanceHelp) setAttendanceHelpOpen(false) }, [showAttendanceHelp])
  const teacherGuides = useTeacherGuides()
  useEffect(() => { if (drawerOpen) teacherGuides?.enter('learner') }, [drawerOpen, teacherGuides?.enter])
  const drawerHash = drawerOpen && props.profileId ? teacherStudentHash(props.profileId(entry.student)) : null
  useEffect(() => {
    if (!drawerHash) return
    const previous = window.location.hash
    window.history.replaceState(null, '', drawerHash)
    return () => {
      if (window.location.hash === drawerHash) window.history.replaceState(null, '', previous)
    }
  }, [drawerHash])
  function closeDrawer() {
    setReportHost(null)
    requestAnimationFrame(() => host.current?.querySelector<HTMLButtonElement>('.jo-profile-link')?.focus({ preventScroll: true }))
  }
  function goToWork(w: StudentWork) {
    setReportHost(null)
    setAttention(false)
    set({ tab: 'Работы', workRef: w.slot.ref })
    if (entry) props.onOpenWork?.(entry.student.id, w.slot.ref)
    else props.onOpenAssignment?.(w.slot.ref)
  }
  usePointerFocus(host)
  return <section className="course-journal js-matrix teacher-table" ref={host} data-report-open={drawerOpen || undefined}
    aria-label={'Журнал успеваемости · ' + groupLabel}>
    <div className="js-toolbar-slot"><MatrixTools selected={selected} set={v => {setReportHost(null); if (v.tab && v.tab !== selected.tab) setAttention(false); set(v)}} picker={picker}
      attendanceHelp={!ipad && showAttendanceHelp && <button type="button" className="cj-icon-button" aria-label="О посещаемости" title="О посещаемости" onClick={openAttendanceHelp}><CalendarCheck size={16}/></button>}
      pendingCount={props.pendingAttendance?.length ?? 0} attentionCount={attentionCount} attention={!overview && attention} toggle={() => setAttention(v => !v)}
      transferButton={!ipad && props.onTransfer && selected.tab !== 'Обзор' && <button type="button" className="cj-button js-transfer-toggle" aria-pressed={!!props.transfer}
        title="Перенос прошлых уроков: отметки без списания с баланса"
        onClick={toggleTransfer}>
        <RotateCcw size={15} /><span><OpticalText as="iskra-button-label">Перенос прошлого</OpticalText></span></button>}
      workViews={selected.tab === 'Работы' && props.onOpenAssignment && <div className="jh-work-views js-work-views" role="group" aria-label="Представление работ">
        <button data-hover="layer" type="button" aria-pressed={workView === 'students'} onClick={() => setWorkView('students')}><OpticalText as="iskra-button-label">По ученикам</OpticalText></button>
        <button data-hover="layer" type="button" aria-pressed={workView === 'assignments'} onClick={() => setWorkView('assignments')}><OpticalText as="iskra-button-label">По домашкам</OpticalText></button>
      </div>} /></div>
    {props.transfer && selected.tab === 'Посещаемость' && <TransferBanner actions={ipad ? null : <>
      {props.onImport && <button type="button" className="cj-button" onClick={importScope}><ClipboardPaste size={15} /><OpticalText as="iskra-button-label">Вставить из таблицы</OpticalText></button>}
      <button type="button" className="cj-button cj-primary" onClick={() => props.onTransfer?.(false)}><OpticalText as="iskra-button-label">Готово</OpticalText></button>
    </>} />}
    {attendanceHelpOpen && showAttendanceHelp && <Modal title="Посещаемость" onClose={() => setAttendanceHelpOpen(false)}>
      <p className="cj-note">Нажмите ячейку, чтобы отметить посещаемость или поставить оценку. Название урока открывает отметки для учеников из текущего списка, у которых есть это занятие в расписании.</p>
      {!!props.pendingAttendance?.length && <div className="js-pending-lessons">
        <h3>Незаполненная посещаемость · {props.pendingAttendance.length}</h3>
        <p>Занятия за последние 30 дней по всем группам и ученикам. Фильтры журнала на этот список не влияют.</p>
        <ul>{props.pendingAttendance.map(row => <li key={row.scheduleId}>
          {[shortDate(row.date), row.timeStart.slice(0, 5), row.scopeName, row.title].filter(Boolean).join(' · ')}
        </li>)}</ul>
      </div>}
    </Modal>}
    {overview ? <GroupOverview key={[selected.strip, groupLabel, selected.course, selected.module].join(':')}
      renderPerson={(student, child) => props.personByRow?.get(student.id) ? <StudentPersonHint person={props.personByRow.get(student.id)!} enabled={!!props.allSubjects && props.personByRow.get(student.id)!.directions.length > 0}>{child}</StudentPersonHint> : child}
      entries={entries} studentId={selected.student} search={selected.search} today={today} scopeLabel={scopeLabel}
      groupLabel={groupLabel} studentGroupLabel={groups.find(g => g.id === entry?.student.groupId)?.name} example={example} onStudent={student => {setReportHost(null);set({student,workRef:''})}}
      onWork={goToWork} onProfile={() => setReportHost(host.current?.closest<HTMLElement>('.js-journal-host') ?? null)} /> :
      selected.tab === 'Работы' && workView === 'assignments' && props.onOpenAssignment && props.onOpenWork
        ? <HomeworkList key={[selected.course, selected.module, groupLabel].join(':')} entries={entries} slots={props.slots} search={selected.search} attention={attention}
          onStudent={props.onOpenWork} onAssignment={props.onOpenAssignment}/>
        : <LessonMatrix {...props} attention={attention} onMarkAll={pcNarrow ? setMarkAll : undefined}/>}
    {drawerOpen && <StudentReportDrawer student={entry.student} group={groups.find(g => g.id === entry.student.groupId)}
      host={reportHost!} onPrint={() => printStudentCard(entry.student.name)} onClose={closeDrawer}>
      {renderReport(entry.student, <ProfileWorks collapsibleHistory list={entry.works} today={today} scope={picker}
        onReload={onReload} refreshing={refreshing} onWork={goToWork}/>)}
    </StudentReportDrawer>}
  </section>
}

// ПК в узком окне (Figma «Искра», стр. 52, блок 6): дат на страницу —
// < 440: 1, 440–759: 3, 760–899: 4–5, 900–1023: 6–7. Внутри диапазона — столько,
// чтобы колонка была не уже PC_DATE_MIN. Полные имена — только с 900 px.
const PC_DATES: Partial<Record<WidthTier, { dates: [number, number]; student: number }>> = {
  xs: { dates: [1, 1], student: 112 },
  sm: { dates: [3, 3], student: 112 },
  md: { dates: [4, 5], student: 140 },
  lg: { dates: [6, 7], student: 168 },
}
const PC_DATE_MIN = 96
function pcDateLayout(tier: WidthTier, width: number) {
  const step = PC_DATES[tier]
  if (!step || width <= 0) return null
  const [min, max] = step.dates
  const dates = Math.max(min, Math.min(max, Math.floor((width - step.student) / PC_DATE_MIN)))
  return { dates, student: step.student, column: Math.max(56, Math.floor((width - step.student) / dates)) }
}
/** «Анна Соколова» → «А. Соколова»; «Иванов Иван Иванович» → «Иванов И. И.». */
function initialsSurname(name: string) {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 2) return `${parts[0][0]}. ${parts[1]}`
  if (parts.length === 3) return `${parts[0]} ${parts[1][0]}. ${parts[2][0]}.`
  return name
}

function LessonMatrix({ entries, slots, selected, set, today, position, attention, onOpenWork, onOpenAssignment, onOpenAttendance, transfer, onSetDate, personByRow, allSubjects, lessonPayment, testLessonPayment, renderInlineMarks, canOpenFinances = false, onMarkAll }: MatrixProps & {attention: boolean; onMarkAll?: (run: (() => void) | null) => void}) {
  const { viewport, scroller: frame } = useScrollEdges()
  // ПК в узком окне (Figma «Искра», стр. 52: журнал как в B) — период листается
  // кнопками ‹ ›, дат на страницу — по ступени ширины (PC_DATES).
  const pcNarrow = usePcNarrow()
  const tier = useWidthTier()
  const [frameWidth, setFrameWidth] = useState(0)
  useLayoutEffect(() => {
    const el = frame.current
    if (!pcNarrow || !el) return
    const measure = () => setFrameWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [pcNarrow, frame])
  const dateLayout = pcNarrow ? pcDateLayout(tier, frameWidth) : null
  const shortNames = !!dateLayout && tier !== 'lg'
  const displayName = (name: string) => shortNames ? initialsSurname(name) : name
  const [pageEdges, setPageEdges] = useState({ start: true, end: false })
  const syncPageEdges = (el: HTMLElement) => {
    const start = el.scrollLeft <= 2, end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
    setPageEdges(prev => prev.start === start && prev.end === end ? prev : { start, end })
  }
  const pagePeriod = (dir: -1 | 1) => {
    const el = frame.current
    if (!el) return
    const css = getComputedStyle(el)
    const studentCol = parseFloat(css.getPropertyValue('--student-col')) || 146
    const grid = el.querySelector<HTMLElement>('.js-grid-content')
    const col = (grid && parseFloat(getComputedStyle(grid).getPropertyValue('--data-col'))) || parseFloat(css.getPropertyValue('--work-col')) || 145
    const perPage = Math.max(1, Math.floor((el.clientWidth - studentCol) / col))
    const target = Math.round((el.scrollLeft + dir * perPage * col) / col) * col
    el.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
  }
  const [cellMenu, setCellMenu] = useState<{ studentId: string; ref: string; anchor: HTMLButtonElement } | null>(null)
  const contextEnabled = PLATFORM === 'pc' && !!lessonPayment
  const detail = selected.workRef ?? ''
  const withWork = selected.tab === 'Работы'
  const query = selected.search.trim().toLocaleLowerCase('ru')
  const visible = useMemo(() => {
    const refs = new Set(slots.map(slot => slot.ref))
    return entries.filter(entry => entry.student.name.toLocaleLowerCase('ru').includes(query) &&
      (!attention || entry.works.some(work => refs.has(work.slot.ref) && pendingMatrixCell(work, withWork))))
  }, [entries, slots, query, attention, withWork])
  const pendingByColumn = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { works } of visible) for (const work of works) {
      if (pendingMatrixCell(work, withWork)) counts.set(work.slot.ref, (counts.get(work.slot.ref) ?? 0) + 1)
    }
    return counts
  }, [visible, withWork])
  const entry = visible.find(e => e.student.id === selected.student)
  const work = entry?.works.find(w => w.slot.ref === detail)
  const byStudent = useMemo(
    () => new Map(entries.map(e => [e.student.id, new Map(e.works.map(w => [w.slot.ref, w]))])), [entries]
  )
  const menuStudent = cellMenu && visible.find(row => row.student.id === cellMenu.studentId)?.student
  const menuWork = cellMenu && menuStudent && byStudent.get(menuStudent.id)?.get(cellMenu.ref)
  useEffect(() => { setCellMenu(null) }, [selected.tab, selected.course, selected.module, selected.search, transfer, attention])
  // Колесо над шапкой листает таблицу вбок — общий слушатель lib/tableHeaderWheel.
  const attendanceColumns = new Map<string, JournalCell[]>()
  if (!withWork && onOpenAttendance) {
    for (const { works } of visible) {
      for (const { slot, attendanceCell } of works) {
        if (!attendanceCell) continue
        const cells = attendanceColumns.get(slot.ref)
        if (cells) cells.push(attendanceCell)
        else attendanceColumns.set(slot.ref, [attendanceCell])
      }
    }
  }
  // Уроки без строки расписания: в переносе им сначала указывают дату.
  const missingDate = new Map<string, Student[]>()
  if (transfer && !withWork) for (const { student, works } of visible) for (const w of works) {
    if (w.attendanceReason !== 'Нет занятия в расписании' || !w.slot.lesson?.lesson) continue
    missingDate.set(w.slot.ref, [...(missingDate.get(w.slot.ref) ?? []), student])
  }
  const rowCells = (id: string) => [...(byStudent.get(id)?.values() ?? [])].flatMap(w => w.attendanceCell ? [w.attendanceCell] : [])
  function canFocusColumn(id: string | null | undefined, ref: string) {
    const work = id ? byStudent.get(id)?.get(ref) : undefined
    if (!withWork && onOpenAttendance) return id ? !!work?.attendanceCell : attendanceColumns.has(ref)
    return id ? !!work : withWork && !!onOpenAssignment
  }
  const columns = useMemo(() => slots.flatMap(col => {
    if (!withWork && !col.lesson) return []
    const sources = new Set<WorkSource>()
    let hasHomework = false
    for (const works of byStudent.values()) {
      const w = works.get(col.ref)
      if (w) {
        sources.add(w.source)
        if (w.status !== 'Без ДЗ') hasHomework = true
      }
    }
    const displayDate = !col.lesson && col.topic ? col.due ?? col.date : col.date
    return (sources.size || PLATFORM === 'pc') ? [{ col, displayDate, source: sources.size === 1 ? [...sources][0] : null, hasHomework }] : []
  }).sort((a, b) => (a.displayDate ?? '9999').localeCompare(b.displayDate ?? '9999')), [slots, byStudent, withWork])
  const columnPositions = useMemo(() => new Map(columns.map((c, i) => [c.col.ref, i])), [columns])
  const window = useColumnWindow(frame, columns.length, position, dateLayout ? dateLayout.column * 100 + dateLayout.student : 0)
  // Новая ширина колонки — страница снова начинается с целой даты.
  useLayoutEffect(() => {
    const el = frame.current
    if (!el || !dateLayout) return
    el.scrollLeft = Math.round(el.scrollLeft / dateLayout.column) * dateLayout.column
    syncPageEdges(el)
  }, [dateLayout?.column, dateLayout?.student])
  const mountedColumns = useMemo(() => columns.slice(window.start, window.end), [columns, window.start, window.end])
  const before = columnSpacers(window.start), after = columnSpacers(columns.length - window.end)
  const rows = useMemo(() => new Map(entries.map(({ student }) => [student.id,
    matrixRuns(mountedColumns, column => byStudent.get(student.id)?.has(column.col.ref) ?? false)
  ])), [entries, mountedColumns, byStudent])
  useEffect(() => {
    if (!performanceDiagnostics || !withWork) return
    const refs = new Set(columns.map(c => c.col.ref))
    const all = entries.flatMap(e => e.works.filter(w => refs.has(w.slot.ref)))
    const grades = all.flatMap(w => w.score === null || ['На проверке', 'На доработке'].includes(w.status) ? [] : [w.score + '%']).sort()
    console.debug('[journal-matrix] ' + JSON.stringify({ students: entries.length, columns: columns.length, cells: all.length, grades }))
  }, [entries, columns, withWork])
  const todayEdge = PLATFORM === 'pc' ? todayBoundary(columns.map(c => c.displayDate), today) : null
  useLayoutEffect(() => {
    const grid = frame.current?.querySelector<HTMLElement>('.js-grid-content')
    const header = grid?.querySelector('thead')
    if (todayEdge === null || !grid || !header) return
    const measure = () => grid.style.setProperty('--js-today-header-height', `${header.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    return () => observer.disconnect()
  }, [frame, todayEdge, window.start, window.end])
  const columnCount = columns.length
  const trackCount = Math.max(1, columnCount)
  // Reserve the source line across the roster when a work column mixes sources.
  const showSourceLine = withWork && columns.some(({ source }) => source === null)
  const pendingSelection = useRef(false)
  useLayoutEffect(() => {
    pendingSelection.current = !!detail
    if (detail) window.reveal(columns.findIndex(c => c.col.ref === detail))
  }, [detail, selected.student, columns, window.reveal])
  useLayoutEffect(() => {
    if (!pendingSelection.current) return
    const wrap = frame.current
    const el = wrap?.querySelector<HTMLElement>('[data-selected-work="true"]')
    if (!el || !wrap) return
    pendingSelection.current = false
    const box = wrap.getBoundingClientRect(), cell = el.getBoundingClientRect()
    const pin = wrap.querySelector('tbody th')?.getBoundingClientRect().width ?? 0
    const head = wrap.querySelector('thead')?.getBoundingClientRect().height ?? 0
    const pill = viewport.current?.querySelector('.js-float')?.getBoundingClientRect()
    const bottom = pill && cell.left < pill.right && cell.right > pill.left ? pill.top - 8 : box.bottom
    if (cell.right > box.right) wrap.scrollLeft += cell.right - box.right + 10
    else if (cell.left < box.left + pin) wrap.scrollLeft += cell.left - box.left - pin - 10
    if (cell.bottom > bottom) wrap.scrollTop += cell.bottom - bottom + 6
    else if (cell.top < box.top + head) wrap.scrollTop += cell.top - box.top - head - 6
  }, [detail, selected.student, work?.slot.ref, frame, viewport, window.start, window.end])
  // Цель «Отметить всех «Был»»: последний урок не позже сегодня, лучше — ещё без отметок.
  const markAllRef = (() => {
    if (!onMarkAll || withWork || transfer) return null
    let fallback: string | null = null
    for (let i = columns.length - 1; i >= 0; i--) {
      const { col, displayDate } = columns[i]
      if (!displayDate || displayDate > today || !attendanceColumns.has(col.ref)) continue
      if (pendingByColumn.get(col.ref)) return col.ref
      fallback ??= col.ref
    }
    return fallback
  })()
  const runMarkAll = useRef<() => void>(() => {})
  runMarkAll.current = () => { const cells = markAllRef && attendanceColumns.get(markAllRef); if (cells) onOpenAttendance?.(cells, 'present') }
  useEffect(() => {
    if (!onMarkAll) return
    // setState-обёртка: функцию кладём через апдейтер, иначе React её вызовет.
    onMarkAll(markAllRef ? () => () => runMarkAll.current() : null)
    return () => onMarkAll(null)
  }, [onMarkAll, markAllRef])
  const pager = pcNarrow && columnCount > 0 ? <div className="js-period-pager" role="group" aria-label="Период">
    <button type="button" className="cj-icon-button" aria-label="Раньше" title="Раньше" disabled={pageEdges.start} onClick={() => pagePeriod(-1)}><ChevronLeft size={14} /></button>
    <button type="button" className="cj-icon-button" aria-label="Позже" title="Позже" disabled={pageEdges.end} onClick={() => pagePeriod(1)}><ChevronRight size={14} /></button>
  </div> : null
  const jumpToToday = () => {
    if (todayEdge !== null) window.reveal(Math.min(todayEdge, columns.length - 1), 'center')
  }

  function columnTab(event: KeyboardEvent<HTMLTableElement>) {
    if (event.key !== 'Tab' || !(event.target instanceof HTMLElement)) return
    const cell = event.target.closest<HTMLTableCellElement>('td[aria-colindex], th[aria-colindex]')
    const row = cell?.parentElement
    if (!cell || !row) return
    const current = Number(cell.getAttribute('aria-colindex')) - 2
    const id = row.getAttribute('data-student-id')
    const step = event.shiftKey ? -1 : 1
    for (let i = current + step; i >= 0 && i < columns.length; i += step) {
      if (!canFocusColumn(id, columns[i].col.ref)) continue
      if (i >= window.start && i < window.end) return
      event.preventDefault()
      window.reveal(i)
      requestAnimationFrame(() => row.querySelector<HTMLButtonElement>(`[aria-colindex="${i + 2}"] button`)?.focus({ preventScroll: true }))
      return
    }
    if (event.shiftKey && id && current === -1) {
      const previous = row.previousElementSibling ?? row.closest('table')?.querySelector('thead tr')
      const previousId = previous?.getAttribute('data-student-id')
      for (let i = columns.length - 1; previous && i >= 0; i--) {
        if (!canFocusColumn(previousId, columns[i].col.ref)) continue
        if (i >= window.start && i < window.end) return
        event.preventDefault()
        window.reveal(i)
        requestAnimationFrame(() => previous.querySelector<HTMLButtonElement>(`[aria-colindex="${i + 2}"] button`)?.focus({ preventScroll: true }))
        return
      }
    }
  }
  const close = () => {
    const target = frame.current?.querySelector<HTMLElement>('[data-selected-work="true"]') ??
      frame.current?.querySelector<HTMLElement>('.js-name[aria-pressed="true"]')
    target?.focus({ preventScroll: true })
    set({ student: '', workRef: '' })
  }
  return (
    <div className="js-matrix-viewport" ref={viewport} data-pc-dates={dateLayout?.dates} data-pc-names={shortNames ? (tier === 'md' ? 'short' : 'initials') : undefined}
      style={dateLayout ? { '--student-col': dateLayout.student + 'px', '--work-col': dateLayout.column + 'px' } as CSSProperties : undefined}
      onKeyDown={e => { if (e.key === 'Escape' && entry) { e.stopPropagation(); close() } }}>
        <div className="js-matrix-scroll" ref={frame} onScroll={e => {
          position.current = { top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft }
          if (pcNarrow) syncPageEdges(e.currentTarget)
        }}>
          <div className="js-grid-content" data-source-line={showSourceLine || undefined}
            data-pc-matrix={PLATFORM === 'pc' || undefined}
            data-work-grid={withWork || undefined} data-transfer-header={transfer && !withWork || undefined}
            style={{ '--columns': columnCount, '--grid-tracks': trackCount } as CSSProperties}>
          {PLATFORM === 'pc' && columnCount > 0 && <div className="js-center-tail" aria-hidden="true" />}
          {todayEdge !== null && <div className="js-today-line" aria-hidden="true"
            style={{ left: `calc(var(--student-col) + ${todayEdge} * var(--data-col) - ${todayEdge === columns.length ? 2 : 1}px)` }} />}
          <table aria-colcount={columnCount + 1} onKeyDown={columnTab}>
            <colgroup>
              <col className="js-student-col" />
              {columnSpacers(columnCount).map((span, i) => <col key={i} className="js-data-col" span={span} />)}
            </colgroup>
            <thead><tr>
              <th scope="col" aria-colindex={1}>{pager ? <div className="js-head-slots" data-pager="">
                {/* Узкий ПК: в углу «Сегодня» и ‹ › — кнопки не закрывают заголовки дат. */}
                {!withWork && todayEdge !== null
                  ? <button className="js-next-link" type="button" onClick={jumpToToday} title={shortDate(today)}><OpticalText as="iskra-button-label">Сегодня</OpticalText> <ChevronRight size={11}/></button>
                  : <span className="js-col-student">Ученик <small>{visible.length}</small></span>}
                {pager}
              </div> : <div className="js-head-slots"><span className="js-col-student">Ученик <small>{visible.length}</small></span>
                {!withWork && todayEdge !== null && <button className="js-next-link" type="button" onClick={jumpToToday} title={shortDate(today)}><OpticalText as="iskra-button-label">Сегодня</OpticalText> <ChevronRight size={11}/></button>}
              </div>}</th>
              {before.map((span, i) => <th key={"before-" + i} aria-hidden="true" className="js-grid-gutter" colSpan={span} />)}
              {mountedColumns.map(({ col, displayDate, source, hasHomework }, i) => (
                <th scope="col" aria-colindex={window.start + i + 2} key={col.ref} title={[col.title, shortDate(displayDate), withWork && hasHomework ? source || 'Разные источники' : '', withWork && col.due ? 'Срок: ' + shortDate(col.due) : ''].filter(Boolean).join(' · ')} data-today-edge={todayEdge === window.start + i ? 'before' : todayEdge === columns.length && window.start + i === columns.length - 1 ? 'after' : undefined}>
                  <div className="js-head-slots">
                  {withWork ? (onOpenAssignment
                    ? <button type="button" className="js-col-title jh-header-link" title={'Все работы · ' + col.title} aria-label={'Все работы · ' + col.title} onClick={() => onOpenAssignment(col.ref)}><span className="js-work-title-text" data-text-fade={2} data-text-fade-mode="last-line"><OpticalText as="iskra-button-label">{col.title}</OpticalText></span></button>
                    : <span className="js-col-title js-work-title-text" data-text-fade={2} data-text-fade-mode="last-line" title={col.title}>{col.title}</span>)
                    : !withWork && onOpenAttendance && attendanceColumns.has(col.ref) ? <button type="button" className="js-col-title jh-header-link" title={col.title} aria-label={'Оценки за урок · ' + col.title} onClick={() => onOpenAttendance(attendanceColumns.get(col.ref)!)}><span className="js-work-title-text" data-text-fade={2} data-text-fade-mode="last-line"><OpticalText as="iskra-button-label">{col.title}</OpticalText></span></button> : <span className="js-col-title" data-text-fade={2} data-text-fade-mode="last-line" title={col.title}>{col.title}</span>}
                  <div className="js-col-meta">
                    <time dateTime={displayDate ?? undefined}>{shortDate(displayDate).replace(/\s\d{4}$/, '')}</time>
                    {!!pendingByColumn.get(col.ref) && <span className="js-col-count" aria-label={`${withWork ? 'На проверке' : 'Без отметок'} · ${pendingByColumn.get(col.ref)}`}>
                      {pendingByColumn.get(col.ref)} {withWork ? 'к пров.' : 'без отм.'}
                    </span>}
                  </div>
                  {transfer && !withWork && (attendanceColumns.has(col.ref) || missingDate.has(col.ref)) && <div className="jt-head-actions">
                    {missingDate.has(col.ref) && onSetDate && <button type="button" className="jt-date-chip" data-hover="layer"
                      onClick={() => onSetDate(col.lesson!, missingDate.get(col.ref)!)}><CalendarCheck size={13} /><OpticalText as="iskra-button-label">Указать дату</OpticalText></button>}
                    {attendanceColumns.has(col.ref) && onOpenAttendance && <TransferMenu label={'Столбец · ' + col.title}
                      caption={[col.title, shortDate(displayDate)].join(' · ')} items={[
                        { label: 'Все были на уроке', onSelect: () => onOpenAttendance(attendanceColumns.get(col.ref)!, 'present') },
                        { label: 'Все сдали ДЗ', onSelect: () => onOpenAttendance(attendanceColumns.get(col.ref)!, 'homework') },
                        { label: 'Открыть отметки столбца', onSelect: () => onOpenAttendance(attendanceColumns.get(col.ref)!) },
                        { label: 'Очистить столбец', onSelect: () => onOpenAttendance(attendanceColumns.get(col.ref)!, 'clear') },
                      ]} />}
                  </div>}
                  </div>
                </th>
              ))}
              {after.map((span, i) => <th key={"after-" + i} aria-hidden="true" className="js-grid-gutter" colSpan={span} />)}
            </tr></thead>
            <tbody>{visible.map(({ student }) => (
              <tr key={student.id} data-student-id={student.id}>
                <th scope="row" aria-colindex={1}>
                  <div className="js-name-row">
                  {personByRow?.get(student.id) ? <StudentPersonHint person={personByRow.get(student.id)!} enabled={!!allSubjects && personByRow.get(student.id)!.directions.length > 0}>
                  <button type="button" className="js-name" title={student.name} aria-label={student.name}
                    aria-pressed={entry?.student.id === student.id} onClick={() => set({ student: student.id, workRef: '' })}>
                    <span className="cj-avatar" aria-hidden>{monogram(student.name)}</span><span><OpticalText as="iskra-button-label">{displayName(student.name)}</OpticalText></span>
                  </button>
                  </StudentPersonHint> : <>
                  <button type="button" className="js-name" title={student.name} aria-label={student.name}
                    aria-pressed={entry?.student.id === student.id} onClick={() => set({ student: student.id, workRef: '' })}>
                    <span className="cj-avatar" aria-hidden>{monogram(student.name)}</span><span><OpticalText as="iskra-button-label">{displayName(student.name)}</OpticalText></span>
                  </button>
                  </>}
                  {transfer && !withWork && onOpenAttendance && rowCells(student.id).length > 0 && <TransferMenu label={'Строка · ' + student.name}
                    caption={student.name} items={[
                      { label: 'Был на всех уроках', onSelect: () => onOpenAttendance(rowCells(student.id), 'present') },
                      { label: 'ДЗ сдано на всех', onSelect: () => onOpenAttendance(rowCells(student.id), 'homework') },
                      { label: 'Открыть отметки строки', onSelect: () => onOpenAttendance(rowCells(student.id)) },
                      { label: 'Очистить строку', onSelect: () => onOpenAttendance(rowCells(student.id), 'clear') },
                    ]} />}
                  </div>
                </th>
                {before.map((span, i) => <td key={"before-" + i} aria-hidden="true" className="js-grid-gutter" colSpan={span} />)}
                {rows.get(student.id)?.map(({ item: { col, source }, span }) => {
                  const w = byStudent.get(student.id)?.get(col.ref)
                  const unavailable = !withWork && !!onOpenAttendance && !w?.attendanceCell
                  const active = selected.student === student.id && detail === col.ref
                  const label = !w ? '' : [student.name, col.title,
                    ...(withWork ? [w.source, w.status === 'На проверке' && onOpenWork ? 'Проверить' : w.score === null ? w.status : w.score + '% · ' + w.status] : []),
                    ...(selected.tab !== 'Работы' ? attendanceWords(w) : []),
                    ...(unavailable && w.attendanceReason && w.attendanceReason !== 'Запись урока' ? [w.attendanceReason] : []),
                  ].join(' · ')
                  return <td key={col.ref} aria-colindex={(columnPositions.get(col.ref) ?? 0) + 2} colSpan={span} className={!w ? 'js-unassigned-run' : undefined}>{w ? (
                    <button type="button" disabled={unavailable} data-selected-work={active || undefined} aria-pressed={active}
                      className="js-cell" aria-label={label} title={contextEnabled ? [
                        ...(!withWork ? [t(w.present === true ? 'Был' : w.present === false ? 'Пропуск' : 'Нет отметки')] : []),
                        t(w.status),
                      ].join(' · ') : label}
                      aria-haspopup={contextEnabled && !unavailable ? 'dialog' : undefined}
                      aria-expanded={contextEnabled && !unavailable ? cellMenu?.studentId === student.id && cellMenu.ref === col.ref : undefined}
                      onContextMenu={contextEnabled && !unavailable ? event => {
                        event.preventDefault()
                        setCellMenu({ studentId: student.id, ref: col.ref, anchor: event.currentTarget })
                      } : undefined}
                      onKeyDown={contextEnabled && !unavailable ? event => {
                        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
                        event.preventDefault()
                        setCellMenu({ studentId: student.id, ref: col.ref, anchor: event.currentTarget })
                      } : undefined}
                      onClick={() => {
                        setCellMenu(null)
                        set({ student: student.id, workRef: col.ref })
                        if (withWork) onOpenWork?.(student.id, col.ref)
                        else if (w.attendanceCell) onOpenAttendance?.([w.attendanceCell])
                      }}>
                      {withWork && (w.status === 'На проверке' && onOpenWork ? <span className="jh-pending-action"><OpticalText as="iskra-button-label">Проверить</OpticalText></span> : <Badge work={w} />)}
                      {selected.tab !== 'Работы' && <Attendance work={w} unavailable={unavailable} />}
                      {transfer && !withWork && w.attendanceCell && <TransferHomework work={w} />}
                      {withWork && !source && <Source value={w.source}/>}
                    </button>
                  ) : <span className="js-stat-value" title="Не назначено">—</span>}</td>
                })}
                {after.map((span, i) => <td key={"after-" + i} aria-hidden="true" className="js-grid-gutter" colSpan={span} />)}
              </tr>
            ))}</tbody>
          </table>
          {!visible.length && <p className="js-empty">{selected.search ? 'Никого не найдено' : attention ? (withWork ? 'Нет работ на проверке.' : 'Нет пропущенных отметок.') : 'В выбранном составе пока нет учеников.'}</p>}
          {entry && <div aria-hidden className="js-pill-space"/>}
          </div>
        </div>
        {/* Left fade lives on the sticky column (th:first-child::before), so it never detaches. */}
        {(['right', 'bottom'] as const).map(side =>
          <i aria-hidden key={side} className={'js-scroll-fade js-fade-' + side} />)}
        {entry && <StudentPill entry={entry} work={work} open={() => set({tab: 'Обзор', workRef:''})} close={close} />}
        {contextEnabled && cellMenu && menuStudent && menuWork && <LessonStatusCard
          key={cellMenu.studentId + ':' + cellMenu.ref}
          anchor={cellMenu.anchor} name={menuStudent.name} work={menuWork}
          payment={lessonPayment?.(menuStudent, menuWork.slot.course) ?? null}
          testPayment={testLessonPayment?.(menuStudent)} canOpenFinances={canOpenFinances}
          renderInlineMarks={!transfer ? renderInlineMarks : undefined}
          onClose={restore => { setCellMenu(null); if (restore) cellMenu.anchor.focus({ preventScroll: true }) }}
          onAttendance={onOpenAttendance && menuWork.attendanceCell ? () => {
            setCellMenu(null)
            onOpenAttendance([menuWork.attendanceCell!])
          } : undefined}
          onHomework={onOpenWork ? () => {
            setCellMenu(null)
            onOpenWork(menuStudent.id, menuWork.slot.ref)
          } : undefined}/>}
    </div>
  )
}
const pageGuides: Partial<Record<ReturnType<typeof useTeacher.getState>['activePage'], GuideId>> = {
  groups:'roster', constructor:'course', 'course-editor':'course', student:'learner', finances:'finance',
  homework:'work', 'homework-review':'work', 'homework-create':'work', 'hard-review':'work',
  'lesson-editor':'schedule'
}

export default function JournalStand({ owner, user, production = false }: { owner: string; user?: User; production?: boolean }) {
  const page = useTeacher((s) => s.activePage),
    studentId = useTeacher((s) => s.selectedStudentId)
  const isDesktop = useIsDesktop()
  const pendingAttendance = useJournalPending(null)
  const allowed = useTeacherAccess(s => s.loaded && s.canPage(page))
  const canOpenFinances = useTeacherAccess(s => s.loaded && s.canPage('finances'))
  const journalActive = ['groups', 'gradebook', 'student'].includes(page)
  const [attendanceCells, setAttendanceCellsState] = useState<{ cells: JournalCell[]; preset?: AttendancePreset } | null>(null)
  const setAttendanceCells = (cells: JournalCell[] | null, preset?: AttendancePreset) => setAttendanceCellsState(cells ? { cells, preset } : null)
  const [transfer, setTransfer] = useState(false)
  const [lessonDate, setLessonDate] = useState<{ column: JournalColumn; students: Student[] } | null>(null)
  const [importScope, setImportScope] = useState<{ students: Student[]; columns: JournalColumn[] } | null>(null)
  const storageKey = 'iskra:journal-stand:' + owner
  const [selected, setSelected] = useState<StandSelection>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{}')
      return { ...initial, ...saved, tab: views.some(([v]) => v === saved.tab) ? saved.tab : initial.tab }
    } catch {
      return initial
    }
  })
  const { data, loading, error, stale, reload, setData, commitAttendance } = useCourseJournal(selected.tab === 'Работы', journalActive)
  const position = useRef({ top: 0, left: 0 })
  const set = (v: Partial<StandSelection>) => setSelected((prev) => ({ ...prev, ...v }))
  useEffect(() => {
    performanceStage('journal-component-mounted')
    const prior = document.title
    document.title = production ? 'Искра · Журнал учителя' : 'Искра · локальный стенд журнала'
    return () => {
      document.title = prior
    }
  }, [production])
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(selected))
    } catch {
      /* optional */
    }
  }, [storageKey, selected])
  const separateAttendance = selected.tab === 'Посещаемость'
  const index = useMemo(() => (journalActive && data ? buildStandIndex(data, separateAttendance) : null), [data, journalActive, separateAttendance])
  const course =
    data?.courses.some((c) => c.id === selected.course) || [ALL_COURSES, OUTSIDE_COURSES].includes(selected.course)
      ? selected.course
      : data?.courses.find((c) => index?.roster.get(c.id)?.size)?.id ?? ALL_COURSES
  const module = data?.modules.some((m) => m.id === selected.module && m.course_id === course) ? selected.module : ''
  const scope = { course, module }
  // Ученики курсов в записи (по ссылке / из Витрины): в ростер журнала не
  // входят, у них свой блок под матрицей — колонки по модулям, без дат.
  const [selfPaced, setSelfPaced] = useState<SelfPacedData | null>(null)
  useEffect(() => {
    if (page !== 'gradebook') return
    let alive = true
    loadSelfPaced().then(d => { if (alive) setSelfPaced(d) }, () => { if (alive) setSelfPaced(null) })
    return () => { alive = false }
  }, [page])
  const selfPacedCourses = selfPaced?.courses.filter(c => course === ALL_COURSES || c.id === course) ?? []
  const slots = useMemo(() => (index ? scopeSlots(index, { course, module }) : []), [index, course, module])
  const today = wallDateTimeInTz(useNow(60_000).toISOString(), 'Europe/Moscow').day
  // Уведомление «Журнал не заполнен» ведёт прямо к отметкам своего занятия.
  const [openSchedule, setOpenSchedule] = useState<string | null>(() => {
    try { return sessionStorage.getItem(JOURNAL_SCHEDULE_KEY) } catch { return null }
  })
  useEffect(() => {
    const onOpen = (e: Event) => setOpenSchedule((e as CustomEvent<string>).detail)
    window.addEventListener(JOURNAL_SCHEDULE_EVENT, onOpen)
    return () => window.removeEventListener(JOURNAL_SCHEDULE_EVENT, onOpen)
  }, [])
  useEffect(() => {
    if (!openSchedule || !journalActive || loading || !data) return
    try { sessionStorage.removeItem(JOURNAL_SCHEDULE_KEY) } catch { /* optional */ }
    setOpenSchedule(null)
    set({ tab: 'Посещаемость' })
    const cells = scheduleAttendanceCells(data, openSchedule, today)
    if (cells.length) setAttendanceCells(cells)
  }, [openSchedule, journalActive, loading, data, today])
  async function saveReview(entry: HomeworkEntry, decision: ReviewDecision) {
    if (!data || data.demo || !entry.work.submission) throw new Error('Откройте актуальную сдачу в журнале.')
    applyStandReview(data, entry, decision)
    const payload = parseBasicAnswers(entry.work.submission.attachments)
    if (!await reviewHomework(entry.work.submission.id, decision.verdict, decision.score, decision.comment, undefined, payload?.attemptId))
      throw new Error('Не удалось сохранить проверку. Работа могла измениться; обновите журнал и повторите.')
    setData(current => current?.work.includes(entry.work.submission!) ? applyStandReview(current, entry, decision) : current)
    reload()
  }
  const homework = useHomeworkHub(journalActive ? data : null, today, saveReview, entry => {
    set({course:entry.work.slot.course,module:'',strip:entry.student.groupId ? 'groups' : 'students',student:entry.student.id,workRef:entry.work.slot.ref,tab:'Работы',search:''})
    useTeacher.getState().setSelectedGroupId(entry.student.groupId || null)
    useTeacher.getState().setActivePage('gradebook')
  }, (entry, draft) => {
    if (!isDesktop || !data || data.demo || !entry.work.submission) return false
    const id = nativeHomeworkReviewId(data, entry)
    if (!id) return false
    handoffHomeworkReview(id, entry.student.id, draft)
    useTeacher.getState().openHomeworkReview(id,entry.student.id,page)
    return true
  }, index, entry => !!(isDesktop && data && !data.demo && entry.work.submission && nativeHomeworkReviewId(data, entry)))
  const entries = useMemo(
    () =>
      !index || !data
        ? []
        : data.students.map((student) => {
            const works = studentWorks(data, index, student, slots, today)
            return { student, works, stats: workStats(works, today) }
          }),
    [data, index, slots, today]
  )
  const paymentCards = useMemo(() => new Map(data && index
    ? data.students.map(student => [student.id, coursePaymentStudent(data, index, course, student)] as const)
    : []), [data, index, course])
  const roster = useMemo(
    () =>
      entries.filter(
        (e) =>
          course === ALL_COURSES ||
          index?.roster.get(course)?.has(e.student.id) ||
          slots.some(
            (slot) =>
              (!!slot.group && slot.group === e.student.groupId) ||
              (course === OUTSIDE_COURSES && index?.journal.work.has(e.student.id + ':' + slot.ref))
          )
      ),
    [entries, index, course, slots]
  )
  const groupIds = useMemo(() => new Set(roster.map((e) => e.student.groupId)), [roster])
  // Both entry points read the trainer and diagnostics from the same enrollment.
  const canonicalProfile = (student: Student) => data?.students
        .filter((s) => sameLearner(s, student))
        .sort((a, b) => Number(!!b.authUserId) - Number(!!a.authUserId) || a.id.localeCompare(b.id))[0] ?? student
  const open = (student: Student) => {
    set({ student: student.id, origin: page === 'groups' ? 'groups' : 'gradebook' })
    const profile = canonicalProfile(student)
    useTeacher.getState().openStudentDashboard(profile.id, profile.groupId)
  }
  const changeScope = (v: Scope) => {
    position.current = { top: 0, left: 0 }
    set({ ...v, search: '', workRef: '' })
  }
  const scopeLabel = [data?.courses.find(c=>c.id===course)?.title ?? (course===ALL_COURSES?'Все курсы и работы':'Вне курсов'), data?.modules.find(m=>m.id===module)?.label].filter(Boolean).join(' · ')
  const picker = data && <ScopePicker data={data} value={scope} onChange={changeScope} />
  let content: React.ReactNode
  if (page === 'home') {
    content = data && !data.demo
      ? <HomeworkTasks queue={homework.queue} groups={data.groups} onQueue={group => {
          useTeacher.getState().setSelectedGroupId(group || null)
          useTeacher.getState().setActivePage('gradebook')
        }}/>
      : <div className="cj-empty" role={error ? 'alert' : 'status'}>
          {error ?? (loading ? 'Загрузка…' : 'Войдите в аккаунт преподавателя')}
          {error && <button type="button" className="cj-button" onClick={reload}><OpticalText as="iskra-button-label">Повторить загрузку</OpticalText></button>}
        </div>
  }
  // Roster forms use their own group/student queries. A slow or failed journal
  // must not prevent opening them or consume their pending navigation intent.
  if (page === 'groups') {
    content = <TeacherGroupsPage
      key={page}
      initialStripTab={selected.strip}
      onStripChange={(strip) => set({ strip, search: '', student: '', workRef: '' })}
      onOpenStudent={open}
      rosterTools={picker}
      rosterPaymentInfo={student => error ? null : paymentCards.get(student.id) ?? null}
      rosterHasAttendance={student => !error && entries.some(e => sameLearner(e.student, student) && hasCourseAttendance(e.works))}
      rosterHasHomework={student => !error && entries.some(e => sameLearner(e.student, student) && hasCourseHomework(e.works))}
      rosterHasTrials={student => !error && entries.some(e => sameLearner(e.student, student) && hasCourseTrials(e.works))}
      rosterHasTests={student => !error && entries.some(e => sameLearner(e.student, student) && hasCourseTests(e.works))}
      hasUnsubmittedWork={data && !error ? student => !!entries.find(e => e.student.id === student.id)
        ?.works.some(w => !w.submitted && ['Не сдано', 'В процессе', 'Просрочено'].includes(w.status)) : undefined}
      rosterHomeworkScore={data && !error ? student => entries.find(e => e.student.id === student.id)?.stats.average ?? null : undefined}
    />
  }
  if (['gradebook', 'student'].includes(page)) {
    if (loading && !error && (!data || data.demo))
      content = <JournalSkeleton table={selected.tab !== 'Обзор'} />
    else if (error || !data || data.demo)
      content = (
        <div className="cj-empty" role="status">
          {error ?? 'Войдите в аккаунт преподавателя'}{' '}
          <button className="cj-button" onClick={reload}>
            <OpticalText as="iskra-button-label">Обновить</OpticalText>
          </button>
        </div>
      )
    else if (page === 'student') {
      const entry = entries.find((e) => e.student.id === studentId)
      const back = () => {
        const navigation = useTeacher.getState()
        const previous = data.students.find((s) => s.id === selected.student)
        if (selected.strip === 'groups' && previous) navigation.setSelectedGroupId(previous.groupId || null)
        navigation.setActivePage(selected.origin)
      }
      content = entry ? (
        <StudentDashboardReport
          student={entry.student}
          group={data.groups.find(g => g.id === entry.student.groupId)}
          key={studentId}
          onBack={back}
          backLabel={selected.origin === 'groups' ? 'Назад к группам' : 'Назад в журнал'}
          workPanel={
            <><div className="jo-group-report"><StudentOverviewCard embedded student={entry.student} report={studentOverview(entry.works,today)}
              today={today} scopeLabel={scopeLabel} groupLabel={data.groups.find(g=>g.id===entry.student.groupId)?.name}/></div>
            <ProfileWorks
              collapsibleHistory
              list={entry.works}
              today={today}
              scope={picker}
              onReload={reload}
              refreshing={loading}
              onWork={(work) => {
                const membership = data.students.find(
                  (s) =>
                    sameLearner(s, entry.student) &&
                    (index?.roster.get(work.slot.course)?.has(s.id) ||
                      (!!work.slot.group && s.groupId === work.slot.group))
                )
                set({
                  student: membership?.id ?? entry.student.id,
                  workRef: work.slot.ref,
                  course: membership ? work.slot.course : ALL_COURSES,
                  module: '',
                  strip: 'students',
                  search: '',
                  tab: 'Работы',
                })
                useTeacher.getState().setActivePage('gradebook')
              }}
            /></>
          }
        />
      ) : (
        <div className="cj-empty">
          {loading ? 'Загрузка…' : 'Ученик не найден'}{' '}
          <button className="cj-button" onClick={back}>
            <ArrowLeft size={14} />
            <OpticalText as="iskra-button-label">Назад</OpticalText>
          </button>
        </div>
      )
    } else
      content = (
        <TeacherGroupsPage
          key={page}
          initialStripTab={selected.strip}
          onStripChange={(strip) => set({ strip, search: '', student: '', workRef: '' })}
          onOpenStudent={open}
          hasUnsubmittedWork={(student) =>
            !!entries
              .find((e) => e.student.id === student.id)
              ?.works.some((w) => !w.submitted && ['Не сдано', 'В процессе', 'Просрочено'].includes(w.status))
          }
          rosterHomeworkScore={(student) => entries.find((e) => e.student.id === student.id)?.stats.average ?? null}
          availableGroupIds={page === 'gradebook' ? groupIds : undefined}
          renderRoster={
            page === 'gradebook'
              ? (groupId, subject, subjectPicker) => {
                  const subjectSlots = journalSubjectSlots(data, slots, subject)
                  const { entries: visible, personByRow } = journalPersonRows(roster, data.groups, groupId, subject)
                  const unique = visible.filter(
                    (entry, i) => visible.findIndex((e) => sameLearner(entry.student, e.student)) === i
                  ).map(entry => {
                    const works = subject ? studentWorks(data, index!, entry.student, subjectSlots, today) : entry.works
                    return { ...entry, works, stats: workStats(works, today) }
                  })
                  return (<>
                    <Matrix
                      personByRow={personByRow}
                      allSubjects={!subject}
                      profileId={student => canonicalProfile(student).id}
                      pendingAttendance={pendingAttendance}
                      onOpenAttendance={setAttendanceCells}
                      transfer={transfer}
                      onTransfer={setTransfer}
                      onImport={(students, columns) => setImportScope({ students, columns })}
                      onSetDate={(column, students) => setLessonDate({ column, students })}
                      onOpenWork={homework.openStudent}
                      lessonPayment={(student, courseId) => canOpenFinances && !error && index ? coursePaymentStudent(data, index, courseId, student) : null}
                      canOpenFinances={canOpenFinances}
                      testLessonPayment={student => {
                        if (!student.testDataSetId) return undefined
                        const cohort = data.students.filter(s => s.testDataSetId === student.testDataSetId && s.groupId === student.groupId)
                        const position = cohort.map(s => s.id).sort().indexOf(student.id)
                        return position < 0 ? undefined : (['paid', 'due', 'debt'] as const)[position % 3]
                      }}
                      renderInlineMarks={cell => cell.event && !cell.cancelled && !data.demo && !stale && !error
                        ? <AttendanceEditor key={cell.event.id + ':' + cell.student.id} cells={[cell]} inline
                            onCommitted={commitAttendance} onSaved={reload} onClose={() => {}} />
                        : null}
                      onOpenAssignment={ref => homework.openAssignment(ref, unique.map(e => e.student.id))}
                      groups={data.groups}
                      scopeLabel={scopeLabel}
                      entries={unique}
                      slots={subjectSlots}
                      picker={<div className="js-scope student-scope-tools">{subjectPicker}{picker}</div>}
                      selected={selected}
                      set={set}
                      today={today}
                      onReload={reload}
                      refreshing={loading}
                      renderReport={(student, workPanel) => {
                        const profile = canonicalProfile(student)
                        return <StudentDashboardReport key={profile.id} student={profile}
                          group={data.groups.find(g => g.id === profile.groupId)} inDrawer workPanel={workPanel} />
                      }}
                      position={position}
                      groupLabel={
                        groupId === null ? 'Все ученики' : data.groups.find((g) => g.id === groupId)?.name ?? 'Группы'
                      }
                    />
                    {groupId === null && selfPacedCourses.map(c => (
                      <SelfPacedJournalSection key={c.id} course={c} query={selected.search}
                        learners={selfPaced!.learners.filter(l => l.courseId === c.id)} />
                    ))}
                  </>)
                }
              : undefined
          }
        />
      )
  }
  return (
    <TeacherGuides user={user} enabled={production && isDesktop && allowed && !getViewAs()}
      section={page === 'gradebook' ? (selected.tab === 'Работы' ? 'work' : 'journal') : pageGuides[page]}>
    <TeacherDashboardPage
      pendingCountOwnerId={owner}
      standContent={
        content && (
          <>
            {stale && data && !data.demo && (
              <p role="alert" className="cj-note">
                {stale}{' '}
                <button type="button" className="cj-button" disabled={loading} onClick={reload}>
                  <OpticalText as="iskra-button-label">Обновить</OpticalText>
                </button>
              </p>
            )}
            {data?.warnings.map((w) => (
              <p key={w} role="status" className="cj-note">
                {w}
              </p>
            ))}
            {content}
          </>
        )
      }
    />{homework.dialog}
    {attendanceCells && <AttendanceEditor key={transfer ? 'transfer' : 'marks'} cells={attendanceCells.cells} preset={attendanceCells.preset}
      transfer={transfer} data={data ?? undefined} onCommitted={commitAttendance} onSaved={reload} onClose={() => setAttendanceCells(null)} />}
    {lessonDate && data && <LessonDateDialog data={data} column={lessonDate.column} students={lessonDate.students} today={today}
      onSaved={reload} onClose={() => setLessonDate(null)} />}
    {importScope && data && index && <JournalImport data={data} columns={importScope.columns} students={importScope.students}
      cellOf={(student, column) => journalCell(data, index.journal, student, column, today)}
      onSaved={reload} onClose={() => setImportScope(null)} />}
    </TeacherGuides>
  )
}
