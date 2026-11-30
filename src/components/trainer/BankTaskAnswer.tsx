import { useState } from 'react'
import type { Task } from '../../data/taskBankData'
import { gradeTask, type TaskAnswer } from '../../data/taskTypes'
import { importBankTask } from '../../lib/bankTaskImport'
import { useT } from '../../lib/i18n'
import TaskAnswerControl from '../TaskAnswerControl'

export function readBankAnswer(value: string | undefined, type?: string): TaskAnswer | undefined {
  if (!value) return undefined
  try { const parsed = JSON.parse(value); if (parsed?.v === 'task-1') return parsed.answer as TaskAnswer } catch { /* legacy text */ }
  if ((type === 'single' || type === 'multi') && /^[А-ЯA-Z]+$/i.test(value)) {
    const letters='АБВГДЕЖЗИКЛМНОП'
    const indices=Array.from(value.toUpperCase()).map(letter=>letters.includes(letter)?letters.indexOf(letter):'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(letter))
    return type==='single'?indices[0]:indices
  }
  if(type==='sequence' && /^\d+$/.test(value)) return Array.from(value).map(n=>Number(n)-1)
  return value
}

/** Same task and answer representation as the course; storage remains backward compatible. */
export default function BankTaskAnswer({ task, stored, checked, onAnswer, onReveal }: {
  task: Task; stored?: string; checked: boolean
  onAnswer: (value: string, correct: boolean | null) => void; onReveal: () => void
}) {
  const t = useT()
  const authored = importBankTask(task, `bank-${task.id}`)
  const [answer, setAnswer] = useState<TaskAnswer | undefined>(() => readBankAnswer(stored, authored.type))
  const [reveal, setReveal] = useState(false)
  function check() {
    const result = gradeTask(authored, answer ?? null)
    onAnswer(JSON.stringify({ v: 'task-1', answer }), result.auto ? result.correct : null)
  }
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
    <TaskAnswerControl task={{ ...authored, image: undefined, table: authored.type === 'tableFill' ? authored.table : undefined }} value={answer} onChange={setAnswer} disabled={checked}/>
    {checked && stored && (() => { try { return JSON.parse(stored).v === 'task-1' && !gradeTask(authored, answer ?? null).auto } catch { return false } })() && <p role="status">{t('Проверяет преподаватель')}</p>}
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      {!checked && <button data-hover="layer" onClick={check} disabled={answer == null} style={{ minHeight: 44, padding: '10px 18px', border: 0, borderRadius: 14, background: 'var(--color-control-accent)', color: '#fff', fontSize: 16, cursor: 'pointer' }}>{t('Проверить')}</button>}
      <button data-hover="layer" onClick={() => { setReveal(!reveal); if (!checked) onReveal() }} style={{ minHeight: 44, padding: '10px 18px', border: '1px solid var(--color-border)', borderRadius: 14, background: 'var(--color-bg-2)', color: 'var(--color-text)' }}>{t('Решение')}</button>
    </div>
    {reveal && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: 16, borderRadius: 16, background: 'var(--color-bg-2)' }}>{task.solution || task.answer || t('Проверяет преподаватель')}</div>}
  </div>
}
