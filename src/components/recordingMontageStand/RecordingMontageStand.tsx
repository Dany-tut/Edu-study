// Стенд «Монтаж записи» (только DEV, /recording-montage-stand): шаги, плеер со
// склейкой двух настоящих файлов R2, «Записи урока» и полоса монтажа — те же
// компоненты, что во вкладке «Запись». В урок ничего не пишет.
// ?theme=dark — тёмная тема, ?single=1 — одна запись, ?student=1 — «Как будет».
import { useEffect, useMemo, useRef, useState } from 'react'
import LessonVideoPlayer, { type LessonVideoHandle } from '../LessonVideoPlayer'
import { MontageStrip, RecordingClipsCard, RecordingSteps, probeDuration, type RecordingStep } from '../teacher/RecordingMontage'
import { addCut, appendClip, initialEdit, mergePlan, moveClip, playerClips, removeClip, type LessonEdit } from '../../lib/lessonEdit'
import { emptyWatch } from '../../lib/videoProgress'

const R2 = 'https://pub-7fc0bdb31ef8477cb024b613af34e1d8.r2.dev/iskra-r2-videos/'
const params = new URLSearchParams(location.search)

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
  const [step, setStep] = useState<RecordingStep>('montage')
  const [asStudent, setAsStudent] = useState(!!params.get('student'))
  const [sel, setSel] = useState<[number, number] | null>(params.get('sel') ? [600, 820] : null)
  const [menu, setMenu] = useState(false)
  const [at, setAt] = useState(0)
  const player = useRef<LessonVideoHandle>(null)
  const watch = useRef(emptyWatch()).current
  const change = (next: LessonEdit) => { if (edit) setHistory(h => [...h, edit]); setEdit(next) }
  const clips = useMemo(() => edit ? playerClips(edit) : undefined, [edit])
  if (!edit) return <div role="status" style={{ padding: 32 }}>Читаем длину записей…</div>
  return <div style={{ minHeight: '100vh', background: 'var(--color-bg)', padding: '24px 32px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 1120 }}>
    <RecordingSteps step={step} onStep={setStep} edit={edit} chapters={0} onNext={() => setStep('review')} />
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0, maxWidth: 640 }}>
        <LessonVideoPlayer ref={player} source={{ kind: 'file', url: edit.clips[0].url }} title="Стенд монтажа" initialWatch={watch} onPersist={() => {}}
          onTime={s => setAt(s)} clips={clips} montage={asStudent ? mergePlan(undefined, edit) : undefined} />
      </div>
      {step === 'montage' && <RecordingClipsCard edit={edit} busy="" error="" menu={menu} onMenu={setMenu}
        onMove={(a, b) => change(moveClip(edit, a, b))} onRemove={i => change(removeClip(edit, i))}
        onAddFile={() => {}} onAddLink={url => change(appendClip(edit, url, 600))} />}
    </div>
    {step === 'montage' && <MontageStrip edit={edit} at={at} preview={asStudent} onPreview={setAsStudent} sel={sel} onSel={setSel}
      onChange={change} canUndo={history.length > 0} onUndo={() => { setEdit(history[history.length - 1]); setHistory(h => h.slice(0, -1)) }}
      onSeek={s => player.current?.seekPaused(s)} onPlay={s => player.current?.playFrom(s)} onAdd={() => setMenu(true)} />}
  </div>
}
