import { hardSolutionDraftKey, useHardSolutionDraft, updateHardSolutionDraft, type SolutionPayload } from '../../lib/hardSolutionDraft'
import OpticalText from '../OpticalText'
import { useState, useRef } from 'react'
import { motion } from 'framer-motion'
import {
  Send, Image as ImageIcon, PenLine, X, Check, RotateCcw, Star, MessageSquare, Upload,
} from '../icons/appIcons'
import AnswerFileCard, { AnswerFileList } from './AnswerFileCard'
import {
  ANSWER_FILE_ACCEPT, MAX_ANSWER_FILES, AnswerFileError, validateAnswerFile, deleteAnswerFile,
  type AnswerFile,
} from '../../lib/answerFiles'
import RichConditionEditor from './RichConditionEditor'
import WhiteboardCanvas from './WhiteboardCanvas'
import AnnotationLayer, { type Annotation } from './AnnotationLayer'
import AnswerBody from './AnswerBody'
import AudioPlayer from '../AudioPlayer'
import GrowTextarea, { growMinHeight } from '../GrowTextarea'
import VoiceRecorder from '../VoiceRecorder'
import HoloSticker from '../HoloSticker'
import { tierOf } from '../../lib/holo/presets'
import { optimizePhoto, ImageTooLargeError } from '../../lib/imageOptim'
import { usePersistentState } from '../../lib/useDraft'
import { getContrastColor } from '../../lib/utils'
import { useT } from '../../lib/i18n'
import { bindShortWords, bindShortWordsHtml, proseWrap } from '../../lib/typography'
import { sanitizeHtml } from '../../lib/sanitizeHtml'
import {
  type HardTaskStudentBlock, type HardTaskReviewBlock, type HardEvent, type HardSolution,
  hardId, mergeTaskEvents, taskStatus, hardTaskScore, lastSolutionOf, type HardTaskStatus,
} from '../../lib/useHomework'
import { Alert } from '../Alert'
import { btn } from '../../lib/pillStyles'
import Modal from '../Modal'
import PhotoGallery from '../PhotoGallery'

// Вкладки сложных заданий + датированная лента раундов (решение → комментарий →
// решение → … → принято) + composer под роль. Persistence — в родителе (страница
// ученика / учителя) через колбэки. Один источник рендера для обеих сторон.

export type HardTabVM = { key: string; title: string; statement?: string; image?: string | null }

/** Решение ученика из composer'а. `files` уже загружены (пути в бакете). */
export type { SolutionPayload } from '../../lib/hardSolutionDraft'
/** Загрузка файла ответа — даёт родитель: ему известна карточка ученика. */
export type UploadAnswerFile = (file: File) => Promise<AnswerFile>

export type ReviewPayload = {
  comment: string; photos: string[]; board: string | null
  boardMode: 'over' | 'beside'; annotation: Annotation | null
  verdict: 'returned' | 'completed'; score: number | null
}

const STATUS_META: Record<HardTaskStatus, { label: string; color: string; bg: string }> = {
  in_progress: { label: 'Черновик', color: 'var(--color-text-3)', bg: 'var(--color-bg-5)' },
  submitted: { label: 'На проверке', color: 'var(--color-purple-text)', bg: 'var(--color-purple-soft)' },
  returned: { label: 'На доработку', color: 'var(--color-peach-text)', bg: 'var(--color-peach-soft)' },
  completed: { label: 'Принято', color: 'var(--color-green-text)', bg: 'var(--color-green-soft)' },
}

function fmtDate(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function Label({ children, color }: { children: React.ReactNode; color?: string }) {
  return <div style={{ fontSize: 11, fontWeight: 700, color: color ?? 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 8 }}>{children}</div>
}

// ─── Tab bar ──────────────────────────────────────────────────────────────────

function TabBar({ tabs, statuses, activeKey, onSelect }: {
  tabs: HardTabVM[]; statuses: Record<string, HardTaskStatus>; activeKey: string; onSelect: (k: string) => void
}) {
  const t = useT()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {tabs.map((tab, i) => {
        const meta = STATUS_META[statuses[tab.key] ?? 'in_progress']
        const active = tab.key === activeKey
        return (
          <button data-hover="layer"
            key={tab.key}
            onClick={() => onSelect(tab.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 14px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13, fontWeight: 700,
              border: `1px solid ${active ? 'transparent' : 'var(--color-border-medium)'}`,
              background: active ? 'var(--color-text)' : 'var(--color-bg-2)',
              color: active ? 'var(--color-bg)' : 'var(--color-text)',
            }}
          >
            <span>{tab.title || `${t('Задание')} ${i + 1}`}</span>
            <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: meta.color }} title={t(meta.label)} />
          </button>
        )
      })}
    </div>
  )
}

// ─── Timeline cards ─────────────────────────────────────────────────────────────

function SolutionCard({ ev, onZoomPhoto }: { ev: HardEvent & { kind: 'solution' }; onZoomPhoto?: (src: string) => void }) {
  const t = useT()
  return (
    <div style={{ borderRadius: 18, border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-2)', padding: 18 }}>
      <div style={{ marginBottom: 12 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-purple-text)', letterSpacing: '0.05em', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Send size={12} /> {t('Решение ученика')}</span>
        {fmtDate(ev.at) && <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', marginTop: 4 }}>{fmtDate(ev.at)}</div>}
      </div>
      <AnswerBody comment={ev.answer} photos={ev.photos} board={ev.board} onZoomPhoto={onZoomPhoto} photosClickable={!!onZoomPhoto} />
      {ev.voice && (
        <div style={{ marginTop: 12 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', display: 'block', marginBottom: 6 }}>{t('Голосовой ответ')}</span>
          <AudioPlayer audioUrl={ev.voice} compact />
        </div>
      )}
      <AnswerFileList files={ev.files} />
    </div>
  )
}

function CommentCard({ ev, repliesTo, onZoomPhoto }: { ev: HardEvent & { kind: 'comment' }; repliesTo: HardSolution | null; onZoomPhoto?: (src: string) => void }) {
  const t = useT()
  const accepted = ev.verdict === 'completed'
  const tone = accepted ? 'green' : 'peach'
  return (
    <div style={{ borderRadius: 18, border: `1px solid var(--color-${tone}-soft)`, background: `var(--color-${tone}-soft)`, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, color: `var(--color-${tone}-text)`, letterSpacing: '0.05em', textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 6 }}><MessageSquare size={12} /> {t('Комментарий преподавателя')}</span>
          {fmtDate(ev.at) && <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', marginTop: 4 }}>{fmtDate(ev.at)}</div>}
        </div>
        {ev.verdict && (
          <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, color: `var(--color-${tone}-text)`, background: 'rgba(var(--glass-rgb),0.7)', padding: '4px 10px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {accepted ? <><Star size={12} fill="currentColor" /> {t('Принято')}{typeof ev.score === 'number' ? ` · ${ev.score}/5` : ''}</> : <><RotateCcw size={12} /> {t('На доработку')}</>}
          </span>
        )}
      </div>

      {ev.comment && <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--color-text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 }}>{ev.comment}</p>}

      {ev.annotation && repliesTo && (
        <div style={{ borderRadius: 14, background: 'rgba(var(--glass-rgb),0.6)', border: '1px solid var(--color-border-soft)', padding: 14 }}>
          <Label color={`var(--color-${tone}-text)`}>{t('Разбор поверх решения')}</Label>
          <AnnotationLayer value={ev.annotation}>
            <AnswerBody comment={repliesTo.answer} photos={repliesTo.photos} board={repliesTo.board} photosClickable={false} />
          </AnnotationLayer>
        </div>
      )}

      {!!ev.photos?.length && (
        <div>
          <Label color={`var(--color-${tone}-text)`}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ImageIcon size={12} /> {t('Фото от преподавателя')}</span></Label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {ev.photos.map((src, i) => (
              <button data-hover="layer" key={i} onClick={() => onZoomPhoto?.(src)} disabled={!onZoomPhoto} style={{ padding: 0, border: '1px solid var(--color-border-soft)', borderRadius: 12, overflow: 'hidden', cursor: onZoomPhoto ? 'zoom-in' : 'default', background: 'var(--color-bg)' }}>
                <img src={src} alt="" style={{ width: '100%', display: 'block', maxHeight: 200, objectFit: 'contain' }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {ev.board && (
        <div>
          <Label color={`var(--color-${tone}-text)`}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><PenLine size={12} /> {t('Доска преподавателя')}</span></Label>
          <WhiteboardCanvas readOnly initialData={ev.board} />
        </div>
      )}
    </div>
  )
}

function Timeline({ events, onZoomPhoto, onZoomSolutionPhoto }: {
  events: HardEvent[]
  onZoomPhoto?: (src: string) => void
  onZoomSolutionPhoto?: (src: string, solutionId: string) => void
}) {
  let lastSol: HardSolution | null = null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {events.map(ev => {
        if (ev.kind === 'solution') {
          lastSol = ev
          return <SolutionCard key={ev.id} ev={ev} onZoomPhoto={onZoomSolutionPhoto ? src => onZoomSolutionPhoto(src, ev.id) : onZoomPhoto} />
        }
        return <CommentCard key={ev.id} ev={ev} repliesTo={lastSol} onZoomPhoto={onZoomPhoto} />
      })}
    </div>
  )
}

// ─── Student composer ─────────────────────────────────────────────────────────

type DraftFile = { id: string; name: string; size: number; state: 'uploading' | 'error' | 'ready'; file?: File; uploaded?: AnswerFile; error?: string }

type StudentComposerProps = {
  isFollowUp: boolean; busy?: boolean
  palette: { accent: string; soft: string; text: string; ring: string }
  onSubmit: (payload: SolutionPayload, roundId: string, persisted: boolean) => void
  uploadFile?: UploadAnswerFile
  draftKey: string
}

function StudentComposer(props: StudentComposerProps) {
  const draft = useHardSolutionDraft(props.draftKey)
  if (!draft) return null
  return <StudentComposerFields {...props} value={draft} />
}

function StudentComposerFields({ isFollowUp, busy, palette, onSubmit, uploadFile, draftKey, value }: StudentComposerProps & {
  value: NonNullable<ReturnType<typeof useHardSolutionDraft>>
}) {
  const t = useT()
  const { answer: draft, photos, board, voice, roundId } = value
  const locked = !!roundId || !!busy
  const setDraft = (answer: string) => void updateHardSolutionDraft(draftKey, current => ({ ...current, answer }))
  const setPhotos = (update: (photos: string[]) => string[]) => void updateHardSolutionDraft(draftKey, current => ({ ...current, photos: update(current.photos) }))
  const setBoard = (board: string | null) => void updateHardSolutionDraft(draftKey, current => ({ ...current, board }))
  const setVoice = (voice: string | null) => void updateHardSolutionDraft(draftKey, current => ({ ...current, voice, pendingVoice: undefined }))
  const setPendingVoice = (pendingVoice: Blob) => updateHardSolutionDraft(draftKey, current => ({ ...current, pendingVoice }))
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [showBoard, setShowBoard] = useState(!!board)
  const fileRef = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLInputElement>(null)
  const removedFiles = useRef(new Set<string>())
  const starting = useRef(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [files, setFiles] = useState<DraftFile[]>(() => [
    ...value.files.map(file => ({ id: file.path, name: file.name, size: file.size, state: 'ready' as const, uploaded: file })),
    ...(value.pendingFiles ?? []).map(({ id, file }) => ({ id, file, name: file.name, size: file.size, state: 'error' as const, error: t('Не загрузился — повторите') })),
  ])
  const ready = value.files
  const uploading = files.some(f => f.state === 'uploading')
  const optimizingPhotos = useRef(0)
  const [preparingPhotos, setPreparingPhotos] = useState(false)

  const draftText = draft.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
  const has = !!(draftText || /<img/i.test(draft) || photos.length || board || voice || ready.length)
  // Пока файл грузится, отправлять нельзя: решение ушло бы без него.
  const can = has && !busy && !value.pendingVoice && !value.pendingFiles?.length && !uploading && !preparingPhotos

  async function send() {
    if (!can || starting.current) return
    starting.current = true
    try {
      let submission: { payload: SolutionPayload; id: string } | undefined
      const persisted = await updateHardSolutionDraft(draftKey, current => {
        const { roundId, pendingFiles: _files, pendingVoice: _voice, ...payload } = current
        const id = roundId ?? hardId('sol')
        submission = { id, payload }
        return roundId ? current : { ...current, roundId: id }
      })
      if (submission) onSubmit(submission.payload, submission.id, persisted)
    } finally { starting.current = false }
  }

  function patchFile(id: string, patch: Partial<DraftFile>) {
    setFiles(list => list.map(f => f.id === id ? { ...f, ...patch } : f))
  }

  function startUpload(d: DraftFile) {
    if (!uploadFile || !d.file) return
    patchFile(d.id, { state: 'uploading', error: undefined })
    uploadFile(d.file).then(
      uploaded => {
        if (removedFiles.current.has(d.id)) {
          void deleteAnswerFile(uploaded.path)
          return
        }
        void updateHardSolutionDraft(draftKey, current => ({
          ...current, files: [...current.files, uploaded],
          pendingFiles: current.pendingFiles?.filter(item => item.id !== d.id),
        }))
        patchFile(d.id, { state: 'ready', uploaded, file: undefined })
      },
      (e: unknown) => patchFile(d.id, { state: 'error', error: e instanceof AnswerFileError ? e.message : t('Не загрузился — повторите') }),
    )
  }

  function addFiles(list: FileList | null) {
    if (!list) return
    setFileError(null)
    const room = MAX_ANSWER_FILES - files.length
    const picked = Array.from(list)
    if (picked.length > room) setFileError(`${t('Не больше')} ${MAX_ANSWER_FILES} ${t('файлов в одном решении — соберите остальные в ZIP')}`)
    for (const file of picked.slice(0, Math.max(0, room))) {
      const bad = validateAnswerFile(file)
      if (bad) { setFileError(bad.message); continue }
      const d: DraftFile = { id: crypto.randomUUID(), name: file.name, size: file.size, state: 'uploading', file }
      setFiles(l => [...l, d])
      void updateHardSolutionDraft(draftKey, current => ({
        ...current, pendingFiles: [...(current.pendingFiles ?? []), { id: d.id, file }],
      }))
      startUpload(d)
    }
  }

  function removeFile(d: DraftFile) {
    removedFiles.current.add(d.id)
    setFiles(list => list.filter(f => f.id !== d.id))
    const path = d.uploaded?.path
    void updateHardSolutionDraft(draftKey, current => ({
      ...current, files: current.files.filter(file => file.path !== path),
      pendingFiles: current.pendingFiles?.filter(file => file.id !== d.id),
    }))
    if (path) void deleteAnswerFile(path)
  }

  function addPhotos(files: FileList | null) {
    if (!files) return
    setPhotoError(null)
    const picked = Array.from(files)
    optimizingPhotos.current += picked.length
    setPreparingPhotos(optimizingPhotos.current > 0)
    picked.forEach(async file => {
      try {
        const src = await optimizePhoto(file)
        if (src) setPhotos(p => [...p, src])
      } catch (e) {
        if (e instanceof ImageTooLargeError) setPhotoError(e.message)
        else throw e
      } finally {
        optimizingPhotos.current--
        setPreparingPhotos(optimizingPhotos.current > 0)
      }
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Label color={palette.text}>{isFollowUp ? t('Новое решение') : t('Твоё решение')}</Label>
      <div inert={locked} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <RichConditionEditor
          value={draft}
          onChange={setDraft}
          placeholder={t('Распиши решение — текст, формулы, можно приложить фото или доску…')}
          autoGrow
          minHeight={180}
          inputSt={{ width: '100%', boxSizing: 'border-box', borderRadius: 16, border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-input)', color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }}
        />
        {photos.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {photos.map((src, i) => (
              <div key={i} style={{ position: 'relative', width: 90, height: 90, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--color-border-soft)' }}>
                <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button data-hover="layer" onClick={() => setPhotos(p => p.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%', border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {photoError && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-peach-text)' }}>{photoError}</div>}
        {files.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 8 }}>
            {files.map(d => (
              <AnswerFileCard key={d.id} file={d.uploaded ?? d} state={d.state} error={d.error}
                onRemove={() => removeFile(d)} onRetry={d.file ? () => startUpload(d) : undefined} />
            ))}
          </div>
        )}
        {fileError && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-peach-text)' }}>{fileError}</div>}
        {showBoard && <WhiteboardCanvas initialData={board ?? undefined} onSave={setBoard} />}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-2)' }}>{t('Голосовой ответ')}</span>
          <VoiceRecorder value={voice} onChange={setVoice} pendingRecording={value.pendingVoice} onPendingRecording={setPendingVoice} />
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} />
        {uploadFile && <input ref={docRef} type="file" accept={ANSWER_FILE_ACCEPT} multiple style={{ display: 'none' }} onChange={e => { addFiles(e.target.files); e.target.value = '' }} />}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div inert={locked} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button data-hover="layer" onClick={() => fileRef.current?.click()} style={btn('M', 'secondary')}>
            <ImageIcon size={16} /> <OpticalText as="iskra-button-label">{t('Фото')}</OpticalText>
          </button>
          {uploadFile && (
            <button data-hover="layer" onClick={() => docRef.current?.click()} disabled={files.length >= MAX_ANSWER_FILES}
              title={t('XLSX, PDF, DOCX, CSV, ZIP — до 20 МБ, до 5 файлов')} style={btn('M', 'secondary', files.length >= MAX_ANSWER_FILES ? { opacity: 0.5, cursor: 'default' } : undefined)}>
              <Upload size={16} /> <OpticalText as="iskra-button-label">{ready.length ? `${t('Файл')} · ${ready.length}` : t('Файл')}</OpticalText>
            </button>
          )}
          <button data-hover="layer" onClick={() => setShowBoard(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 14, border: `1px solid ${showBoard || board ? palette.accent : 'var(--color-border-medium)'}`, background: showBoard || board ? palette.soft : 'var(--color-bg-2)', color: showBoard || board ? palette.text : 'var(--color-text)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            <PenLine size={16} /> <OpticalText as="iskra-button-label">{board ? t('Доска ✓') : t('Доска')}</OpticalText>
          </button>
        </div>
        <motion.button whileHover={{ y: can ? -1 : 0 }} whileTap={{ scale: 0.99 }} disabled={!can} onClick={() => void send()}
          style={{ padding: '12px 22px', borderRadius: 16, border: 'none', background: can ? palette.accent : 'var(--color-bg-5)', color: can ? getContrastColor(palette.accent) : 'var(--color-text-3)', fontSize: 14, fontWeight: 700, cursor: can ? 'pointer' : 'default', minWidth: 200, boxShadow: can ? `0 6px 16px ${palette.ring}` : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Send size={16} /> <OpticalText as="iskra-button-label">{busy ? t('Отправляю…') : uploading || preparingPhotos ? t('Файл загружается…') : roundId ? t('Повторить') : t('Отправить решение')}</OpticalText>
        </motion.button>
      </div>
    </div>
  )
}

// ─── Teacher composer ─────────────────────────────────────────────────────────

function TeacherComposer({ draftKey, solution, busy, onReview, annotating, setAnnotating, gift, giftSelected }: {
  draftKey: string; solution: HardSolution | null; busy?: boolean
  onReview: (payload: ReviewPayload) => void
  gift?: (score: number) => React.ReactNode
  giftSelected?: boolean
  annotating: boolean
  setAnnotating: (open: boolean) => void
}) {
  const t = useT()
  // Text/score survive a reload; photos/board/annotation are base64 — not persisted.
  const [comment, setComment] = usePersistentState(`${draftKey}:comment`, '')
  const [photos, setPhotos] = useState<string[]>([])
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [board, setBoard] = useState<string | null>(null)
  const [showBoard, setShowBoard] = useState(false)
  const solutionContent = useRef<HTMLDivElement>(null)
  const [annotation, setAnnotation] = useState<Annotation | null>(null)
  const [score, setScore] = usePersistentState<number>(`${draftKey}:score`, 5)
  const [returnError, setReturnError] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  function addPhotos(files: FileList | null) {
    if (!files) return
    setPhotoError(null)
    Array.from(files).forEach(async file => {
      try {
        const src = await optimizePhoto(file)
        if (src) setPhotos(p => [...p, src])
      } catch (e) {
        if (e instanceof ImageTooLargeError) setPhotoError(e.message)
        else throw e
      }
    })
  }

  function act(verdict: 'returned' | 'completed') {
    if (verdict === 'returned' && !comment.trim()) { setReturnError(true); return }
    onReview({ comment: comment.trim(), photos, board, boardMode: annotation ? 'over' : 'beside', annotation, verdict, score: verdict === 'completed' ? score : null })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {solution && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
            <Label>{t('Разметка поверх решения')}</Label>
            <button type="button" data-hover="layer" onClick={() => setAnnotating(true)} style={btn('S', 'secondary')}>
              <PenLine size={14} /> <OpticalText as="iskra-button-label">{t('Разметить')}</OpticalText>
            </button>
          </div>
          <div ref={solutionContent}>
            <AnnotationLayer value={annotation}>
              <AnswerBody comment={solution.answer} photos={solution.photos} board={solution.board} photosClickable={false} />
            </AnnotationLayer>
          </div>
          {annotating && (
            <Modal title={t('Разметка поверх решения')} width={(solutionContent.current?.clientWidth ?? 720) + 34}
              padding={16} onClose={() => setAnnotating(false)}
              footer={<button type="button" data-hover="layer" onClick={() => setAnnotating(false)} style={btn('M', 'primary')}><Check size={16} /> <OpticalText as="iskra-button-label">{t('Готово')}</OpticalText></button>}>
              <AnnotationLayer active value={annotation} onChange={setAnnotation}>
                <AnswerBody comment={solution.answer} photos={solution.photos} board={solution.board} photosClickable={false} />
              </AnnotationLayer>
            </Modal>
          )}
          {solution.voice && (
            <div style={{ marginTop: 12 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', display: 'block', marginBottom: 6 }}>{t('Голосовой ответ ученика')}</span>
              <AudioPlayer audioUrl={solution.voice} compact />
            </div>
          )}
        </div>
      )}

      <div>
        <Label>{t('Комментарий')}</Label>
        {/* Обнимает текст: длинный разбор не должен уезжать во внутренний
            скролл, дно — четыре строки (как поля ответа в домашке). */}
        <GrowTextarea value={comment} onChange={v => { setComment(v); if (returnError) setReturnError(false) }}
          placeholder={t('Что верно, что исправить? Обязательно при отправке на доработку…')}
          minHeight={growMinHeight(4, 13, 12, 1)}
          style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 14, background: 'var(--color-bg-2)', border: `1px solid ${returnError ? 'var(--color-peach-text)' : 'var(--color-border-soft)'}`, fontSize: 13, color: 'var(--color-text)', fontFamily: 'inherit', outline: 'none' }} />
        {returnError && <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-peach-text)', marginTop: 6 }}>{t('Добавьте комментарий, чтобы вернуть на доработку.')}</div>}
      </div>

      <div>
        <Label>{t('Приложить к ответу')}</Label>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button data-hover="layer" onClick={() => fileRef.current?.click()} style={{ ...btn('M', 'secondary'), flex: 1 }}>
            <ImageIcon size={14} /> <OpticalText as="iskra-button-label">{t('Фото')}</OpticalText>
          </button>
          <button data-hover="layer" onClick={() => setShowBoard(v => !v)} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 0', borderRadius: 12, border: `1px solid ${showBoard || board ? 'var(--color-accent)' : 'var(--color-border-medium)'}`, background: showBoard || board ? 'var(--color-purple-soft)' : 'var(--color-bg-2)', color: showBoard || board ? 'var(--color-accent)' : 'var(--color-text)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            <PenLine size={14} /> <OpticalText as="iskra-button-label">{board ? t('Доска ✓') : t('Доска')}</OpticalText>
          </button>
        </div>
        {photoError && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-peach-text)', marginTop: 8 }}>{photoError}</div>}
        {photos.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 10 }}>
            {photos.map((src, i) => (
              <div key={i} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--color-border-soft)' }}>
                <img src={src} alt="" style={{ width: '100%', height: 64, objectFit: 'cover', display: 'block' }} />
                <button data-hover="layer" onClick={() => setPhotos(p => p.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={12} /></button>
              </div>
            ))}
          </div>
        )}
        {showBoard && <div style={{ marginTop: 10 }}><WhiteboardCanvas initialData={board ?? undefined} onSave={setBoard} /></div>}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Label>{t('Оценка при принятии')}</Label>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <button data-hover="layer" key={n} onClick={() => setScore(n)} style={{ width: 34, height: 34, borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, border: `1px solid ${score === n ? 'transparent' : 'var(--color-border-medium)'}`, background: score === n ? 'var(--color-green-soft)' : 'var(--color-bg-2)', color: score === n ? 'var(--color-green-text)' : 'var(--color-text)' }}><OpticalText as="iskra-button-label">{n}</OpticalText></button>
          ))}
        </div>
      </div>

      {gift?.(score)}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <motion.button whileHover={{ y: busy ? 0 : -1 }} whileTap={{ scale: 0.98 }} onClick={() => act('completed')} disabled={busy}
          style={{ padding: '12px 0', borderRadius: 14, border: 'none', background: 'var(--grad-green)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: busy ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, boxShadow: '0 6px 18px rgba(42,125,79,0.28)', opacity: busy ? 0.6 : 1 }}>
          <Check size={16} /> <OpticalText as="iskra-button-label">{giftSelected ? t('Отправить проверку и подарок') : t('Принять задание')} · {score}/5</OpticalText>
        </motion.button>
        <motion.button whileHover={{ y: busy ? 0 : -1 }} whileTap={{ scale: 0.98 }} onClick={() => act('returned')} disabled={busy}
          style={{ ...btn('M', 'secondary'), opacity: busy ? 0.6 : 1 }}>
          <RotateCcw size={14} /> <OpticalText as="iskra-button-label">{t('На доработку')}</OpticalText>
        </motion.button>
      </div>
    </div>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

const DEFAULT_PALETTE = { accent: 'var(--color-accent)', soft: 'var(--color-purple-soft)', text: 'var(--color-accent)', ring: 'rgba(var(--accent-rgb), 0.3)' }

export default function HardConversation({
  tabs, studentBlocks, reviewBlocks, role, activeKey, onSelectTab, onZoomPhoto,
  onSubmitSolution, uploadAnswerFile, onReview, busy, palette = DEFAULT_PALETTE, draftScope, teacherGift, teacherGiftSelected,
}: {
  tabs: HardTabVM[]
  studentBlocks: HardTaskStudentBlock[]
  reviewBlocks: HardTaskReviewBlock[]
  role: 'student' | 'teacher'
  activeKey: string
  onSelectTab: (key: string) => void
  onZoomPhoto?: (src: string) => void
  onSubmitSolution?: (key: string, payload: SolutionPayload, roundId: string, draftKey: string, persisted: boolean) => void
  /** Есть — у ученика появляется «Файл» (XLSX, PDF…). */
  uploadAnswerFile?: UploadAnswerFile
  onReview?: (key: string, payload: ReviewPayload) => void
  busy?: boolean
  palette?: { accent: string; soft: string; text: string; ring: string }
  // Draft namespace for the teacher composer, e.g. `hardReview:${submissionId}`.
  draftScope?: string
  /** Новогодний подарок к проверке (SeasonGiftPicker) — получает оценку 1–5 задания. */
  teacherGift?: (score: number) => React.ReactNode
  /** Подарок выбран — кнопка принятия становится «Отправить проверку и подарок». */
  teacherGiftSelected?: boolean
}) {
  const t = useT()
  const [photo, setPhoto] = useState<{ src: string; solutionId?: string } | null>(null)
  const [annotationTask, setAnnotationTask] = useState<string | null>(null)
  const sbByKey = new Map(studentBlocks.map(b => [b.key, b]))
  const rbByKey = new Map(reviewBlocks.map(b => [b.key, b]))
  const statuses: Record<string, HardTaskStatus> = {}
  for (const t of tabs) statuses[t.key] = taskStatus(sbByKey.get(t.key), rbByKey.get(t.key))

  const tab = tabs.find(t => t.key === activeKey) ?? tabs[0]
  if (!tab) return null
  const sb = sbByKey.get(tab.key)
  const rb = rbByKey.get(tab.key)
  const status = statuses[tab.key]
  const meta = STATUS_META[status]
  const events = mergeTaskEvents(sb, rb)
  const studentDraftKey = hardSolutionDraftKey(draftScope ?? 'demo', tab.key, events[events.length - 1]?.id ?? null)
  const score = hardTaskScore(rb)

  const studentCanReply = role === 'student' && (status === 'in_progress' || status === 'returned') && !!onSubmitSolution
  const teacherCanReview = role === 'teacher' && status === 'submitted' && !!onReview
  const solution = lastSolutionOf(sb)
  const annotationKey = solution ? JSON.stringify([tab.key, solution.id]) : null
  const zoomPhoto = role === 'teacher' ? (src: string) => setPhoto({ src }) : onZoomPhoto
  const setAnnotating = (open: boolean) => setAnnotationTask(open ? annotationKey : null)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {tabs.length > 1 && <TabBar tabs={tabs} statuses={statuses} activeKey={tab.key} onSelect={onSelectTab} />}

      {/* Условие задания (закреплено сверху) */}
      <div style={{ padding: 18, borderRadius: 20, background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: tab.statement ? 10 : 0 }}>
          <Label color="var(--color-accent)">{t('Задание от преподавателя')} · {tab.title}</Label>
          <span style={{ fontSize: 11, fontWeight: 700, color: meta.color, background: meta.bg, padding: '4px 10px', borderRadius: 8, flexShrink: 0 }}>{t(meta.label)}</span>
        </div>
        {tab.statement && (
          /<\/?[a-z][\s\S]*>/i.test(tab.statement)
            ? <div className="rich-answer" style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--color-text)', ...proseWrap }} dangerouslySetInnerHTML={{ __html: bindShortWordsHtml(sanitizeHtml(tab.statement)) }} />
            : <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--color-text)', margin: 0, whiteSpace: 'pre-wrap', ...proseWrap }}>{bindShortWords(tab.statement)}</p>
        )}
        {tab.image && <img src={tab.image} alt="" onClick={() => zoomPhoto?.(tab.image!)} style={{ marginTop: 12, maxWidth: '100%', borderRadius: 14, border: '1px solid var(--color-border-medium)', cursor: zoomPhoto ? 'zoom-in' : 'default', display: 'block' }} />}
      </div>

      {events.length > 0 && (
        <Timeline events={events} onZoomPhoto={zoomPhoto}
          onZoomSolutionPhoto={role === 'teacher' ? (src, solutionId) => setPhoto({ src, solutionId }) : undefined} />
      )}
      {photo && (
        <PhotoGallery photos={[photo.src]} onClose={() => setPhoto(null)}
          onAnnotate={teacherCanReview && solution && photo.solutionId === solution.id ? () => {
            setPhoto(null)
            setAnnotating(true)
          } : undefined} />
      )}

      {studentCanReply && (
        <div style={{ padding: 18, borderRadius: 20, background: 'rgba(var(--glass-rgb),0.96)', border: '1px solid var(--color-border-soft)' }}>
          <StudentComposer key={studentDraftKey} isFollowUp={events.length > 0} busy={busy} palette={palette}
            onSubmit={(payload, id, persisted) => onSubmitSolution!(tab.key, payload, id, studentDraftKey, persisted)}
            uploadFile={uploadAnswerFile} draftKey={studentDraftKey} />
        </div>
      )}

      {teacherCanReview && (
        <div style={{ padding: 18, borderRadius: 20, background: 'rgba(var(--glass-rgb),0.96)', border: '1px solid var(--color-border-soft)' }}>
          <TeacherComposer key={annotationKey ?? tab.key} draftKey={`${draftScope ?? 'hardReview'}:${tab.key}`} solution={solution} annotating={annotationKey !== null && annotationTask === annotationKey} setAnnotating={setAnnotating} busy={busy} onReview={p => onReview!(tab.key, p)} gift={teacherGift} giftSelected={teacherGiftSelected} />
        </div>
      )}

      {/* Подсказки-ожидание */}
      {role === 'student' && status === 'submitted' && (
        <Alert tone="info" text={t('Решение отправлено — ждём проверку преподавателя.')} />
      )}
      {status === 'completed' && (
        typeof score === 'number' ? (
          // Балл за задание = стикер: редкость фольги растёт от 1 к 5.
          <div style={{ padding: '14px 18px', borderRadius: 16, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', gap: 14 }}>
            <HoloSticker score={score} sublabel={tab.title.slice(0, 22)} size={104} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-green-text)', fontSize: 13, fontWeight: 700 }}>
                <Star size={16} fill="currentColor" /> {t('Задание принято')} · {score}/5
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-green-text)', opacity: 0.85, marginTop: 4 }}>
                {role === 'student' ? `${t('Стикер')} «${t(tierOf(score).name)}» ${t('добавлен в коллекцию')}` : `${t('Ученик получил стикер')} «${t(tierOf(score).name)}»`}
              </div>
            </div>
          </div>
        ) : (
          <Alert tone="success" title={`${t('Задание принято')}.`} />
        )
      )}
      {role === 'teacher' && status === 'returned' && (
        <Alert tone="info" text={t('Возвращено — ждём новое решение ученика.')} />
      )}
      {role === 'teacher' && status === 'in_progress' && (
        <Alert tone="info" text={t('Ученик ещё не присылал решение по этому заданию.')} />
      )}
    </div>
  )
}
