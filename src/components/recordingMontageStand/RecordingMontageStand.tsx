// Стенд «Запись» (только DEV, /recording-montage-stand): видео сверху, под ним
// карточки «Монтаж» и «Разбор» и окно монтажа — те же компоненты, что во
// вкладке «Запись» (концепт стр. 36, вариант A). Склейка двух настоящих файлов
// R2. В урок ничего не пишет.
// ?theme=dark — тёмная тема, ?single=1 — одна запись, ?cut=1 — с подрезкой и
// вырезкой, ?review=idle|running|ready|error — карточка разбора,
// ?window=1 — окно монтажа открыто, ?student=1 — «Как будет у ученика».
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import LessonVideoPlayer, { type LessonVideoHandle } from '../LessonVideoPlayer'
import Modal from '../Modal'
import { Clapperboard, RotateCcw } from '../icons/appIcons'
import { MontageCard, MontageStrip, RecordingClipsCard, ReviewCard, fmtTime, probeDuration } from '../teacher/RecordingMontage'
import type { TranscriptionStatus } from '../teacher/LocalTranscription'
import { addCut, appendClip, editTotal, initialEdit, keptDuration, mergePlan, moveClip, playerClips, removeClip, type LessonEdit } from '../../lib/lessonEdit'
import { transcriptionStages } from '../../lib/transcriptionStage'
import { emptyWatch } from '../../lib/videoProgress'
import '../teacher/localTranscription.css'

const R2 = 'https://pub-7fc0bdb31ef8477cb024b613af34e1d8.r2.dev/iskra-r2-videos/'
const params = new URLSearchParams(location.search)

function standStatus(kind: string): TranscriptionStatus {
  const noop = () => {}
  if (kind === 'running' || kind === 'error') return { state: 'running', start: noop, show: noop, job: {
    steps: transcriptionStages, current: 2, stage: 'Распознаём речь', percent: 46, elapsed: '4:10',
    error: kind === 'error' ? 'Модуль недоступен. Задание сохранено — проверяем связь автоматически.' : undefined } }
  return { state: kind === 'ready' ? 'ready' : 'idle', start: noop, show: noop }
}

export default function RecordingMontageStand() {
  useEffect(() => { if (params.get('theme') === 'dark') document.documentElement.dataset.theme = 'dark' }, [])
  const [edit, setEdit] = useState<LessonEdit | null>(null)
  // Длины — из метаданных настоящих файлов R2, как в редакторе.
  useEffect(() => {
    void Promise.all([probeDuration(R2 + '1ota67-42-fix.mp4'), probeDuration(R2 + '1ota67-41-fix.mp4')]).then(([a, b]) => {
      const one = initialEdit(R2 + '1ota67-42-fix.mp4', a)
      const two = params.get('single') ? one : appendClip(one, R2 + '1ota67-41-fix.mp4', b)
      setEdit(params.get('cut') ? addCut({ ...two, trim: [95, 140] }, a * 0.55, a * 0.62) : two)
    })
  }, [])
  const [history, setHistory] = useState<LessonEdit[]>([])
  const [open, setOpen] = useState(!!params.get('window'))
  const [asStudent, setAsStudent] = useState(!!params.get('student'))
  const [sel, setSel] = useState<[number, number] | null>(params.get('sel') ? [600, 820] : null)
  const [menu, setMenu] = useState(false)
  const [at, setAt] = useState(0)
  const player = useRef<LessonVideoHandle>(null)
  const watch = useRef(emptyWatch()).current
  const change = (next: LessonEdit) => { if (edit) setHistory(h => [...h, edit]); setEdit(next) }
  const clips = useMemo(() => edit ? playerClips(edit) : undefined, [edit])
  if (!edit) return <div role="status" style={{ padding: 32 }}>Читаем длину записей…</div>
  const review = params.get('review') ?? 'idle'
  const edited = keptDuration(edit) < editTotal(edit) - 0.5
  return <div className="recording-workspace" style={{ minHeight: '100vh', background: 'var(--color-bg)', padding: '24px 32px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 1120 }}>
    <div style={{ display: 'flex', gap: 14, alignItems: 'stretch' }}>
      <div style={{ flex: 1, minWidth: 0, maxWidth: 640 }}>
        <LessonVideoPlayer source={{ kind: 'file', url: edit.clips[0].url }} title="Стенд записи" initialWatch={watch} onPersist={() => {}} clips={clips} />
      </div>
      <div className="rmc-card" style={{ width: 320, flexShrink: 0 }}><strong>Главы</strong><p className="rmc-card-note">{review === 'ready' ? '18 глав' : 'Глав пока нет — появятся после разбора.'}</p></div>
    </div>
    <div className="rmc-stage-cards">
      <MontageCard edit={edit} onOpen={() => { setAsStudent(false); setOpen(true) }} onStudent={() => { setAsStudent(true); setOpen(true) }} />
      <ReviewCard status={standStatus(review)} length={edited ? fmtTime(keptDuration(edit)) + ' после монтажа' : fmtTime(editTotal(edit))}
        stats={{ words: 9412, pauses: 14, pauseTime: 380, voices: 3 }} stale={!!params.get('stale')}
        tools={<div className="transcript-tools"><button type="button" className="transcription-rail-action transcript-open-review">Открыть разбор</button><span className="transcript-saved">Добавлено</span><button type="button" aria-label="Повторить"><RotateCcw size={16} /></button></div>} />
    </div>
    <AnimatePresence>{open && <Modal key="montage" width={1240} padding={20} onClose={() => setOpen(false)}
      title="Монтаж записи" subtitle={`${fmtTime(editTotal(edit))} → ${fmtTime(keptDuration(edit))} у ученика`}
      icon={<span className="rmc-card-mark is-purple"><Clapperboard size={17} /></span>}>
      <div className="rmc-window">
        <div className="rmc-window-top">
          <LessonVideoPlayer ref={player} source={{ kind: 'file', url: edit.clips[0].url }} title="Стенд монтажа" initialWatch={watch} onPersist={() => {}}
            onTime={s => setAt(s)} clips={clips} montage={asStudent ? mergePlan(undefined, edit) : undefined} />
          <RecordingClipsCard edit={edit} busy="" error="" menu={menu} onMenu={setMenu}
            onMove={(a, b) => change(moveClip(edit, a, b))} onRemove={i => change(removeClip(edit, i))}
            onAddFile={() => {}} onAddLink={url => change(appendClip(edit, url, 600))} />
        </div>
        <MontageStrip edit={edit} at={at} preview={asStudent} onPreview={setAsStudent} sel={sel} onSel={setSel}
          onChange={change} canUndo={history.length > 0} onUndo={() => { setEdit(history[history.length - 1]); setHistory(h => h.slice(0, -1)) }}
          onSeek={s => player.current?.seekPaused(s)} onPlay={s => player.current?.playFrom(s)} onAdd={() => setMenu(true)} />
      </div>
    </Modal>}</AnimatePresence>
  </div>
}
