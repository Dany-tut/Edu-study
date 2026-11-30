import { useState } from 'react'
import type { TaskPayload, TaskAnswer } from '../data/taskTypes'
import { publicTaskAnswer } from '../lib/publicTask'
import { useT } from '../lib/i18n'
import TaskAnswerControl from './TaskAnswerControl'

export default function DiagnosticTaskAnswer({ task, picked, gated, onSubmit }: {
  task: TaskPayload; picked?: string | number; gated?: boolean; onSubmit: (answer: string) => void
}) {
  const t = useT()
  const [answer, setAnswer] = useState<TaskAnswer | undefined>(() => {
    if (typeof picked !== 'string') return undefined
    try {
      const value = JSON.parse(picked).value as TaskAnswer
      if (task.publicItemIds && typeof value === 'string') {
        const parsed = JSON.parse(value)
        if (Array.isArray(parsed?.order)) {
          const order = parsed.order.map((token: string) => task.publicItemIds!.indexOf(token))
          return task.type === 'blockOrder' ? order.join(',') : order
        }
      }
      return value
    } catch { return undefined }
  })
  const locked = picked !== undefined
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 16, opacity: gated ? 0.5 : 1 }}>
    <TaskAnswerControl task={task} value={answer} onChange={setAnswer} disabled={locked || gated}/>
    {!locked && <button data-hover="layer" disabled={gated || answer == null} onClick={() => {
      if (answer != null) onSubmit(JSON.stringify({ v: 'task-1', revision: task.publicRevision, value: publicTaskAnswer(task, answer) }))
    }} style={{ minHeight: 44, padding: '12px 18px', fontSize: 16, borderRadius: 14, border: 0, background: 'var(--color-control-accent)', color: '#fff' }}>{t('Ответить')}</button>}
  </div>
}
