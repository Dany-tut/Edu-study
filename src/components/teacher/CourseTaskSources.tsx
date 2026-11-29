import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import Modal from '../Modal'
import { PLATFORM } from '../../lib/platform'
import { useScrollFades } from '../../lib/useScrollFades'
import ScrollFade from '../ScrollFade'
import FloatField from '../FloatField'
import FadeText from '../FadeText'
import { BookOpen, GraduationCap, Loader2, Plus, X } from '../icons/appIcons'
import { TestlyTile } from '../TestlyMark'
import { useT } from '../../lib/i18n'
import { getSubject } from '../../lib/subjects'
import { useTaskBank } from '../../store/taskBankStore'
import { useTestlyModule, type TestlyTest } from '../../lib/testlyModule'
import type { Task } from '../../data/taskBankData'
import type { ExamCatalog, ExamLine, ExamSubtype } from '../../data/examPresets'
import TestlyPicker from './TestlyPicker'
import TestlyLockedButton from './TestlyLockedButton'
import FipiPicker from './FipiPicker'

type Source = 'trainer' | 'testly' | 'fipi'
const NO_LESSONS: string[] = []

/** Independent sources; PC search expands inside the selected source control. */
export default function CourseTaskSources({ courseSubject, courseLessonIds = NO_LESSONS, addedTestlyIds,
  onPickTask, onPickTestly, onPickExam, expandToRail = false, onInlineOpenChange,
}: {
  courseSubject?: string
  expandToRail?: boolean
  onInlineOpenChange?: (open: boolean) => void
  courseLessonIds?: string[]
  addedTestlyIds: Set<string>
  onPickTask: (task: Task) => void
  onPickTestly: (test: TestlyTest) => void
  onPickExam: (subtype: ExamSubtype, line: ExamLine, catalog: ExamCatalog) => void
}) {
  const t = useT()
  const [source, setSource] = useState<Source | null>(null)
  const [queries, setQueries] = useState({ trainer: '', testly: '' })
  const host = useRef<HTMLDivElement>(null)
  const focusAfterClose = useRef<Source | null>(null)
  useLayoutEffect(() => {
    if (source || !focusAfterClose.current) return
    host.current?.querySelector<HTMLButtonElement>(`[data-source="${focusAfterClose.current}"]`)?.focus()
    focusAfterClose.current = null
  }, [source])
  const inline = PLATFORM === 'pc'
  useScrollFades(host, inline)
  const connected = useTestlyModule(s => s.connected)
  const moduleLoaded = useTestlyModule(s => s.loaded)
  const loadModule = useTestlyModule(s => s.load)
  useEffect(() => { void loadModule() }, [loadModule])
  const close = () => {
    focusAfterClose.current = source
    setSource(null)
  }
  const entries = [
    { key: 'trainer' as const, label: t('Тренажёр'), icon: <BookOpen size={16} /> },
    { key: 'testly' as const, label: t('Тестли'), icon: <TestlyTile size={16} tone="brand" /> },
    { key: 'fipi' as const, label: t('ЕГЭ / ОГЭ · ФИПИ'), icon: <GraduationCap size={16} /> },
  ]
  const active = entries.find(entry => entry.key === source)
  const sourceButton = (entry: typeof entries[number], collapsed = false) => <button key={entry.key} type="button" data-hover="layer"
    data-source={entry.key} aria-label={entry.label} title={collapsed ? entry.label : undefined}
    aria-expanded={source === entry.key} aria-haspopup={inline && entry.key !== 'fipi' ? undefined : 'dialog'}
    onClick={() => setSource(entry.key)} style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 0,
      flex: entry.key === 'fipi' ? '0 0 auto' : collapsed ? '0 0 44px' : '1 1 0', width: collapsed ? 44 : '100%',
      minHeight: 44, padding: collapsed ? 0 : '10px 8px', borderRadius: 13,
      border: '1.5px solid transparent', background: 'var(--color-bg-3)',
      color: 'var(--color-text-2)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700,
    }}><span style={{ display: 'flex', flexShrink: 0 }}>{entry.icon}</span>{!collapsed && <FadeText>{entry.label}</FadeText>}</button>
  const inlineSource = inline && (source === 'trainer' || source === 'testly') ? source : null
  const expanded = expandToRail && !!inlineSource
  useLayoutEffect(() => {
    onInlineOpenChange?.(expanded)
    return () => onInlineOpenChange?.(false)
  }, [expanded, onInlineOpenChange])
  return <div ref={host} data-inline-source-expanded={expanded || undefined} onKeyDown={event => {
    if (inlineSource && event.key === 'Escape') { event.stopPropagation(); close() }
  }} style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0,
    ...(expanded ? { position: 'absolute', inset: 0, zIndex: 2, padding: 12, minHeight: 0 } : {}),
  }}>
    {inline ? <>
      <div aria-label={t('Источник задания')} style={{ display: 'flex', gap: 8, minWidth: 0, flexShrink: 0 }}>
        {entries.slice(0, 2).map(entry => inlineSource === entry.key ? <div key={entry.key}
          style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 0', minWidth: 0, minHeight: 44,
            padding: '0 8px', borderRadius: 13, border: '1.5px solid var(--color-accent)', background: 'var(--color-bg-input)', color: 'var(--color-text-2)' }}>
          <span style={{ display: 'flex', flexShrink: 0 }}>{entry.icon}</span>
          <input autoFocus aria-label={entry.key === 'trainer' ? t('Поиск задания…') : t('Найти тест в Тестли')}
            placeholder={t('Поиск…')} value={queries[inlineSource]}
            onChange={event => setQueries(current => ({ ...current, [inlineSource]: event.target.value }))}
            style={{ width: '100%', minWidth: 0, padding: 0, border: 0, outline: 0, background: 'transparent', color: 'var(--color-text)', font: 'inherit', fontSize: 12 }} />
          <button type="button" data-hover="layer" aria-label={t('Закрыть поиск')} onClick={close}
            style={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 24, height: 32, padding: 0, border: 0, borderRadius: 8,
              background: 'transparent', color: 'var(--color-text-3)', cursor: 'pointer' }}><X size={14} /></button>
        </div> : sourceButton(entry, !!inlineSource))}
      </div>
      {inlineSource === 'trainer' && <ScrollFade maxHeight={expanded ? '100%' : 300} style={expanded ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined} scrollStyle={expanded ? { flex: 1, minHeight: 0 } : undefined}><TrainerTasks courseSubject={courseSubject} lessonIds={courseLessonIds}
        query={queries.trainer} onPick={task => onPickTask(task)} /></ScrollFade>}
      {inlineSource === 'testly' && (connected
        ? <ScrollFade maxHeight={expanded ? '100%' : 260} style={expanded ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined} scrollStyle={expanded ? { flex: 1, minHeight: 0 } : undefined}><TestlyPicker compact scrollWithin={false} query={queries.testly} addedIds={addedTestlyIds} onPick={test => onPickTestly(test)} /></ScrollFade>
        : moduleLoaded ? <TestlyLockedButton /> : <Loader2 aria-label={t('Загрузка…')} size={20} />)}
      {sourceButton(entries[2])}
    </> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
      {entries.map(entry => <div key={entry.key} style={{ display: 'flex', gridColumn: entry.key === 'fipi' ? '1 / -1' : undefined }}>{sourceButton(entry)}</div>)}
    </div>}
    <AnimatePresence>
      {source && (!inline || source === 'fipi') && <Modal key={source} title={active?.label} icon={active?.icon} onClose={close} width={680}
        cardStyle={source === 'fipi' ? { height: 'min(720px, 85dvh)' } : undefined}
        bodyStyle={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {source === 'trainer' && <TrainerTasks courseSubject={courseSubject} lessonIds={courseLessonIds}
          onPick={task => { onPickTask(task); close() }} />}
        {source === 'testly' && (connected
          ? <TestlyPicker addedIds={addedTestlyIds} onPick={test => { onPickTestly(test); close() }} />
          : moduleLoaded ? <TestlyLockedButton /> : <Loader2 aria-label={t('Загрузка…')} size={20} />)}
        {source === 'fipi' && <FipiPicker open courseSubject={courseSubject}
          onAdd={(subtype, line, catalog) => { onPickExam(subtype, line, catalog); close() }} />}
      </Modal>}
    </AnimatePresence>
  </div>
}

/** Same task bank and course sets as the student's BankTrainer; Testly is never read here. */
function TrainerTasks({ courseSubject, lessonIds, onPick, query: externalQuery }: {
  query?: string
  courseSubject?: string
  lessonIds: string[]
  onPick: (task: Task) => void
}) {
  const t = useT()
  const tasks = useTaskBank(s => s.tasks)
  const load = useTaskBank(s => s.load)
  const loadCourseSet = useTaskBank(s => s.loadCourseSet)
  const [localQuery, setQuery] = useState('')
  const query = externalQuery ?? localQuery
  const [visible, setVisible] = useState(40)
  useEffect(() => setVisible(40), [query])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const subject = getSubject(courseSubject)?.id
  // Stable scope: editing a task may recreate the containing course/lesson array.
  const scope = JSON.stringify(lessonIds)
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(false)
    void (async () => {
      try {
        // The general loader replaces its own rows, so course sets must load after it.
        await load()
        if (subject && scope !== '[]') await loadCourseSet(subject, JSON.parse(scope) as string[])
      } catch { if (alive) setError(true) }
      finally { if (alive) setLoading(false) }
    })()
    return () => { alive = false }
  }, [load, loadCourseSet, subject, scope])
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    const allowedLessons = new Set(lessonIds)
    return tasks.filter(task => !task.fipiId && (!subject || task.subject === subject)
      && (!task.lessonId || allowedLessons.has(task.lessonId))
      && (!q || `${task.question} ${task.section} ${task.topic}`.toLocaleLowerCase().includes(q)))
  }, [tasks, subject, lessonIds, query])
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    {externalQuery === undefined && <FloatField label={t('Поиск задания…')} value={query} onChange={value => { setQuery(value); setVisible(40) }} />}
    {loading ? <div role="status"><Loader2 size={18} /> {t('Загрузка…')}</div>
      : error ? <div role="alert">{t('Не удалось загрузить задания')}</div>
      : shown.length === 0 ? <div style={{ padding: 16, color: 'var(--color-text-3)' }}>{t('Ничего не найдено')}</div>
      : shown.slice(0, visible).map(task => <button key={task.id} type="button" data-hover="layer" onClick={() => onPick(task)} style={{
        display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '12px 14px',
        background: 'var(--color-bg-3)', border: '1px solid var(--color-border)', borderRadius: 12,
        color: 'var(--color-text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14,
      }}><FadeText lines={3} style={{ flex: 1, minWidth: 0 }}>{task.question || t('Без текста')}</FadeText>
        <Plus size={16} style={{ flexShrink: 0, color: 'var(--color-green-text)' }} />
      </button>)}
    {!loading && !error && shown.length > visible && <button type="button" data-hover="layer" onClick={() => setVisible(n => n + 40)}
      style={{ minHeight: 44, padding: 10, background: 'var(--color-bg-3)', color: 'var(--color-text)', border: 'none', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit' }}>{t('Показать ещё')}</button>}
  </div>
}
