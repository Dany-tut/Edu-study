import { getStudentSession } from '../lib/studentSession'
import { saveWidgetTaskAttempt } from '../lib/widgetTaskAttempt'
import { useRef, useState } from 'react'
import type { QuizQuestion } from '../data/mockData'
import { gradeTask, taskTypeDef, type TaskAnswer } from '../data/taskTypes'
import { useT } from '../lib/i18n'
import { usePersistentState } from '../lib/useDraft'
import TaskAnswerControl from './TaskAnswerControl'
import Modal from './Modal'
import ScrollFade from './ScrollFade'

export default function CanonicalWidgetTask({ question, dialog = false }: { question: QuizQuestion; dialog?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const studentId = getStudentSession()?.id ?? 'preview'
  const [answers, setAnswers] = usePersistentState<Record<string, TaskAnswer>>(`widgets.${studentId}.taskAnswers`, {})
  const [attemptId, setAttemptId] = usePersistentState(`widget.${studentId}.${question.id}.attempt`, crypto.randomUUID())
  const saving = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [checked, setChecked] = useState(false)
  const task = question.task!
  const answer = answers[question.id]
  const result = checked ? gradeTask(task, answer ?? null) : null
  async function submit() {
    if (saving.current || answer == null) return
    saving.current = true; setPending(true); setError(false)
    try {
      const session = getStudentSession()
      if (!session) throw new Error('Sign in required')
      await saveWidgetTaskAttempt(session.id, question, answer, attemptId)
      setChecked(true)
    } catch { setError(true) } finally { saving.current = false; setPending(false) }
  }
  const body = <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 16, minWidth: 0 }}>
    <p style={{ margin: 0, fontSize: 18, fontWeight: 650, overflowWrap: 'anywhere' }}>{question.title}</p>
    <TaskAnswerControl key={question.id} task={task} value={answer} disabled={pending} onChange={value => { if (checked) setAttemptId(crypto.randomUUID()); setAnswers(previous => ({ ...previous, [question.id]: value })); setChecked(false) }}/>
    {result && <p role="status" style={{ margin: 0 }}>{t(!result.auto ? 'Ответ отправлен преподавателю.' : result.correct ? 'Верно' : 'Попробуй ещё раз')}</p>}
    <button data-hover="layer" disabled={answer == null || pending} onClick={() => { void submit() }} style={{ minHeight: 44, fontSize: 16, border: 0, borderRadius: 14, padding: '12px 18px', background: 'var(--color-control-accent)', color: '#fff' }}>{t(pending ? 'Сохраняем' : 'Проверить')}</button>
    {error && <p role="alert">{t('Ответ не сохранён. Попробуй ещё раз.')}</p>}
  </div>
  if (dialog) return <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }}>{body}</ScrollFade>
  return <>
    <div style={{ display: 'flex', height: '100%', flexDirection: 'column', justifyContent: 'space-between', padding: 18, minWidth: 0, gap: 12 }}>
      <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t(taskTypeDef(task.type).label)}</span>
      <strong style={{ fontSize: 16 }}>{question.title}</strong>
      <button data-hover="layer" onClick={() => setOpen(true)} style={{ minHeight: 44, border: 0, borderRadius: 14, background: 'var(--color-purple-soft)', color: 'var(--color-accent)', padding: '10px 16px' }}>{t('Открыть задание')}</button>
    </div>
    {open && <Modal title={t('Задание')} onClose={() => setOpen(false)}>{body}</Modal>}
  </>
}
