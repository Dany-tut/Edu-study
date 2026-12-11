import OpticalText from '../components/OpticalText'
import { NotesWithReveals } from '../components/AnswerReveal'
import LessonAskCard from '../components/LessonAskCard'
import { splitServiceParas } from '../lib/lessonServiceParas'
import LessonTranscriptPanel from '../components/LessonTranscriptPanel'
import { RecapSummary, SelfCheck } from '../components/LessonRecapBlocks'
import MarqueeText from '../components/MarqueeText'
import { playbackPlan } from '../lib/lessonMontage'
import { editFor, mergePlan, playerClips } from '../lib/lessonEdit'
import { useNow } from '../lib/useNow'
import { textFadeStyle } from '../lib/textFades'
import { homeworkNeedsVideo, homeworkTimeLocked } from '../lib/homeworkAccess'
import { publishVideoWatch } from '../store/studentDataStore'
import { SubjectMark } from '../components/icons/SubjectMark'
import { useState, useRef, useEffect, useLayoutEffect, useCallback, Suspense, lazy } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronLeft, Play, NotebookPen, FileText,
  FolderOpen, GraduationCap, Download, ExternalLink, ChevronDown, Calendar,
  ChevronRight, Clock, Lock, CheckCircle2, RotateCcw, Star, ALargeSmall,
} from '../components/icons/appIcons'
import ScrollFade from '../components/ScrollFade'
import { useDashboard } from '../store/dashboardStore'
import { findLessonById, getExtraHomeworks, getLessonDetail, type LessonHomework } from '../data/lessonContent'
import { extraHwLabel, hwRef } from '../lib/extraHomework'
import { downloadLessonFile, downloadLessonFilesZip, formatFileSize, isBundlableFile, isLinkFile, type LessonFile } from '../lib/lessonFiles'
import { useStudentData } from '../store/studentDataStore'
import { useIsDesktop } from '../lib/useIsDesktop'
import type { LessonVideoHandle } from '../components/LessonVideoPlayer'
import LessonRecordingView from '../components/LessonRecordingView'
import { getSubject, ICON_GAP } from '../lib/subjects'
import {
  emptyWatch, loadVideoWatch, saveVideoWatch, withCompletion, type VideoWatch,
} from '../lib/videoProgress'
import { earnSticker } from '../lib/seasonStickers'
import VideoStickerCard, { videoStickerRef } from '../components/season/video/VideoStickerCard'
import { LessonSnow } from '../components/season/video/PlayerSkin'
import { useNewYearSkin } from '../components/season/video/useNewYearSkin'
import { lessonStudyProgress } from '../lib/lessonStudyProgress'
import { getLessonScheduleState, lessonScheduleDate } from '../lib/lessonStatus'
import { useStudentTz } from '../lib/studentTz'
import { useLang } from '../lib/i18n'
import { ownerStudentIdFor } from '../store/studentDataStore'
import type { CourseReaction } from '../data/mockData'
import { EMOJI_STEPS } from '../components/homeworkSteps'
import { useT, useTc } from '../lib/i18n'
import { tidyProse, proseWrap, proseLines, balancedWrap } from '../lib/typography'
import Prose from '../components/Prose'
import AccountingFileLinks from '../components/AccountingFileLinks'
import KonspektPara, { KonspektLeadSection } from '../components/konspekt/KonspektBlocks'
import KonspektToc from '../components/konspekt/KonspektToc'
import KonspektNav from '../components/konspekt/KonspektNav'
import { PLATFORM } from '../lib/platform'
import { parseKonspekt, konspektToc, leadSection, headingId } from '../lib/konspekt'
import { courseLeadStyle } from '../lib/konspektLeadStyle'
import ImageZoom from '../components/ImageZoom'
import Model3DFigure from '../components/Model3DFigure'
import { isModelRef } from '../lib/models3d/registry'
import { isLabRef } from '../lib/excelLab/embed'
// Живые блоки курса «Бухгалтерия» — отдельным чанком: нужны только там, где они есть.
const ExcelLabFigure = lazy(() => import('../components/excelLab/ExcelLabFigure'))
// Окно «Какой у вас Excel?» в первом уроке курса «Бухгалтерия» (концепт Figma стр. 28).
const FirstLessonExcelPrompt = lazy(() => import('../components/excelLab/ExcelVersion').then(m => ({ default: m.FirstLessonExcelPrompt })))
/** Первый урок курса «Бухгалтерия»: в нём один раз спрашиваем версию Excel. */
const FIRST_ACC_LESSON = 'acc-ru-0'
import GlossedText from '../components/GlossedText'
import { setVoiceScene, clearVoiceScene } from '../lib/speech'
import { resolveSubjectPalette } from '../lib/subjects'
import { useTheme } from '../store/themeStore'
import { MOBILE_TOP_INSET, MOBILE_PILL_H } from '../lib/mobileTokens'
import { useSwipeBack } from '../lib/useSwipeBack'
import { useScreenBack } from '../lib/useScreenBack'
import { lessonNo } from '../lib/lessonNumber'

/** «1 файл / 2 файла / 5 файлов». */
function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

function renderHighlightedParagraph(text: string, reactionId?: string, activeReactionId?: string | null, reactions: CourseReaction[] = []) {
  // No reaction tag — render plain text, no wrapper. Other paragraphs in the
  // conspect never need the inline-flex pill, so they stay unchanged.
  if (!reactionId) return <Prose text={text} />

  const reaction = reactions.find(item => item.id === reactionId)
  if (!reaction) return <Prose text={text} />

  const highlightText = reaction.equation
  // Склейку коротких слов делаем ПОСЛЕ поиска уравнения: неразрывный пробел
  // внутри текста сбил бы indexOf по исходной строке.
  const matchIndex = text.indexOf(highlightText)
  if (matchIndex === -1) return <Prose text={text} />

  const before = <Prose text={text.slice(0, matchIndex)} />
  const after = <Prose text={text.slice(matchIndex + highlightText.length)} />
  const isActive = reactionId === activeReactionId

  // The wrapper span is ALWAYS rendered (with the same inline-flex + padding)
  // regardless of `isActive`. Toggling its presence used to grow/shrink the
  // line height and visibly jerk the paragraph when the highlight faded. Now
  // only the background overlay's opacity animates.
  return (
    <>
      {before}
      <span
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          padding: '2px 10px',
          borderRadius: 12,
          overflow: 'hidden',
          isolation: 'isolate',
          verticalAlign: 'baseline',
        }}
      >
        <motion.span
          // Key off isActive so re-opening the reaction restarts the fade-in.
          key={`${reactionId}-${isActive ? 'on' : 'off'}`}
          initial={{ opacity: isActive ? 0 : 1, scaleX: isActive ? 0.1 : 1 }}
          animate={{ opacity: isActive ? 1 : 0, scaleX: 1 }}
          transition={{
            opacity: { duration: isActive ? 0.4 : 1.2, ease: [0.22, 1, 0.36, 1] },
            scaleX: { duration: isActive ? 0.6 : 0, ease: [0.22, 1, 0.36, 1] },
          }}
          style={{
            position: 'absolute',
            inset: 0,
            transformOrigin: 'left center',
            borderRadius: 12,
            background: 'rgba(var(--accent-rgb), 0.42)',
            boxShadow: 'inset 0 0 0 1px rgba(var(--accent-rgb), 0.18)',
            zIndex: 0,
          }}
        />
        <span
          style={{
            position: 'relative',
            zIndex: 1,
          }}
        >
          {highlightText}
        </span>
      </span>
      {after}
    </>
  )
}

/**
 * Ширина листа со схемой — одна на все иллюстрации урока.
 *
 * Схемы рисуются под своё содержимое: таблица из трёх колонок выходит на 320
 * px, из семи — на 680, и в конспекте они шли каждая своего размера. Рядом это
 * читается не как «разные схемы», а как «вёрстка поехала»: соседние листы
 * бумаги разной ширины, у одного буквы вдвое крупнее, чем у другого. Поэтому
 * лист всегда одной ширины, а рисунок растягивается до неё — SVG масштабируется
 * без потерь, и мелкая таблица заодно становится читаемой.
 */
const FIGURE_W = 680

/**
 * Иллюстрация конспекта — абзац, у которого задан `image`.
 *
 * Картинка нарисована как «лист бумаги» со светлым фоном (см. svgSheet.ts), в
 * тёмной теме её нельзя класть на прозрачный фон вплотную: получается яркое
 * пятно с рваным краем. Поэтому лист сидит в собственной рамке с полем.
 *
 * По нажатию открывается на весь экран с масштабом (ImageZoom): схемы письма и
 * таблицы форм в ширину колонки конспекта читаемы на мониторе, но не на
 * телефоне — там лист 640 ужимается до ~300 px и подписи до 5 px.
 */
function TheoryFigure({ src, caption, scale = 1 }: { src: string; caption?: string; scale?: number }) {
  const t = useT()
  const [zoom, setZoom] = useState(false)
  // 3D-модель едет тем же маркером, что картинка, но рисуется своей сценой.
  if (isModelRef(src)) return <Model3DFigure src={src} caption={caption} scale={scale} maxWidth={FIGURE_W} />
  // Живой блок курса «Бухгалтерия» (разбор формулы, тренажёр, способы решения):
  // данные лежат внутри той же картинки, старые сборки видят просто схему.
  if (isLabRef(src)) return <Suspense fallback={null}><ExcelLabFigure src={src} caption={caption} /></Suspense>
  return (
    <>
      <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button data-hover="layer"
          className="theory-figure"
          onClick={() => setZoom(true)}
          aria-label={caption ? t('Увеличить схему: ') + caption : t('Увеличить схему')}
          style={{
            padding: 10, borderRadius: 16, cursor: 'zoom-in',
            border: '1px solid var(--color-border-soft)',
            background: 'rgba(255,255,255,0.9)',
            // Лист одной ширины у всех схем урока (см. FIGURE_W), по центру
            // колонки. На узком экране его держит maxWidth: 100%.
            display: 'block', width: '100%', maxWidth: FIGURE_W, margin: '0 auto',
          }}
        >
          <img src={src} alt={caption ?? ''} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 8 }} />
        </button>
        {caption && (
          // Подпись не шире самой схемы: длинная переносится в две строки,
          // а не тянется за края листа.
          <figcaption style={{ fontSize: 13 * scale, lineHeight: 1.5, color: 'var(--color-muted)', textAlign: 'center', width: '100%', maxWidth: FIGURE_W, margin: '0 auto', boxSizing: 'border-box', padding: '0 12px', ...balancedWrap }}>
            <Prose text={caption} />
          </figcaption>
        )}
      </figure>
      <ImageZoom src={zoom ? src : null} caption={caption} onClose={() => setZoom(false)} />
    </>
  )
}

/**
 * Крупный кегль конспекта.
 *
 * ЗАЧЕМ. Урок читают и с ноутбука в метро, и с телевизора на занятии, и вдвоём
 * с экрана — 15 px хватает не всем и не всегда. Системный зум браузера тут не
 * помощник: он растягивает вместе с текстом всю сетку кабинета, и колонка
 * конспекта уезжает за край.
 *
 * ПОЧЕМУ ТУМБЛЕР, А НЕ ПОЛЗУНОК. Промежуточные ступени никто не выбирает: либо
 * «мне мелко», либо «нормально». Два состояния — одна кнопка без меню.
 *
 * Выбор живёт в localStorage: кому нужен крупный текст, нужен он в каждом
 * уроке, а не до первой перезагрузки.
 */
const BIG_TEXT_KEY = 'lesson_big_text'

function useBigText() {
  const [big, setBig] = useState(() => {
    try { return localStorage.getItem(BIG_TEXT_KEY) === '1' } catch { return false }
  })
  const toggle = () => setBig(v => {
    try { localStorage.setItem(BIG_TEXT_KEY, v ? '0' : '1') } catch { /* приватный режим — переживём */ }
    return !v
  })
  // 1.25 (16px → 20px). Было 1.6, но колонка конспекта теперь 40em: она растёт
  // вместе с кеглем, и ×1.6 давал бы ~38 знаков в строке (решение Дани 28.11.2026).
  return { big, scale: big ? 1.25 : 1, toggle }
}

// ── Плитки файлов урока ──────────────────────────────────────────────────────
//
// Файл настоящий: учитель загружает его в Конструкторе, он лежит в бакете
// lesson-materials, а урок хранит путь (см. lib/lessonFiles). Плитка без файла
// НЕактивна — приглушена, не нажимается, подписана «файл не прикреплён».
// Раньше все три плитки всегда выглядели рабочими и по клику отдавали PDF,
// который тут же генерировался в JS.

/** Цвет значка по расширению — чтобы pdf, doc и картинка различались взглядом. */
function fileChipGradient(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  if (ext === 'pdf') return 'linear-gradient(135deg, #FF8A8A, #D93A3A)'
  if (ext === 'doc' || ext === 'docx' || ext === 'txt') return 'linear-gradient(135deg, #6EC6FF, #2D6BE0)'
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') return 'linear-gradient(135deg, #6EE7A0, #1E9E63)'
  if (ext === 'ppt' || ext === 'pptx') return 'linear-gradient(135deg, #FFB86E, #E07B1E)'
  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') return 'var(--grad-purple)'
  return 'linear-gradient(135deg, #A8B0C0, #6B7280)'
}

/** Метка на значке: расширение файла, а не всегда «PDF». */
function fileChipLabel(name: string): string {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toUpperCase() : ''
  return ext && ext.length <= 4 ? ext : 'ФАЙЛ'
}

/** Общая коробка плитки: один вид у активной и неактивной, разница — в цвете. */
function tileStyle(active: boolean, open: boolean): React.CSSProperties {
  return {
    gap: 10,
    padding: '10px 12px',
    borderRadius: 14,
    background: active ? 'rgba(var(--glass-rgb), 0.96)' : 'var(--color-bg-2)',
    border: open ? '1px solid rgba(var(--accent-rgb), 0.4)' : '1px solid var(--color-border-soft)',
    boxShadow: active ? '0 2px 12px rgba(0,0,0,0.05)' : 'none',
    minHeight: 56,
    cursor: active ? 'pointer' : 'default',
    opacity: active ? 1 : 0.6,
  }
}

/** Выпадашка плитки. По умолчанию открывается ВВЕРХ: плитки стоят в самом низу
 *  урока, и список файлов, падающий вниз, уезжал за край страницы. Вниз —
 *  только когда сверху места нет (короткий урок, плитки сразу под шапкой:
 *  список тогда уезжал ЗА ВЕРХ экрана и был не виден вовсе). */
function tileDropdownStyle(up: boolean): React.CSSProperties {
  return {
    position: 'absolute',
    ...(up ? { bottom: 'calc(100% + 8px)' } : { top: 'calc(100% + 8px)' }),
    left: 0,
    right: 0,
    zIndex: 50,
    padding: 8,
    borderRadius: 16,
    // Как у остальных выпадающих меню Искры (меню профиля, выбор курса):
    // непрозрачный фон — текст урока под списком не просвечивает, — тонкая
    // граница и общий токен тени поднятого слоя (обе темы).
    background: 'var(--color-bg-input)',
    border: '1px solid var(--color-border)',
    boxShadow: 'var(--shadow-4)',
  }
}

/** Строка файла внутри выпадашки: значок с расширением, имя, размер, скачать. */
function FileRow({ file, onDone }: { file: LessonFile; onDone: () => void }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)

  async function click() {
    if (busy) return
    setBusy(true); setErr(false)
    try {
      await downloadLessonFile(file)
      onDone()
    } catch {
      setErr(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      onClick={click}
      className="flex items-center w-full cursor-pointer"
      style={{ gap: 10, padding: 10, borderRadius: 12, border: 'none', background: 'transparent', textAlign: 'left', opacity: busy ? 0.6 : 1 }}
      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-bg-3)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
    >
      <div
        style={{
          width: 32, height: 32, borderRadius: 9, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: fileChipGradient(file.name), fontSize: 10, fontWeight: 800,
          letterSpacing: '0.04em', color: '#fff',
        }}
      >
        {isLinkFile(file) ? 'URL' : fileChipLabel(file.name)}
      </div>
      <span className="min-w-0" style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{file.name}</span>
        {(err || file.size > 0) && (
          <span style={{ display: 'block', fontSize: 11, color: err ? 'var(--color-red-text)' : 'var(--color-text-4)' }}>
            {err ? t('не удалось скачать') : formatFileSize(file.size)}
          </span>
        )}
      </span>
      {file.url && !file.url.startsWith('/')
        ? <ExternalLink size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
        : <Download size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />}
    </button>
  )
}

/** «Скачать все» — последней строкой списка, в стиле строк файлов: один zip
 *  с файлами урока (внешние ссылки в архив не попадают). Прогресс и ошибка —
 *  во второй строке, как у отдельного файла. */
function DownloadAllRow({ files, archiveTitle, onDone }: { files: LessonFile[]; archiveTitle: string; onDone: () => void }) {
  const t = useT()
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [err, setErr] = useState(false)
  const total = files.reduce((sum, f) => sum + (f.size || 0), 0)
  const busy = progress !== null

  async function click() {
    if (busy) return
    setErr(false); setProgress([0, files.length])
    try {
      await downloadLessonFilesZip(files, archiveTitle, (done, all) => setProgress([done, all]))
      onDone()
    } catch {
      setErr(true)
    } finally {
      setProgress(null)
    }
  }

  return (
    <button
      onClick={click}
      className="flex items-center w-full cursor-pointer"
      style={{ gap: 10, padding: 10, borderRadius: 12, border: 'none', borderTop: '1px solid var(--color-border-soft)', background: 'transparent', textAlign: 'left', opacity: busy ? 0.6 : 1 }}
      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-bg-3)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent' }}
    >
      <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-purple-soft)', color: 'var(--color-accent)' }}>
        <FolderOpen size={16} strokeWidth={2} />
      </div>
      <span className="min-w-0" style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{t('Скачать все')}</span>
        <span style={{ display: 'block', fontSize: 11, color: err ? 'var(--color-red-text)' : 'var(--color-text-3)' }}>
          {err ? t('не удалось скачать')
            : busy ? `${t('собираем архив')} · ${progress![0]} / ${progress![1]}`
            : [`${files.length} ${plural(files.length, t('файл'), t('файла'), t('файлов'))}`, formatFileSize(total)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <Download size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
    </button>
  )
}

/** Рабочая тетрадь / Конспект — ровно один файл. Клик скачивает его; без файла
 *  плитка неактивна. */
function DownloadTile({ icon: Icon, label, file }: { icon: typeof NotebookPen; label: string; file?: LessonFile }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)
  const active = Boolean(file)

  async function click() {
    if (!file || busy) return
    setBusy(true); setErr(false)
    try { await downloadLessonFile(file) } catch { setErr(true) } finally { setBusy(false) }
  }

  return (
    <motion.button
      whileHover={active ? { y: -2 } : undefined}
      whileTap={active ? { scale: 0.99 } : undefined}
      disabled={!active}
      onClick={click}
      className="flex items-center w-full lesson-tile"
      style={{ ...tileStyle(active, false), opacity: active ? (busy ? 0.7 : 1) : 0.6 }}
      title={file?.name}
    >
      <div
        style={{
          width: 30, height: 30, borderRadius: 9, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: active ? 'var(--color-purple-soft)' : 'var(--color-bg-3)',
          color: active ? 'var(--color-accent)' : 'var(--color-text-4)',
        }}
      >
        <Icon size={16} strokeWidth={1.9} />
      </div>
      <div className="flex-1 min-w-0" style={{ textAlign: 'left' }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: active ? 'var(--color-text)' : 'var(--color-text-3)', lineHeight: 1.2, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{label}</p>
        <p style={{ fontSize: 11, color: err ? 'var(--color-red-text)' : 'var(--color-text-4)', marginTop: 1, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
          {!active ? t('файл не прикреплён')
            : err ? t('не удалось скачать')
            : busy ? t('загружаем…')
            : isLinkFile(file!) ? `${file!.name} · ${t('открыть')}`
            : [fileChipLabel(file!.name), formatFileSize(file!.size), file!.url ? t('открыть') : t('скачать')].filter(Boolean).join(' · ')}
        </p>
      </div>
      {active && (file!.url
        ? <ExternalLink size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
        : <Download size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />)}
    </motion.button>
  )
}

/** «Материалы» — список справочных файлов в выпадашке. Без файлов неактивна. */
function MaterialsTile({ materials, archiveTitle }: { materials: LessonFile[]; archiveTitle: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(true)
  const ref = useRef<HTMLDivElement>(null)
  const active = materials.length > 0

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Куда открывать список: считаем ПЕРЕД показом, по месту над плиткой.
  function toggle() {
    if (!active) return
    if (!open) {
      const top = ref.current?.getBoundingClientRect().top ?? 0
      const need = Math.min(300, materials.length * 52 + 16) + 16
      // Вверх — по умолчанию; вниз только когда ТОЧНО померили и места нет.
      // 100px — высота плавающей шапки, под неё список тоже прятать нельзя.
      // Нулевой top (элемент ещё не в потоке) не считаем за «места нет»:
      // иначе список падал бы вниз именно там, где просили вверх.
      setUp(!(top > 0 && top - 100 < need))
    }
    setOpen(o => !o)
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <motion.button
        whileHover={active ? { y: -2 } : undefined}
        whileTap={active ? { scale: 0.99 } : undefined}
        disabled={!active}
        onClick={toggle}
        className="flex items-center w-full lesson-tile"
        style={tileStyle(active, open)}
      >
        <div
          style={{
            width: 30, height: 30, borderRadius: 9, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: active ? 'var(--color-purple-soft)' : 'var(--color-bg-3)',
            color: active ? 'var(--color-accent)' : 'var(--color-text-4)',
          }}
        >
          <FolderOpen size={16} strokeWidth={2} />
        </div>
        <div className="flex-1 min-w-0" style={{ textAlign: 'left' }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: active ? 'var(--color-text)' : 'var(--color-text-3)', lineHeight: 1.2 }}>{t('Материалы')}</p>
          <p style={{ fontSize: 11, color: 'var(--color-text-4)', marginTop: 1 }}>
            {active ? `${materials.length} ${plural(materials.length, t('файл'), t('файла'), t('файлов'))}` : t('файлы не прикреплены')}
          </p>
        </div>
        {active && (
          <ChevronDown
            size={16}
            // Шеврон смотрит туда, куда откроется список (вверх — по
            // умолчанию), а в открытом — в обратную сторону: «свернуть».
            style={{ color: 'var(--color-text-3)', flexShrink: 0, transform: (up ? !open : open) ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}
          />
        )}
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: up ? 8 : -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: up ? 8 : -8, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            style={tileDropdownStyle(up)}
          >
            <ScrollFade maxHeight={300} bg="var(--color-bg-input)" overlayScrollbar>
              {materials.map(m => (
                <FileRow key={m.id} file={m} onDone={() => setOpen(false)} />
              ))}
              {materials.filter(isBundlableFile).length >= 2 && (
                <DownloadAllRow files={materials.filter(isBundlableFile)} archiveTitle={archiveTitle} onDone={() => setOpen(false)} />
              )}
            </ScrollFade>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// Reads persisted homework progress to decide whether the hard level is
// unlocked. Mirrors the score logic in HomeworkFlow (basic completed + score
// at or above the recommendation threshold).
function readBasicProgress(lessonId: string, homework: LessonHomework): { unlocked: boolean; score: number } {
  const questions = homework.levels.find(l => l.id === 'basic')?.questions ?? []
  if (questions.length === 0) return { unlocked: false, score: 0 }
  try {
    const raw = window.localStorage.getItem(`student-dashboard:homework:${lessonId}`)
    if (!raw) return { unlocked: false, score: 0 }
    const answers = (JSON.parse(raw)?.basicAnswers ?? {}) as Record<string, string>
    const answered = questions.filter(q => answers[q.id]).length
    const correct = questions.filter(q => answers[q.id] === q.correctOptionId).length
    const score = Math.round((correct / questions.length) * 100)
    const completed = answered === questions.length
    return { unlocked: completed && score >= homework.recommendationScore, score }
  } catch {
    return { unlocked: false, score: 0 }
  }
}

function HomeworkCard({ lessonId, homework, onOpen, title, videoRequired = false, timeLocked = false, recording = false }: { lessonId: string; homework: LessonHomework; onOpen: () => void; title?: string; videoRequired?: boolean; timeLocked?: boolean; recording?: boolean }) {
  const t = useT()
  const [{ unlocked, score }, setProgress] = useState(() => readBasicProgress(lessonId, homework))
  const assessment = useDashboard(s => s.lessonAssessments[lessonId])
  // Which row is hovered, if any. The hovered row becomes the highlighted white
  // card and the other collapses to a purple strip.
  const [hovered, setHovered] = useState<'base' | 'hard' | null>(null)

  // Re-read progress whenever the card is shown for a (possibly) different
  // lesson — the score lives in localStorage, updated by HomeworkFlow.
  useEffect(() => {
    setProgress(readBasicProgress(lessonId, homework))
  }, [lessonId, homework])

  // "Домашка" is always the default highlighted row — the hard level only
  // becomes available (unlocked) after 80+, but never auto-steals the highlight.
  // Hovering an openable row promotes it to the white card, except hovering a
  // locked hard row leaves the homework highlight untouched.
  const basicSubmitted = !!assessment
  // hasHardLevel === false → у ДЗ нет сложных заданий, строку «Сложный уровень»
  // не показываем вообще (иначе она ведёт в пустой уровень).
  const hasHardLevel = homework.hasHardLevel !== false
  const hardUnlocked = hasHardLevel && (unlocked || (assessment?.score != null && assessment.score >= 80) || !!assessment?.hardAvailable)

  const defaultActive: 'base' | 'hard' | null = basicSubmitted
    ? (hardUnlocked ? 'hard' : null)
    : 'base'
  const active: 'base' | 'hard' | null =
    hovered && !(hovered === 'hard' && !hardUnlocked) ? hovered : defaultActive
  const hardStatus = hasHardLevel ? assessment?.hardStatus : undefined

  const hardIcon = hardStatus === 'completed' ? CheckCircle2
    : hardStatus ? GraduationCap
    : hardUnlocked ? GraduationCap : Lock
  const hardIconSize = (!hardUnlocked && !hardStatus) ? 18 : 20

  const rows = [
    { id: 'base' as const, icon: timeLocked || videoRequired ? Lock : GraduationCap, iconSize: 20, title: timeLocked ? t(recording ? 'ДЗ откроется вместе с записью' : 'ДЗ откроется после урока') : videoRequired ? t('Откроется после просмотра 90% записи') : title ?? t('Домашка') },
    ...(hardUnlocked || hardStatus ? [{ id: 'hard' as const, icon: hardIcon, iconSize: hardIconSize, title: t('Сложный уровень') }] : []),
  ]
  const basicEstimatedTime = homework.levels.find(level => level.id === 'basic')?.estimatedMinutes
  // Только базовая домашка → в карточке одна строка, и она должна ровно
  // совпадать по высоте с плитками материалов (56px), иначе ряд едет.
  const singleRow = rows.length === 1

  const hardStatusLabel =
    hardStatus === 'submitted' ? { icon: Clock,     text: t('На проверке'), color: 'var(--color-peach-text)' } :
    hardStatus === 'returned'  ? { icon: RotateCcw, text: t('Возвращён'),   color: 'var(--color-yellow-text)' } :
    hardStatus === 'completed' ? { icon: Star,      text: t('Сдан'),        color: 'var(--color-green-text)' } :
    null

  return (
    <div
      className="flex flex-col"
      style={{
        position: 'relative',
        height: singleRow ? 56 : undefined,
        minHeight: singleRow ? 56 : 92,
        padding: singleRow ? 6 : 8,
        gap: 6,
        borderRadius: singleRow ? 16 : 20,
        background: 'var(--grad-purple)',
        boxShadow: '0 12px 28px rgba(var(--accent-rgb), 0.28)',
      }}
    >
      {rows.map(({ id, icon: Icon, iconSize, title }) => {
        const isActive = active === id
        const locked = timeLocked || videoRequired || (id === 'hard' && !hardUnlocked && !hardStatus)
        const solidWhite = isActive && !locked
        const faintWash = (locked && hovered === id) || (id === 'base' && (unlocked || basicSubmitted) && hovered === 'base')
        const hasExtra = (id === 'base' && basicSubmitted) || (id === 'hard' && !!hardStatusLabel)
        return (
          <motion.button
            key={id}
            disabled={locked}
            whileTap={locked ? undefined : { scale: 0.99 }}
            onClick={() => { if (!locked) onOpen() }}
            onMouseEnter={() => setHovered(id)}
            onMouseLeave={() => setHovered(null)}
            className="flex items-center w-full"
            style={{
              height: singleRow ? '100%' : isActive ? 46 : hasExtra ? 40 : 24,
              flexShrink: 0,
              gap: 12,
              padding: singleRow ? '0 12px' : '0 16px',
              borderRadius: 12,
              border: 'none',
              textAlign: 'left',
              cursor: locked ? 'not-allowed' : 'pointer',
              background: solidWhite ? 'var(--color-surface)' : faintWash ? 'rgba(255,255,255,0.12)' : 'transparent',
              color: solidWhite ? 'var(--color-text)' : '#fff',
              boxShadow: solidWhite ? '0 2px 12px rgba(0,0,0,0.10)' : 'none',
              transition: 'background 0.22s ease, box-shadow 0.22s ease, color 0.22s ease, height 0.22s ease',
            }}
          >
            <Icon size={iconSize} strokeWidth={1.9} style={{ flexShrink: 0 }} />
            <span className="flex-1 min-w-0" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
              {title}
            </span>
            {id === 'base' && basicSubmitted && (
              <span
                className="inline-flex items-center"
                style={{
                  gap: 4,
                  flexShrink: 0,
                  fontSize: 12,
                  fontWeight: 700,
                  color: solidWhite ? 'var(--color-accent)' : 'rgba(255,255,255,0.92)',
                  background: solidWhite ? 'rgba(var(--accent-rgb), 0.10)' : 'rgba(255,255,255,0.18)',
                  borderRadius: 8,
                  padding: '2px 8px',
                }}
              >
                {assessment.score}%
              </span>
            )}
            {id === 'base' && !basicSubmitted && basicEstimatedTime != null && solidWhite && (
              <span
                className="inline-flex items-center"
                style={{ gap: 4, flexShrink: 0, fontSize: 12, fontWeight: 700, color: 'var(--color-accent)' }}
              >
                <Clock size={14} />
                ~{basicEstimatedTime} {t('мин')}
              </span>
            )}
            {id === 'base' && !basicSubmitted && (unlocked || basicSubmitted) && !isActive && (
              <CheckCircle2 size={16} strokeWidth={2} style={{ flexShrink: 0, opacity: 0.85 }} />
            )}
            {id === 'hard' && hardStatusLabel && (
              <span
                className="inline-flex items-center"
                style={{
                  gap: 4,
                  flexShrink: 0,
                  fontSize: 12,
                  fontWeight: 700,
                  color: solidWhite ? hardStatusLabel.color : 'rgba(255,255,255,0.92)',
                  background: solidWhite ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.18)',
                  borderRadius: 8,
                  padding: '2px 8px',
                }}
              >
                <hardStatusLabel.icon size={13} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                {hardStatusLabel.text}
              </span>
            )}
            {isActive && !locked && <ChevronRight size={20} style={{ flexShrink: 0 }} />}
          </motion.button>
        )
      })}

      <AnimatePresence>
        {!unlocked && hovered === 'hard' && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none"
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: 0,
              right: 0,
              zIndex: 60,
              padding: '12px 14px',
              borderRadius: 14,
              background: 'rgba(22,14,44,0.94)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              boxShadow: 'var(--shadow-4)',
              color: '#fff',
            }}
          >
            <div className="flex items-center" style={{ gap: 8, marginBottom: 4 }}>
              <Lock size={14} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>{t('Сложный уровень')}</span>
            </div>
            <p style={{ fontSize: 12, fontWeight: 500, lineHeight: 1.45, color: 'rgba(255,255,255,0.82)' }}>
              {t('Задание с проверкой преподавателем. Откроется, когда сдашь базовый уровень на')} {homework.recommendationScore}+ {t('баллов.')}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Слот плеера, пока записи нет: до «Запись доступна с» или пока живой урок
 *  ждёт ссылку от учителя. Той же рамки, что и плеер, — страница не прыгает,
 *  когда запись появится. */
function RecordingPlaceholder({ opensAt }: { opensAt: number | null }) {
  const t = useT()
  const tz = useStudentTz(s => s.tz)
  const lang = useLang(s => s.lang)
  const when = opensAt == null ? '' : new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: tz,
  }).format(opensAt)
  return (
    <section role="status" style={{
      aspectRatio: '16 / 9', maxHeight: 420, width: '100%', borderRadius: 24, padding: 24,
      background: 'rgba(var(--glass-rgb), 0.96)', border: '1px solid var(--color-border-soft)', boxShadow: 'var(--shadow-2)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, textAlign: 'center',
    }}>
      <span aria-hidden style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--color-bg-3)', color: 'var(--color-muted)', display: 'grid', placeItems: 'center' }}>
        {opensAt == null ? <Clock size={22} /> : <Lock size={22} />}
      </span>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.3, textWrap: 'balance' }}>
        {opensAt == null ? t('Запись готовится') : `${t('Запись откроется')} ${when}`}
      </h2>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)', lineHeight: 1.4, maxWidth: 320, textWrap: 'balance' }}>
        {opensAt == null ? t('Урок завершён. Запись появится здесь, как только учитель её добавит.') : t('Домашка откроется после просмотра 90% записи.')}
      </p>
    </section>
  )
}

export default function LessonPage() {
  const accessNow = useNow()
  const t = useT()
  // tContent, а не tc: ниже `tc` — переменная таймкода в map.
  const { tc: tContent } = useTc()
  const isDesktop = useIsDesktop()
  const courseReactions = useStudentData(s => s.courseReactions)
  // Курсы ученика — по ним урок узнаёт свой предмет (lesson.subject хранит
  // short_id курса, а не название предмета).
  const courses = useStudentData(s => s.subjects)
  const currentLessonId = useDashboard(s => s.currentLessonId)
  const closeLesson = useDashboard(s => s.closeLesson)
  // Свайп от левого края = кнопка «Назад» (жест живёт только на тач-экранах).
  useSwipeBack(closeLesson, !isDesktop)
  // Тот же шаг для системной «Назад» (Android) — общий стек overlayStack.
  useScreenBack('lesson', closeLesson)
  const openHomework = useDashboard(s => s.openHomework)
  // Сдана ли работа урока: по ней открывается «Разбор после сдачи» в конспекте.
  const workAssessment = useDashboard(s => (currentLessonId ? s.lessonAssessments[currentLessonId] : undefined))
  const highlightReactionId = useDashboard(s => s.highlightReactionId)
  const clearHighlightReaction = useDashboard(s => s.clearHighlightReaction)
  // When the page is scrolled, the Back/title/date row docks onto the topbar
  // line (sticky), the title slides left next to Back, the date stays right.
  const docked = useDashboard(s => s.lessonScrolled)
  // `lessonScrolled` ставит onScroll контейнера дашборда (scrollTop>64). На части
  // мобильных браузеров (напр. Яндекс на Android) этот onScroll не срабатывает:
  // потоковая пилюля с названием уезжает вверх, а фиксированный двойник не
  // появляется — и урока сверху не видно. Дублируем триггер локально
  // IntersectionObserver'ом по сентинелу у верха: он ловит прокрутку и окна, и
  // контейнера, независимо от того, какой элемент реально скроллится. Глобальный
  // lessonScrolled (сайдбар, ДЗ) НЕ трогаем — только шапка урока.
  const [scrolledPast, setScrolledPast] = useState(false)
  const headerSentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = headerSentinelRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      ([entry]) => setScrolledPast(!entry.isIntersecting),
      { rootMargin: '-64px 0px 0px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const titleDocked = docked || scrolledPast
  // When the top bar is mini there's room for the full date + icon; when it's
  // expanded the row is tight, so the docked date collapses to just the day.
  const topBarCompact = useDashboard(s => s.topBarCompact)
  // Viewport edges of the centred top bar, reported by the Sidebar — lets the
  // docked title cap its width so it keeps a gap to the bar instead of sliding
  // under it.
  const topBarBox = useDashboard(s => s.topBarBox)

  const { big, scale, toggle: toggleBig } = useBigText()
  // Конспект на экране — показываем его кнопки на телефонах и айпаде (KonspektNav).
  const notesRef = useRef<HTMLElement>(null)
  const nySkin = useNewYearSkin()
  // Палитра предмета для разбора слов в конспекте — литеральным цветом, а не
  // переменной темы: подсветка слова строится конкатенацией (`${accent}22`).
  const { dark } = useTheme()

  // Диктор этого урока: на автовыборе голос закреплён за занятием, а не за
  // языком, — соседние уроки звучат разными людьми (см. lib/speech.ts).
  useEffect(() => {
    const scene = currentLessonId ? `lesson:${currentLessonId}` : ''
    setVoiceScene(scene)
    return () => clearVoiceScene(scene)
  }, [currentLessonId])

  // Позиция и длина ролика приходят из плеера раз в секунду: по ним живут часы
  // в шапке таймкодов и полоска проигранного внутри активной главы.
  const [videoTime, setVideoTime] = useState(0)
  const [videoDuration, setVideoDuration] = useState(0)
  const playerRef = useRef<LessonVideoHandle>(null)
  // Queue a one-shot reaction highlight locally so it survives clearing the
  // global navigation flag in the store.
  const [queuedHighlight, setQueuedHighlight] = useState<string | null>(null)
  const [pendingHighlight, setPendingHighlight] = useState<string | null>(null)
  const paragraphRefs = useRef<Record<string, HTMLDivElement | null>>({})
  // The docked title pill caps its width to stop 20px short of the centred top
  // bar's left edge — the same gap the widget pill keeps on the bar's right.
  const dockTitleRef = useRef<HTMLDivElement>(null)
  const [dockTitleMax, setDockTitleMax] = useState<number | undefined>(undefined)

  const lesson = currentLessonId ? findLessonById(currentLessonId) : null

  // ── Прогресс просмотра записи ─────────────────────────────────────────────
  // Приезжает из lesson_progress (строка `video-<урок>`) и уходит обратно
  // порциями: плеер зовёт onPersist раз в десять секунд, на паузе и на выходе.
  const [watch, setWatch] = useState<VideoWatch>(emptyWatch)
  const [watchSyncFailed, setWatchSyncFailed] = useState(false)
  const lessonKey = lesson?.id
  const lessonSubject = lesson?.subject
  useEffect(() => {
    if (!lessonKey) return
    let alive = true
    setWatch(emptyWatch())
    loadVideoWatch(ownerStudentIdFor(lessonSubject), lessonKey).then(w => { if (alive) { setWatch(w); publishVideoWatch(lessonKey, w) } })
    return () => { alive = false }
  }, [lessonKey, lessonSubject])

  const persistWatch = useCallback((next: VideoWatch) => {
    setWatch(next)
    if (!lessonKey || !lessonSubject) return
    publishVideoWatch(lessonKey, next)
    // Порог 90% (тот же, что открывает ДЗ) — стикер за просмотр записи. Выдача
    // идемпотентна по уроку, вне сезона ничего не делает и ошибки глотает:
    // учёт просмотра ниже от неё не зависит и её не ждёт.
    if (withCompletion(next).completed) void earnSticker(ownerStudentIdFor(lessonSubject), 'video', videoStickerRef(lessonKey))
    void saveVideoWatch(ownerStudentIdFor(lessonSubject), lessonKey, lessonSubject, next).then(() => setWatchSyncFailed(false)).catch(() => {
      setWatchSyncFailed(true)
      console.error('[video progress] Could not sync; local progress retained')
    })
  }, [lessonKey, lessonSubject])

  useEffect(() => {
    if (!highlightReactionId) return
    setQueuedHighlight(highlightReactionId)
    clearHighlightReaction()
  }, [highlightReactionId, clearHighlightReaction])

  // When the page opens from the reactions widget, first scroll the paragraph
  // into view, then run a short 2s inline highlight animation on the formula.
  useEffect(() => {
    if (!queuedHighlight) return
    const id = queuedHighlight
    const scroll = setTimeout(() => {
      const el = paragraphRefs.current[id]
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)

    // Let smooth scrolling settle, then start the fill animation. Remove the
    // highlight completely right after the 2s animation ends.
    const show = setTimeout(() => setPendingHighlight(id), 420)
    const hide = setTimeout(() => {
      setPendingHighlight(null)
      setQueuedHighlight(null)
    }, 2420)
    return () => {
      clearTimeout(scroll)
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [queuedHighlight, currentLessonId])
  // Cap the docked title so its right edge stays 20px clear of the top bar. The
  // pill is left-anchored (after the fixed-width Back button), so its left edge
  // doesn't move when the width is clamped — the measurement converges in one
  // pass. Recomputed whenever the bar's box, title, or dock state changes.
  useLayoutEffect(() => {
    if (!titleDocked || !topBarBox) { setDockTitleMax(undefined); return }
    const el = dockTitleRef.current
    if (!el) return
    const GAP = 10 // keep the truncated title ~10px clear of the expanded bar
    const left = el.getBoundingClientRect().left
    setDockTitleMax(Math.max(0, topBarBox.left - GAP - left))
  }, [titleDocked, topBarBox, topBarCompact, currentLessonId])

  // Досюда доходят только с найденным уроком: пока курсы едут из Supabase,
  // страницу вообще не монтируют (см. LessonLoading в DashboardPage). Так и
  // должно быть — ниже по файлу есть хуки, и «уже нашёлся» посреди жизни
  // компонента сломало бы их порядок.
  if (!lesson) {
    return (
      <div className="flex flex-col items-center justify-center" style={{ minHeight: 300, color: 'var(--color-muted)' }}>
        <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>{t('Урок не найден')}</p>
        <button data-hover="layer"
          onClick={closeLesson}
          style={{ marginTop: 12, padding: '8px 18px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'var(--color-text)', color: '#fff', fontSize: 13, fontWeight: 600 }}
        >
          <OpticalText as="iskra-button-label">{t('Назад')}</OpticalText>
        </button>
      </div>
    )
  }

  const detail = getLessonDetail(lesson)
  const date = lessonScheduleDate(lesson, 'short')
  // «В записи»: до «Запись доступна с» скрыт сам плеер, а не только ДЗ.
  const slot = lesson.kind === 'test' ? null : getLessonScheduleState(lesson, accessNow)
  const recordingOpensAt = slot?.recording && slot.startMs != null && accessNow.getTime() < slot.startMs ? slot.startMs : null
  const videoSource = recordingOpensAt == null ? detail.videoSource : undefined
  // Живой урок кончился (учитель нажал «Завершить» или прошёл конец по
  // расписанию), а ссылки нет — запись готовится. Неделю: дальше у урока
  // её, скорее всего, не будет вовсе.
  const recordingPreparing = !detail.videoSource && !!slot && !slot.recording && slot.hasEnded
    && slot.phase !== 'cancelled' && accessNow.getTime() - (slot.endMs ?? slot.startMs ?? 0) < 7 * 86_400_000

  const timecodes = detail.timecodes
  // Монтаж записи (если преподаватель его применил): что плеер пропускает и ускоряет.
  // Дёшево (два десятка пауз) и читается плеером через ref — без useMemo.
  // Конспект и «Итоги занятия» из записи — разные блоки: у итогов таймкоды.
  // Источники норм ученику не показываются, «Вопрос по уроку» — карточкой
  // под конспектом (lib/lessonServiceParas, LessonAskCard).
  const { notes, askSection } = splitServiceParas(detail.paragraphs.filter(p => p.origin !== 'recap'))
  const recapParas = detail.paragraphs.filter(p => p.origin === 'recap')
  // Смысловые блоки по жирному началу абзаца — оформление курса (Figma стр. 45).
  const leadStyle = courseLeadStyle(lesson.subject, lesson.id)
  const toc = konspektToc(notes, leadStyle)
  const leadNo = new Map(toc.map((x, i) => [x.id, i + 1]))
  // Колонка «В уроке» — только ПК; на айпаде оглавление в капсуле справа.
  const showToc = isDesktop && PLATFORM !== 'ipad' && toc.length >= 3
  // Первый абзац без лид-слова — вводный (лид): чуть крупнее и мягче.
  const leadParaId = notes.length > 2 && !notes[0].image && !notes[0].reactionId && !notes[0].text.startsWith('**') && !parseKonspekt(notes[0].text) ? notes[0].id : null
  /** Текст абзаца строками: разбор слов (языки) или Prose с формулами. */
  const renderNoteText = (text: string, key: string, style?: React.CSSProperties, reactionId?: string) => (
    <div key={key} style={{ fontSize: '1em', lineHeight: 1.6, color: 'var(--color-text)', fontWeight: 500, ...style }}>
      {/* Keep fontWeight constant — toggling weight on highlight in/out
          reflows the text. Строка списка — свой блок: отступ примера держит
          поле, а не ведущие пробелы (см. proseLines в lib/typography.ts). */}
      {proseLines(text).map(line => glossLang && !reactionId ? (
        <GlossedText key={line.key} text={tidyProse(line.text)} lang={glossLang} accent={glossAccent} subject={subjectDef?.id}
          style={{ fontSize: 'inherit', lineHeight: 'inherit', color: 'inherit', fontWeight: 'inherit', ...line.style }} />
      ) : (
        <p key={line.key} style={{ fontSize: 'inherit', lineHeight: 'inherit', color: 'inherit', fontWeight: 'inherit', ...proseWrap, ...line.style }}>
          {renderHighlightedParagraph(line.text, reactionId, pendingHighlight, courseReactions)}
        </p>
      ))}
    </div>
  )
  // Итоговый проект сдают хардом; урок без харда — сдачей базовой домашки.
  const workSubmitted = !!workAssessment?.hardStatus || (detail.homework?.hasHardLevel === false && !!workAssessment)
  const canSeek = !!detail.videoSource && ['file', 'youtube', 'rutube'].includes(detail.videoSource.kind)
  const seekTo = (sec: number) => { setVideoTime(sec); playerRef.current?.seekPaused(sec) }
  // Паузы разбора + монтаж записи (подрезка, вырезки): ролики не перекодированы,
  // плеер перепрыгивает вырезанное и сам переходит к следующему файлу склейки.
  const lessonEdit = editFor(lesson)
  const montagePlan = mergePlan(lesson.transcript && lesson.transcript.source === (lesson.videoUrl?.trim() || '') ? playbackPlan(lesson.transcript.montage) : undefined, lessonEdit)
  const recordingClips = detail.videoSource?.kind === 'file' ? playerClips(lessonEdit) : undefined

  // ── Подсветка главы идёт за плеером ───────────────────────────────────────
  // Активна та глава, чьё начало последним осталось позади. Ученик может
  // перематывать нашей шкалой — панель обязана показывать то же место, а не
  // главу, по которой когда-то кликнули. Плеер зовёт это раз в секунду.
  const onPlayerTime = (sec: number, dur: number) => {
    setVideoTime(sec)
    setVideoDuration(prev => (Math.abs(prev - dur) < 0.5 ? prev : dur))
  }

  // Предмет урока для плашки на заставке. `lesson.subject` — это short_id курса,
  // а не предмет (см. Subject.subject в mockData): раньше здесь стояло
  // «biology ? Биология : Химия», и корейский урок подписывался химией.
  // Запасной путь по `lesson.subject` — для демо-данных и старых курсов, где
  // предмет не проставлен, а short_id и есть слаг ('chemistry'): тот же приём,
  // что в trainerSubject.ts. Не опознали предмет — плашки просто нет.
  const courseSubject = courses.find(c => c.id === lesson.subject)?.subject
  const subjectDef = getSubject(courseSubject) ?? getSubject(lesson.subject)

  // ── Разбор слов прямо в конспекте ────────────────────────────────────────
  //
  // В языковом уроке правило объясняется по-русски, но сами формы — 이에요,
  // 받침, ~(으)면 — стоят в тексте как есть. До сих пор ученик мог их только
  // разглядывать: перевод и чтение лежали в заданиях, то есть ПОСЛЕ конспекта.
  // Читать правило, не зная, как звучит то, о чём оно, и переходить к заданиям
  // с этим — ровно то место, где курс теряют.
  //
  // Поэтому конспект показывается тем же разбором, что и тексты чтения: тап по
  // корейскому слову — перевод, транскрипция, озвучка и «В словарь». Русские
  // слова кликабельными не становятся — их отсекает сам разбор (см. SCRIPT
  // в lib/lexicon.ts), так что абзац не превращается в сплошную ссылку.
  //
  // Родные предметы (русский, литература) сюда не попадают: разбирать по словам
  // родной язык незачем.
  const glossLang = subjectDef?.isLanguage && !subjectDef.native ? subjectDef.langCode : undefined
  const glossAccent = resolveSubjectPalette(subjectDef?.id, dark).accent
  const videoBadge = subjectDef ? <><SubjectMark subject={subjectDef.id} size={14} />{ICON_GAP}{t(subjectDef.name)}</> : undefined

  const studyProgress = lessonStudyProgress(lesson ?? {}, { ...watch, duration: videoDuration || watch.duration })

  // Easing for the date chip's icon/month collapse — matches the top bar's own
  // expand/collapse curve so the two move in sync.
  const dateMorph = { duration: 0.38, ease: [0.32, 0.72, 0, 1] as const }

  // Shared glass recipe for the docked top-line pills — matched exactly to the
  // compact top bar (same opacity, border, shadow) so every floating surface on
  // the scrolled lesson reads as one consistent piece of glass.
  const dockGlass = {
    border: '1px solid var(--color-border-glass)',
    background: 'rgba(var(--glass-rgb), 0.86)',
    backdropFilter: 'var(--blur-glass)',
    WebkitBackdropFilter: 'var(--blur-glass)',
    boxShadow: 'var(--shadow-lg)',
  } as const

  return (
    // paddingBottom — воздух под последним рядом карточек: чтобы страница
    // домотывалась с запасом и выпадающие списки плиток не упирались в край.
    <AccountingFileLinks lessonId={lesson.id}><div className="flex flex-col" style={{ gap: 18, paddingBottom: isDesktop ? 72 : 24 }}>
      {/* Сентинел дока шапки: уходит за верх окна при прокрутке — надёжный триггер,
          даже если onScroll контейнера на мобильном браузере молчит. */}
      <div ref={headerSentinelRef} aria-hidden style={{ height: 0 }} />
      {lesson.id === FIRST_ACC_LESSON && <Suspense fallback={null}><FirstLessonExcelPrompt /></Suspense>}
      {/* Новогодняя тема: лёгкий снег за страницей урока (pointer-events: none). */}
      {nySkin && <LessonSnow />}
      {/* Rest-state Back / title / date row — in the scroll flow below the
          topbar. Fades out as the page docks; its docked twin is the fixed bar
          below, which sits ON the topbar line so nothing slides under blur. */}
      <motion.div
        className="flex items-center"
        // Шапка урока в покое — тоже закреплённая на свайпе «назад»: пока
        // страница не прокручена, видна именно она, а не докнутый двойник.
        data-swipe-pin="top"
        style={{ gap: 16 }}
        animate={{ opacity: titleDocked ? 0 : 1 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={closeLesson}
          data-swipe-morph="lead"
          aria-label={t('Назад')}
          className="flex items-center justify-center cursor-pointer flex-shrink-0"
          style={{
            gap: 4, padding: 0, borderRadius: 999, border: '1px solid var(--color-border-soft)',
            // Высота — общая для шапок (MOBILE_PILL_H): на свайпе таблетка
            // перетекает в таблетку соседнего экрана, и разница видна.
            // «Назад» — шеврон в круге везде, как BackCircle; подпись — в aria-label.
            height: MOBILE_PILL_H, width: MOBILE_PILL_H, boxSizing: 'border-box',
            background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'none',
            color: 'var(--color-text)', fontSize: 14, fontWeight: 600,
          }}
        >
          <ChevronLeft size={18} />
        </motion.button>

        <h1
          className="flex-1 min-w-0 text-center"
          style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}
        >
          {/* Длинное название не обрезаем: пауза — и строка плавно доезжает до конца. */}
          <MarqueeText>{`${t('Занятие')} #${lessonNo(lesson)} ${tContent(lesson.title)}`}</MarqueeText>
        </h1>

        {date && <div
          className="flex items-center flex-shrink-0"
          // Пара для свайпа «назад»: дата перетекает в дату экрана под ней.
          // По именам, а не по геометрии: докнутый чип даты сжимается до
          // одного числа, и по порогам близости (useSwipeBack.ts, DROP_REACH /
          // EDGE_REACH) пара переставала собираться — дата нижнего экрана
          // просто лежала на месте и просвечивала сквозь уходящую.
          data-swipe-morph="date"
          style={{
            gap: 6, padding: '0 16px', height: MOBILE_PILL_H, boxSizing: 'border-box',
            borderRadius: 999, border: '1px solid var(--color-border-soft)',
            background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'var(--shadow-2)',
            color: 'var(--color-muted)', fontSize: 14, fontWeight: 600,
          }}
        >
          <Calendar size={16} />
          {date}
        </div>}
      </motion.div>

      {/* Docked twin — fixed at the topbar line, escaping the scroll
          container's top padding so it sits ON the topbar row (mini topbar
          centred between Back+title on the left and the date on the right).
          Glass pills to match the topbar; fades / slides in on scroll. */}
      <div className="docked-pills-row" data-swipe-pin="top" style={{ position: 'fixed', top: isDesktop ? 30 : MOBILE_TOP_INSET, left: isDesktop ? 32 : 16, right: isDesktop ? 32 : 16, zIndex: 80, pointerEvents: 'none' }}>
      <AnimatePresence>
        {titleDocked && (
          <motion.div
            key="lesson-dock"
            className="flex items-center"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: [0, 6, -3.5, 1.5, -0.5, 0] }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.38, ease: [0.34, 1.56, 0.64, 1] }}
            style={{ gap: 12, pointerEvents: 'none' }}
          >
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={closeLesson}
              aria-label={t('Назад')}
              // Пара для свайпа «назад»: кружок со стрелкой перетекает в
              // ведущую таблетку экрана под ним (lib/useSwipeBack.ts).
              data-swipe-morph="lead"
              className="flex items-center justify-center cursor-pointer flex-shrink-0"
              style={{
                gap: 4, padding: 0, borderRadius: 999,
                height: MOBILE_PILL_H, width: MOBILE_PILL_H, boxSizing: 'border-box',
                ...dockGlass,
                color: 'var(--color-text)', fontSize: 14, fontWeight: 600, pointerEvents: 'auto',
              }}
            >
              <ChevronLeft size={18} />
            </motion.button>

            <div
              ref={dockTitleRef}
              className="min-w-0"
              style={{
                fontSize: 14, fontWeight: 700, color: 'var(--color-text)', flexShrink: 1,
                maxWidth: dockTitleMax,
                padding: '0 16px', height: MOBILE_PILL_H, boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', borderRadius: 999,
                ...dockGlass, pointerEvents: 'auto',
              }}
            >
              <MarqueeText>{tContent(lesson.title)}</MarqueeText>
            </div>

            <div style={{ flexGrow: 1, flexBasis: 0 }} />

            {/* Mini top bar → full date + calendar icon. Expanded top bar →
                the row is tight, so the icon and ".month" smoothly collapse to
                zero width, leaving just the day number. The chip's own width
                follows its content per-frame, so it glides between the two. */}
            {date && <div
              className="flex items-center flex-shrink-0"
              // Та же именованная пара, что и у шапки в покое (см. выше).
              data-swipe-morph="date"
              style={{
                overflow: 'hidden',
                padding: '10px 14px', borderRadius: 999,
                ...dockGlass,
                color: 'var(--color-muted)', fontSize: 14, fontWeight: 600, pointerEvents: 'auto',
              }}
            >
              <motion.span
                initial={false}
                animate={{ width: topBarCompact ? 15 : 0, marginRight: topBarCompact ? 6 : 0, opacity: topBarCompact ? 1 : 0 }}
                transition={dateMorph}
                style={{ display: 'inline-flex', overflow: 'hidden', flexShrink: 0 }}
              >
                <Calendar size={16} />
              </motion.span>
              <span style={{ whiteSpace: 'nowrap' }}>{date.split('.')[0]}</span>
              <motion.span
                initial={false}
                animate={{ width: topBarCompact ? 'auto' : 0, opacity: topBarCompact ? 1 : 0 }}
                transition={dateMorph}
                style={{ display: 'inline-block', overflow: 'hidden', whiteSpace: 'nowrap' }}
              >
                .{date.split('.')[1]}
              </motion.span>
            </div>}
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      {/* ── Row 1: video + timecodes — only when recording exists ──
          Колонка справа появляется только у урока со своими таймкодами: пустой
          рамке с чужими главами там делать нечего, видео занимает всю ширину. */}
      {(recordingOpensAt != null || recordingPreparing) && (
        <RecordingPlaceholder opensAt={recordingOpensAt} />
      )}
      {videoSource && (
        <LessonRecordingView recordingKey={lesson.id} playerRef={playerRef} source={videoSource}
          title={tContent(lesson.title)} badge={videoBadge} durationLabel={detail.duration}
          timecodes={timecodes} watch={watch} onPersist={persistWatch} onTime={onPlayerTime}
          videoTime={videoTime} videoDuration={videoDuration} montage={montagePlan} clips={recordingClips}
          progressFooter={<>
            {/* Стикер за просмотр — пока идёт новогодний сезон, даже без темы. */}
            <VideoStickerCard studentId={ownerStudentIdFor(lessonSubject)} lessonId={lesson.id}
              watch={watch} duration={videoDuration} />
            {watchSyncFailed && (
              <div role="status" style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 12, width: '100%', color: 'var(--color-muted)', fontSize: 13, lineHeight: 1.25,
              }}>
                <span style={{ flex: '1 1 38ch', minWidth: 0, maxWidth: '38ch' }}>
                  {t('Прогресс сохранён на этом устройстве. Не удалось синхронизировать.')}
                </span>
                <button data-hover="layer" type="button" onClick={() => persistWatch(watch)}
                  style={{ flex: '0 0 auto', minHeight: 44, whiteSpace: 'nowrap' }}>
                  <OpticalText as="iskra-button-label">{t('Повторить')}</OpticalText>
                </button>
              </div>
            )}
            {studyProgress.attended && <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('Запись можно пересмотреть для повторения.')}</p>}
          </>} />
      )}

      {/* Итоги занятия из записи — сразу под видео: таймкоды ведут в плеер выше. */}
      <RecapSummary paragraphs={recapParas} seek={canSeek ? seekTo : undefined} scale={scale} />
      {lesson.description?.trim() && (
        <section style={{
          padding: 24, borderRadius: 24,
          background: 'rgba(var(--glass-rgb), 0.96)',
          border: '1px solid var(--color-border-soft)', boxShadow: 'var(--shadow-2)',
        }}>
          <h2 style={{ margin: '0 0 14px', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>
            {t('Описание')}
          </h2>
          <div style={{ whiteSpace: 'pre-wrap', color: 'var(--color-text)', lineHeight: 1.6 }}>
            {lesson.description.trim()}
          </div>
        </section>
      )}

      {/* ── Конспект: lesson notes, with reaction paragraphs highlighted on
          arrival from the reactions widget. ── */}
      {notes.length > 0 && (
        <section
          ref={notesRef}
          className="flex flex-col"
          style={{
            gap: 14,
            padding: 24,
            borderRadius: 24,
            background: 'rgba(var(--glass-rgb), 0.96)',
            border: '1px solid var(--color-border-soft)',
            boxShadow: 'var(--shadow-2)',
          }}
        >
          {/* Шапка стоит в той же сетке, что и текст: «Конспект» начинается
              ровно с левого края колонки, а «Крупный текст» на ПК с оглавлением
              — над колонкой «В уроке». */}
          <div className={`konspekt-layout k-headrow${showToc ? ' has-toc' : ''}`}>
            <div className="k-head" style={{ fontSize: 16 * scale }}>
              <FileText size={18} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Конспект')}</span>
            </div>
            {/* Кегль конспекта. Кнопка стоит у самого текста, а не в шапке
                страницы: включают её, уже начав читать и споткнувшись о размер. */}
            {PLATFORM !== 'ipad' && <button data-hover="layer"
              onClick={toggleBig}
              title={t(big ? 'Обычный текст' : 'Крупный текст')}
              aria-pressed={big}
              className="k-big flex items-center cursor-pointer"
              style={{
                gap: 6, padding: '6px 12px', borderRadius: 999,
                fontFamily: 'inherit', fontSize: 12, fontWeight: 600,
                /* Нейтральный графит, а не акцентный фиолет: акцент в тёмной
                   теме светлый (#B3A6F7), и белая надпись на нём давала 1.6:1.
                   Включённое состояние читается заливкой и цветом текста. */
                border: `1px solid ${big ? 'var(--color-border)' : 'var(--color-border-soft)'}`,
                background: big ? 'var(--color-bg-5)' : 'transparent',
                color: big ? 'var(--color-text)' : 'var(--color-muted)',
              }}
            >
              <ALargeSmall size={16} />
              <OpticalText as="iskra-button-label">{t('Крупный текст')}</OpticalText>
            </button>}
          </div>
          {/* Эталон «Проверка себя» свёрнут до нажатия, «Разбор после сдачи» —
              закрыт до сдачи работы (components/AnswerReveal, lib/answerReveal). */}
          {/* Колонка текста 40em (≈70 знаков), широкие блоки шире; справа на
              ПК ≥1280 — оглавление урока (Figma стр. 31, вариант A). Эталон
              «Проверка себя» свёрнут до нажатия, «Разбор после сдачи» закрыт
              до сдачи (components/AnswerReveal). */}
          <div className={`konspekt-layout${showToc ? ' has-toc' : ''}`}>
            <div className="konspekt-col" style={{ fontSize: 16 * scale }}>
              <NotesWithReveals paragraphs={notes} unlocked={workSubmitted} scale={scale} renderPara={p => {
                if (p.image) return <div key={p.id} className="k-wide"><TheoryFigure src={p.image} caption={p.text} scale={scale} /></div>
                const blocks = p.reactionId ? null : parseKonspekt(p.text)
                if (blocks) return <KonspektPara key={p.id} pid={p.id} blocks={blocks} rt={renderNoteText} />
                const sec = leadStyle !== 'inline' && !p.reactionId ? leadSection(p.text) : null
                if (sec && leadStyle !== 'inline') return <KonspektLeadSection key={p.id} pid={p.id} title={sec.title} body={sec.body} subs={sec.subs} style={leadStyle} n={leadNo.get(headingId(p.id, 0))} rt={renderNoteText} />
                const lead = p.id === leadParaId
                return (
                  <div key={p.id} ref={el => { if (p.reactionId) paragraphRefs.current[p.reactionId] = el }}>
                    {renderNoteText(p.text, p.id, lead ? { fontSize: '1.125em', lineHeight: 1.55, color: 'var(--color-text-2)' } : undefined, p.reactionId)}
                  </div>
                )
              }} />
              {askSection !== null && <LessonAskCard section={askSection} scale={scale} />}
            </div>
            {showToc && <KonspektToc items={toc} />}
          </div>
          {(!isDesktop || PLATFORM === 'ipad') && <KonspektNav items={toc} big={big} onToggleBig={toggleBig} sectionRef={notesRef} />}
        </section>
      )}

      {detail.selfCheck?.length ? <SelfCheck questions={detail.selfCheck} seek={canSeek ? seekTo : undefined} /> : null}

      {/* ── Materials & homework — placed BELOW the description. Compact tiles;
          desktop adds equal columns for extra homework, mobile drops to 2 columns (4-col squeezes each
          tile so its content overflows onto neighbours). Homework spans full
          width on mobile. ── */}
      <div
        className="grid"
        style={{
          gridAutoFlow: isDesktop ? 'column' : 'row',
          gridAutoColumns: 'minmax(0, 1fr)',
          gridTemplateColumns: isDesktop ? 'repeat(4, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
          gap: 12,
          alignItems: 'start',
        }}
      >
        <DownloadTile icon={NotebookPen} label={t('Рабочая тетрадь')} file={detail.files.workbook} />
        <DownloadTile icon={FileText} label={t('Конспект')} file={detail.files.notebook} />
        <MaterialsTile materials={detail.files.materials ?? []} archiveTitle={lesson.title} />
        {detail.homework && (
          <div style={{ gridColumn: isDesktop ? 'auto' : '1 / -1' }}>
            <HomeworkCard lessonId={lesson.id} homework={detail.homework} onOpen={() => openHomework()} timeLocked={homeworkTimeLocked(lesson, accessNow)} recording={lesson.deliveryMode === 'recording'} videoRequired={homeworkNeedsVideo({ ...lesson, watch })} />
          </div>
        )}
        {/* Доп. домашки — такие же карточки, у каждой своя сдача (lib/extraHomework). */}
        {getExtraHomeworks(lesson).map(x => (
          <div key={x.id} style={{ gridColumn: isDesktop ? 'auto' : '1 / -1' }}>
            <HomeworkCard lessonId={hwRef(lesson.id, x.id)} homework={x.homework} onOpen={() => openHomework(x.id)} timeLocked={homeworkTimeLocked(lesson, accessNow)} recording={lesson.deliveryMode === 'recording'} videoRequired={homeworkNeedsVideo({ ...lesson, watch }, hwRef(lesson.id, x.id))} title={extraHwLabel(x.index, x.total, t)} />
          </div>
        ))}
      </div>

      {/* ── Расшифровка — в самом низу, под описанием и материалами, и только
          если учитель отметил «Показывать ученику». ── */}
      {videoSource && lesson.transcript?.forStudents && lesson.transcript.source === (lesson.videoUrl?.trim() || '') &&
        <LessonTranscriptPanel transcript={lesson.transcript} time={videoTime} hidden={montagePlan?.skip}
          seek={canSeek ? seekTo : undefined} />}

    </div></AccountingFileLinks>
  )
}
