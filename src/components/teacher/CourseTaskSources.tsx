import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import Modal from '../Modal'
import FloatField from '../FloatField'
import FadeText from '../FadeText'
import { BookOpen, GraduationCap, Loader2, Plus } from '../icons/appIcons'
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

/** Three independent sources. Opening a picker never expands the palette rail. */
export default function CourseTaskSources({ courseSubject, courseLessonIds = NO_LESSONS, addedTestlyIds,
  onPickTask, onPickTestly, onPickExam,
}: {
  courseSubject?: string
  courseLessonIds?: string[]
  addedTestlyIds: Set<string>
  onPickTask: (task: Task) => void
  onPickTestly: (test: TestlyTest) => void
  onPickExam: (subtype: ExamSubtype, line: ExamLine, catalog: ExamCatalog) => void
}) {
  const t = useT()
  const [source, setSource] = useState<Source | null>(null)
  const connected = useTestlyModule(s => s.connected)
  const moduleLoaded = useTestlyModule(s => s.loaded)
  const loadModule = useTestlyModule(s => s.load)
  useEffect(() => { void loadModule() }, [loadModule])
  const close = () => setSource(null)
  const entries = [
    { key: 'trainer' as const, label: t('Тренажёр'), icon: <BookOpen size={16} /> },
    { key: 'testly' as const, label: t('Тестли'), icon: <TestlyTile size={16} tone="brand" /> },
    { key: 'fipi' as const, label: t('ЕГЭ / ОГЭ · ФИПИ'), icon: <GraduationCap size={16} /> },
  ]
  const active = entries.find(entry => entry.key === source)
  return <>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
    {entries.map(entry => <button key={entry.key} type="button" data-hover="layer" aria-haspopup="dialog"
      onClick={() => setSource(entry.key)} style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', minWidth: 0,
        gridColumn: entry.key === 'fipi' ? '1 / -1' : undefined,
        minHeight: 44, padding: '10px 8px', borderRadius: 13,
        border: '1.5px dashed var(--color-border)', background: 'transparent',
        color: 'var(--color-text-2)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700,
      }}><span style={{ display: 'flex', flexShrink: 0 }}>{entry.icon}</span><FadeText>{entry.label}</FadeText></button>)}
    </div>
    <AnimatePresence>
      {source && <Modal key={source} title={active?.label} icon={active?.icon} onClose={close} width={680}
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
  </>
}

/** Same task bank and course sets as the student's BankTrainer; Testly is never read here. */
function TrainerTasks({ courseSubject, lessonIds, onPick }: {
  courseSubject?: string
  lessonIds: string[]
  onPick: (task: Task) => void
}) {
  const t = useT()
  const tasks = useTaskBank(s => s.tasks)
  const load = useTaskBank(s => s.load)
  const loadCourseSet = useTaskBank(s => s.loadCourseSet)
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(40)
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
    <FloatField label={t('Поиск задания…')} value={query} onChange={value => { setQuery(value); setVisible(40) }} />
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
