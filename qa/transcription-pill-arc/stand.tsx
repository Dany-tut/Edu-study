import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import TeacherCompactPill from '../../src/components/teacher/TeacherCompactPill'
import type { QueueData, QueueJob } from '../../src/components/teacher/TranscriptionQueueWidget'

function Stand() {
  const [value, setValue] = useState<number | 'unknown' | 'queued'>(8)
  const job: QueueJob = { id: 'same-job', stage: 'Расшифровка', lessonTitle: 'Алканы', progress: typeof value === 'number' ? { current: value, total: 100 } : undefined }
  const queue: QueueData = {
    running: value === 'queued' ? [] : [job],
    queued: value === 'queued' ? [job] : [],
    counts: { running: Number(value !== 'queued'), queued: Number(value === 'queued') },
  }
  return <>
    <TeacherCompactPill transcription={queue} />
    <p>{([0, 8, 68, 99, 'unknown', 'queued'] as const).map(value => (
      <button key={value} onClick={() => setValue(value)}>{value}</button>
    ))}</p>
  </>
}

createRoot(document.getElementById('root')!).render(<Stand />)
