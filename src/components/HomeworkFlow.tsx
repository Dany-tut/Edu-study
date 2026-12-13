import { acknowledgeHardSolutionDraft } from '../lib/hardSolutionDraft'
import OpticalText from './OpticalText'
import { HomeworkFacts } from './HomeworkFacts'
import { textFadeStyle } from '../lib/textFades'
import HomeworkAttemptPanel from './HomeworkAttemptPanel'
import HomeworkAttemptHistorySection from './HomeworkAttemptHistorySection'
import { isStoredTestlySubmission } from '../lib/testlySubmission'
import { homeworkResult, homeworkDisplayScore } from '../lib/homeworkResult'
import { homeworkResultView } from '../lib/homeworkResultView'
import { LoopTextIcon } from './icons/LoopIcon'
import { Check as LoopMarkCheck, X as LoopMarkX } from './icons/appIcons'
import { EMOJI_STEPS } from './homeworkSteps'
import { saveLessonSelfAssessment } from '../lib/saveLessonSelfAssessment'
import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion'
import {
  CheckCircle2, ChevronLeft, CircleAlert, Clock, GraduationCap, BookOpen,
  Lock, Send, Trophy, Image as ImageIcon, PenLine, X,
  ChevronUp, ChevronDown, Eye, Mic, MicOff, ArrowRight, Volume2,
} from './icons/appIcons'
import type { LessonHomework, HomeworkQuizQuestion } from '../data/lessonContent'
import type { PatternItem } from '../data/taskTypes'
import { normalizeTaskType } from '../data/taskTypeVisuals'
import { matchTranslation } from '../lib/answerMatch'
import { matchesAnyAnswer, sameAnswer } from '../lib/answerForms'
import { PURPLE, subjectTheme } from '../lib/theme'
import { useTheme } from '../store/themeStore'
import { supabase } from '../lib/supabase'
import { trackEvent } from '../lib/analytics'
import { getStudentSession, STUDENT_SESSION_EVENT } from '../lib/studentSession'
import type {
  HardTaskDef, HardTaskStudentBlock, HardTaskReviewBlock, HardSolution, HardAttachmentsNew, HardReviewNew,
} from '../lib/useHomework'
import { isNewHard, studentSolutions, legacyHardToBlocks, LEGACY_HARD_KEY } from '../lib/useHomework'
import { optimizePhoto } from '../lib/imageOptim'
import { storeSolutionImages } from '../lib/homeworkPhotos'
import { uploadAnswerFile } from '../lib/answerFiles'
import { dictationLang, type AnswerVoiceClip } from '../lib/answerVoice'
import VoiceDictation from './VoiceDictation'
import HardConversation, { type HardTabVM, type SolutionPayload } from './teacher/HardConversation'
import { playUnlock, playPop, vibrate } from '../lib/sound'
import {
  initialQueue, restoreQueue, questionAt, isRepeatAt, requeue, lessonQueueEnabled, hardIds,
  type QueueState,
} from '../lib/lessonQueue'
import { easierSameElement } from '../lib/lessonLadder'
import { okChime, missBlip } from '../lib/feedback'
import StarBurst from './StarBurst'
import { confirmWaveReady, preloadConfirmWave, pulseConfirmEdge, subjectWavePalette } from '../lib/confirmWave'
import { useConfirmWave } from '../lib/confirmWave/useConfirmWave'
import ScriptHint from './ScriptHint'
import { useDashboard } from '../store/dashboardStore'
import { useStudentData, ownerStudentIdFor, subjectSlugFor, subjectAliases } from '../store/studentDataStore'
import { earnSticker } from '../lib/seasonStickers'
import { useTint } from '../store/tintStore'
import { useIsDesktop } from '../lib/useIsDesktop'
import { useSwipeBack } from '../lib/useSwipeBack'
import { useScreenBack } from '../lib/useScreenBack'
import { useNavCollapse } from '../lib/useNavCollapse'
import { useT, useLang, t as tStatic, tc as tcStatic } from '../lib/i18n'
import { setVoiceScene, clearVoiceScene, speak, stopSpeech, hasVoiceFor } from '../lib/speech'
import { bindShortWords, proseWrap, balancedWrap, splitLeadIn } from '../lib/typography'
import GrowTextarea, { growMinHeight } from './GrowTextarea'
import ScriptKeyboard, { needsScriptKeyboard, scriptKeyboardCovers } from './ScriptKeyboard'
import QuestionTable from './QuestionTable'
import CellsInput from './CellsInput'
import WordBankSolver from './WordBankSolver'
import MatchingSolver, {
  parseMatchingCsv, matchingCsv, matchingIsComplete, matchingIsCorrect, formatMatching,
} from './MatchingSolver'
import AudioPlayer from './AudioPlayer'
import TaskVideo from './TaskVideo'
import { videoAnswerDone, parseVideoAnswer, videoRequiredSeconds } from '../lib/videoAnswer'
import { parseVoiceAnswer, formatVoiceAnswer } from '../lib/voiceAnswer'
import { heardCovers, isAsrAvailable } from '../lib/asr'
import { formatClock } from '../lib/videoProgress'
import { courseResetRef, homeworkStorageKey } from '../lib/homeworkReset'
import VoiceRecorder from './VoiceRecorder'
import SpeechHeard from './SpeechHeard'
import {
  answerMap, charUnits, fillableCellKeys, gapChoiceRows, parseNumeric, sentenceTokens, tableCellMatches, sortRows, tfRows, EMBED_DONE, testlyDoneAt, testlyCredit, testlyScoreOf,
} from '../data/taskTypes'
import TrueFalseSolver from './TrueFalseSolver'
import DropdownGapSolver from './DropdownGapSolver'
import ScreenHotspotSolver from './ScreenHotspotSolver'
import { hotspotGradable, hotspotOutcome } from '../lib/screenHotspot'
import { trainerAnswered, trainerCorrect, trainerGradable, parseTrainerAnswer } from '../lib/excelLab/spec'
// Тренажёр Excel тянет учебный вычислитель и таблицу — отдельным чанком.
const ExcelTrainer = lazy(() => import('./excelLab/ExcelTrainer'))
import ColumnSortSolver from './ColumnSortSolver'
import EmbedTask from './EmbedTask'
import TestlyTask from './TestlyTask'
import CharTilesSolver from './CharTilesSolver'
import BlockOrderSolver from './BlockOrderSolver'
import JamoTypeSolver from './JamoTypeSolver'
import WordDropSolver, { parseDrops } from './WordDropSolver'
import CrosswordSolver, { parseCells } from './CrosswordSolver'
import { buildCrossword } from '../lib/crossword'
import DialogGapSolver from './DialogGapSolver'
import { addCards, deckOwner, dueCards, collectedCards, gradeCard, type ReviewCard } from '../data/reviewDeck'
import { cardsFromHomework } from '../lib/reviewCapture'
import { reviewSlots, buildReviewTasks, gradeFor, type ReviewTask } from '../lib/lessonDebt'
import VocabIntro from './VocabIntro'
import LessonReview from './LessonReview'
import HomeworkFlowBar from './HomeworkFlowBar'
import { HomeworkStudyOutline, HomeworkStudyTasks, homeworkNavigationGroups, useHomeworkReadingQuestion, type HomeworkNavigationItem } from './HomeworkStudyNavigation'
import { HW_COLUMN_LEFT, hwColumnWidth, useHomeworkColumnVars } from '../lib/homeworkColumn'
import { HomeworkViewportChrome } from './MobileHomeworkViewport'
import HomeworkResultActions from './HomeworkResultActions'
import { testlyReviewUrl, TESTLY_SITE } from '../lib/testlyModule'
import TestlyMistakesPanel from './TestlyMistakesPanel'
import ChamoTrace from './ChamoTrace'
import SyllableBuilder from './SyllableBuilder'
import { getSubject, isLanguageSubject } from '../lib/subjects'
import { chamoOf, composeKeys, keysOf } from '../data/hangul'
import TheorySheet from './TheorySheet'
import { useReadingVisible } from '../store/readingStore'
import { findLessonById, getLessonDetail } from '../data/lessonContent'
import { baseLessonRef } from '../lib/extraHomework'
import HardStarLottie from './HardStarLottie'
import PartyPopperLottie from './PartyPopperLottie'
import {
  shortPrompt,
  type BasicAnswerRow, type BasicAnswerVerdict, type BasicAnswersPayload,
} from '../lib/basicAnswers'
import { DEFAULT_IMAGE_SIZE } from '../data/taskTypes'
import { MOBILE_TOP_INSET, MOBILE_PILL_H } from '../lib/mobileTokens'
import { PLATFORM } from '../lib/platform'
import { useKeyboardOpen } from '../lib/useKeyboardInset'
import { useHomeworkKeyboardScroll, scrollHomeworkFlowToStart } from '../lib/useHomeworkKeyboardScroll'
import { Alert } from './Alert'
import { btn } from '../lib/pillStyles'

/**
 * Поле ответа в домашке обнимает текст: высота = содержимому, внутреннего
 * скролла нет. Соответствия и развёрнутые ответы уезжали под нижний край
 * поля — чтобы перечитать свой же ответ, приходилось скроллить внутри него.
 * Дно — четыре строки: пустое поле должно выглядеть как место под ответ, а не
 * как строчка. Уголок ручного ресайза убран (resize внутри GrowTextarea).
 */
const HW_ANSWER_MIN_H = growMinHeight(4, 14, 12, 1)

/** Высота плашки вердикта («Верно»/«Неверно»): 9+9 паддинга и строка 13×1.4.
    Строка заголовка вопроса держит её всегда, чтобы ответ не скакал. */
const VERDICT_PILL_H = 36

// ─── Emoji self-assessment ────────────────────────────────────────────────


function playSliderTick() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.type = 'sine'
    osc.frequency.setValueAtTime(180, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.06)
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.07)
    osc.onended = () => ctx.close()
  } catch {}
}

function EmojiSlider({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const t = useT()
  const step = value == null ? { emoji: '💭', label: 'Самооценка не указана' } : EMOJI_STEPS[value]
  const prevValue = React.useRef(value)
  const controls = useAnimationControls()

  function handleChange(v: number) {
    if (v !== prevValue.current) {
      playSliderTick()
      prevValue.current = v
      controls.start({
        scaleX: [1, 1.03, 0.982, 1.012, 1],
        scaleY: [1, 0.97, 1.018, 0.988, 1],
        transition: { duration: 0.38, ease: 'easeOut' },
      })
    }
    onChange(v)
  }

  return (
    <motion.div
      animate={controls}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, transformOrigin: 'center center' }}
    >
      {/* Big emoji */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <motion.div
          key={value}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 400, damping: 22 }}
          style={{ fontSize: 56, lineHeight: 1, userSelect: 'none' }}
        >
          {step.emoji}
        </motion.div>
        <motion.p
          key={step.label}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', textAlign: 'center' }}
        >
          {t(step.label)}
        </motion.p>
      </div>

      {/* Labels row */}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600 }}>{t('Сложно')}</span>
        <span style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600 }}>{t('Легко')}</span>
      </div>

      {/* Slider track */}
      <div style={{ position: 'relative', height: 40, display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 999, background: 'var(--color-bg-5)' }} />
        <div style={{
          position: 'absolute', left: 0, height: 6, borderRadius: 999,
          width: `${((value ?? 0) / (EMOJI_STEPS.length - 1)) * 100}%`,
          background: 'var(--grad-purple-bar)',
          transition: 'width 0.15s ease',
        }} />
        {EMOJI_STEPS.map((_, i) => (
          <div key={i} style={{
            position: 'absolute',
            left: `${(i / (EMOJI_STEPS.length - 1)) * 100}%`,
            transform: 'translateX(-50%)',
            width: i === value ? 0 : 7, height: i === value ? 0 : 7,
            borderRadius: '50%',
            background: value != null && i <= value ? 'var(--color-purple)' : 'var(--color-text-4)',
            transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s ease',
            pointerEvents: 'none',
          }} />
        ))}
        <input
          type="range" min={0} max={EMOJI_STEPS.length - 1} step={1} value={value ?? 2}
          aria-label={t('Самооценка')} aria-valuetext={t(step.label)}
          onChange={e => handleChange(Number(e.target.value))}
          onPointerUp={e => handleChange(Number(e.currentTarget.value))}
          style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer', margin: 0, padding: 0 }}
        />
        <div style={{
          position: 'absolute',
          left: `${((value ?? 2) / (EMOJI_STEPS.length - 1)) * 100}%`,
          transform: 'translateX(-50%)',
          width: 26, height: 26, borderRadius: '50%',
          background: 'var(--grad-purple)',
          border: '3px solid var(--color-bg)',
          boxShadow: '0 2px 12px rgba(var(--accent-rgb), 0.45)',
          transition: 'left 0.15s ease',
          pointerEvents: 'none',
        }} />
      </div>

      {/* Quick-tap emoji row */}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        {EMOJI_STEPS.map((s, i) => (
          <button data-hover="layer" key={i} onClick={() => handleChange(i)} style={{
            fontSize: i === value ? 20 : 15,
            background: 'none', border: 'none', cursor: 'pointer',
            transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s ease',
            transform: i === value ? 'translateY(-3px)' : 'none',
            opacity: value != null && Math.abs(i - value) > 1 ? 0.3 : 1,
            padding: '2px 4px',
          }}>
            <OpticalText as="iskra-button-label">{s.emoji}</OpticalText>
          </button>
        ))}
      </div>
    </motion.div>
  )
}

// ─── Result modal (light theme) ────────────────────────────────────────────

function playVictorySound() {
  try {
    const ac = new AudioContext()
    // Ascending fanfare: C5 E5 G5 C6, then a sustained chord
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((freq, i) => {
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.type = i === notes.length - 1 ? 'sine' : 'triangle'
      osc.frequency.value = freq
      const t0 = ac.currentTime + i * 0.13
      gain.gain.setValueAtTime(0, t0)
      gain.gain.linearRampToValueAtTime(0.22, t0 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (i === notes.length - 1 ? 0.9 : 0.28))
      osc.start(t0)
      osc.stop(t0 + 1.2)
    })
    // Shimmer: a quick high tinkle
    const shimmer = ac.createOscillator()
    const sGain = ac.createGain()
    shimmer.connect(sGain)
    sGain.connect(ac.destination)
    shimmer.type = 'sine'
    shimmer.frequency.setValueAtTime(2093, ac.currentTime + 0.42)
    shimmer.frequency.linearRampToValueAtTime(2637, ac.currentTime + 0.55)
    sGain.gain.setValueAtTime(0, ac.currentTime + 0.42)
    sGain.gain.linearRampToValueAtTime(0.12, ac.currentTime + 0.44)
    sGain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.75)
    shimmer.start(ac.currentTime + 0.42)
    shimmer.stop(ac.currentTime + 0.8)
  } catch {
    // AudioContext not available
  }
}

function ConfettiCanvas({ active, bannerRef }: { active: boolean; bannerRef: React.RefObject<HTMLDivElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = window.innerWidth
    const H = window.innerHeight
    canvas.width = W
    canvas.height = H

    // Origin: bottom edge of the purple banner, spread across its width
    const rect = bannerRef.current?.getBoundingClientRect()
    const originY = rect ? rect.bottom : H * 0.45
    const originXMin = rect ? rect.left + rect.width * 0.1 : W * 0.2
    const originXMax = rect ? rect.right - rect.width * 0.1 : W * 0.8

    playVictorySound()

    const COLORS = ['var(--color-accent)', '#B98BFF', '#3FCC8A', '#F8A000', '#F06070', '#5AD4C5', '#FFD700', '#FF6B9D']
    type Piece = {
      x: number; y: number; vx: number; vy: number
      w: number; h: number; angle: number; spin: number
      color: string; shape: 'rect' | 'circle'
    }
    const pieces: Piece[] = Array.from({ length: 160 }, () => ({
      x: originXMin + Math.random() * (originXMax - originXMin),
      y: originY,
      // Burst mostly upward, fan out sideways
      vx: (Math.random() - 0.5) * 22,
      vy: -(9 + Math.random() * 16),
      w: 6 + Math.random() * 9,
      h: 4 + Math.random() * 6,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.28,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      shape: Math.random() > 0.38 ? 'rect' : 'circle',
    }))

    const startTime = performance.now()
    const DURATION = 4000

    function tick(now: number) {
      const t = Math.min((now - startTime) / DURATION, 1)
      ctx!.clearRect(0, 0, W, H)
      for (const p of pieces) {
        p.x += p.vx
        p.vx *= 0.985          // air drag
        p.vy += 0.45           // gravity
        p.y += p.vy
        p.angle += p.spin
        const alpha = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1
        ctx!.globalAlpha = alpha
        ctx!.fillStyle = p.color
        ctx!.save()
        ctx!.translate(p.x, p.y)
        ctx!.rotate(p.angle)
        if (p.shape === 'circle') {
          ctx!.beginPath()
          ctx!.ellipse(0, 0, p.w / 2, p.h / 2, 0, 0, Math.PI * 2)
          ctx!.fill()
        } else {
          ctx!.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        }
        ctx!.restore()
      }
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        ctx!.clearRect(0, 0, W, H)
      }
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [active, bannerRef])

  if (!active) return null
  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed', inset: 0,
        width: '100vw', height: '100vh',
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    />
  )
}

function ResultModal({
  context,
  score,
  recommendationScore,
  showHard = true,
  waveSubject,
  waveAccent,
  onContinue,
}: {
  context: 'basic' | 'hard'
  score?: number
  recommendationScore?: number
  showHard?: boolean
  /** Предмет и акцент курса: волна сдачи идёт в цвете предмета. */
  waveSubject?: string
  waveAccent?: string
  onContinue: (emojiIndex: number | null, goToHard?: boolean) => void | Promise<void>
}) {
  const t = useT()
  const [emojiValue, setEmojiValue] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  async function continueWithAssessment(goToHard?: boolean) {
    if (saving) return
    setSaving(true); setSaveError(false)
    try { await onContinue(emojiValue, goToHard) }
    catch { setSaveError(true) }
    finally { setSaving(false) }
  }
  const bannerRef = useRef<HTMLDivElement>(null)
  // Зачёт по порогу и наличие харда — независимые оси: без харда 100 из 100
  // остаётся успехом, просто без CTA и без упоминаний сложного уровня.
  const view = homeworkResultView({ context, score, passingScore: recommendationScore, hasHard: showHard })
  const pending = view.state === 'pending'
  const passed = view.state === 'passed'
  // Волна подтверждения: успешная сдача (зачёт или отправка учителю) приходит
  // волной в цвете предмета, её искры влетают в баллы. Волна заменяет салют и
  // хлопушку, а не добавляется к ним. Ниже порога — без волны, как раньше.
  // Решение принимается один раз при открытии: без WebGL2 / с Reduce Motion — прежний вид.
  const wave = useConfirmWave()
  const [waveMode] = useState(() => (passed || pending) && confirmWaveReady())
  const [intro, setIntro] = useState(waveMode)
  const waveStarted = useRef(false)
  const scoreRef = useRef<HTMLSpanElement>(null)
  const startWave = () => {
    if (!intro || waveStarted.current) return
    waveStarted.current = true
    const handle = wave.begin({
      palette: subjectWavePalette(waveSubject, waveAccent),
      cornerRadius: 36,
      sparksTo: passed ? () => scoreRef.current : null,
    })
    setIntro(false)
    handle?.play()
  }
  // Страховка: если анимация появления не сообщила о конце, итог не прячется.
  useEffect(() => {
    if (!intro) return
    const timer = window.setTimeout(startWave, 1200)
    return () => window.clearTimeout(timer)
  })
  const hideUntilWave: React.CSSProperties | undefined = intro ? { visibility: 'hidden' } : undefined

  return (
    <>
      <ConfettiCanvas active={!!passed && !waveMode} bannerRef={bannerRef} />
    <motion.div
      key="result-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(11,11,18,0.48)',
        backdropFilter: 'var(--blur-thin)',
        WebkitBackdropFilter: 'var(--blur-thin)',
        padding: 20,
      }}
    >
      <motion.div
        ref={wave.hostRef}
        initial={{ scale: 0.88, opacity: 0, y: 28 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.92, opacity: 0, y: 16 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        onAnimationComplete={startWave}
        style={{
          width: '100%', maxWidth: 480,
          borderRadius: 36,
          background: 'var(--color-bg-input)',
          boxShadow: '0 40px 100px rgba(0,0,0,0.22), 0 0 0 1px rgba(0,0,0,0.04)',
          overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}
      >
        <div ref={wave.liveRef} style={{ display: 'flex', flexDirection: 'column', background: 'var(--color-bg-input)' }}>
        {/* Шапка итогов. Заливка семантическим цветом на всю ширину модалки
            давала то же, что и в плашке итогов: жёлтый на графите — оливковая
            грязь, purple-soft 0.46 — тяжёлая плита под самым крупным текстом.
            Поверхность нейтральная, статус несут иконка, полоса и хлопушка. */}
        <div ref={bannerRef} style={{
          padding: '28px 28px 24px',
          background: 'var(--color-bg-3)',
          display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16,
        }}>
          {passed && !waveMode ? (
            <div style={{ flexShrink: 0, marginTop: -6, marginBottom: -6 }}>
              <PartyPopperLottie size={66} />
            </div>
          ) : passed ? (
            <div style={{
              width: 54, height: 54, borderRadius: 18, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: intro ? 'var(--color-bg-input)' : 'var(--color-green-soft)',
              color: intro ? 'var(--color-accent)' : 'var(--color-green-text)',
            }}>
              {intro ? <Send size={24} /> : <CheckCircle2 size={26} />}
            </div>
          ) : (
            <div style={{
              width: 54, height: 54, borderRadius: 18, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: pending
                ? 'var(--color-green-soft)'
                : 'var(--grad-amber)',
              color: pending ? 'var(--color-green-text)' : '#fff',
            }}>
              {pending ? <Send size={24} /> : <CircleAlert size={24} />}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{
              fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase',
              color: pending ? 'var(--color-green-text)' : passed ? 'var(--color-accent)' : 'var(--color-amber)',
              marginBottom: 6,
            }}>
              {pending ? t('Работа отправлена') : t('Результат ДЗ')}
            </p>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.2, marginBottom: 8 }}>
              {intro
                ? t('Домашка сдана')
                : pending
                ? t('Отправлено на проверку!')
                : passed
                  ? `${t('Отлично')}, ${score} ${t('из 100!')}`
                  : `${t('Пока')} ${score} ${t('из 100 баллов')}`
              }
            </h2>
            {!passed && (
              <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)', ...hideUntilWave }}>
                {pending
                  ? t('Работа и вложения получены. Итог появится здесь после проверки преподавателем.')
                  /* «нужно 80+» ушло в полосу порога ниже — та же логика, что в
                     плашке итогов на странице: цифра нагляднее повтора в тексте. */
                  : t('Можно вернуться к конспекту и попробовать снова.')
                }
              </p>
            )}
          </div>
          {!pending && (
            <div style={{ flexShrink: 0, textAlign: 'right', ...hideUntilWave }}>
              <span ref={scoreRef} style={{
                display: 'inline-block',
                fontSize: 42, fontWeight: 700, lineHeight: 1, color: 'var(--color-text)',
              }}>{score}</span>
              <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', marginTop: 2 }}>{t('баллов')}</p>
            </div>
          )}
          {passed && (
            <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)', width: '100%', marginTop: -8, ...hideUntilWave }}>
              {view.offerHard
                ? t('База закрыта уверенно. Открылся необязательный хард-уровень с разбором от преподавателя.')
                : t('База закрыта уверенно.')}
            </p>
          )}
          {/* Та же полоса порога, что и в плашке итогов: ученик видит одну и ту
              же картину и в модалке сразу после сдачи, и на странице под ней. */}
          {!pending && score !== undefined && recommendationScore !== undefined && (
            <div className="flex flex-col" style={{ gap: 8, width: '100%', ...hideUntilWave }}>
              <div style={{
                position: 'relative', height: 8, borderRadius: 999,
                background: 'rgba(var(--spoiler-dot-rgb), 0.12)',
              }}>
                <div style={{
                  position: 'absolute', left: 0, top: 0, bottom: 0,
                  width: `${Math.min(100, score)}%`, borderRadius: 999,
                  background: passed ? 'var(--color-green-accent)' : 'var(--grad-amber-bar)',
                }} />
                <div style={{
                  position: 'absolute', left: `${Math.min(100, recommendationScore)}%`,
                  top: -4, bottom: -4, width: 2, borderRadius: 2,
                  background: 'var(--color-text)',
                }} />
              </div>
              <div className="flex items-center justify-between" style={{ gap: 12, fontSize: 12 }}>
                <span style={{ color: 'var(--color-muted)' }}>
                  {passed
                    ? t('порог пройден')
                    : `${view.gap} ${t(showHard ? 'до открытия харда' : 'до порога')}`}
                </span>
                <span style={{ color: 'var(--color-text-2)', fontWeight: 700 }}>
                  {t('порог')} {recommendationScore}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Emoji assessment section */}
        <div style={{ padding: '24px 28px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>
              {t('Оставь свою оценку')}
            </p>
            <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>
              {t('Насколько понятным оказался материал? Это помогает нам улучшать уроки.')}
            </p>
          </div>

          <div style={{
            padding: '18px 20px',
            borderRadius: 22,
            background: 'var(--color-bg-3)',
            border: '1px solid var(--color-border-soft)',
          }}>
            <EmojiSlider value={emojiValue} onChange={setEmojiValue} />
          </div>

          {saveError && <p role="alert" style={{ fontSize: 13, color: 'var(--color-red-text)' }}>
            {t('Не удалось сохранить самооценку. Попробуй ещё раз.')}
          </p>}

          {view.offerHard ? (
            <div style={{ display: 'flex', gap: 10 }}>
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={saving}
                onClick={() => { void continueWithAssessment(false) }}
                style={{
                  flex: 1, padding: '16px 16px',
                  borderRadius: 18, border: '1px solid var(--color-border-medium)',
                  background: 'var(--color-bg-3)',
                  color: 'var(--color-text)', fontSize: 14, fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <OpticalText as="iskra-button-label">{t('Позже')}</OpticalText>
              </motion.button>
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={saving}
                onClick={() => { playUnlock(); vibrate([12, 40, 18]); void continueWithAssessment(true) }}
                style={{
                  flex: 2, padding: '16px 20px 16px 10px',
                  borderRadius: 18, border: 'none',
                  background: PURPLE.gradient,
                  color: '#fff', fontSize: 15, fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 12px 32px rgba(var(--accent-rgb), 0.32)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2,
                  overflow: 'visible',
                }}
              >
                <div style={{ flexShrink: 0 }}>
                  <HardStarLottie size={28} />
                </div>
                {t('Приступить к харду')}
              </motion.button>
            </div>
          ) : (
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              disabled={saving}
              onClick={() => { void continueWithAssessment() }}
              style={{
                width: '100%', padding: '16px 20px',
                borderRadius: 18, border: 'none',
                background: PURPLE.gradient,
                color: '#fff', fontSize: 15, fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 12px 32px rgba(var(--accent-rgb), 0.32)',
              }}
            >
              <OpticalText as="iskra-button-label">{t('Продолжить')}</OpticalText>
            </motion.button>
          )}
        </div>
        </div>
      </motion.div>
    </motion.div>
    </>
  )
}

type HomeworkLevelId = 'basic' | 'hard'

interface HomeworkFlowProps {
  lessonId: string
  lessonTitle: string
  subject: string
  homework: LessonHomework
  onBack: () => void
}

// Ответ ученика по одному сложному заданию (per-task).
interface HardTaskDraft {
  answer: string
  photos: string[]
  board: string | null
}

interface PersistedHomeworkState {
  selectedLevel: HomeworkLevelId
  basicAnswers: Record<string, string>
  hardDraft: string
  hardSubmitted: boolean
  hardFiles: string[]
  hardPhotos: string[]       // attached photos as data URLs (legacy single-essay)
  hardBoard: string | null   // whiteboard drawing as a PNG data URL (legacy)
  // Новый per-task формат: ответ + фото + доска по каждому заданию, ключ = HardTaskDef.key.
  hardTaskDrafts: Record<string, HardTaskDraft>
  basicSubmitted: boolean
  attemptId?: string
  /**
   * Когда домашку сдали, ISO. Нужна сверке с базой (lib/homeworkReset.ts):
   * свежая сдача могла не дойти по сети — на экране висит «Отправить ещё раз»,
   * и стирать в этот момент ответы как «сдачи в базе нет» нельзя.
   */
  submittedAt?: string
  /**
   * Когда черновик последний раз меняли, ISO. Пишется при сохранении, не в
   * состояние. По нему сверка отличает работу, сделанную ДО обнуления курса
   * (стереть), от начатой после (оставить).
   */
  touchedAt?: string
  selfAssessmentValue: number | null
  selfAssessedAt?: string
  /**
   * Задания, проверенные по кнопке «Проверить» — до сдачи всей домашки.
   *
   * Одиночный выбор проверялся мгновенно с самого начала, а всё, что печатается
   * (карточка, диктант, сборка предложения), молчало до конца домашки: ученик
   * узнавал про ошибку через двадцать заданий, когда вспомнить своё рассуждение
   * уже нельзя. Здесь лежат id заданий, по которым разбор открыт досрочно.
   */
  basicChecked: Record<string, true>
  /**
   * Задания, где ученик открыл ответ подсказкой. Считаются как незнание: балл
   * не начисляется, слово уезжает в колоду повторения.
   */
  basicHints: Record<string, true>
  /**
   * Подсказки, ОТКРЫТЫЕ на экране прямо сейчас.
   *
   * Отдельно от `basicHints`, потому что у отметки две разные жизни. Для балла
   * и колоды повторения «подсмотрел» — навсегда: балл не вернуть, слово уже
   * увидено. А на экране ответ должен исчезнуть, когда очередь возвращает
   * задание после промаха (Р8): повтор с открытым ответом — не вопрос, а
   * страница с ответом, и вспоминать на нём нечего.
   *
   * Ключи те же, что в `basicHints`: id задания и `id#строка` у дрилла.
   * У старых черновиков поля нет — тогда открытым считается всё, что
   * подсмотрено (прежнее поведение).
   */
  basicHintsOpen?: Record<string, true>
  /**
   * Ответ голосом (extended + voiceInput): записи, приложенные к тексту ответа,
   * по id задания. Отправляется текст; записи — учителю (lib/answerVoice.ts).
   */
  basicVoice?: Record<string, AnswerVoiceClip[]>
  /**
   * Шаг языковой домашки, где на экране ровно одно задание.
   *
   * 0 — знакомство со словами, дальше по одному номеру на задание, последний
   * шаг — сдача. Лежит в том же черновике, что и ответы: после перезагрузки
   * ученик обязан вернуться на то же задание, а не в начало (у списка это
   * решала прокрутка, здесь прокручивать нечего).
   */
  flowStep?: number
  /**
   * Очередь урока: порядок прохождения с возвратами ошибок (Р8).
   *
   * Живёт в черновике рядом с шагом: после перезагрузки ученик обязан попасть
   * не только на тот же номер, но и в тот же порядок — иначе возвращённое
   * задание пропадает вместе с очередью. Поля нет у старых черновиков и нет,
   * пока режим выключен флагом (lib/lessonQueue.ts).
   */
  flowQueue?: QueueState
  /**
   * Ответы по карточкам долга — блок повторения в начале занятия (Р17).
   *
   * Ключ — id строки review_cards. Лежит в черновике, потому что грейд уже ушёл
   * в базу: без этой отметки перерисовка показала бы карточку как неотвеченную,
   * и одно слово получило бы два грейда за вечер.
   */
  reviewAnswers?: Record<string, 'ok' | 'miss'>
}

/**
 * Ответ на устное задание, когда записать голос негде (нет микрофона, ночь,
 * общий кабинет). Не пустая строка — иначе задание висит неотвеченным и не
 * даёт сдать домашку; отдельный маркер — чтобы отличать от настоящей записи.
 */
const NO_VOICE = '__novoice__'

const emptyDraft = (): HardTaskDraft => ({ answer: '', photos: [], board: null })

// Сырая строка lesson_progress `${lessonId}-hard` — для миграции legacy одиночного
// харда в раунд-модель (см. legacyHardToBlocks).
type LegacyHardRow = {
  comment?: string | null
  attachments?: { photos?: string[]; board?: string | null; v?: number; tasks?: HardTaskStudentBlock[] } | null
  review_comment?: string | null
  review_attachments?: { photos?: string[]; board?: string | null; annotation?: { image: string; w: number; h: number } | null; v?: number; tasks?: HardTaskReviewBlock[] } | null
  status?: string | null
  updated_at?: string | null
}

const SPRING = { type: 'spring', stiffness: 240, damping: 26 } as const



// ─── Части домашки ───────────────────────────────────────────────────────────
//
// Домашка языкового юнита — это семь заданий плюс десять словарных карточек, и
// сплошной простынёй она читается как сорок минут работы, которых у ученика
// между парами нет. Части — это не новая механика, а видимые точки остановки:
// ответы и так сохраняются на каждом клике, но пока список был неразмеченным,
// понять «докуда я дошёл и где можно закончить» было нельзя.
const SECTION_SIZE = 5

/** Заголовок части: номер, объём и сколько в ней уже сделано. */
function SectionHeader({ part, count, done, accent }: {
  part: number
  count: number
  done: number
  accent: string
}) {
  const t = useT()
  const complete = done === count
  return (
    <div className="flex items-center" style={{ gap: 10, padding: '2px 6px' }}>
      <span style={{ fontSize: 13, fontWeight: 800, color: accent, letterSpacing: 0.2 }}>
        {t('Часть')} {part}
      </span>
      <span style={{ flex: 1, height: 1, background: 'var(--color-border-soft)' }} />
      <span style={{
        fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums',
        color: complete ? 'var(--color-green-text)' : 'var(--color-muted)',
      }}>
        {done} / {count}
      </span>
    </div>
  )
}

/** Полоса-чекпоинт после пройденной части — явное разрешение остановиться. */
function SectionCheckpoint({ part }: { part: number }) {
  const t = useT()
  return (
    <div
      className="flex items-center"
      style={{
        gap: 10, padding: '12px 16px', borderRadius: 18,
        background: 'var(--color-green-soft)', border: '1px solid rgba(110,231,160,0.42)',
      }}
    >
      <CheckCircle2 size={16} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-2)', lineHeight: 1.45 }}>
        {t('Часть')} {part} {t('пройдена. Ответы сохранены — можно закрыть и вернуться позже.')}
      </span>
    </div>
  )
}

// ─── Generalized basic-level grading ─────────────────────────────────────────
// The basic level historically held only auto-graded multiple-choice. Teacher-
// authored homework (course editor «Домашки» tab) can also carry text / fill /
// match / whiteboard tasks, so grading mirrors TestFlow: choice and text/fill
// auto-check, the rest are recorded for teacher review.
// Сверка со строгим эталоном (диктант, подстановка, дрилл, сборка предложения)
// идёт по общим правилам форм ответа — lib/answerForms.ts. Своей нормализации
// здесь быть не должно: у экрана домашки она была беднее, чем в банке заданий,
// и один и тот же ответ получал разный вердикт в зависимости от того, где его
// проверяли.
function qType(q: HomeworkQuizQuestion) { return normalizeTaskType(q.type ?? 'single') }
function questionIsChoice(q: HomeworkQuizQuestion) {
  const tp = qType(q)
  return !q.type || tp === 'single' || tp === 'multi'
}
// Ответ на «собрать предложение» хранится строкой (как и все ответы базового
// уровня), а решателю нужен массив. Плитки получены разбиением по пробелам, так
// что склейка через пробел разбирается обратно один в один.
const parseWords = (s: string | undefined) => (s ?? '').split(' ').filter(Boolean)
const joinWords = (w: string[]) => w.join(' ')

/** Множественный выбор — ответ хранится как отсортированный список id через запятую. */
function questionIsMulti(q: HomeworkQuizQuestion) {
  return qType(q) === 'multi'
}
const parseIds = (s: string | undefined) => (s ?? '').split(',').filter(Boolean).sort()
const joinIds = (ids: string[]) => [...ids].sort().join(',')
/** Переключить вариант в множественном выборе. */
function toggleId(current: string | undefined, id: string) {
  const set = parseIds(current)
  return joinIds(set.includes(id) ? set.filter(x => x !== id) : [...set, id])
}
/** Строки с пропуском, у которых задан ответ, — только они и спрашиваются. */
function dropRows(q: HomeworkQuizQuestion) {
  return (q.gaps ?? []).filter(g => !!g.answer?.trim())
}
/** Верна ли одна строка пропусков. Нужно и проверке, и подсветке строк. */
export function dropRowCorrect(row: { answer: string; alt?: string[] }, given: string | undefined) {
  return matchesAnyAnswer(given, [row.answer, ...(row.alt ?? [])])
}
/** Как вердикт выглядит в снимке работы для преподавателя. */
const TF_CAPTION: Record<string, string> = { T: 'верно', F: 'неверно', NG: 'не указано' }

/**
 * Названия корзин, у которых есть подпись. Безымянная корзина — это дыра в
 * задании: ученик не знает, по какому признаку в неё класть.
 */
function namedColumns(q: HomeworkQuizQuestion) {
  return (q.columns ?? []).filter(c => !!c?.trim())
}

/** Заполненные подсказки кроссворда. */
function crosswordRows(q: HomeworkQuizQuestion) {
  return (q.clues ?? []).filter(c => !!c.answer?.trim() && !!c.clue?.trim())
}

/** Строки подстановочного дрилла, у которых есть эталон, — только они и спрашиваются. */
function drillItems(q: HomeworkQuizQuestion) {
  return (q.patternItems ?? []).filter(i => !!i.answer?.trim())
}

/** Ответы дрилла хранятся одной строкой-JSON «номер строки → что вписали». */
export function parseDrillAnswer(ans: string | undefined): Record<string, string> {
  if (!ans) return {}
  try {
    const parsed = JSON.parse(ans)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, string> : {}
  } catch { return {} }
}

/** Верна ли одна строка дрилла. Вынесено: нужно и проверке, и подсветке строк. */
export function drillRowCorrect(item: PatternItem, given: string | undefined) {
  return matchesAnyAnswer(given, [item.answer, ...(item.alt ?? [])])
}

function questionAnswered(q: HomeworkQuizQuestion, ans: string | undefined) {
  if (questionIsChoice(q)) return !!ans
  // Дрилл считается отвеченным, только когда заполнены ВСЕ строки: наполовину
  // заполненный дрилл — это не ответ, а брошенная на середине отработка, и
  // засчитывать его как сделанное задание значит врать счётчику прогресса.
  if (qType(q) === 'pattern') {
    const items = drillItems(q)
    if (items.length === 0) return !!(ans && ans.trim())
    const given = parseDrillAnswer(ans)
    return items.every((_, i) => !!given[String(i)]?.trim())
  }
  // Видео: сделано, когда просмотрено сколько просили. Непустая строка ответа
  // тут ничего не значит — плеер пишет её с первой же секунды.
  if (qType(q) === 'videoWatch') return videoAnswerDone(ans, q.videoWatchSeconds)
  // Устное: отвечено, когда есть ЗАПИСЬ. Строка ответа непуста и между
  // попытками — она несёт счётчик, — но попытка без записи это не ответ.
  if (qType(q) === 'speaking' && ans !== NO_VOICE) return !!parseVoiceAnswer(ans).path
  // Таблица с эталоном: отвечено, когда заполнена каждая проверяемая ячейка —
  // иначе «Проверить» засчитал бы пустые клетки ошибками.
  if (qType(q) === 'tableFill' && fillableCellKeys(q).length > 0) {
    const given = tableAnswer(ans)
    return fillableCellKeys(q).every(key => !!given[key]?.trim())
  }
  // Сопоставление — то же правило: пара строк без пары не ответ.
  if (qType(q) === 'matching' && (q.pairs?.length ?? 0) >= 2) {
    return matchingIsComplete(parseMatchingCsv(ans, q.pairs!.length))
  }
  // Сборка тапами — отвечено, когда собрано целиком: три плитки из пяти —
  // это брошенная на середине сборка, а не ответ.
  if (qType(q) === 'unscramble' || qType(q) === 'charBank') {
    const need = charUnits(q.referenceAnswer ?? '')
    return need.length >= 2 && Array.from(ans ?? '').length >= need.length
  }
  if (qType(q) === 'blockOrder') {
    const items = q.sequenceItems ?? []
    return items.length >= 2 && (ans ?? '').split(',').filter(Boolean).length >= items.length
  }
  // Пропуски по банку: наполовину разложенный банк — не ответ.
  if (qType(q) === 'wordDrop') {
    const rows = dropRows(q)
    if (rows.length === 0) return !!(ans && ans.trim())
    const given = parseDrops(ans)
    return rows.every((_, i) => !!given[String(i)]?.trim())
  }
  // Задания-пачки: отвечено, когда закрыта каждая строка. Наполовину
  // размеченный текст и наполовину разложенный банк — это брошенная на
  // середине работа, а не ответ (то же правило, что у дрилла и пропусков).
  if (qType(q) === 'trueFalse') {
    const rows = tfRows(q)
    if (rows.length === 0) return !!(ans && ans.trim())
    const given = answerMap(ans)
    return rows.every((_, i) => !!given[String(i)])
  }
  // Найди на экране: отвечено, когда попал или кончились попытки. Промах с
  // оставшейся попыткой — ещё не ответ: задание ждёт второго нажатия.
  if (qType(q) === 'screenHotspot') {
    return hotspotGradable(q.hotspot) ? hotspotOutcome(q.hotspot, ans).done : !!(ans && ans.trim())
  }
  // Тренажёр Excel: отвечено, когда формула исправлена (что-то введено) или
  // в «меняйте значения» тронута хоть одна ячейка.
  if (qType(q) === 'excelTrainer') return trainerGradable(q.trainer) ? trainerAnswered(q.trainer, ans) : !!(ans && ans.trim())
  if (qType(q) === 'dropdownGap') {
    const gaps = gapChoiceRows(q)
    if (gaps.length === 0) return !!(ans && ans.trim())
    const given = answerMap(ans)
    return gaps.every((_, i) => given[String(i)] !== undefined)
  }
  if (qType(q) === 'columnSort') {
    const items = sortRows(q)
    if (items.length === 0) return !!(ans && ans.trim())
    const given = answerMap(ans)
    return items.every((_, i) => given[String(i)] !== undefined)
  }
  // Внешнее упражнение: отвечено ровно тогда, когда ученик отметил прохождение.
  if (qType(q) === 'embed') return ans === EMBED_DONE
  // Тест из Тестли — так же: отвечено, когда ученик отметил сдачу.
  if (qType(q) === 'testly') return testlyDoneAt(ans) !== null
  // Кроссворд: отвечено, когда заполнены все клетки сетки.
  if (qType(q) === 'crossword') {
    const clues = crosswordRows(q)
    if (clues.length < 2) return !!(ans && ans.trim())
    const cells = Object.keys(buildCrossword(clues).cells)
    const given = parseCells(ans)
    return cells.length > 0 && cells.every(k => !!given[k]?.trim())
  }
  // Набор по буквам: отвечено, когда нажатий столько, сколько нужно слову.
  if (qType(q) === 'jamoType') {
    const need = charUnits(q.referenceAnswer ?? '').flatMap(keysOf).length
    return need >= 2 && (ans ?? '').split(',').filter(Boolean).length >= need
  }
  return !!(ans && ans.trim())
}
/**
 * Задание проверяет себя само по ходу решения — «Проверить» ему не нужно.
 *
 * Одиночный выбор фиксируется самим нажатием. Сопоставление в мгновенном режиме
 * красит каждую пару в момент связи (Р10): к тому, как последняя пара позеленела,
 * весь ответ уже проверен, и кнопка «Проверить» просила бы подтвердить увиденное.
 */
function questionSelfChecks(q: HomeworkQuizQuestion) {
  if (questionIsChoice(q)) return !questionIsMulti(q)
  // Устное с эталоном отвечает само в момент, когда запись легла: сверка идёт
  // по расшифровке, и «Проверить» просило бы подтвердить уже увиденное — а на
  // незачтённой попытке ещё и печатало бы «Пока мимо» там, где машина всего
  // лишь не расслышала. Ученику вместо этого предлагается сказать ещё раз.
  if (qType(q) === 'speaking') return !!q.targetText?.trim()
  // Найди на экране отвечает само: нажатие и есть проверка, разбор — после
  // последней попытки. «Проверить» здесь просило бы подтвердить уже увиденное.
  if (qType(q) === 'screenHotspot') return hotspotGradable(q.hotspot)
  return qType(q) === 'matching' && (q.pairs?.length ?? 0) >= 2
}
function questionAutoGradable(q: HomeworkQuizQuestion) {
  if (questionIsMulti(q)) return q.options.length > 0 && (q.correctOptionIds?.length ?? 0) > 0
  if (questionIsChoice(q)) return q.options.length > 0 && !!q.correctOptionId
  const langTp = qType(q)
  // Языковые типы: проверяются машиной, если задан эталон.
  if (langTp === 'wordBank' || langTp === 'listenBank') return sentenceTokens(q.sentence ?? '').length >= 2
  if (langTp === 'listenType') return !!q.referenceAnswer?.trim()
  if (langTp === 'minimalPair') return !!q.pairA && !!q.pairB && !!q.correctPair
  if (langTp === 'flashcard') return !!q.back?.trim()
  if (langTp === 'pattern') return drillItems(q).length > 0
  // Видео: проверяет плеер — засчитан просмотр или нет.
  if (langTp === 'videoWatch') return !!q.videoUrl?.trim()
  // Обводка: проверяет сам холст — он и есть эталон, сверять нечего.
  if (langTp === 'trace') return !!q.chamo
  if (langTp === 'buildSyllable') return chamoOf(q.syllable ?? '').length >= 2
  // Сборка тапами: эталон — само слово/фраза (unscramble, charBank) либо
  // авторский порядок блоков (blockOrder).
  if (langTp === 'unscramble' || langTp === 'charBank') return charUnits(q.referenceAnswer ?? '').length >= 2
  if (langTp === 'blockOrder') return (q.sequenceItems?.length ?? 0) >= 2
  if (langTp === 'jamoType') return charUnits(q.referenceAnswer ?? '').flatMap(keysOf).length >= 2
  if (langTp === 'dialogGap') return !!q.referenceAnswer?.trim() && (q.dialog?.length ?? 0) >= 2
  if (langTp === 'wordDrop') return dropRows(q).length > 0
  if (langTp === 'crossword') return crosswordRows(q).length >= 2
  // Работа с текстом и системой: эталон записан в самом задании — вердикт у
  // утверждения, верный вариант у пропуска, столбец у предмета.
  if (langTp === 'trueFalse') return tfRows(q).length > 0
  if (langTp === 'dropdownGap') return gapChoiceRows(q).length > 0
  if (langTp === 'columnSort') return sortRows(q).length > 0 && namedColumns(q).length >= 2
  if (langTp === 'screenHotspot') return hotspotGradable(q.hotspot)
  if (langTp === 'excelTrainer') return trainerGradable(q.trainer)
  // Внешнее упражнение: проверяем ровно то, что можем, — отметку о прохождении.
  if (langTp === 'embed') return !!q.embedUrl?.trim()
  if (langTp === 'testly') return !!q.testly?.id
  // Устное задание проверяет себя само ТОЛЬКО там, где автор задал эталон
  // («прочитайте вслух»). Свободный устный ответ и описание картинки эталона
  // не имеют — они по-прежнему целиком у преподавателя.
  if (langTp === 'speaking') return !!q.targetText?.trim()
  // imageDescribe / imageCompare — только учителем.
  const tp = qType(q)
  if (tp === 'fill' || tp === 'extended') return !!q.referenceAnswer?.trim()
  // Число: автопроверяемо, когда эталон-число задан; сверка — по значению.
  if (tp === 'numeric') return parseNumeric(q.referenceAnswer) !== null
  if (tp === 'sequence') return (q.sequenceItems?.length ?? 0) >= 2
  // Сопоставление проверяется машиной: ответ — выбор пар, а не свободный текст.
  if (tp === 'matching') return (q.pairs?.length ?? 0) >= 2
  // Таблица проверяется машиной, когда у пропусков есть эталон в строках
  // (как TASK_TYPES.tableFill.grade); без эталона — к учителю. Доска — всегда учителю.
  if (tp === 'tableFill') return fillableCellKeys(q).length > 0
  return false
}

/**
 * У задания нет ТЕЛА — решать нечего.
 *
 * ЗАЧЕМ. Решатель включается по данным, а не по типу: сборка — по эталону,
 * обводка — по букве, выбор — по вариантам. Когда данных нет, ветка не
 * срабатывает, и ученик видит формулировку и пустоту под ней. Так выглядел
 * живой урок хангыля после половинчатой сверки с сидом: «Соберите слово
 * „огурец“ из слогов» с типом `single` и без единого варианта — экран, на
 * котором нечего нажать и непонятно, ждать ли.
 *
 * Здесь мы это называем вслух (плашка вместо пустоты) и не считаем пропуском:
 * такое задание не идёт ни в «Дописать», ни в ошибки.
 *
 * Список типов — только те, чей решатель ТРЕБУЕТ данных. Свободный ответ,
 * устный ответ и доска тела не имеют по определению: там достаточно вопроса.
 */
function taskBodyMissing(q: HomeworkQuizQuestion): boolean {
  const tp = qType(q)
  if (tp === 'single' || tp === 'multi') return q.options.length === 0
  switch (tp) {
    case 'trace': return !q.chamo
    case 'buildSyllable': return chamoOf(q.syllable ?? '').length < 2
    case 'unscramble':
    case 'charBank': return charUnits(q.referenceAnswer ?? '').length < 2
    case 'jamoType': return charUnits(q.referenceAnswer ?? '').flatMap(keysOf).length < 2
    case 'wordBank':
    case 'listenBank': return !(q.sentence ?? '').trim()
    case 'blockOrder':
    case 'sequence': return (q.sequenceItems ?? []).length < 2
    case 'matching': return (q.pairs?.length ?? 0) < 2
    case 'wordDrop': return dropRows(q).length === 0
    case 'crossword': return crosswordRows(q).length < 2
    case 'trueFalse': return tfRows(q).length === 0
    case 'dropdownGap': return gapChoiceRows(q).length === 0 || !(q.gapText ?? '').trim()
    case 'screenHotspot': return !hotspotGradable(q.hotspot)
    case 'excelTrainer': return !trainerGradable(q.trainer)
    case 'columnSort': return sortRows(q).length === 0 || namedColumns(q).length < 2
    case 'embed': return !q.embedUrl?.trim()
    case 'testly': return !q.testly?.id
    case 'dialogGap': return (q.dialog?.length ?? 0) < 2 || !q.referenceAnswer
    case 'pattern': return drillItems(q).length === 0
    case 'videoWatch': return !q.videoUrl
    case 'minimalPair': return !q.pairA || !q.pairB
    case 'tableFill': return !q.table
    case 'flashcard': return !(q.front ?? q.prompt ?? '').trim()
    default: return false
  }
}

/**
 * Идёт ли задание в балл домашки.
 *
 * Устное проверяет себя само, но балла не стоит — и это не осторожность, а
 * единственная честная позиция. Распознавалка возвращает текст, а не оценку
 * произношения (lib/asr.ts): исправно сказанное она не расслышит запросто, а на
 * дрилле минимальных пар (think–sink) слепа почти всегда. Ставить за это балл
 * значит оценивать ученика качеством чужого микрофона и чужой модели.
 *
 * Что автопроверка устного даёт взамен: ученику — ответ сразу, пока эталон ещё
 * в ушах; преподавателю — снятые с ленты записи, где сверка сошлась.
 */
function questionScored(q: HomeworkQuizQuestion) {
  return questionAutoGradable(q) && qType(q) !== 'speaking'
}
function questionCorrect(q: HomeworkQuizQuestion, ans: string | undefined) {
  if (!ans) return false
  if (questionIsMulti(q)) return joinIds(parseIds(ans)) === joinIds(q.correctOptionIds ?? [])
  if (questionIsChoice(q)) return ans === q.correctOptionId
  {
    const langTp = qType(q)
    if (langTp === 'wordBank' || langTp === 'listenBank') {
      if (!questionAutoGradable(q)) return false
      const want = sentenceTokens(q.sentence ?? '')
      const got = parseWords(ans)
      return got.length === want.length
        && got.every((w, i) => sameAnswer(w, want[i]))
    }
    if (langTp === 'listenType') {
      if (!questionAutoGradable(q)) return false
      return matchesAnyAnswer(ans, [q.referenceAnswer, ...(q.altAnswers ?? [])])
    }
    if (langTp === 'videoWatch') return videoAnswerDone(ans, q.videoWatchSeconds)
    // Устное: сверяется РАСШИФРОВКА записи с эталоном. Машина знает только,
    // прозвучали ли нужные слова, — произношение она не оценивает вовсе
    // (см. lib/asr.ts). Лишнее сверх эталона ошибкой не считается.
    if (langTp === 'speaking') {
      const want = q.targetText?.trim()
      return !!want && heardCovers(parseVoiceAnswer(ans).heard, want)
    }
    if (langTp === 'minimalPair') return ans === q.correctPair
    if (langTp === 'trace') return ans === 'done'
    if (langTp === 'buildSyllable') {
      const want = chamoOf(q.syllable ?? '')
      const got = ans.split(',').filter(Boolean)
      return want.length >= 2 && got.length === want.length && got.every((c, i) => c === want[i])
    }
    // Сборка тапами: ответ — склейка выбранных плиток, сверка точная посимвольно
    // (пробелы не в счёт: их не тапают). Обманки ложного «верно» дать не могут.
    if (langTp === 'unscramble' || langTp === 'charBank') {
      const want = charUnits(q.referenceAnswer ?? '')
      return want.length >= 2 && ans.replace(/\s+/g, '') === want.join('')
    }
    if (langTp === 'blockOrder') {
      const items = q.sequenceItems ?? []
      const order = ans.split(',').map(Number)
      if (items.length < 2 || order.length !== items.length || order.some(n => Number.isNaN(n))) return false
      // Формат ответа общий с sequence: авторские индексы в порядке тапов.
      return order.every((v, i) => v === i)
    }
    // Набор по буквам: сверяется собранный текст, а не путь нажатий —
    // составную гласную можно набрать двумя способами, оба верные.
    if (langTp === 'jamoType') {
      const want = charUnits(q.referenceAnswer ?? '')
      return want.length >= 1 && composeKeys(ans.split(',').filter(Boolean)) === want.join('')
    }
    // Пропуски по банку: задание засчитывается целиком — банк общий, и одна
    // перепутанная строка означает, что вторая тоже стоит не на месте.
    if (langTp === 'wordDrop') {
      const rows = dropRows(q)
      if (rows.length === 0) return false
      const given = parseDrops(ans)
      return rows.every((row, i) => dropRowCorrect(row, given[String(i)]))
    }
    // Кроссворд сверяется клетками, а не словами: пересечения проверяются сами.
    if (langTp === 'crossword') {
      const clues = crosswordRows(q)
      if (clues.length < 2) return false
      const grid = buildCrossword(clues)
      const given = parseCells(ans)
      const keys = Object.keys(grid.cells)
      return keys.length > 0 && keys.every(k => (given[k] ?? '').trim() === grid.cells[k])
    }
    // Пропуск в диалоге — диктант с контекстом: эталон плюс альтернативы.
    if (langTp === 'dialogGap') {
      if (!questionAutoGradable(q)) return false
      return matchesAnyAnswer(ans, [q.referenceAnswer, ...(q.altAnswers ?? [])])
    }
    if (langTp === 'flashcard') {
      if (!q.back?.trim()) return false
      // Карточка проверяет значение, а не форму: падеж, вид глагола, предлог и
      // дефис ошибкой не считаются («в агентстве» = «агентство»). Разбор
      // формулировки — в lib/answerMatch.ts, синонимы приходят в altAnswers.
      return matchTranslation(ans, q.back, q.altAnswers)
    }
    if (langTp === 'pattern') {
      const items = drillItems(q)
      if (items.length === 0) return false
      const given = parseDrillAnswer(ans)
      // Дрилл верен целиком: одна незакрытая форма — и конструкция не отработана.
      return items.every((item, i) => drillRowCorrect(item, given[String(i)]))
    }
    // Утверждения к тексту, пропуски со списками и раскладка по столбцам верны
    // целиком: в каждом из трёх заданий проверяется ОДИН признак на пачке, и
    // «две строки из пяти» означают, что признак не работает.
    if (langTp === 'trueFalse') {
      const rows = tfRows(q)
      if (rows.length === 0) return false
      const given = answerMap(ans)
      return rows.every((row, i) => given[String(i)] === row.verdict)
    }
    // Найди на экране: верно, если одно из первых `attempts` нажатий попало в
    // верную область. Тот же расчёт видит преподаватель (lib/screenHotspot).
    if (langTp === 'screenHotspot') return hotspotGradable(q.hotspot) && hotspotOutcome(q.hotspot, ans).correct
    // Тренажёр Excel: «исправь» — по результату на скрытых наборах; иначе — все мини-задания.
    if (langTp === 'excelTrainer') return trainerGradable(q.trainer) && trainerCorrect(q.trainer, ans)
    if (langTp === 'dropdownGap') {
      const gaps = gapChoiceRows(q)
      if (gaps.length === 0) return false
      const given = answerMap(ans)
      return gaps.every((g, i) => given[String(i)] === String(g.correct))
    }
    if (langTp === 'columnSort') {
      const items = sortRows(q)
      if (items.length === 0 || namedColumns(q).length < 2) return false
      const given = answerMap(ans)
      return items.every((it, i) => given[String(i)] === String(it.column))
    }
    // Внешнее упражнение: единственное, что мы знаем, — прошёл или нет.
    if (langTp === 'embed') return ans === EMBED_DONE
    // Сдача с нулём — отвеченное задание, но не правильное.
    if (langTp === 'testly') return testlyCredit(ans) === 1
  }
  const tp = qType(q)
  if (tp === 'fill' || tp === 'extended') {
    // altAnswers учитываются и здесь: раньше их читал только диктант, и заданное
    // учителем «принимается ещё и так» молча пропадало во «Вписать ответ».
    return questionAutoGradable(q) && matchesAnyAnswer(ans, [q.referenceAnswer, ...(q.altAnswers ?? [])])
  }
  if (tp === 'numeric') {
    // Сверка по ЗНАЧЕНИЮ: «69,94» ≡ «69.94», единицы и пробелы не в счёт,
    // попадание в ±numTolerance засчитывается (ровно как TASK_TYPES.numeric.grade).
    const want = parseNumeric(q.referenceAnswer)
    const got = parseNumeric(ans)
    if (want === null || got === null) return false
    return Math.abs(got - want) <= Math.abs(q.numTolerance ?? 0) + 1e-9
  }
  if (tp === 'tableFill') {
    // Таблица верна целиком: проводка с одним неверным счётом — неверная проводка.
    const keys = fillableCellKeys(q)
    if (keys.length === 0) return false
    const given = tableAnswer(ans)
    return keys.every(key => tableCellMatches(given[key], tableReference(q, key)))
  }
  if (tp === 'sequence') {
    const items = q.sequenceItems ?? []
    const order = ans.split(',').map(Number)
    if (order.length !== items.length || order.some(n => Number.isNaN(n))) return false
    // The authored order is [0,1,2,…]; the answer holds the student's arrangement
    // as a list of authored indices, so it's correct when already in that order.
    return order.every((v, i) => v === i)
  }
  if (tp === 'matching') {
    const pairs = q.pairs ?? []
    if (pairs.length < 2) return false
    // Ответ хранит авторский индекс правой части на каждую строку — верно, когда
    // каждая строка соединена со «своей».
    return matchingIsCorrect(parseMatchingCsv(ans, pairs.length))
  }
  return false
}

// ─── Формулировка вопроса ────────────────────────────────────────────────────
//
// «Прочитайте вслух: 아이, 우유, 나무» — инструкция и материал набраны одним
// кеглем и весом, и глаз не отличает, что делать, от того, с чем это делать.
// Инструкция уходит наверх мелкой строкой, материал остаётся крупным: читать
// его, а не задание. Если двоеточия нет — обычный заголовок, без выдумок.
function QuestionPrompt({ prompt }: { prompt: string }) {
  const parts = useMemo(() => splitLeadIn(prompt), [prompt])
  const bodyStyle: React.CSSProperties = {
    fontSize: 18, lineHeight: 1.3, fontWeight: 700, color: 'var(--color-text)', ...proseWrap,
  }
  if (!parts) return <h4 style={bodyStyle}>{bindShortWords(prompt)}</h4>
  return (
    <h4 style={bodyStyle}>
      <span style={{
        display: 'block', fontSize: 13, fontWeight: 600, lineHeight: 1.4,
        color: 'var(--color-text-2)', marginBottom: 4, ...balancedWrap,
      }}>
        {bindShortWords(parts.lead)}
      </span>
      {bindShortWords(parts.body)}
    </h4>
  )
}

// ─── Sequence solver ─────────────────────────────────────────────────────────
// Items are presented shuffled (deterministic alphabetical order) and the student
// reorders them. The answer is the current arrangement as a list of authored
// indices — correct when it equals [0,1,2,…] (the authored order).
function SequenceSolver({ items, value, disabled, showVerdict, onChange }: {
  items: string[]
  value: string | undefined
  disabled: boolean
  showVerdict: boolean
  onChange: (v: string) => void
}) {
  const isDesktop = useIsDesktop()
  const initial = useMemo(
    () => items.map((_, i) => i).sort((a, b) => items[a].localeCompare(items[b], 'ru')),
    [items],
  )
  // Seed the stored answer with the initial arrangement so the question reads as
  // "answered" (the shown order IS a valid answer the student can keep or change).
  useEffect(() => {
    if (!value) onChange(initial.join(','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const parsed = value ? value.split(',').map(Number) : initial
  const order = parsed.length === items.length && !parsed.some(Number.isNaN) ? parsed : initial

  const move = (pos: number, dir: -1 | 1) => {
    const to = pos + dir
    if (to < 0 || to >= order.length) return
    const n = [...order];[n[pos], n[to]] = [n[to], n[pos]]
    onChange(n.join(','))
  }
  const arrowBtn = (off: boolean): React.CSSProperties => ({
    width: isDesktop ? 26 : 44, height: isDesktop ? 22 : 44, borderRadius: 7, border: 'none', cursor: off ? 'default' : 'pointer',
    background: 'var(--color-bg-3)', color: 'var(--color-text-3)', display: 'flex',
    alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1,
  })
  return (
    <div className="flex flex-col" style={{ gap: 8 }}>
      {order.map((itemIdx, pos) => {
        const rightSpot = showVerdict && itemIdx === pos
        return (
          <div key={itemIdx} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14,
            border: `1px solid ${showVerdict ? (rightSpot ? 'var(--color-green-border)' : 'var(--color-red-border)') : 'var(--color-border)'}`,
            background: showVerdict ? (rightSpot ? 'var(--color-green-soft)' : 'var(--color-red-soft)') : 'var(--color-bg-input)',
          }}>
            <span style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, background: 'var(--color-purple-soft)', color: 'var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{pos + 1}</span>
            <span style={{ flex: 1, fontSize: 14, lineHeight: 1.4, color: 'var(--color-text)' }}>{items[itemIdx]}</span>
            {!disabled && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <button data-hover="layer" type="button" aria-label={`${tStatic('Переместить вверх')}: ${items[itemIdx]}`} onClick={() => move(pos, -1)} disabled={pos === 0} style={arrowBtn(pos === 0)}><ChevronUp size={14} /></button>
                <button data-hover="layer" type="button" aria-label={`${tStatic('Переместить вниз')}: ${items[itemIdx]}`} onClick={() => move(pos, 1)} disabled={pos === order.length - 1} style={arrowBtn(pos === order.length - 1)}><ChevronDown size={14} /></button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Устный ответ ────────────────────────────────────────────────────────────
//
// Запись голоса плюс честный выход из неё. Микрофона может не быть вовсе (чужой
// компьютер, запрет в браузере), а домашка при этом не сдавалась: устное задание
// оставалось неотвеченным и держало кнопку «Сдать». Отказ пишется в ответ
// отдельным маркером — задание уходит преподавателю с пометкой «без записи», а
// не притворяется выполненным.
//
// ВЕРДИКТ НА МЕСТЕ (target). У «прочитайте вслух» эталон есть — и ответ приходит
// не через неделю, а сразу: пока ученик говорил, ту же речь слушала
// распознавалка, и её текст сверяется с эталоном тут же, пока образец ещё в
// ушах. Это не оценка произношения: машина её не умеет и уметь не начнёт
// (см. lib/asr.ts). Это ответ на один вопрос — прозвучали ли нужные слова.
//
// ПОЭТОМУ ВЕРДИКТ МЯГКИЙ. Не расслышать исправно сказанное распознавалка может
// запросто, а на дрилле минимальных пар (think–sink–three–tree) она слепа почти
// всегда. Значит «не сошлось» — это не «неверно», а приглашение сказать ещё раз:
// сколько угодно и без штрафа. Запись при этом остаётся в ответе в любом случае,
// и незачтённую преподаватель услышит.
//
// БЕЗ РАСПОЗНАВАЛКИ ЭКРАН ПРЕЖНИЙ. Firefox, приложение на айфоне, задание без
// эталона — всё это прежняя ветка «записал и отправил», без единого нового
// элемента: isAsrAvailable() спрашивается до отрисовки, а не после.
export function VoiceAnswer({ value, maxSeconds, disabled, onChange, target, lang }: {
  value: string | undefined
  maxSeconds: number
  disabled: boolean
  onChange: (v: string) => void
  /** Эталон «прочитайте вслух». Задан — задание проверяет себя само. */
  target?: string
  /** Язык эталона: на нём слушает распознавалка и говорит образец. */
  lang?: string
}) {
  const t = useT()
  const skipped = value === NO_VOICE
  const want = target?.trim() ?? ''
  const checks = !!want && isAsrAvailable()
  const answer = parseVoiceAnswer(skipped ? '' : value)
  const ok = checks && !!answer.heard && heardCovers(answer.heard, want)

  if (skipped) {
    // Отказ от записи — это состояние поля, а не предупреждение: жёлтая плашка
    // во всю ширину кричала об ошибке там, где ошибки нет. Осталась одна тихая
    // строка в тон остальным полям ответа и ссылка вернуться к записи.
    return (
      <div className="flex items-center" style={{
        gap: 10, padding: '10px 12px', borderRadius: 14,
        background: 'var(--color-bg-input)', border: '1px solid var(--color-border-soft)',
      }}>
        <MicOff size={16} style={{ color: 'var(--color-muted)', flexShrink: 0 }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-2)' }}>
          {t('Без записи')}
        </span>
        {!disabled && (
          <button data-hover="layer"
            onClick={() => onChange('')}
            className="cursor-pointer"
            style={{
              marginLeft: 'auto', border: 'none', background: 'transparent', padding: 0,
              fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
              color: 'var(--color-accent)',
            }}
          >
            <OpticalText as="iskra-button-label">{t('Записать')}</OpticalText>
          </button>
        )}
      </div>
    )
  }

  /** Стереть запись, сохранив счётчик попыток: «сошлось с третьей» — это факт. */
  const retry = () => onChange(formatVoiceAnswer({ path: '', heard: '', attempts: answer.attempts }))

  const sampleBtn = lang && hasVoiceFor(lang) && (
    <button data-hover="layer"
      onClick={() => speak(want, { lang })}
      className="flex items-center cursor-pointer"
      style={btn('S', 'secondary')}
    >
      <Volume2 size={14} />
      <OpticalText as="iskra-button-label">{t('Послушать эталон')}</OpticalText>
    </button>
  )

  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <VoiceRecorder
        value={answer.path || null}
        maxSeconds={maxSeconds}
        listenLang={checks ? lang : undefined}
        onChange={(path, heard) => onChange(path
          ? formatVoiceAnswer({ path, heard: heard ?? '', attempts: answer.attempts + 1 })
          : formatVoiceAnswer({ path: '', heard: '', attempts: answer.attempts }))}
      />

      {/* Сверка. Пустая расшифровка при работающей распознавалке — это тишина,
          далёкий микрофон или отвалившаяся сеть у облачного распознавателя;
          выглядит она иначе, чем «сказал не то», и говорить должна другое. */}
      {checks && answer.path && (answer.heard ? (
        <SpeechHeard
          heard={answer.heard}
          target={want}
          ok={ok}
          title={ok ? t('Засчитано — прозвучало всё') : t('Услышано')}
        />
      ) : (
        <div style={{
          padding: '10px 14px', borderRadius: 14, fontSize: 13, lineHeight: 1.5,
          background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)',
          color: 'var(--color-text-2)',
        }}>
          {t('Не расслышал. Скажи ещё раз — ближе к микрофону и чуть громче.')}
        </div>
      ))}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {/* Незачтённая попытка ведёт не к «неверно», а обратно к микрофону. */}
        {checks && answer.path && !ok && !disabled && (
          <button data-hover="layer"
            onClick={retry}
            className="flex items-center cursor-pointer"
            style={{
              gap: 8, padding: '8px 14px', borderRadius: 999, border: 'none',
              background: 'var(--color-purple-soft)', color: 'var(--color-accent)',
              fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
            }}
          >
            <Mic size={14} />
            <OpticalText as="iskra-button-label">{t('Ещё раз')}</OpticalText>
          </button>
        )}

        {/* Образец нужен и до попытки, и после неудачной — но не после зачёта:
            там он уже прозвучал голосом самого ученика. */}
        {checks && !ok && !disabled && sampleBtn}

        {!answer.path && !disabled && (
          <button data-hover="layer"
            onClick={() => onChange(NO_VOICE)}
            className="flex items-center cursor-pointer"
            style={btn('S', 'secondary')}
          >
            <MicOff size={14} />
            <OpticalText as="iskra-button-label">{t('Не могу записать сейчас')}</OpticalText>
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Table solver ────────────────────────────────────────────────────────────
// Renders the reference table; cells marked «пусто» become inputs the student
// fills. Answers are stored as a JSON map "r,c" → value (teacher-reviewed).
/** Ответ на таблицу — JSON «строка,столбец» → значение; битая строка = пусто. */
function tableAnswer(ans: string | undefined): Record<string, string> {
  if (!ans) return {}
  try {
    const v = JSON.parse(ans)
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, string> : {}
  } catch { return {} }
}

/** Эталон ячейки: пропуск в таблице хранит своё верное значение в rows. */
function tableReference(q: Pick<HomeworkQuizQuestion, 'table'>, key: string): string {
  const [r, c] = key.split(',').map(Number)
  return q.table?.rows[r]?.[c] ?? ''
}

function TableSolver({ table, value, disabled, showVerdict, onChange }: {
  table: NonNullable<HomeworkQuizQuestion['table']>
  value: string | undefined
  disabled: boolean
  /** После проверки: каждая проверяемая ячейка — зелёная или красная. */
  showVerdict?: boolean
  onChange: (v: string) => void
}) {
  // Unified table renderer, interactive mode (fill-in cells → inputs). Same look
  // as the trainer / tests; on the phone it gets the fit ↔ zoom toggle for free.
  const isDesktop = useIsDesktop()
  // Вердикт по ячейкам, а не только «неверно» на всё задание: в проводке из
  // трёх строк ученик должен видеть, какой именно счёт он перепутал.
  const checkable = showVerdict ? new Set(fillableCellKeys({ table })) : null
  const given = tableAnswer(value)
  const cellVerdict = checkable
    ? (key: string) => checkable.has(key) ? tableCellMatches(given[key], tableReference({ table }, key)) : null
    : undefined
  return <QuestionTable table={table} mobile={!isDesktop} interactive value={value} onChange={onChange} disabled={disabled} cellVerdict={cellVerdict} />
}

/**
 * Подстановочный дрилл: одна конструкция, несколько подстановок.
 *
 * Шаблон висит шапкой и не уезжает — в этом весь смысл упражнения: ученик
 * видит, что меняется ровно одно место, и к пятой строке форма ставится уже
 * рукой, а не рассуждением. Строки идут вместе, одним заданием, потому что
 * порознь этот эффект пропадает.
 *
 * Ответы уходят наружу одной строкой-JSON — так же, как у таблицы: хранилище
 * домашки держит на вопрос ровно одну строку.
 *
 * Подсказка здесь построчная, а не на всё задание: застревают на одном слове из
 * пяти, и общая подсказка в такой ситуации либо не открывается вовсе (пока не
 * заполнены все строки, «Проверить» не появляется), либо вываливает разом все
 * пять эталонов — отработке это конец. Открытая строка стоит балла за задание,
 * как и любая другая подсказка.
 */
export function DrillSolver({ pattern, gloss, items, value, disabled, showVerdict, revealed, accent, soft, onChange, onReveal }: {
  pattern?: string
  gloss?: string
  items: PatternItem[]
  value: string | undefined
  disabled: boolean
  showVerdict: boolean
  /** Номера строк (строкой), эталон которых ученик уже открыл. */
  revealed: Record<string, true>
  accent: string
  soft: string
  onChange: (v: string) => void
  onReveal: (index: number) => void
}) {
  const t = useT()
  const isDesktop = useIsDesktop()
  const given = parseDrillAnswer(value)
  const put = (i: number, v: string) => onChange(JSON.stringify({ ...given, [String(i)]: v }))

  // СТРОКА В ОДНУ ЛИНИЮ ИЛИ В ДВЕ. Подсказка слева бывает и словом («вчера»), и
  // целой фразой на перевод («пока я нагревал раствор, студент опрокинул
  // стакан»). Слово рядом с полем читается как одна мысль — в линию хорошо. Но
  // линия держалась на flexShrink: 0 у подсказки: с длинной фразой строка
  // переставала помещаться, поле ввода уезжало за правый край, и на телефоне
  // печатать было буквально некуда. Длинная подсказка встаёт отдельной строкой
  // НАД полем; на телефоне так всегда — 360 точек ширины не делятся на две
  // колонки ни при какой длине подсказки.
  const stacked = !isDesktop || items.some(item => item.cue.length > 24)
  // Отступ под строкой (эталон, перевод) держит колонку полей: в линию он
  // равен ширине подсказки, в две строки поле начинается от края.
  const bodyIndent = stacked ? 0 : 88

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      {pattern && (
        <div style={{
          padding: '14px 16px', borderRadius: 16,
          background: soft, border: `1px solid ${accent}`,
        }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.3 }}>
            {pattern}
          </div>
          {gloss && (
            <div style={{ fontSize: 13, color: 'var(--color-text-2)', marginTop: 4 }}>{gloss}</div>
          )}
        </div>
      )}

      <div className="flex flex-col" style={{ gap: 8 }}>
        {items.map((item, i) => {
          const mine = given[String(i)] ?? ''
          const ok = drillRowCorrect(item, mine)
          const shown = !!revealed[String(i)]
          return (
            <div key={i} className="flex flex-col" style={{ gap: stacked ? 6 : 4 }}>
              <div className={stacked ? 'flex flex-col' : 'flex items-center'} style={{ gap: stacked ? 6 : 10 }}>
                <div className="flex items-center" style={{ gap: 10, flexShrink: 0, maxWidth: '100%' }}>
                  <span style={{
                    minWidth: stacked ? 0 : 78, padding: '8px 12px', borderRadius: 12,
                    background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)',
                    fontSize: 14, fontWeight: 700, color: 'var(--color-text)',
                    textAlign: stacked ? 'left' : 'center', lineHeight: 1.3,
                  }}>
                    {item.cue}
                  </span>
                  {!stacked && <span data-loop-content style={{ color: 'var(--color-muted)', flexShrink: 0 }}>→</span>}
                </div>
                <div className="flex items-center" style={{ gap: 10, flex: 1, minWidth: 0, width: stacked ? '100%' : undefined }}>
                  <input
                    value={mine}
                    onChange={e => put(i, e.target.value)}
                    disabled={disabled}
                    placeholder={t('Всё предложение целиком…')}
                    style={{
                      flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '10px 14px',
                      borderRadius: 14, fontFamily: 'inherit', fontSize: 15,
                      color: 'var(--color-text)', background: 'var(--color-bg-input)', outline: 'none',
                      border: `1px solid ${
                        showVerdict ? (ok ? 'var(--color-green-border)' : 'var(--color-red-border)')
                          : shown ? 'rgba(248,201,145,0.55)'
                          : 'var(--color-border)'
                      }`,
                      opacity: disabled ? 0.85 : 1,
                    }}
                  />
                  {/* Глазок строки. Место под него держится, пока дрилл живой:
                      иначе открытая строка становится шире соседних и колонка
                      полей едет. После проверки эталоны открыты и так — колонка
                      смыкается целиком, ровно. */}
                  {!disabled && !showVerdict && (
                    <span style={{ flexShrink: 0, width: 34, height: 34 }}>
                      {!shown && (
                        <button data-hover="layer"
                          onClick={() => onReveal(i)}
                          title={t('Показать ответ')}
                          aria-label={t('Показать ответ')}
                          className="flex items-center justify-center cursor-pointer"
                          style={{
                            width: '100%', height: '100%', borderRadius: 12,
                            border: '1px solid var(--color-border)', background: 'transparent',
                            color: 'var(--color-muted)', padding: 0,
                          }}
                        >
                          <Eye size={16} />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              </div>
              {/* Открытая строка: эталон с переводом и цена подсказки. */}
              {shown && !showVerdict && (
                <div className="flex items-start" style={{ gap: 8, paddingLeft: bodyIndent, paddingRight: 44 }}>
                  <Eye size={14} style={{ color: 'var(--color-yellow-text)', flexShrink: 0, marginTop: 2 }} />
                  <span style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--color-text-2)' }}>
                    <b style={{ color: 'var(--color-text)' }}>{item.answer}</b>
                    {item.gloss ? ` — ${item.gloss}` : ''}
                    <span style={{ color: 'var(--color-muted)' }}> · {t('балл за это задание не начисляется')}</span>
                  </span>
                </div>
              )}
              {/* Эталон и перевод — только после проверки: до неё они и есть ответ. */}
              {showVerdict && !ok && (
                <div style={{ fontSize: 13, color: 'var(--color-green-text)', fontWeight: 600, paddingLeft: bodyIndent }}>
                  {item.answer}{item.gloss ? ` — ${item.gloss}` : ''}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Карточки без повторов по id — долг и словарь приезжают разными запросами и
 * пересекаются (просроченное слово лежит и там, и там).
 */
function dedupeCards(cards: ReviewCard[]): ReviewCard[] {
  const seen = new Set<string>()
  return cards.filter(c => (seen.has(c.id) ? false : (seen.add(c.id), true)))
}

function enterDraft(current: PersistedHomeworkState, attemptId: string): PersistedHomeworkState {
  if (current.attemptId === attemptId) return current
  return {
    ...current,
    attemptId, selectedLevel: 'basic', basicSubmitted: false, submittedAt: undefined,
    basicAnswers: {}, basicChecked: {}, basicHints: {}, basicHintsOpen: {}, basicVoice: {},
    selfAssessmentValue: null, selfAssessedAt: undefined, flowStep: 0, flowQueue: undefined,
  }
}

function getInitialState(): PersistedHomeworkState {
  return {
    selectedLevel: 'basic',
    basicAnswers: {},
    hardDraft: '',
    hardSubmitted: false,
    hardFiles: [],
    hardPhotos: [],
    hardBoard: null,
    hardTaskDrafts: {},
    basicSubmitted: false,
    selfAssessmentValue: null,
    basicChecked: {},
    basicHints: {},
    basicHintsOpen: {},
    flowStep: 0,
    reviewAnswers: {},
  }
}

/**
 * Заголовок домашки на экране. Сам заголовок хранится по-русски («Домашка по
 * теме «X»»), потому что это ещё и значение в базе; переводим только обёртку,
 * а название темы — это контент урока, оно остаётся как есть.
 */
function hwTitle(title: string, tr: (s: string) => string): string {
  const m = title.match(/^Домашка по теме\s*«(.+)»$/)
  // Айфон (скрины SMM): короткий заголовок «ДЗ: <тема>» вместо «Домашка по теме
  // «…»». Остальные платформы — прежний заголовок (правка iPhone-gated).
  if (m) return PLATFORM === 'iphone' ? `${tr('ДЗ')}: ${tcStatic(m[1])}` : `${tr('Домашка по теме')} «${tcStatic(m[1])}»`
  // Доп. домашка: «Доп 2 · <урок>» (см. getExtraHomeworks).
  const x = title.match(EXTRA_TITLE_RE)
  return x ? `${tr('Доп')}${x[1] ?? ''} · ${tcStatic(x[2])}` : tcStatic(title)
}
const EXTRA_TITLE_RE = /^Доп( \d+)? · (.+)$/

export default function HomeworkFlow(props: HomeworkFlowProps) {
  const studentId = useSyncExternalStore(subscribeStudentDraftOwner, currentStudentDraftOwner)
  return <StudentHomeworkFlow key={homeworkStorageKey(props.lessonId, studentId)} {...props} studentDraftOwner={studentId} />
}

function currentStudentDraftOwner() { return getStudentSession()?.id ?? '' }
function subscribeStudentDraftOwner(onChange: () => void) {
  window.addEventListener(STUDENT_SESSION_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(STUDENT_SESSION_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function StudentHomeworkFlow({
  lessonId,
  lessonTitle,
  subject,
  homework,
  onBack,
  studentDraftOwner,
}: HomeworkFlowProps & { studentDraftOwner: string }) {
  const t = useT()
  const uiLang = useLang(s => s.lang)
  const isMobile = !useIsDesktop()
  // Нижние полосы центруются по колонке задания, а не по окну (рейл слева).
  const columnRef = useRef<HTMLElement>(null)
  useHomeworkColumnVars(columnRef, !isMobile)
  // «Доп 2 · <урок>» — заголовок доп. домашки (без «Домашка по теме «…»»).
  const extraTitle = homework.title.match(EXTRA_TITLE_RE)
  const { dark } = useTheme()
  // `subject` здесь — short_id курса («kohg»), а не слаг предмета: реестр о нём
  // не знает и ЛЮБАЯ домашка получала палитру запасного предмета — фиолетовую.
  // Отсюда «1 уровень», «Правило», «Дальше» и карточки слов оставались
  // брендовыми на коралловом английском. Курс → предмет, как во flowSubject.
  //
  // Оттенок «выключен» — это выбор ученика «один фиолетовый на все курсы», и
  // домашка обязана его слушаться: там предмет не спрашиваем вовсе, палитра
  // остаётся запасной (та самая брендовая), как было до этой правки.
  const tintOff = useTint(s => s.level) === 'off'
  const palette = subjectTheme(tintOff ? undefined : (subjectSlugFor(subject) ?? subject), dark)
  // Чанк волны подтверждения грузится заранее: к сдаче он уже на месте.
  useEffect(() => { void preloadConfirmWave() }, [])
  const readingVisible = useReadingVisible(s => s.visible)
  const setHomeworkWidgetFeedback = useDashboard(s => s.setHomeworkWidgetFeedback)
  const clearHomeworkWidgetFeedback = useDashboard(s => s.clearHomeworkWidgetFeedback)
  // Свайп от левого края = кнопка «Назад» в шапке домашки.
  const backFromHomework = () => { clearHomeworkWidgetFeedback(); onBack() }
  useSwipeBack(backFromHomework, isMobile)
  // Тот же шаг для системной «Назад» (Android) — общий стек overlayStack.
  useScreenBack('homework', backFromHomework)
  const setAnswerFlight = useDashboard(s => s.setAnswerFlight)
  const openCourses = useDashboard(s => s.openCourses)
  const currentLessonId = useDashboard(s => s.currentLessonId)
  const questionSectionRefs = useRef<Record<string, HTMLElement | null>>({})
  // Итоги сдачи — цель прокрутки из нижней полосы («Сдано ✓»).
  const summaryRef = useRef<HTMLElement | null>(null)
  const [resultActionsHeight, setResultActionsHeight] = useState(64)
  // Same scroll-dock logic as the lesson page: when the pane scrolls, the
  // Back/title row docks onto the topbar line (a fixed twin), the topbar
  // auto-compacts, and the rest-state row fades out.
  // iPhone: нижний нав — НАТИВНЫЙ таб-бар, он не сворачивается на скролле, поэтому
  // синхрон нижних панелей здесь дал бы рассинхрон с нативом. Держим навбар-свёртку
  // как источник только для Android/веб (MobileBottomNav); на iPhone панели стоят
  // неподвижно (стиль mini-бара остаётся).
  const navCollapsedRaw = useNavCollapse()
  const navCollapsed = PLATFORM === 'iphone' ? false : navCollapsedRaw
  const docked = useDashboard(s => s.lessonScrolled)
  const topBarCompact = useDashboard(s => s.topBarCompact)
  const topBarBox = useDashboard(s => s.topBarBox)
  const dockTitleRef = useRef<HTMLDivElement>(null)
  const [dockTitleMax, setDockTitleMax] = useState<number | undefined>(undefined)
  const basicProgress = useStudentData(s => s.progress[lessonId])
  const courseReset = useStudentData(s => s.progress[courseResetRef(subject)]?.comment)
  const passingScore = basicProgress?.result?.attemptId ? basicProgress.result.passingScore : homework.recommendationScore
  const basicLevel = homework.levels.find(level => level.id === 'basic')
  const hardLevel = homework.levels.find(level => level.id === 'hard')
  // Нет реального сложного уровня → не показываем вход в хард (кнопки/CTA/карточка).
  const showHard = homework.hasHardLevel !== false
  const [state, setState] = useState<PersistedHomeworkState>(() => {
    let initial = getInitialState()
    try {
      const raw = window.localStorage.getItem(homeworkStorageKey(lessonId, studentDraftOwner))
      if (raw) initial = { ...initial, ...JSON.parse(raw) }
    } catch { /* No readable local draft. */ }
    const attempt = basicProgress?.result
    return attempt?.draft && attempt.attemptId ? enterDraft(initial, attempt.attemptId) : initial
  })
  useEffect(() => {
    const r = basicProgress?.result
    if (!r?.attemptId) return
    setState(current => {
      if (r.draft) return enterDraft(current, r.attemptId!)
      const self = r.selfAssessment
      if (current.attemptId === r.attemptId && current.basicSubmitted &&
        (!self || self.assessedAt === current.selfAssessedAt)) return current
      return { ...current, attemptId: r.attemptId, basicSubmitted: true,
        ...(self ? { selfAssessmentValue: self.value, selfAssessedAt: self.assessedAt } : {}) }
    })
  }, [basicProgress?.result?.attemptId, basicProgress?.result?.draft, basicProgress?.status,
    basicProgress?.result?.selfAssessment?.value, basicProgress?.result?.selfAssessment?.assessedAt])
  const [showResultModal, setShowResultModal] = useState<'basic' | 'hard' | null>(null)
  /**
   * Отправка, которая не дошла до базы.
   *
   * Раньше `upsert` шёл без проверки ошибки, а модалка «Домашка сдана»
   * показывалась сразу и безусловно: при отвалившейся сети или истёкшей сессии
   * ученик видел «сдано», учитель не видел ничего, а ответы пропадали. Теперь
   * неудача остаётся на экране до тех пор, пока запись не пройдёт: текст плюс
   * «Повторить», который отправляет ровно то же самое.
   */
  const [submitFailed, setSubmitFailed] = useState<{ text: string; retry: () => void } | null>(null)
  // Сдача недоделанной домашки спрашивает подтверждение прямо в кнопке:
  // пропущенные пойдут в ошибки, и отменить это ученик уже не сможет.
  const [confirmSubmitAsIs, setConfirmSubmitAsIs] = useState(false)
  const [showTheory, setShowTheory] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [showBoard, setShowBoard] = useState(false)
  const [openBoards, setOpenBoards] = useState<Set<string>>(new Set())

  // Серверная переписка по сложным заданиям: решения ученика (attachments.tasks)
  // + комментарии преподавателя (review_attachments.tasks). Тянем строку
  // `${lessonId}-hard` и слушаем её изменения — чтобы вердикт учителя появлялся
  // у ученика сразу, а история раундов не терялась.
  const [hardRow, setHardRow] = useState<LegacyHardRow | null>(null)
  const [hardBusy, setHardBusy] = useState(false)
  const hardSubmittingRef = useRef(false)
  const [hardActiveKey, setHardActiveKey] = useState('')
  const reloadHardRow = React.useCallback(async () => {
    const session = getStudentSession()
    if (!session?.id) return
    const { data } = await supabase
      .from('lesson_progress')
      // comment/review_comment/status/updated_at нужны для миграции legacy-харда в раунды.
      .select('comment, attachments, review_comment, review_attachments, status, updated_at')
      .eq('student_id', ownerStudentIdFor(subject))
      .eq('lesson_ref', `${lessonId}-hard`)
      .maybeSingle()
    setHardRow((data as LegacyHardRow) ?? null)
  }, [lessonId, subject])
  // Диктор этой домашки. Пока голос не закреплён в пикере, каждое занятие
  // читается своим человеком — понимать одного диктора и понимать язык это
  // разные умения (см. setVoiceScene в lib/speech.ts).
  useEffect(() => {
    const scene = `hw:${lessonId}`
    setVoiceScene(scene)
    return () => clearVoiceScene(scene)
  }, [lessonId])
  useEffect(() => {
    reloadHardRow()
    const session = getStudentSession()
    if (!session?.id) return
    // Unique channel name per mount — Supabase caches channels by name and throws
    // if `.on()` is called on an already-subscribed instance (React StrictMode
    // double-invokes effects). Mirrors useHardSubmissions' per-instance naming.
    const channelName = `hw-hard-${lessonId}-${session.id}-${Math.random().toString(36).slice(2)}`
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lesson_progress', filter: `student_id=eq.${ownerStudentIdFor(subject)}` }, payload => {
        const ref = (payload.new as { lesson_ref?: string } | null)?.lesson_ref
        if (ref === `${lessonId}-hard`) reloadHardRow()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [lessonId, reloadHardRow])

  // Full-screen image viewer. A base64 data URL can't be opened in a new tab —
  // browsers block top-level navigation to data: URLs — so we show it inline.
  const [lightbox, setLightbox] = useState<string | null>(null)
  /**
   * Разлёт звёздочек на верный ответ (docs/MEMORY_STANDARD.md, Р10).
   *
   * Это СОБЫТИЕ, а не состояние задания: зелёная рамка держится, пока открыт
   * разбор, а звёздочки летят один раз, в момент попадания. Поэтому ключ живёт
   * отдельно от ответов — иначе после F5 или возврата к разобранному заданию
   * они вспыхивали бы заново на каждом рендере.
   */
  const [burst, setBurst] = useState<{ id: string; n: number } | null>(null)
  const fireBurst = (id: string) => {
    setBurst(b => ({ id, n: (b?.n ?? 0) + 1 }))
    // Верный ответ — тихий контур по краю карточки задания (только где карточка
    // есть: ПК и айпад в ландшафте). Полная волна — только на сдаче.
    if (!isMobile) pulseConfirmEdge(questionSectionRefs.current[id], { palette: subjectWavePalette(subjectSlugFor(subject) ?? subject, palette.accent), cornerRadius: 24 })
  }
  const setHardCompleted = useDashboard(s => s.setHardCompleted)
  // Teacher's verdict on the hard essay, synced from `lesson_progress` on load.
  // Drives the submitted-panel badge so an accept/return actually shows here.
  const hardVerdict = useDashboard(s => s.lessonAssessments[lessonId]?.hardStatus)
  // Какой уровень открыть при входе (карточка «Сложный уровень» открывает хард).
  const initialTarget = useDashboard(s => s.homeworkInitialTarget)
  const clearInitialTarget = useDashboard(s => s.clearHomeworkInitialTarget)
  useEffect(() => {
    if (!initialTarget) return
    const level = initialTarget === 'hard' && showHard ? 'hard' : 'basic'
    if (state.selectedLevel !== level) {
      setState(current => ({ ...current, selectedLevel: level }))
      return
    }
    if (initialTarget === 'result') {
      summaryRef.current?.focus({ preventScroll: true })
      summaryRef.current?.scrollIntoView({ block: 'nearest' })
    }
    clearInitialTarget()
  }, [initialTarget, clearInitialTarget, state.selectedLevel, showHard])
  // Сверка с базой стёрла результат этого урока — учитель обнулил курс, сдачи
  // больше нет ни у кого (lib/homeworkReset.ts). Перечитываем себя с нуля: без
  // этого экран остался бы на «Домашка сдана», а автосейв ниже вернул бы
  // стёртое в localStorage через долю секунды.
  const homeworkResetTick = useDashboard(s => s.homeworkResetTick)
  useEffect(() => {
    if (!homeworkResetTick?.ids.includes(lessonId)) return
    setState(getInitialState())
    setShowResultModal(null)
    setSubmitFailed(null)
  }, [homeworkResetTick, lessonId])

  // Первый прогон пропускаем: на монтировании состояние ещё то же, что в
  // localStorage, а вот `touchedAt` обновился бы — и черновик, сделанный ДО
  // обнуления курса, притворился бы свежей работой просто потому, что урок
  // открыли посмотреть.
  const savedOnce = useRef(false)
  useEffect(() => {
    if (!savedOnce.current) { savedOnce.current = true; return }
    // A full quota (board/photos in state) or blocked storage must not crash
    // the lesson; the server copy and the in-memory state stay intact.
    try {
      window.localStorage.setItem(
        homeworkStorageKey(lessonId, studentDraftOwner),
        JSON.stringify({ ...state, touchedAt: new Date().toISOString() }),
      )
    } catch (e) {
      console.error('[homework draft] local save failed', e)
    }
  }, [lessonId, state])

  // Cap the docked title so its right edge stays 10px clear of the centred top
  // bar (mirrors the lesson page). Left-anchored after the fixed Back button, so
  // the measurement converges in one pass.
  useLayoutEffect(() => {
    if (!docked || !topBarBox) { setDockTitleMax(undefined); return }
    const el = dockTitleRef.current
    if (!el) return
    const GAP = 10
    const left = el.getBoundingClientRect().left
    setDockTitleMax(Math.max(0, topBarBox.left - GAP - left))
  }, [docked, topBarBox, state.selectedLevel])

  const basicQuestions = basicLevel?.questions ?? []
  // У подключённого теста свой результат и разбор. Не дублируем его общей
  // оценкой и не считаем целый тест одним неверным ответом.
  const onlyTestly = basicQuestions.length > 0 && basicQuestions.every(q => qType(q) === 'testly')
  const singleTestly = onlyTestly && basicQuestions.length === 1
  const testlyReceiptShown = singleTestly && !!basicProgress?.result?.testlyPending
  useEffect(() => {
    if (testlyReceiptShown) setShowResultModal(current => current === 'basic' ? null : current)
  }, [testlyReceiptShown, showResultModal])
  // Словарь урока — это сами flashcard-задания домашки, показанные лицом и
  // оборотом до начала решения (см. VocabIntro). Отдельного списка слов у урока
  // нет, и заводить его значило бы держать одно слово в двух местах.
  const vocabWords = useMemo(
    () => basicQuestions.filter(q => qType(q) === 'flashcard' && !!q.back?.trim()),
    [basicQuestions],
  )
  /**
   * Индексы, с которых начинается новая часть домашки.
   *
   * Шаг ровный (SECTION_SIZE), но граница сдвигается вперёд, если попала внутрь
   * группы вопросов к одному отрывку: текст показывается один раз на группу, и
   * разрез оставил бы отрывок в предыдущей части, а вопросы к нему — в
   * следующей. Короткая домашка на части не режется вовсе.
   */
  const sectionStarts = useMemo(() => {
    if (basicQuestions.length <= SECTION_SIZE) return []
    const starts = [0]
    for (let i = SECTION_SIZE; i < basicQuestions.length; i += SECTION_SIZE) {
      let at = i
      while (
        at < basicQuestions.length
        && !!basicQuestions[at].passage
        && basicQuestions[at].passage === basicQuestions[at - 1]?.passage
      ) at++
      if (at < basicQuestions.length && at !== starts[starts.length - 1]) starts.push(at)
    }
    return starts
  }, [basicQuestions])

  // Конспект урока для шторки «Конспект». Берётся из того же источника, что и
  // страница урока, поэтому второй копии текста не появляется. Урока может не
  // быть в каталоге (назначенное ДЗ вне курса) — тогда кнопки просто нет.
  const theoryParagraphs = useMemo(() => {
    // У доп. домашки ключ `<урок>~<доп>` — конспект берём у самого урока.
    const lesson = findLessonById(baseLessonRef(lessonId))
    return lesson ? getLessonDetail(lesson).paragraphs : []
  }, [lessonId])
  // Сдана ли работа: тогда в шторке открыт «Разбор после сдачи» (lib/answerReveal).
  // Без харда работа урока — сама базовая домашка.
  const theoryAssessment = useDashboard(s => s.lessonAssessments[lessonId])
  const theoryUnlocked = state.hardSubmitted || !!theoryAssessment?.hardStatus
    || (!showHard && (state.basicSubmitted || !!theoryAssessment))
  // Следующий открытый урок того же курса — кнопка после сдачи, когда ни
  // ошибок, ни харда не осталось: ученику не нужно искать его в треке.
  const courseSubjects = useStudentData(s => s.subjects)
  const nextLessonId = useMemo(() => {
    const base = baseLessonRef(lessonId)
    for (const subj of courseSubjects) {
      const all = subj.modules.flatMap(m => m.lessons)
      const at = all.findIndex(l => l.id === base)
      if (at < 0) continue
      return all.slice(at + 1).find(l => l.status !== 'locked' && l.status !== 'completed')?.id ?? null
    }
    return null
  }, [courseSubjects, lessonId])
  // Задание без тела считаем закрытым: ответить на него нельзя, и держать из-за
  // него всю домашку в «не доделано» — значит запереть ученика (см. taskBodyMissing).
  const answeredCount = basicQuestions.filter(question =>
    taskBodyMissing(question) || questionAnswered(question, state.basicAnswers[question.id])).length
  const basicCompleted = basicQuestions.length > 0 && answeredCount === basicQuestions.length

  // Подсмотренное подсказкой не идёт в балл: ученик увидел ответ до того, как
  // вспомнил его сам, и засчитывать это как знание — врать в первую очередь ему.
  // Тест из Тестли идёт в балл долей: 14 из 19 — это 0,74 задания, а не «мимо».
  const basicCorrectCount = useMemo(() => {
    return basicQuestions.reduce((sum, question) => {
      if (!questionScored(question) || state.basicHints[question.id]) return sum
      const ans = state.basicAnswers[question.id]
      if (qType(question) === 'testly') return sum + testlyCredit(ans)
      return sum + (questionCorrect(question, ans) ? 1 : 0)
    }, 0)
  }, [basicQuestions, state.basicAnswers, state.basicHints])
  // Score over the auto-gradable subset (choice + text/fill with an эталон),
  // mirroring TestFlow. When nothing is auto-gradable (all teacher-reviewed),
  // submitting the answers counts as a full pass so the hard level can open.
  const basicGradableCount = useMemo(
    () => basicQuestions.filter(questionScored).length,
    [basicQuestions],
  )
  const basicScore = basicGradableCount > 0
    ? Math.round((basicCorrectCount / basicGradableCount) * 100)
    : (basicCompleted ? 100 : 0)
  const basicPassed = basicScore >= passingScore
  // Сколько баллов не хватает до харда. Раньше это было только текстом
  // «нужен результат 80+», и ученик считал разницу сам.
  const basicGapToHard = Math.max(0, passingScore - basicScore)
  /**
   * Разбор итогов: задания, которые после сдачи нужно пересмотреть.
   *
   * Сюда попадает и неотвеченное: домашку можно сдать, не дойдя до конца, и
   * «просто пропустил» в итогах должно быть видно наравне с ошибкой.
   */
  const basicWrong = useMemo(
    () => basicQuestions
      .map((q, i) => ({ q, number: i + 1 }))
      .filter(({ q }) => qType(q) !== 'testly' && questionAutoGradable(q)
        && (!!state.basicHints[q.id] || !questionCorrect(q, state.basicAnswers[q.id]))),
    [basicQuestions, state.basicAnswers, state.basicHints],
  )
  /**
   * Задания без ответа — с их номерами. Нужны и для напоминания в конце
   * списка, и для чипсов-навигации: «осталось 1» без указания, какое именно,
   * заставляло ученика листать всю домашку заново.
   */
  const basicUnanswered = useMemo(
    () => basicQuestions
      .map((q, i) => ({ q, number: i + 1 }))
      // Задание без тела в «Дописать» не зовём: возвращаться к нему некуда,
      // решать там нечего (см. taskBodyMissing).
      .filter(({ q }) => !taskBodyMissing(q) && !questionAnswered(q, state.basicAnswers[q.id])),
    [basicQuestions, state.basicAnswers],
  )
  // Ответил ещё на одно — подтверждение сдачи снимается: речь уже про другое
  // число пропусков, и «да» из прошлого состояния к нему не относится.
  useEffect(() => { setConfirmSubmitAsIs(false) }, [answeredCount])
  // Задания без автопроверки (устные, описание картинки, доска) — их смотрит
  // преподаватель, и в «ошибки» они не идут.
  const basicReviewCount = useMemo(
    () => basicQuestions.filter(q => !questionAutoGradable(q)).length,
    [basicQuestions],
  )
  // Хард открыт, если база сдана на нужный балл ЛИБО на сервере уже есть статус
  // хард-работы (submitted/returned/completed) — иначе после возврата на другом
  // устройстве (нет локальных ответов) хард показался бы «закрытым».
  const hardUnlocked = ((homeworkDisplayScore(basicProgress?.result) ?? -1) >= passingScore) || !!hardVerdict
  const selectedLevel = state.selectedLevel

  // Сдача базы в полёте — второй клик не шлёт её повторно (см. submitBasic).
  // Ref, а не state: объявлен до раннего return, чтобы порядок хуков не плыл.
  const submittingBasicRef = useRef(false)

  if (!basicLevel || !hardLevel) return null


  /**
   * Снимок работы для преподавателя: что спрашивали, что ответил ученик, как
   * это оценила машина. Собирается на клиенте, потому что только здесь известны
   * и определения заданий, и подписи вариантов, и подсказки, которыми ученик
   * пользовался. Уходит в lesson_progress.attachments базовой строки.
   */
  function buildBasicSnapshot(): BasicAnswersPayload {
    const rows: BasicAnswerRow[] = basicQuestions.map((question, index) => {
      const raw = state.basicAnswers[question.id]
      const tp = qType(question)
      const autoGradable = questionAutoGradable(question)
      const hinted = !!state.basicHints[question.id]
      const answered = questionAnswered(question, raw)
      // Устный ответ хранится кодеком (путь + расшифровка + попытки), описание
      // картинки голосом — по-прежнему голым путём. Плеер витрины играет
      // row.answer напрямую, поэтому наружу отдаём именно путь.
      const voicePath = tp === 'speaking' ? parseVoiceAnswer(raw).path : (raw ?? '')
      const voice = (tp === 'speaking' || question.responseMode === 'speak')
        && !!voicePath && voicePath !== NO_VOICE

      // Ответ в читаемом виде. Выбор хранится id-шниками, сборка предложения —
      // словами через пробел, порядок — индексами: преподавателю нужно то, что
      // видел ученик, а не внутреннее представление.
      let answer = raw ?? ''
      let testly: BasicAnswerRow['testly']
      let hotspot: BasicAnswerRow['hotspot']
      if (questionIsMulti(question)) {
        answer = parseIds(raw)
          .map(id => question.options.find(o => o.id === id)?.text ?? id)
          .join(', ')
      } else if (questionIsChoice(question)) {
        answer = question.options.find(o => o.id === raw)?.text ?? (raw ?? '')
      } else if (tp === 'sequence') {
        const items = question.sequenceItems ?? []
        answer = (raw ?? '').split(',')
          .map(n => items[Number(n)])
          .filter(Boolean)
          .join(' → ')
      } else if (tp === 'matching' && (question.pairs?.length ?? 0) >= 2) {
        answer = formatMatching(question.pairs!, parseMatchingCsv(raw, question.pairs!.length))
      } else if (tp === 'minimalPair') {
        answer = (raw === 'B' ? question.pairB : raw === 'A' ? question.pairA : '') ?? ''
      } else if (tp === 'videoWatch') {
        // Ответ на видео — служебная строка плеера. Преподавателю нужен не
        // «w=372;p=150», а сколько ученик реально отсмотрел.
        const v = parseVideoAnswer(raw)
        const need = videoRequiredSeconds(question.videoWatchSeconds, v.duration)
        answer = v.watched > 0
          ? `${formatClock(v.watched)}${need > 0 ? ` ${tStatic('из')} ${formatClock(need)}` : ''}`
          : ''
      } else if (tp === 'trueFalse') {
        // Карта «номер утверждения → вердикт» преподавателю нечитаема:
        // разворачиваем в те же строки, что видел ученик.
        const given = answerMap(raw)
        answer = tfRows(question)
          .map((row, i) => `${i + 1}. ${TF_CAPTION[given[String(i)] ?? ''] ?? '—'}`)
          .join('; ')
      } else if (tp === 'screenHotspot' && hotspotGradable(question.hotspot)) {
        // Преподавателю — куда нажимал ученик, словами; картинку с отметками
        // рисует BasicAnswersList по row.hotspot.
        const o = hotspotOutcome(question.hotspot, raw)
        answer = o.taps.map((_, i) => `${i + 1}. ${o.hits[i].area ? `«${o.hits[i].area!.label}»` : tStatic('мимо')}`).join('; ')
        hotspot = { spec: question.hotspot, taps: raw ?? '' }
      } else if (tp === 'excelTrainer' && trainerGradable(question.trainer)) {
        // Преподавателю — формула ученика или его правки ячеек, текстом.
        const a = parseTrainerAnswer(raw)
        answer = question.trainer.fix ? (a.formula ?? '—') + (a.hints ? ` (${tStatic('подсказок')}: ${a.hints})` : '')
          : Object.entries(a.cells ?? {}).map(([k, v]) => `${k} = ${v ?? ''}`).join('; ') || '—'
      } else if (tp === 'dropdownGap') {
        const given = answerMap(raw)
        answer = gapChoiceRows(question)
          .map((g, i) => g.options[Number(given[String(i)])] ?? '—')
          .join(' · ')
      } else if (tp === 'columnSort') {
        const cols = namedColumns(question)
        const given = answerMap(raw)
        answer = sortRows(question)
          .map((it, i) => `${it.text} → ${cols[Number(given[String(i)])] ?? '—'}`)
          .join('; ')
      } else if (tp === 'embed') {
        answer = raw === EMBED_DONE ? tStatic('прошёл') : ''
      } else if (tp === 'testly') {
        answer = testlyDoneAt(raw) !== null ? tStatic('сдал тест в Тестли') : ''
        const sc = testlyScoreOf(raw)
        if (question.testly?.id) {
          testly = {
            testId: question.testly.id,
            ...(sc ? { got: sc.got, max: sc.max, ...(sc.pending ? { pending: true } : {}) } : {}),
            ...(testlyDoneAt(raw) ? { submittedAt: testlyDoneAt(raw)! } : {}),
          }
        }
      } else if (tp === 'pattern') {
        // Дрилл хранится JSON-картой «строка → что вписали»: преподавателю она
        // нечитаема, разворачиваем в те же строки, что видел ученик.
        const given = parseDrillAnswer(raw)
        answer = drillItems(question)
          .map((item, i) => `${item.cue} → ${given[String(i)]?.trim() || '—'}`)
          .join('; ')
      } else if (tp === 'speaking' && raw !== NO_VOICE) {
        answer = voicePath
      } else if (raw === NO_VOICE) {
        answer = ''
      }

      // Эталон — тем же способом, что и подсказка ученику, плюс варианты выбора.
      let correct = hintFor(question)
      if (questionIsMulti(question)) {
        correct = (question.correctOptionIds ?? [])
          .map(id => question.options.find(o => o.id === id)?.text ?? id)
          .join(', ')
      } else if (questionIsChoice(question)) {
        correct = question.options.find(o => o.id === question.correctOptionId)?.text ?? ''
      } else if (tp === 'sequence') {
        correct = (question.sequenceItems ?? []).join(' → ')
      } else if (tp === 'matching') {
        correct = (question.pairs ?? []).map(p => `${p.left} → ${p.right}`).join('; ')
      } else if (tp === 'trueFalse') {
        correct = tfRows(question).map((row, i) => `${i + 1}. ${TF_CAPTION[row.verdict]}`).join('; ')
      } else if (tp === 'screenHotspot' && question.hotspot) {
        correct = question.hotspot.targets.map(a => `«${a.label}»`).join(` ${tStatic('или')} `)
      } else if (tp === 'excelTrainer' && question.trainer) {
        correct = question.trainer.fix?.answer ?? (question.trainer.goals ?? []).map(g => g.text).join('; ')
      } else if (tp === 'dropdownGap') {
        correct = gapChoiceRows(question).map(g => g.options[g.correct]).join(' · ')
      } else if (tp === 'columnSort') {
        const cols = namedColumns(question)
        correct = sortRows(question).map(it => `${it.text} → ${cols[it.column] ?? '—'}`).join('; ')
      } else if (tp === 'pattern') {
        correct = drillItems(question).map(item => item.answer).join('; ')
      } else if (tp === 'videoWatch') {
        const need = videoRequiredSeconds(
          question.videoWatchSeconds, parseVideoAnswer(raw).duration,
        )
        correct = need > 0 ? `${tStatic('нужно')} ${formatClock(need)}` : ''
      } else if (tp === 'speaking') {
        correct = question.targetText?.trim() ?? ''
      }

      const verdict: BasicAnswerVerdict =
        raw === NO_VOICE ? 'skip'
          : !answered ? 'empty'
          // «Подглядел» — только про ответ, открытый ДО проверки. Подсказка
          // теперь и появляется-то после ошибки, и если пометить такую работу
          // «подсказкой», преподаватель прочтёт «сдался, не пробуя» там, где
          // ученик честно ответил и не угадал.
          : hinted && !state.basicChecked[question.id] ? 'hint'
          : !autoGradable ? 'review'
          : questionCorrect(question, raw) ? 'correct'
          // Устное, где сверка НЕ сошлась, — это не «неверно»: машина не
          // подтвердила, а не опровергла. Отличить «сказал не то» от «не
          // расслышала» может только ухо, поэтому такая запись идёт
          // преподавателю с расшифровкой рядом. Зачтённые к нему не попадают
          // вовсе — см. BasicAnswersList.
          : tp === 'speaking' ? 'review'
          : 'wrong'

      return {
        n: index + 1,
        prompt: shortPrompt(question.front ? `${question.front} — ${question.prompt}` : question.prompt),
        type: tp,
        answer,
        ...(correct ? { correct } : {}),
        verdict,
        ...(voice ? { voice: true } : {}),
        ...(testly ? { testly } : {}),
        ...(hotspot ? { hotspot } : {}),
        // Ответ голосом: текст — в answer, записи — учителю послушать.
        ...(tp === 'extended' && (state.basicVoice?.[question.id]?.length ?? 0) > 0
          ? { dictation: state.basicVoice![question.id] } : {}),
        // Что услышала распознавалка — преподавателю в незачтённых: по нему
        // сразу видно, ученик сказал не то или машина не расслышала.
        ...(tp === 'speaking' && parseVoiceAnswer(raw).heard
          ? { heard: parseVoiceAnswer(raw).heard, attempts: parseVoiceAnswer(raw).attempts }
          : {}),
      }
    })
    return {
      v: 'basic-1',
      attemptId: state.attemptId ?? basicProgress?.result?.attemptId,
      testlyKey: basicProgress?.result?.testlyKey,
      ...(state.selfAssessmentValue != null && state.selfAssessedAt
        ? { selfAssessment: { value: state.selfAssessmentValue, assessedAt: state.selfAssessedAt } } : {}),
      reviewRequired: basicReviewCount > 0,
      recommendationScore: passingScore,
      gradable: basicGradableCount,
      correct: Math.round(basicCorrectCount * 100) / 100,
      rows,
    }
  }

  async function submitToSupabase(
    level: 'basic' | 'hard',
    score: number,
    comment: string,
    attachments?:
      | { photos: string[]; board: string | null }
      | { v: 2; tasks: HardTaskStudentBlock[] }
      | BasicAnswersPayload,
  ) {
    function retry() {
      if (level === 'basic' && attachments && 'v' in attachments && attachments.v === 'basic-1') {
        void submitBasic(attachments, score)
      } else {
        void submitToSupabase(level, score, comment, attachments)
      }
    }
    const session = getStudentSession()
    if (!session?.id || session.id !== studentDraftOwner) {
      // Без сессии записать некуда — но и «сдано» показывать нельзя.
      setSubmitFailed({
        text: tStatic('Ответы не отправлены — войдите в аккаунт ученика и повторите.'),
        retry,
      })
      return false
    }
    // Basic level is auto-graded — mark completed immediately if score meets threshold.
    // Hard level (essay) always goes to submitted and awaits teacher review.
    //
    // Исключение: если в базе есть задания без автопроверки (устное, описание
    // картинки, доска), закрывать её баллом нельзя. Балл считается только по
    // автопроверяемым, и ученик мог набрать 100, пока его запись никто не
    // слушал: домашка вставала «выполнена», а у преподавателя в очереди
    // числилась проверенной. Такая сдача ждёт преподавателя.
    const needsTeacher = level === 'basic' && homeworkResult(attachments, score).pending
    const status = level === 'basic' && score >= passingScore && !needsTeacher
      ? 'completed'
      : 'submitted'
    const owner = ownerStudentIdFor(subject)
    const ref = level === 'hard' ? `${lessonId}-hard` : lessonId
    let { data, error } = await supabase.from('lesson_progress').upsert({
      student_id: owner,
      lesson_ref: ref,
      subject,
      status,
      score: needsTeacher ? null : score,
      comment,
      attachments: attachments ?? {},
    }, { onConflict: 'student_id,lesson_ref' }).select('attachments').single()
    if (getStudentSession()?.id !== studentDraftOwner) return false
    if (error && level === 'basic' && onlyTestly && attachments && 'v' in attachments && attachments.v === 'basic-1') {
      // The webhook can close this attempt first. Its authoritative snapshot is
      // immutable; a differently rounded browser snapshot must not show a false
      // submission failure or overwrite the server's grade.
      const { data: stored, error: readError } = await supabase.from('lesson_progress')
        .select('status,attachments').eq('student_id', owner).eq('lesson_ref', ref).maybeSingle()
      if (!readError && isStoredTestlySubmission(attachments, stored)) {
        data = { attachments: stored!.attachments }
        error = null
      }
    }
    if (error) {
      // Сдача — единственная запись, ради которой ученик делал домашку. Молча
      // проглотить её ошибку нельзя: экран покажет «сдано», а работы не будет
      // ни у кого. Событие уходит и в аналитику — иначе в проде такие потери
      // видны только по жалобе.
      console.error('[homework submit]', error)
      trackEvent('homework_submit_failed', {
        lesson_ref: ref, kind: level,
        code: error.code ?? '', msg: String(error.message ?? '').slice(0, 120),
      })
      setSubmitFailed({
        text: tStatic('Ответы не отправлены — проверьте связь и повторите.'),
        retry,
      })
      return false
    }
    if (getStudentSession()?.id !== studentDraftOwner) return false
    setSubmitFailed(null)
    if (level === 'basic' && data?.attachments?.attemptId) {
      setState(current => ({ ...current, attemptId: data.attachments.attemptId }))
    }
    trackEvent('homework_submit', { lesson_ref: ref, kind: level })
    // Новогодний стикер за сданную домашку — один на домашку (база и хард
    // делят lessonId). Не ждём и не роняем сдачу: вне сезона earnSticker
    // молчит, ошибки глотает, повтор за тот же ref — no-op.
    void earnSticker(owner, 'hw', lessonId)
    if (level === 'basic') void captureBasicToDeck()
    useStudentData.getState().load()
    return true
  }

  /**
   * Сдача базы: окно «Домашка сдана» — только после ответа базы. Раньше оно
   * открывалось сразу, «продолжить» ставило basicSubmitted в localStorage, и
   * после F5 кнопки повтора уже не было, а сверка с базой через 15 минут стирала
   * черновик с ответами. Теперь при сбое — красная плашка с повтором, окна нет,
   * черновик на месте.
   */
  async function submitBasic(previous?: BasicAnswersPayload, score = basicScore) {
    if (submittingBasicRef.current) return
    submittingBasicRef.current = true
    try {
      const snapshot = previous ?? buildBasicSnapshot()
      // Keep the first submission's identity even if the commit succeeds but
      // the response is lost. Testly reconciles against its webhook separately.
      if (!snapshot.attemptId && !onlyTestly) {
        snapshot.attemptId = crypto.randomUUID()
        const attemptId = snapshot.attemptId
        setState(current => ({ ...current, attemptId }))
      }
      const ok = await submitToSupabase('basic', score, '', snapshot)
      if (ok) setShowResultModal('basic')
    } finally {
      submittingBasicRef.current = false
    }
  }

  // Testly-only homework is submitted as soon as all linked tests finish.
  // Later teacher grading also persists a fresh snapshot and refreshes the track.
  const testlySnapshot = basicQuestions.some(q => qType(q) === 'testly') ? JSON.stringify(state.basicAnswers) : ''
  const syncedTestly = useRef(testlySnapshot)
  useEffect(() => {
    if (!basicQuestions.some(q => qType(q) === 'testly' && testlyDoneAt(state.basicAnswers[q.id]) !== null)) return
    if (basicProgress?.result?.attemptId && !basicProgress.result.draft && basicProgress.status !== 'current') return
    if (state.basicSubmitted || !testlySnapshot || (!state.basicSubmitted && !(basicCompleted && basicQuestions.every(q => qType(q) === 'testly')))) return
    if (syncedTestly.current === testlySnapshot) return
    syncedTestly.current = testlySnapshot
    void submitToSupabase('basic', basicScore, '', buildBasicSnapshot()).then(ok => {
      if (ok) {
        setState(current => ({ ...current, basicSubmitted: true, submittedAt: current.submittedAt ?? new Date().toISOString() }))
        setShowResultModal('basic')
      } else syncedTestly.current = ''
    })
  }, [testlySnapshot, state.basicSubmitted, basicCompleted, basicScore])

  /**
   * Сданная домашка → колода интервального повторения.
   *
   * Слова урока идут в колоду всегда, ошибки — только там, где ученик ответил и
   * ответил неверно. Пропущенное задание сознательно не считается ошибкой:
   * брошенная на середине домашка иначе высыпала бы в колоду десяток карточек
   * разом, и повторение из помощи превратилось бы в наказание за то, что ученик
   * не доделал. Что именно из ошибок доходит до колоды — в lib/reviewCapture.ts.
   *
   * Не блокирует сдачу: домашка уже сохранена, и упавшая колода не повод
   * показать ученику ошибку отправки.
   */
  async function captureBasicToDeck() {
    const wrongIds = new Set(
      basicQuestions
        .filter(q => {
          const ans = state.basicAnswers[q.id]
          // Подсмотренное подсказкой — тоже «не знал», и в колоду идёт наравне
          // с ошибкой: именно эти слова и нужно повторить.
          if (state.basicHints[q.id]) return true
          return questionAnswered(q, ans) && questionAutoGradable(q) && !questionCorrect(q, ans)
        })
        .map(q => q.id),
    )
    // Задания, которые очередь возвращала до упора (Р8): к концу урока ученик
    // мог их дожать, и в последнем ответе они верны — но верны с третьего раза,
    // а это ровно то, что назавтра забывается первым. Такое задание идёт в
    // колоду наравне с ошибкой, иначе «трудное» остаётся отмеченным только
    // внутри урока и умирает вместе с ним.
    if (queueOn) for (const id of hardIds(queue)) wrongIds.add(id)
    // В колоду пишем слаг предмета, а не short_id курса: тренажёр фильтрует
    // карточки по предмету, и курсовой id для него — чужое слово (подробности
    // в subjectSlugFor). Курс без предмета из реестра остаётся как есть — так
    // карточка хотя бы не теряет привязку совсем.
    const cards = cardsFromHomework({ questions: basicQuestions, wrongIds, subject: subjectSlugFor(subject) ?? subject })
    if (cards.length === 0) return
    try {
      await addCards(deckOwner(), cards)
    } catch (e) {
      console.error('captureBasicToDeck:', e)
    }
  }

  // Все хард-задания — единый per-task/раунд-формат. Источник один: задания ДЗ
  // урока с isHard. Туда же на загрузке вливается хард из банка, назначенный на
  // урок через «Создать домашку» (fetchLessonHardTasks в db.ts) — поэтому
  // отдельного запроса к `homework` здесь нет. Нет ни одного определения →
  // синтезируем ОДНУ вкладку из задания урока (teacherTask), чтобы тред
  // (решение → комментарий → …) существовал и у legacy-ДЗ.
  const effectiveDefs: HardTaskDef[] = hardLevel.authoredHardDefs?.length
    ? hardLevel.authoredHardDefs.map(d => ({ key: d.key, source: 'custom' as const, statement: d.statement, image: d.image }))
    : [{ key: LEGACY_HARD_KEY, source: 'custom', statement: hardLevel.teacherTask?.prompt ?? hardLevel.teacherTask?.topic ?? '' }]
  // Хард всегда идёт через тред-вид (effectiveDefs не пуст), legacy-ветки мертвы.
  const isMultiHard = effectiveDefs.length > 0

  // Переписка по заданиям (с сервера): v2 — как есть; legacy одиночный — синтез
  // в одну вкладку с одним раундом (старое решение + комментарий учителя).
  const hardLegacy = hardRow ? legacyHardToBlocks(hardRow) : { taskBlocks: [], reviewBlocks: [] }
  const studentBlocks: HardTaskStudentBlock[] = isNewHard(hardRow?.attachments)
    ? (hardRow!.attachments as HardAttachmentsNew).tasks : hardLegacy.taskBlocks
  const reviewBlocks: HardTaskReviewBlock[] = isNewHard(hardRow?.review_attachments)
    ? (hardRow!.review_attachments as HardReviewNew).tasks : hardLegacy.reviewBlocks
  const hardTabs: HardTabVM[] = effectiveDefs.map((d, i) => ({
    key: d.key, title: `${t('Задание')} ${i + 1}`, statement: d.statement, image: d.image,
  }))

  // Отправка решения по одной вкладке: дописываем НОВЫЙ круг в её историю,
  // сохраняя предыдущие решения и не трогая остальные задания / ревью учителя.
  async function submitTabSolution(key: string, payload: SolutionPayload, roundId: string, draftKey: string, persisted: boolean) {
    const session = getStudentSession()
    if (!session?.id || session.id !== studentDraftOwner) return
    if (hardSubmittingRef.current) return
    hardSubmittingRef.current = true
    setHardBusy(true)
    // «Повторить» после потерянного ответа шлёт тот же круг: id не меняется.
    const retry = () => { void submitTabSolution(key, payload, roundId, draftKey, persisted) }
    try {
      const ref = `${lessonId}-hard`
      const owner = ownerStudentIdFor(subject)
      let stored: typeof payload
      try {
        stored = await storeSolutionImages(payload, owner)
      } catch (error) {
        console.error('[hard photo upload]', error)
        setSubmitFailed({
          text: persisted ? tStatic('Фото не отправлены — проверьте связь и повторите. Черновик сохранён.')
            : tStatic('Решение не отправлено — проверьте связь и повторите.'),
          retry,
        })
        setHardBusy(false)
        return
      }
      // Файлы уже в бакете (загружены при выборе) — в JSONB только их пути.
      if (getStudentSession()?.id !== studentDraftOwner) return
      const { files, ...rest } = stored
      const round: HardSolution = { id: roundId, at: new Date().toISOString(), ...rest, ...(files.length ? { files } : {}) }
      // Read → append → write only if the row is unchanged since the read; a
      // concurrent round from another device is re-read, never overwritten.
      let error: { code?: string; message?: string } | null = null
      let written = false
      for (let attempt = 0; attempt < 3 && !written; attempt++) {
        const { data, error: loadError } = await supabase
          .from('lesson_progress')
          // comment/review/status нужны, чтобы при первой пере-отправке мигрировать
          // legacy одиночное решение в первый раунд (не потерять прошлый ответ).
          .select('comment, attachments, review_attachments, status, updated_at')
          .eq('student_id', owner)
          .eq('lesson_ref', ref)
          .maybeSingle()
        if (loadError) throw loadError
        const prevTasks: HardTaskStudentBlock[] = isNewHard(data?.attachments)
          ? (data!.attachments as HardAttachmentsNew).tasks
          : (data ? legacyHardToBlocks(data as LegacyHardRow).taskBlocks : [])
        const prevByKey = new Map(prevTasks.map(t => [t.key, t]))
        if (studentSolutions(prevByKey.get(key)).some(s => s.id === roundId)) { written = true; break }
        const tasks: HardTaskStudentBlock[] = effectiveDefs.map(d => {
          const sols = studentSolutions(prevByKey.get(d.key))
          return { key: d.key, statement: d.statement, solutions: d.key === key ? [...sols, round] : sols }
        })
        const summary = tasks
          .map(t => (studentSolutions(t).slice(-1)[0]?.answer || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim())
          .filter(Boolean).join('\n\n')
        // score / review_attachments не трогаем — сохраняем накопленную оценку учителя.
        // No trigger bumps lesson_progress.updated_at; writing it is what lets the
        // other device and the teacher's review detect this round.
        const values = { subject, status: 'submitted', comment: summary, attachments: { v: 2, tasks }, updated_at: new Date().toISOString() }
        if (getStudentSession()?.id !== studentDraftOwner) return
        const res = data
          ? await supabase.from('lesson_progress').update(values)
            .eq('student_id', owner).eq('lesson_ref', ref).eq('updated_at', data.updated_at)
            .select('updated_at').maybeSingle()
          : await supabase.from('lesson_progress').insert({ student_id: owner, lesson_ref: ref, ...values })
            .select('updated_at').maybeSingle()
        // 23505: the row appeared since the read — re-read and append to it.
        if (res.error && res.error.code !== '23505') { error = res.error; break }
        written = !res.error && !!res.data
      }
      if (!written && !error) error = { code: 'ISKRA_CONCURRENT_EDIT', message: 'Hard row kept changing during submit' }
      if (error) {
        // Круг переписки не дошёл до базы: вкладку НЕ помечаем сданной, иначе
        // ученик закроет урок, а решения этого раунда не существует.
        console.error('[hard submit]', error)
        trackEvent('homework_submit_failed', {
          lesson_ref: ref, kind: 'hard',
          code: error.code ?? '', msg: String(error.message ?? '').slice(0, 120),
        })
        setSubmitFailed({
          text: tStatic('Решение не отправлено — проверьте связь и повторите.'),
          retry,
        })
        setHardBusy(false)
        return
      }
      await acknowledgeHardSolutionDraft(draftKey, roundId)
      if (getStudentSession()?.id !== studentDraftOwner) return
      setSubmitFailed(null)
      setState(current => ({ ...current, hardSubmitted: true, submittedAt: new Date().toISOString() }))
      setHardCompleted(lessonId)
      // Стикер за решение на проверку (fire-and-forget, см. submitToSupabase).
      void earnSticker(owner, 'hw', lessonId)
      await reloadHardRow()
      useStudentData.getState().load()
    } catch (error) {
      console.error('[hard submit]', error)
      setSubmitFailed({
        text: tStatic('Решение не отправлено — проверьте связь и повторите.'),
        retry,
      })
    } finally {
      hardSubmittingRef.current = false
      setHardBusy(false)
    }
  }


  /**
   * Промах: вернуть задание в очередь урока (Р8).
   *
   * Тихо ничего не делает, когда очередь выключена флагом или урок идёт
   * списком, — там возвращать некуда, порядок задан вёрсткой страницы.
   */
  const requeueMiss = (questionId: string) => {
    if (!queueOn || !flowMode) return
    const index = basicQuestions.findIndex(q => q.id === questionId)
    if (index < 0) return
    // Ступень вниз (Р8): к повтору добавляем задание попроще про то же слово —
    // не набралось с клавиатуры, значит сначала собери из плиток. Нет такого в
    // уроке — вернётся один повтор, как и раньше.
    const easier = easierSameElement(basicQuestions, index)
    setState(current => ({
      ...current,
      flowQueue: requeue(restoreQueue(current.flowQueue, basicQuestions.length), {
        id: questionId,
        index,
        position: flowPosition,
        baseCount: basicQuestions.length,
        easier,
      }),
    }))
  }

  const answerQuestion = (questionIndex: number, questionId: string, optionId: string) => {
    const question = basicQuestions.find(item => item.id === questionId)
    if (!question) return
    const multi = questionIsMulti(question)
    // Одиночный выбор фиксируется первым же нажатием; множественный можно
    // переключать, пока базовый уровень не отправлен.
    if (multi ? state.basicSubmitted : !!state.basicAnswers[questionId]) return

    const value = multi ? toggleId(state.basicAnswers[questionId], optionId) : optionId
    const nextAnswers = { ...state.basicAnswers, [questionId]: value }
    const correct = questionCorrect(question, value)

    // Множественный выбор вердикта ещё не имеет (он придёт по «Проверить»),
    // поэтому звучит нейтрально: канонический звук здесь сообщал бы ответ.
    if (multi) { playPop(); vibrate(22) }
    else if (correct) { okChime(); fireBurst(questionId) }
    else { missBlip(); requeueMiss(questionId) }
    setState(current => ({
      ...current,
      basicAnswers: nextAnswers,
    }))
    // Множественный выбор вердикта здесь ещё не имеет: сводка и летящий кружок
    // ждут «Проверить» (см. announceVerdict в checkQuestion). Иначе первый же
    // тап по варианту выдавал красный крестик по недособранному ответу — и
    // сообщал, что выбранного мало, раньше самого ученика.
    if (!multi) announceVerdict(questionIndex, question, correct, nextAnswers)
  }

  /**
   * Вердикт наружу: плитка сводки на главной и кружок, летящий в виджет-пилюлю.
   *
   * Кружок с галочкой/крестиком летит в пилюлю сводки. Если пилюли на экране
   * нет (телефон, режим одного задания), лететь ему некуда: он вспыхивал на
   * месте и гас за полсекунды — прочитать нельзя, а вердикт он перекрывал.
   * Вместо него на телефоне работают цвет, звук и звёздочки (Р10).
   */
  const announceVerdict = (
    questionIndex: number,
    question: HomeworkQuizQuestion,
    correct: boolean,
    answers: Record<string, string>,
  ) => {
    setHomeworkWidgetFeedback({
      lessonTitle,
      answered: basicQuestions.filter(item => questionAnswered(item, answers[item.id])).length,
      total: basicQuestions.length,
      correct: basicQuestions.filter(item => questionCorrect(item, answers[item.id])).length,
      lastQuestionIndex: questionIndex,
      lastCorrect: correct,
      lastTitle: correct ? t('Справился') : t('Пока мимо'),
      lastMessage: correct
        ? t('Ответ верный, задание засчитано и сохранено в прогрессе.')
        : question.explanation,
    })

    const el = document.getElementById('widget-pill-target')
      ? questionSectionRefs.current[question.id]
      : null
    if (el) {
      const rect = el.getBoundingClientRect()
      setAnswerFlight({
        id: questionIndex,
        correct,
        fromX: rect.left + rect.width * 0.75,
        fromY: rect.top + rect.height * 0.35,
      })
    }
  }

  // Free-text answer (text / fill / match / whiteboard authored tasks). Unlike
  // choice, these stay editable until the homework is submitted.
  const setFreeAnswer = (questionId: string, value: string) => {
    if (state.basicSubmitted) return
    setState(current => ({
      ...current,
      basicAnswers: { ...current.basicAnswers, [questionId]: value },
    }))
  }

  const setVoiceClips = (questionId: string, clips: AnswerVoiceClip[]) => {
    if (state.basicSubmitted) return
    setState(current => ({
      ...current,
      basicVoice: { ...(current.basicVoice ?? {}), [questionId]: clips },
    }))
  }

  /**
   * Самоочевидное задание закрывается само, без «Проверить».
   *
   * У обводки нечего сверять: холст пускает палец только по самой черте, и
   * «буква написана» — это уже верный ответ. Лишний шаг «Проверить» после неё
   * спрашивал ученика о том, что он и так видит на экране, и отодвигал вердикт
   * на одно нажатие. Поэтому ответ и отметка о проверке ставятся одним
   * движением: сразу зелёное «Верно», звёздочки и «Далее».
   *
   * Звук успеха играет сам холст (см. ChamoTrace) — в тесте, где этой отметки
   * нет, буква тоже должна звучать законченной.
   */
  const completeSelfEvident = (questionId: string, value: string) => {
    if (state.basicSubmitted || state.basicChecked[questionId]) return
    fireBurst(questionId)
    setState(current => ({
      ...current,
      basicAnswers: { ...current.basicAnswers, [questionId]: value },
      basicChecked: { ...current.basicChecked, [questionId]: true },
    }))
  }

  /**
   * Досрочная проверка одного задания.
   *
   * Разбор открывается там же, где ученик только что печатал ответ, — вместе с
   * эталоном и пояснением. Ответ после этого фиксируется: иначе «Проверить»
   * превращается в подбор до зелёной рамки.
   */
  const checkQuestion = (questionId: string) => {
    const question = basicQuestions.find(item => item.id === questionId)
    if (!question || state.basicSubmitted || state.basicChecked[questionId]) return
    const correct = questionCorrect(question, state.basicAnswers[questionId])
    if (correct) { okChime(); fireBurst(questionId) }
    else { missBlip(); requeueMiss(questionId) }
    setState(current => ({
      ...current,
      basicChecked: { ...current.basicChecked, [questionId]: true },
    }))
    // Множественный выбор дождался проверки — вот теперь вердикт можно показать.
    if (questionIsMulti(question)) {
      announceVerdict(
        basicQuestions.findIndex(item => item.id === questionId),
        question,
        correct,
        state.basicAnswers,
      )
    }
  }

  /**
   * Открыта ли подсказка на экране сейчас (в отличие от «подсмотрел когда-то»).
   * См. basicHintsOpen: повтор задания приходит с закрытым ответом.
   */
  const hintOpen = (key: string) => !!(state.basicHintsOpen ?? state.basicHints)[key]

  /**
   * Подсказка по заданию — ответ открывается прямо здесь, а не в словаре наверху.
   *
   * До этого единственным способом вспомнить слово было пролистать домашку к
   * блоку «Слова урока», где лежат все переводы разом: подглядывание ничего не
   * стоило и не оставляло следа. Здесь оно стоит балла (см. basicCorrectCount) и
   * отправляет слово в колоду повторения.
   */
  const revealHint = (questionId: string) => {
    if (state.basicSubmitted || hintOpen(questionId)) return
    vibrate(14)
    setState(current => ({
      ...current,
      basicHints: { ...current.basicHints, [questionId]: true },
      basicHintsOpen: { ...(current.basicHintsOpen ?? current.basicHints), [questionId]: true },
    }))
  }

  // ─── Языковая домашка: одно задание — один экран ───────────────────────────
  //
  // ПОЧЕМУ ТОЛЬКО ЯЗЫКИ. Длинный список с прокруткой правильно работает там, где
  // задание само по себе длинное и его перечитывают: разбор текста, задача с
  // условием. Языковой дрилл устроен наоборот — задание в одну строку, зато их
  // много, и каждое следующее должно начинаться с чистого экрана. В общем списке
  // глаз цепляет соседнее задание и его ответ, а прокрутка между ними стоит
  // дороже самого ответа.
  //
  // ПОЧЕМУ РЕЖИМ ГАСНЕТ ПОСЛЕ СДАЧИ. Сданная домашка — это разбор, и вот там
  // список как раз нужен: пройти глазами по всем ошибкам сразу, не листая.
  //
  // ВНИМАНИЕ К ПРЕДМЕТУ. `subject` здесь — short_id курса («kohg»), а не слаг
  // предмета: реестр SUBJECTS о нём не знает и любой курс выглядел бы неязыковым
  // (режим не включался ни в одной настоящей домашке — только на dev-стенде, где
  // предмет передают напрямую). Поэтому сначала курс → предмет, как в карточках
  // повторения ниже.
  const flowSubject = subjectSlugFor(subject) ?? subject
  const flowMode = isLanguageSubject(flowSubject) && basicQuestions.length > 0 && !state.basicSubmitted
  // Язык материала для разбора слов в шторке правила. Родные предметы (русский,
  // литература) не разбираются: там переводить нечего.
  const theoryDef = getSubject(flowSubject)
  const theoryLang = theoryDef?.isLanguage && !theoryDef.native ? theoryDef.langCode : undefined
  /**
   * Долг колоды — первый блок занятия (Р17, см. lib/lessonDebt.ts).
   *
   * Карточки тянутся один раз на открытие домашки и по предмету КУРСА: колода
   * одна на человека, и без фильтра в корейское занятие приехали бы карточки по
   * химии (подробности про синонимы предмета — subjectAliases).
   *
   * `null` — ещё не загрузили; в это время блока нет и лента считается по
   * прежним правилам. Отдельного скелета блок не получает намеренно: пустая
   * рамка на месте, которое чаще всего пустое и есть, читается как поломка.
   */
  const [reviewTasks, setReviewTasks] = useState<ReviewTask[] | null>(null)
  /**
   * Блок долга приходит только в НАЧАЛЕ занятия.
   *
   * Не из методики, а из арифметики ленты: номера шагов считаются от `flowFirst`,
   * и блок, появившийся в уже начатом занятии, сдвинул бы их все под ногами —
   * ученик, вернувшийся на седьмое задание, приземлился бы на карточку
   * повторения. Признак снимается один раз при открытии и дальше не меняется:
   * пока ученик листает, `flowStep` растёт, а решение уже принято.
   *
   * Заодно это и по смыслу верно: долг — это то, с чего вечер начинается, а не
   * то, что вклинивается в середину.
   */
  const reviewAllowed = useRef(state.flowStep === undefined || state.flowStep === 0).current
  useEffect(() => {
    if (!flowMode || !reviewAllowed) { setReviewTasks([]); return }
    let alive = true
    const owner = deckOwner()
    if (!owner.studentId) { setReviewTasks([]); return }
    const subjects = subjectAliases(flowSubject)
    // Долг и пул обманок — одним заходом: пул нужен, чтобы карточка стала
    // выбором из четырёх, а не самооценкой (Р9 и шапка lib/lessonDebt.ts).
    Promise.all([
      dueCards(owner, 60, subjects),
      collectedCards(owner, subjects, 120),
    ])
      .then(([due, pool]) => {
        if (!alive) return
        const slots = reviewSlots(due.length)
        const taken = due.slice(0, slots)
        setReviewTasks(buildReviewTasks(taken, dedupeCards([...due, ...pool])))
      })
      .catch(() => { if (alive) setReviewTasks([]) })
    return () => { alive = false }
  }, [flowMode, flowSubject, lessonId, reviewAllowed])

  const reviewAnswers = state.reviewAnswers ?? {}
  /**
   * Карточки, которые ещё показываются в этом занятии.
   *
   * Отвеченные не выпадают из ленты: грейд уже ушёл в базу, но выкинуть экран
   * из середины блока значило бы сдвинуть все номера шагов под ногами у
   * ученика — «Далее» перескочило бы через карточку.
   */
  const reviewBlock = reviewTasks ?? []
  const reviewCount = reviewBlock.length

  /** Есть ли шаг знакомства со словами урока. Идёт ПОСЛЕ долга. */
  const flowIntro = vocabWords.length > 0
  const flowFirst = reviewCount + (flowIntro ? 1 : 0)

  /**
   * Очередь урока (Р8) — под флагом, см. lib/lessonQueue.ts.
   *
   * Выключенная очередь — это ровно прежний порядок 0,1,2…: ни одной ветки «если
   * флаг» ниже по коду нет, разница целиком в содержимом `order`.
   */
  const queueOn = useMemo(() => lessonQueueEnabled(), [])
  const queue: QueueState = useMemo(
    () => (queueOn
      ? restoreQueue(state.flowQueue, basicQuestions.length)
      : initialQueue(basicQuestions.length)),
    [queueOn, state.flowQueue, basicQuestions.length],
  )

  const flowTotal = flowFirst + queue.order.length
  const flowStep = Math.min(Math.max(state.flowStep ?? 0, 0), flowTotal)
  /** Шаг долга — первые `reviewCount` экранов занятия (Р17). */
  const reviewAt = flowStep < reviewCount ? reviewBlock[flowStep] : undefined
  const flowOnReview = !!reviewAt
  /** На карточку долга уже ответили — кнопка «Далее» открыта. */
  const reviewCardDone = !!reviewAt && !!reviewAnswers[reviewAt.card.id]
  const flowOnIntro = flowIntro && flowStep === reviewCount
  /** Задания кончились — дальше сдача, и хвост страницы снова виден целиком. */
  const flowFinished = flowStep >= flowTotal
  const flowPosition = flowStep - flowFirst

  // ─── Клавиатура на экране одного задания ─────────────────────────────────
  //
  // Пока клавиатура открыта, экран стоит. iOS, показывая поле ввода, сдвигает
  // видимую область вверх — и стоит тронуть страницу пальцем, как из-под
  // клавиатуры выезжает нижняя навигация, а задание уползает за верхний край.
  // Листать в этом режиме всё равно нечего: задание на экране одно, кнопка
  // «Проверить» и так поднята над клавиатурой.
  //
  // Прокрутку глушим у контейнера страницы (overflow), запомнив положение:
  // без этого браузер при снятии блокировки ставит список в начало.
  const keyboardOpen = useKeyboardOpen()
  useHomeworkKeyboardScroll(isMobile, keyboardOpen, flowMode, flowFinished, flowStep)

  // Клавиатура ушла — просим Safari вернуть видимую область на место. Сам он
  // оставляет её сдвинутой вверх до следующего касания, и док с кнопкой стоят
  // над пустой полосой там, где только что была клавиатура. В списке заданий
  // ученик остаётся у своего ответа: позицию только поджимаем к концу страницы.
  const hadKeyboard = useRef(false)
  const singleTaskScreen = flowMode && !flowFinished
  useEffect(() => {
    if (keyboardOpen) { hadKeyboard.current = true; return }
    if (!hadKeyboard.current) return
    hadKeyboard.current = false
    if (singleTaskScreen) { window.scrollTo(0, 0); return }
    const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    window.scrollTo(0, Math.min(window.scrollY, end))
  }, [keyboardOpen, singleTaskScreen])
  const flowQuestionIndex = questionAt(queue, flowPosition)
  const flowQuestion = flowMode && !flowOnIntro && !flowFinished && flowQuestionIndex >= 0
    ? basicQuestions[flowQuestionIndex]
    : undefined

  /**
   * Повторный показ начинается с чистого листа.
   *
   * Задание, вернувшееся после промаха, иначе открылось бы с прошлым (неверным)
   * ответом и уже показанным разбором — то есть не как вопрос, а как страница
   * с ответом. Стираем ответ, отметку проверки И открытую подсказку: ответ,
   * оставленный на экране, превращал повтор в чтение готового — вспоминать
   * нечего, «Далее» доступно сразу. Что подсмотрели, помнит `basicHints`:
   * балл за задание не вернётся и слово всё равно уйдёт в колоду.
   */
  useEffect(() => {
    if (!queueOn || !flowMode || !flowQuestion) return
    if (!isRepeatAt(queue, flowPosition)) return
    const id = flowQuestion.id
    const open = state.basicHintsOpen ?? state.basicHints
    const openKeys = Object.keys(open).filter(k => k === id || k.startsWith(`${id}#`))
    if (state.basicAnswers[id] === undefined && !state.basicChecked[id] && !openKeys.length) return
    setState(current => {
      const answers = { ...current.basicAnswers }
      const checked = { ...current.basicChecked }
      const hintsOpen = { ...(current.basicHintsOpen ?? current.basicHints) }
      delete answers[id]
      delete checked[id]
      for (const key of openKeys) delete hintsOpen[key]
      return { ...current, basicAnswers: answers, basicChecked: checked, basicHintsOpen: hintsOpen }
    })
    // Сброс привязан к позиции в очереди, а не к ответу: иначе он сработал бы
    // ещё раз сразу после нового ответа на том же экране.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueOn, flowMode, flowPosition, flowQuestion?.id])

  const studyNavigation = PLATFORM === 'pc' && !isMobile && selectedLevel === 'basic' && basicQuestions.length > 0
  const navigationItems: HomeworkNavigationItem[] = studyNavigation ? basicQuestions.map(question => {
    const given = state.basicAnswers[question.id]
    const answered = taskBodyMissing(question) || questionAnswered(question, given)
    const revealed = state.basicSubmitted || !!state.basicChecked[question.id]
      || (questionIsChoice(question) && !questionIsMulti(question) && answered)
    return { id: question.id, label: question.prompt || question.front || t('Задание'), answered,
      verdict: revealed && questionAutoGradable(question) && answered
        ? (!state.basicHints[question.id] && questionCorrect(question, given) ? 'correct' : 'wrong') : undefined }
  }) : []
  const navigationGroups = homeworkNavigationGroups(navigationItems, sectionStarts, number => `${t('Часть')} ${number}`)
  const readingQuestionId = useHomeworkReadingQuestion(columnRef, questionSectionRefs,
    basicQuestions.map(question => question.id), studyNavigation, flowMode ? flowQuestion?.id : undefined)

  const flowGiven = flowQuestion ? state.basicAnswers[flowQuestion.id] : undefined
  const flowAnswered = !!flowQuestion && questionAnswered(flowQuestion, flowGiven)
  const flowAuto = !!flowQuestion && questionAutoGradable(flowQuestion)
  const flowHinted = !!flowQuestion && hintOpen(flowQuestion.id)
  // Задания, проверяющие себя сами (одиночный выбор, сопоставление), считаются
  // проверенными в момент ответа — кнопка сразу говорит «Далее».
  const flowChecked = !!flowQuestion && (
    !!state.basicChecked[flowQuestion.id]
    || (questionSelfChecks(flowQuestion) && flowAnswered)
  )
  /** Проверять нечего — ответ уже открыт или машина его не сверяет. */
  const flowDone = !!flowQuestion && (flowChecked || flowHinted || (!flowAuto && flowAnswered))

  const goToFlowStep = (next: number) => {
    setState(current => ({ ...current, flowStep: Math.max(0, Math.min(next, flowTotal)) }))
  }

  /**
   * Новый шаг начинается с начала экрана.
   *
   * ЗАЧЕМ. Короткое задание помещается целиком, и прокручивать нечего. Но стоит
   * заданию вырасти — отрывок для чтения, дрилл на пять строк, разбор ошибки под
   * ответом, — и человек дочитывает его внизу страницы. Следующее задание
   * рисуется на том же месте, а страница остаётся прокрученной: экран открывается
   * с середины нового задания, и его начало приходится искать вверх. В ленте, где
   * заданий не видно вообще, это выглядит как потерянный вопрос.
   *
   * ПОЧЕМУ НЕ scrollIntoView. Он целится в элемент и заводит его под липкую шапку.
   * Здесь на экране всё равно одно задание, поэтому правильное место — самый верх
   * прокрутки, а не верх карточки.
   *
   * ПОЧЕМУ РЫВКОМ, А НЕ ПЛАВНО. Плавную прокрутку глушат и `prefers-reduced-motion`,
   * и часть вебвью — и глушат молча: прокрутка просто не происходит, а понять это
   * можно только измерив (в нашем же стенде `behavior: 'smooth'` не сдвигал
   * страницу вовсе). Прыжок работает везде одинаково, и здесь он ещё и уместнее:
   * содержимое уже сменилось, и плавный проезд выглядел бы так, будто страница
   * едет под новым заданием.
   */
  useEffect(() => {
    if (!flowMode) return
    const card = flowQuestion ? questionSectionRefs.current[flowQuestion.id] : null
    // Прокручивается не окно, а ближайший предок с собственной прокруткой
    // (панель урока), поэтому ищем его от самой карточки, а не гадаем.
    scrollHomeworkFlowToStart(card)
    // Шаг — единственное, что должно двигать прокрутку: на ответ внутри задания
    // она реагировать не обязана.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowStep, flowMode])

  /** Закончено ли задание на этом шаге ленты — на него уже ответили и проверили. */
  const flowStepDone = (step: number): boolean => {
    const pos = step - flowFirst
    if (pos < 0) return false
    // Повтор спрашивает то же задание ЗАНОВО (Р8): пропускать его нельзя, даже
    // если ответ с прошлого показа ещё лежит в состоянии.
    if (isRepeatAt(queue, pos)) return false
    const q = basicQuestions[questionAt(queue, pos)]
    if (!q) return true
    if (taskBodyMissing(q)) return true
    const given = state.basicAnswers[q.id]
    return !!state.basicChecked[q.id]
      || hintOpen(q.id)
      || (questionSelfChecks(q) && questionAnswered(q, given))
      || (!questionAutoGradable(q) && questionAnswered(q, given))
  }

  /**
   * Следующий шаг — ближайшее НЕЗАКОНЧЕННОЕ задание, а не соседняя строка.
   *
   * ЗАЧЕМ. Дойдя до конца, ученик возвращается дописать пропущенное — из
   * плашки «Список закончился, домашка — нет». Дописал первое, нажал «Далее» —
   * и попадал на задание, которое сделал полчаса назад, потом на следующее
   * сделанное, и так до конца списка. Пропущенные при этом оставались
   * пропущенными: единственным способом добраться до второго было пролистать
   * всё заново и снова найти плашку.
   *
   * На прямом проходе поведение прежнее: впереди все задания незакончены, и
   * ближайшее незаконченное — это и есть соседнее.
   */
  const nextFlowStep = (from: number): number => {
    for (let step = from + 1; step < flowTotal; step++) {
      if (!flowStepDone(step)) return step
    }
    return flowTotal
  }

  /**
   * Единственная кнопка экрана: «Понятно» → «Проверить» → «Далее».
   *
   * Она не переезжает и не раздваивается — за один шаг делается ровно одно
   * действие, и какое именно, видно по надписи.
   */
  /**
   * Ответ по карточке долга: грейд в колоду плюс отметка в черновике.
   *
   * Грейд уходит сразу, а не при сдаче домашки: расписание карточки — это её
   * собственная жизнь, и брошенное на середине занятие не повод сделать вид,
   * что повторения не было. Отметка в черновике держит экран отвеченным до
   * конца вечера (второй грейд по тому же слову был бы враньём планировщику).
   */
  const answerReviewCard = (task: ReviewTask, ok: boolean) => {
    if (reviewAnswers[task.card.id]) return
    setState(current => ({
      ...current,
      reviewAnswers: { ...(current.reviewAnswers ?? {}), [task.card.id]: ok ? 'ok' : 'miss' },
    }))
    gradeCard(task.card, gradeFor(ok)).catch(e => console.error('lesson review grade:', e))
  }

  const flowPrimary = () => {
    // Карточка долга закрывается своим ответом (Р17): кнопка только листает.
    if (flowOnReview) { goToFlowStep(flowStep + 1); return }
    if (flowOnIntro) { goToFlowStep(flowStep + 1); return }
    if (flowQuestion && flowAuto && !flowChecked && !flowHinted && flowAnswered) {
      checkQuestion(flowQuestion.id)
      return
    }
    goToFlowStep(nextFlowStep(flowStep))
  }

  const flowLabel = flowOnReview
    ? t('Далее')
    : flowOnIntro
    ? t('Понятно')
    : flowDone
      ? (nextFlowStep(flowStep) >= flowTotal ? t('Закончить') : t('Далее'))
      : flowAuto
        ? t('Проверить')
        : t('Далее')

  /**
   * Подсказка по одной строке дрилла.
   *
   * Ключ строки — `id#номер`: подсказки лежат в той же карте, что и обычные,
   * и открытая строка сразу помечает всё задание подсказанным (балла за него
   * уже нет). Одним значением тут не обойтись: нужно и «за это задание
   * подглядывали», и «какие именно строки открыты».
   */
  const drillHintKey = (questionId: string, index: number) => `${questionId}#${index}`
  const revealDrillRow = (questionId: string, index: number) => {
    if (state.basicSubmitted || hintOpen(drillHintKey(questionId, index))) return
    vibrate(14)
    setState(current => ({
      ...current,
      basicHints: {
        ...current.basicHints,
        [questionId]: true,
        [drillHintKey(questionId, index)]: true,
      },
      basicHintsOpen: {
        ...(current.basicHintsOpen ?? current.basicHints),
        [questionId]: true,
        [drillHintKey(questionId, index)]: true,
      },
    }))
  }
  /** Открытые строки конкретного дрилла — в виде, который ждёт DrillSolver. */
  const drillRevealed = (question: HomeworkQuizQuestion): Record<string, true> => {
    const out: Record<string, true> = {}
    drillItems(question).forEach((_, i) => {
      if (hintOpen(drillHintKey(question.id, i))) out[String(i)] = true
    })
    return out
  }

  /** Текст подсказки/эталона — то же, с чем сверяется автопроверка. */
  const hintFor = (question: HomeworkQuizQuestion): string => {
    const tp = qType(question)
    if (tp === 'flashcard') return question.back?.trim() ?? ''
    if (tp === 'listenType') return question.referenceAnswer?.trim() ?? ''
    if (tp === 'wordBank' || tp === 'listenBank') return question.sentence?.trim() ?? ''
    if (tp === 'minimalPair') return (question.correctPair === 'B' ? question.pairB : question.pairA) ?? ''
    if (tp === 'fill' || tp === 'extended') return question.referenceAnswer?.trim() ?? ''
    // Сборка тапами (слоги, буквы, перепутанное слово) хранит эталон там же, где
    // и вписанный ответ, — значит и подсказке есть что показать.
    return question.referenceAnswer?.trim() ?? ''
  }

  /** Прокрутка к заданию — из итогов и из чипсов с номерами ошибок. */
  const jumpToQuestion = (questionId: string) => {
    // В режиме одного экрана прокручивать не к чему: нужного задания в разметке
    // нет, пока на него не переключишься. Поэтому «вернуться к заданию» здесь —
    // это шаг ленты, а не прокрутка.
    if (flowMode) {
      const at = basicQuestions.findIndex(q => q.id === questionId)
      // Шаг ленты — это МЕСТО В ОЧЕРЕДИ, а не номер задания в списке. Очередь
      // возвращает промахи (Р8), и после первого же возврата её длина и порядок
      // расходятся со списком: «вернуться к заданию 8» уводило на восьмое место
      // очереди, то есть на чужое задание.
      const pos = at >= 0 ? queue.order.indexOf(at) : -1
      if (pos >= 0) { goToFlowStep(flowFirst + pos); return }
      if (at >= 0) { goToFlowStep(flowFirst + at); return }
    }
    const section = questionSectionRefs.current[questionId]
    if (studyNavigation && section) {
      let scroller = section.parentElement
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
      if (scroller) {
        scroller.scrollTo({ top: scroller.scrollTop + section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 112,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
        return
      }
    }
    section?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const jumpToSummary = () => {
    if (onlyTestly && !testlyReceiptShown) jumpToQuestion(basicQuestions[0].id)
    else summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const autoTestlyRework = basicProgress?.result?.autoTestlyRework
  const testlyReview = basicQuestions.length === 1 && onlyTestly
    ? testlyScoreOf(state.basicAnswers[basicQuestions[0].id]) : null

  const levelLabel = t(selectedLevel === 'basic' ? basicLevel.title : hardLevel.title)

  // Glass recipe for the docked top-line pills — matched to the lesson page so
  // the floating Back/title pills read as the same piece of glass as the topbar.
  const dockGlass = {
    border: '1px solid var(--color-border-glass)',
    background: 'rgba(var(--glass-rgb), 0.86)',
    backdropFilter: 'var(--blur-glass)',
    WebkitBackdropFilter: 'var(--blur-glass)',
    boxShadow: 'var(--shadow-lg)',
  } as const

  // Кнопка появляется только при наличии содержимого конспекта.
  const theoryButton = theoryParagraphs.length > 0 && (
    <motion.button
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.96 }}
      onClick={() => setShowTheory(true)}
      aria-label={t('Конспект')}
      className="flex items-center justify-center cursor-pointer flex-shrink-0"
      style={{
        gap: 6, padding: isMobile ? 10 : '10px 16px 10px 12px', borderRadius: 999,
        border: '1px solid var(--color-border-soft)', background: 'rgba(var(--glass-rgb), 0.96)',
        boxShadow: 'var(--shadow-2)', color: palette.text, fontSize: 14, fontWeight: 600,
      }}
    >
      <BookOpen size={18} />
      {!isMobile && t('Конспект')}
    </motion.button>
  )

  const levelPill = (compact: boolean) => (
    <span
      className="flex-shrink-0"
      style={{
        // Same outer height as before (vertical total kept), but 1px shifted
        // off the bottom onto the top so the label reads optically centred;
        // inline-flex centring keeps the right gap equal to the left.
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: compact ? '2px 8px 4px' : '4px 10px 6px',
        borderRadius: 999,
        border: `1px solid ${palette.accent}`,
        background: palette.soft,
        color: palette.text,
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
        lineHeight: 1,
      }}
    >
      {levelLabel}
    </span>
  )

  return (
    <>
    {/* Неотправленная сдача. Поверх всего и с кнопкой: тупика «ошибка есть,
        деться некуда» быть не должно. */}
    <HomeworkViewportChrome bottom>
    {submitFailed && (
      <Alert
        tone="danger"
        text={submitFailed.text}
        action={{ label: t('Отправить ещё раз'), onClick: () => { const r = submitFailed.retry; setSubmitFailed(null); r() } }}
        style={{
          position: 'fixed', left: 12, right: 12, zIndex: 6000,
          bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
        }}
      />
    )}
    </HomeworkViewportChrome>
    <HomeworkViewportChrome>
    <AnimatePresence>
      {showResultModal && !(showResultModal === 'basic' && testlyReceiptShown) && (
        <ResultModal
          context={showResultModal}
          score={showResultModal === 'basic' && !homeworkResult(buildBasicSnapshot(), basicScore).pending ? basicScore : undefined}
          recommendationScore={passingScore}
          showHard={showHard}
          waveSubject={flowSubject}
          waveAccent={palette.accent}
          onContinue={async (emojiIndex, goToHard) => {
            const attemptId = state.attemptId ?? useStudentData.getState().progress[lessonId]?.result?.attemptId
            const self = emojiIndex != null
              ? await saveLessonSelfAssessment(ownerStudentIdFor(subject), lessonId, attemptId ?? '', emojiIndex) : null
            setState(current => ({ ...current, basicSubmitted: true, submittedAt: new Date().toISOString(),
              ...(self ? { selfAssessmentValue: self.value, selfAssessedAt: self.assessedAt } : {}),
              ...(goToHard ? { selectedLevel: 'hard' } : {}) }))
            if (goToHard) clearHomeworkWidgetFeedback()
            if (self) useDashboard.getState().setLessonSelfAssessment(lessonId, self.value, self.assessedAt, attemptId)
            void useStudentData.getState().load()
            setShowResultModal(null)
            // Из модалки — сразу в итоги: разбор ошибок и «что дальше» там.
            if (!goToHard) {
              window.setTimeout(
                () => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                80,
              )
            }
          }}
        />
      )}
    </AnimatePresence>
    </HomeworkViewportChrome>
    <TheorySheet
      open={showTheory}
      onClose={() => setShowTheory(false)}
      lessonId={lessonId}
      lessonTitle={lessonTitle}
      paragraphs={theoryParagraphs}
      // «Разбор после сдачи» открывается, когда работа урока сдана.
      unlocked={theoryUnlocked}
      accent={palette.accent}
      soft={palette.soft}
      // Правило разбирается по словам — тем же разбором, что и конспект урока:
      // форма, о которой правило, должна читаться и переводиться на месте.
      lang={theoryLang}
      glossSubject={flowSubject}
    />
    <div className={`flex flex-col${studyNavigation ? ' hw-study-host' : ''}`} style={{ gap: 18 }}>
      {/* Rest-state Back / title / level row — in the scroll flow; fades out as
          the page docks onto the topbar line. */}
      <motion.div
        className="flex items-center"
        style={{ gap: 16 }}
        animate={{ opacity: docked ? 0 : 1 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => { clearHomeworkWidgetFeedback(); onBack() }}
          aria-label={t('Назад')}
          className="flex items-center justify-center cursor-pointer flex-shrink-0"
          style={{
            // «Назад» — шеврон в круге везде, как BackCircle.
            gap: 4, padding: 0, width: 40, height: 40, borderRadius: 999, border: '1px solid var(--color-border-soft)',
            background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'none',
            color: 'var(--color-text)', fontSize: 14, fontWeight: 600,
          }}
        >
          <ChevronLeft size={18} />
        </motion.button>

        <h1
          className={`flex-1 min-w-0 flex items-center ${isMobile ? '' : 'text-center justify-center'}`}
          style={{ gap: 10, fontSize: isMobile ? 18 : 18, fontWeight: 700, color: 'var(--color-text)' }}
        >
          <span className="text-fade">{hwTitle(homework.title, t)}</span>
          {!isMobile && levelPill(false)}
        </h1>

        {theoryButton}

      </motion.div>

      {/* Docked twin — fixed at the topbar line so the Back/title pills sit ON
          the topbar row (mini topbar centred between them and the widget pill). */}
      <HomeworkViewportChrome>
      <div className="docked-pills-row" style={{ position: 'fixed', top: isMobile ? MOBILE_TOP_INSET : 30, left: isMobile ? 16 : 32, right: isMobile ? 16 : 32, zIndex: 80, pointerEvents: 'none' }}>
      <AnimatePresence>
        {docked && (
          <motion.div
            key="homework-dock"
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
              onClick={() => { clearHomeworkWidgetFeedback(); onBack() }}
              aria-label={t('Назад')}
              className="flex items-center justify-center cursor-pointer flex-shrink-0"
              style={{
                gap: 4, padding: 0, borderRadius: 999,
                // Высота шапки — общая на все экраны (MOBILE_PILL_H); круг, как BackCircle.
                height: MOBILE_PILL_H, width: MOBILE_PILL_H, boxSizing: 'border-box',
                ...dockGlass,
                color: 'var(--color-text)', fontSize: 14, fontWeight: 600, pointerEvents: 'auto',
              }}
            >
              <ChevronLeft size={18} />
            </motion.button>

            <div
              ref={dockTitleRef}
              className="min-w-0 flex items-center"
              style={{
                fontSize: 14, fontWeight: 700, color: 'var(--color-text)', flexShrink: 1,
                maxWidth: dockTitleMax, gap: 8,
                padding: '0 10px 0 16px', height: MOBILE_PILL_H, boxSizing: 'border-box',
                borderRadius: 999,
                ...dockGlass, pointerEvents: 'auto',
              }}
            >
              <span className="text-fade" style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                <motion.span
                  initial={false}
                  animate={{ maxWidth: topBarCompact ? 200 : 0, opacity: topBarCompact ? 1 : 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  style={{ display: 'inline-block', overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {extraTitle ? <>{t('Доп')}{extraTitle[1] ?? ''}&nbsp;·&nbsp;</> : PLATFORM === 'iphone' ? <>{t('ДЗ')}:&nbsp;</> : <>{t('Домашка по теме')}&nbsp;«</>}
                </motion.span>
                <span style={{ overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
                  {tcStatic(extraTitle ? extraTitle[2] : homework.title.replace(/^Домашка по теме\s*«(.+)»$/, '$1'))}
                </span>
                <motion.span
                  initial={false}
                  animate={{ maxWidth: topBarCompact ? 20 : 0, opacity: topBarCompact ? 1 : 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  style={{ display: 'inline-block', overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {extraTitle || PLATFORM === 'iphone' ? '' : '»'}
                </motion.span>
              </span>
              {!isMobile && levelPill(true)}
            </div>


            <div style={{ flexGrow: 1, flexBasis: 0 }} />
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      </HomeworkViewportChrome>
      {/* The homework card scrolls in the flow, up under the topbar + blur. */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className={studyNavigation ? "grid hw-study-layout items-start" : "grid grid-cols-1 lg:grid-cols-[minmax(260px,300px)_minmax(0,1fr)] items-start"}
        style={{ gap: 16 }}
      >
        {/* На телефоне рейл со структурой домашки стоит НАД заданием и занимает
            весь первый экран: дедлайн, «~6 мин», «как это работает». В обычной
            домашке это уместно — её открывают и читают. В режиме одного задания
            это ровно то, что «сбивает»: между кнопкой «начать» и первым словом
            оказывается экран текста, который читают один раз в жизни. На
            мониторе рейл остаётся сбоку и заданию не мешает. */}
        {studyNavigation ? <HomeworkStudyOutline groups={navigationGroups} activeId={readingQuestionId} onJump={jumpToQuestion} /> : (!flowMode || flowFinished || !isMobile) && (
        <aside
          className="flex flex-col"
          style={isMobile ? {
            // На мобилке рейл идёт не сбоку, а сверху во всю ширину: коробка
            // вокруг коробок только съедала поля и растила отступ до первого
            // задания. Карточки внутри и так отделены друг от друга.
            padding: 0,
            gap: 10,
          } : {
            padding: 16,
            gap: 12,
            borderRadius: 24,
            background: 'rgba(var(--glass-rgb), 0.98)',
            border: '1px solid var(--color-border-glass)',
            boxShadow: '0 8px 32px rgba(17, 12, 34, 0.08)',
          }}
        >
          {/* На мобилке та же плашка занимала треть экрана до первого задания,
              хотя несёт одну строку смысла — поэтому там она сворачивается в
              шапку: подпись и уровень в одну строку, мотивация мелким текстом. */}
          <div
            style={{
              padding: isMobile ? '12px 14px' : 16,
              borderRadius: 16,
              background: PURPLE.gradient,
              color: '#fff',
              boxShadow: isMobile ? '0 10px 24px rgba(var(--accent-rgb), 0.18)' : '0 18px 44px rgba(var(--accent-rgb), 0.24)',
            }}
          >
            <div className="flex items-center" style={{ gap: 10, marginBottom: isMobile ? 4 : 12 }}>
              <GraduationCap size={isMobile ? 16 : 18} />
              <span style={{ fontSize: isMobile ? 12 : 13, fontWeight: 700, opacity: isMobile ? 0.86 : 1 }}>
                {t('Структура домашки')}
              </span>
              {isMobile && (
                <span style={{ marginLeft: 'auto', fontSize: 16, fontWeight: 800 }}>
                  {t(selectedLevel === 'basic' ? basicLevel.shortLabel : hardLevel.shortLabel)}
                </span>
              )}
            </div>
            {!isMobile && (
              <p style={{ fontSize: 20, lineHeight: 1.2, fontWeight: 700, marginBottom: 8 }}>
                {t(selectedLevel === 'basic' ? basicLevel.shortLabel : hardLevel.shortLabel)}
              </p>
            )}
            <p style={{ fontSize: isMobile ? 13 : 13, lineHeight: 1.45, color: 'rgba(255,255,255,0.86)' }}>
              {selectedLevel === 'basic' ? basicLevel.motivation : hardLevel.motivation}
            </p>
          </div>

          <div
            className="flex flex-col"
            style={{
              padding: 16,
              borderRadius: 16,
              background: 'rgba(var(--glass-rgb), 0.94)',
              border: '1px solid var(--color-border-soft)',
              boxShadow: 'var(--shadow-3)',
              gap: 12,
            }}
          >
            <HomeworkFacts level={selectedLevel === 'basic' ? basicLevel : hardLevel} t={t} />
          </div>

          {selectedLevel === 'hard' && hardLevel.teacherTask?.acceptedFormats && (
            <div
              style={{
                padding: 16,
                borderRadius: 16,
                background: 'var(--color-purple-soft)',
                border: '1px solid rgba(var(--accent-rgb), 0.14)',
                gap: 10,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-accent)' }}>{t('Что можно приложить')}</p>
              <div className="flex flex-wrap" style={{ gap: 8 }}>
                {hardLevel.teacherTask.acceptedFormats.map(item => (
                  <span
                    key={item}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 999,
                      background: 'rgba(var(--glass-rgb), 0.82)',
                      color: 'var(--color-accent)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {t(item)}
                  </span>
                ))}
              </div>
            </div>
          )}

        </aside>
        )}

        {/* Полоса режима одного экрана выше точек прогресса (в ней вердикт и
            кнопка во всю ширину), поэтому и запас под ней больше. */}
        <main
          ref={columnRef}
          className="flex flex-col"
          style={{ gap: 16, paddingBottom: state.basicSubmitted ? `calc(${resultActionsHeight + (isMobile ? 136 : 48)}px + env(safe-area-inset-bottom, 0px))` : (flowMode && !flowFinished) ? 210 : 100 }}
        >
          {selectedLevel === 'basic' ? (
            <div className="flex flex-col" style={{ gap: 18 }}>
              {basicProgress?.status === 'returned' && (
                <div role="status" style={{ padding: 18, borderRadius: 18, background: 'var(--color-yellow-soft)', color: 'var(--color-text)' }}>
                  <strong>{t('На доработке')}</strong>
                  {basicProgress.reviewComment && <p style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{basicProgress.reviewComment}</p>}
                </div>
              )}

              {basicCompleted && !state.basicSubmitted && (
                <div
                  className="flex flex-wrap items-center justify-between"
                  style={{
                    gap: 14, padding: 18, borderRadius: 24,
                    background: 'var(--color-bg-input)',
                    border: '1px solid var(--color-border-medium)',
                    boxShadow: 'var(--shadow-3)',
                  }}
                >
                  <div className="flex items-start" style={{ gap: 12 }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 14, flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'var(--color-bg-3)', color: 'var(--color-muted)',
                    }}>
                      <CheckCircle2 size={20} />
                    </div>
                    <div>
                      <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>
                        {t('Все вопросы отвечены!')}
                      </p>
                      <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--color-muted)' }}>
                        {t('Проверь ответы и сдай домашку, чтобы зафиксировать результат.')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center flex-wrap" style={{ gap: 10 }}>
                    <motion.button
                      whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}
                      onClick={() => { void submitBasic() }}
                      className="cursor-pointer"
                      style={{
                        padding: '12px 22px', borderRadius: 16, border: 'none',
                        background: PURPLE.gradient, color: '#fff', fontSize: 14, fontWeight: 700,
                        boxShadow: '0 12px 28px rgba(var(--accent-rgb), 0.28)',
                        display: 'flex', alignItems: 'center', gap: 8,
                      }}
                    >
                      <Send size={16} />
                      <OpticalText as="iskra-button-label">{t('Сдать домашку')}</OpticalText>
                    </motion.button>
                  </div>
                </div>
              )}

              {/* Итоги сдачи. До этого сданная домашка оставляла ученика в том же
                  списке заданий: балл был, а «сколько ошибок, каких именно и что
                  делать дальше» — нет, и он просто закрывал вкладку. */}
              {(state.basicSubmitted || basicProgress?.result?.testlyPending || basicProgress?.result?.percent != null || !!(basicProgress?.result?.attemptCount ?? basicProgress?.result?.attempts?.length)) && <section tabIndex={-1} ref={summaryRef} style={{ scrollMarginTop: 96 }}>
                <HomeworkAttemptPanel result={basicProgress?.result} status={basicProgress?.status}
                  studentId={ownerStudentIdFor(subject)} lessonRef={lessonId}
                  onRetake={autoTestlyRework ? undefined : async draft => {
                    syncedTestly.current = ''
                    setShowResultModal(null)
                    if (draft.attemptId) setState(current => enterDraft(current, draft.attemptId!))
                    await useStudentData.getState().load()
                  }} />
                {onlyTestly && basicQuestions.length === 1 && basicQuestions[0]?.testly?.id &&
                  (autoTestlyRework || (testlyReview && !testlyReview.pending)) && (
                  <TestlyMistakesPanel
                    key={basicProgress?.result?.attemptId}
                    reworkOnly={autoTestlyRework}
                    testId={basicQuestions[0].testly.id}
                    testTitle={basicQuestions[0].prompt ?? ''}
                    owner={basicQuestions[0].testly.owner}
                    attemptKey={basicProgress?.result?.testlyKey}
                    submittedAt={testlyDoneAt(state.basicAnswers[basicQuestions[0].id]) ?? undefined}
                    attemptNumber={basicProgress?.result?.attempts?.length}
                    got={testlyReview?.got}
                    max={testlyReview?.max}
                    retakeCount={(basicProgress?.result?.attempts?.length ?? 1) - 1}
                    onRetakeStarted={() => { syncedTestly.current = '' }}
                  />
                )}
              </section>}

              {/* Знакомство со словами — до заданий, а не после них. Карточки
                  внизу домашки остаются проверкой; здесь слово вводится. */}
              {/* Открыт, пока идёт знакомство, и свёрнут, как только начаты
                  задания: открытый список со всеми переводами превращал домашку
                  в переписывание — ученик листал наверх за каждым словом. Теперь
                  подсказка живёт в самом задании и стоит балла. */}
              {/* В режиме одного экрана знакомство — это отдельный нулевой шаг,
                  а не блок над списком: иначе на первом же экране рядом с
                  заданием лежали бы все ответы. */}
              {/* Долг колоды — до знакомства с новыми словами (Р17). Порядок
                  тут и есть всё правило: просроченное слово встречается ДО
                  того, как вечер потратится на новое, а не «если останутся
                  силы» — на отдельный экран повторения ученик не заходит. */}
              {reviewAt && (
                <LessonReview
                  task={reviewAt}
                  index={flowStep + 1}
                  total={reviewCount}
                  lang={theoryLang}
                  palette={palette}
                  answered={reviewAnswers[reviewAt.card.id]}
                  onAnswer={ok => answerReviewCard(reviewAt, ok)}
                />
              )}

              {(!flowMode || flowOnIntro) && (
                <VocabIntro
                  words={vocabWords}
                  accent={palette.accent}
                  soft={palette.soft}
                  defaultOpen={flowMode || (!state.basicSubmitted && answeredCount === 0)}
                  started={!flowMode && answeredCount > 0}
                />
              )}

              {/* Возврат на место. Ответы переживают закрытие вкладки, но ученик
                  всё равно приземлялся в начало списка и искал, докуда дошёл. */}
              {!flowMode && !state.basicSubmitted && answeredCount > 0 && !basicCompleted && (
                <button data-hover="layer"
                  onClick={() => {
                    const next = basicQuestions.find(q => !questionAnswered(q, state.basicAnswers[q.id]))
                    questionSectionRefs.current[next?.id ?? '']?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }}
                  className="flex items-center cursor-pointer"
                  style={{
                    gap: 10, padding: '12px 18px', borderRadius: 18, textAlign: 'left',
                    border: `1px solid ${palette.accent}`, background: palette.soft,
                    color: palette.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 700,
                  }}
                >
                  <Clock size={16} style={{ flexShrink: 0 }} />
                  {t('Продолжить с задания')} {basicQuestions.findIndex(q => !questionAnswered(q, state.basicAnswers[q.id])) + 1}
                  <span style={{ fontWeight: 500, opacity: 0.75 }}>
                    · {answeredCount} {t('из')} {basicQuestions.length} {t('сделано')}
                  </span>
                </button>
              )}

              {basicQuestions.map((question, index) => {
                // Режим одного экрана: всё, кроме текущего задания, не рисуется.
                // Отсечка стоит до вычислений, но после входа в map — так номера
                // заданий и границы частей считаются от полного списка и не
                // разъезжаются.
                if (flowMode && index !== flowQuestionIndex) return null
                const selectedAnswer = state.basicAnswers[question.id]
                const isChoice = questionIsChoice(question)
                // Задание без тела — не «пустой экран», а сломанное задание.
                const broken = taskBodyMissing(question)
                const answered = questionAnswered(question, selectedAnswer)
                const autoGradable = questionAutoGradable(question)
                // Одиночный выбор и сопоставление проверяются по ходу решения
                // (ответ фиксируется сразу), всё остальное — кнопкой «Проверить»
                // или сдачей домашки.
                const selfChecks = questionSelfChecks(question)
                const hinted = hintOpen(question.id)
                const checked = !!state.basicChecked[question.id]
                  || (selfChecks && answered)
                  || state.basicSubmitted
                // Пока задание не проверено — поле остаётся редактируемым.
                const locked = checked
                const graded = answered && checked
                const isCorrect = !hinted && questionCorrect(question, selectedAnswer)
                // Разбор не снимается подсказкой. Подсказка открывается только
                // ПОСЛЕ неверной проверки — то есть вердикт уже стоял на экране,
                // и `!hinted` его гасил ровно в тот момент, когда ученик сел
                // разбираться: эталон открыт, а что именно он написал не так —
                // больше не видно. Балл при этом всё равно потерян (isCorrect
                // держит `!hinted`), так что подобрать «до зелёной рамки» тут
                // нечего — как и в дрилле, который так и работал с самого начала.
                // У Тестли собственные баллы и статус: частичный результат
                // целого теста не является одним «неверным ответом».
                const integratedTest = qType(question) === 'testly'
                const showVerdict = graded && autoGradable && !integratedTest
                const showReview = graded && !autoGradable && !integratedTest && basicProgress?.status !== 'completed'
                // Дрилл — задание из пяти строк, и подсказка по одной из них не
                // должна закрывать разбор остальных четырёх, поэтому у него одного
                // «Проверить» остаётся живым и после подсказки.
                const isDrill = qType(question) === 'pattern'
                // «Проверить» появляется, когда есть что проверять: ответ введён,
                // машина умеет его сверить, разбор ещё не открыт.
                // После подсказки проверять нечего — ответ уже открыт; поле при
                // этом остаётся живым, чтобы слово можно было вписать рукой.
                const canCheck = autoGradable && !integratedTest && answered && !checked
                  && (!hinted || isDrill) && !state.basicSubmitted
                const hintText = hintFor(question)
                // ПОДСКАЗКА ПОЯВЛЯЕТСЯ ТОЛЬКО ПОСЛЕ ОШИБКИ. Кнопка «Подсказка»
                // висела у каждого задания с самого начала — то есть предлагала
                // сдаться раньше, чем ученик успевал попробовать, и заодно
                // занимала строку под ответом (а появляясь и исчезая, ещё и
                // двигала всё остальное). Правило до ответа читается кнопкой
                // «Правило» в шапке — там конспект урока целиком; решение же
                // открывается здесь и только тогда, когда ответ не сошёлся.
                const canHint = !!hintText && autoGradable && !hinted && !state.basicSubmitted
                  && checked && !isCorrect

                // Разметка частей. `partAt` — порядковый номер части, если этот
                // вопрос её открывает; `partEnd` — индекс последнего вопроса
                // части, по нему решается, ставить ли чекпоинт.
                const partIdx = sectionStarts.length
                  ? sectionStarts.filter(s => s <= index).length - 1
                  : -1
                const partStart = partIdx >= 0 ? sectionStarts[partIdx] : 0
                const partEnd = partIdx >= 0
                  ? (sectionStarts[partIdx + 1] ?? basicQuestions.length) - 1
                  : basicQuestions.length - 1
                const partQuestions = basicQuestions.slice(partStart, partEnd + 1)
                const partDone = partQuestions.filter(q => questionAnswered(q, state.basicAnswers[q.id])).length
                // Шапка части и чекпоинт между частями — навигация по списку:
                // они говорят «ты в начале второй части из трёх» тому, кто этот
                // список видит. В режиме одного экрана списка нет, а прогресс
                // показывает нижняя полоса, и вторая шкала рядом с ней только
                // спорит с первой.
                const opensPart = !flowMode && partIdx >= 0 && index === partStart
                const closesPart = !flowMode && partIdx >= 0 && index === partEnd
                // Чекпоинт только между частями и только до сдачи: после сдачи
                // ученик читает разбор, и «можно вернуться позже» ему уже врёт.
                const showCheckpoint = closesPart
                  && partDone === partQuestions.length
                  && partIdx < sectionStarts.length - 1
                  && !state.basicSubmitted

                return (
                  <React.Fragment key={question.id}>
                  {opensPart && !testlyReceiptShown && (
                    <SectionHeader
                      part={partIdx + 1}
                      count={partQuestions.length}
                      done={partDone}
                      accent={palette.accent}
                    />
                  )}
                  <section
                    ref={el => { questionSectionRefs.current[question.id] = el }}
                    data-homework-question={question.id}
                    className="flex flex-col"
                    style={isMobile ? {
                      // На узком экране карточка занимает его целиком, и коробка
                      // вокруг неё ничего не отделяет — зато её рамка и тень
                      // переезжают на каждом ответе, и экран «скачет». Поэтому
                      // на мобилке задание рисуется прямо на фоне страницы.
                      gap: 14,
                      padding: '4px 0 8px',
                      display: testlyReceiptShown ? 'none' : undefined,
                    } : {
                      gap: 14,
                      padding: 20,
                      display: testlyReceiptShown ? 'none' : undefined,
                      borderRadius: 24,
                      background: 'rgba(var(--glass-rgb), 0.96)',
                      border: showVerdict
                        ? `1px solid ${isCorrect ? 'rgba(110,231,160,0.58)' : 'rgba(244,139,145,0.5)'}`
                        : '1px solid var(--color-border-soft)',
                      boxShadow: showVerdict
                        ? `0 12px 34px ${isCorrect ? 'rgba(110,231,160,0.14)' : 'rgba(244,139,145,0.12)'}`
                        : '0 8px 24px rgba(0,0,0,0.04)',
                    }}
                  >
                    {/* Текст для чтения. К одному отрывку обычно идёт несколько
                        вопросов подряд — показываем его один раз на группу, иначе
                        экран занят повторами одного и того же объявления. */}
                    {question.passage && question.passage !== basicQuestions[index - 1]?.passage && (
                      <div style={{
                        padding: '14px 16px', borderRadius: 16, marginBottom: 4,
                        background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)',
                      }}>
                        {question.passageTitle && (
                          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--color-text-3)', marginBottom: 8 }}>
                            {question.passageTitle}
                          </p>
                        )}
                        <div style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--color-text)', maxWidth: '68ch', whiteSpace: 'pre-wrap', ...proseWrap }}>
                          {bindShortWords(question.passage)}
                        </div>
                        {/* Перевод — только после ответа, иначе читать оригинал незачем. */}
                        {question.passageTranslation && state.basicSubmitted && (
                          <details style={{ marginTop: 10 }}>
                            <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--color-accent)' }}>
                              {t('Перевод')}
                            </summary>
                            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-2)', marginTop: 6, whiteSpace: 'pre-wrap' }}>
                              {question.passageTranslation}
                            </div>
                          </details>
                        )}
                      </div>
                    )}

                    <div
                      className="flex flex-wrap items-start justify-between"
                      style={{ gap: 12, minHeight: isMobile ? undefined : VERDICT_PILL_H }}
                    >
                      {/* Колонка вопроса тянется и сжимается, плашка справа —
                          нет: без этого длинная формулировка выталкивала плашку
                          на свою строку, а короткая оставляла посреди карточки
                          дыру. Высота строки зарезервирована всегда: иначе
                          «Верно» появлялось из ниоткуда и сдвигало вниз всю
                          карточку — ученик читал вердикт уже на новом месте. */}
                      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-accent)', marginBottom: 6 }}>
                          {t('Вопрос')} {index + 1}
                        </p>
                        {/* У словарной карточки формулировка вопроса — это само
                            слово (оно же подпись задания в редакторе), а слово
                            печатается ещё раз на карточке. Второй раз не нужен.
                            Сверяем по началу строки, а не по равенству: в
                            подписи задания к слову приписано чтение — «우유
                            (uyu)», — и точное сравнение с ним не сходится. */}
                        {qType(question) === 'flashcard' && !!question.front && question.prompt.startsWith(question.front)
                          ? (
                            // Вместо повтора слова — что с ним, собственно,
                            // делать: без этой строки на экране оставались
                            // карточка и пустое поле, и ученик не знал ни что
                            // писать, ни на каком языке. У одиночной буквы
                            // пишется её звук, у слова — перевод.
                            <p style={{ fontSize: 14, color: 'var(--color-text-2)', lineHeight: 1.45, ...proseWrap }}>
                              {[...(question.front ?? '').trim()].length === 1
                                ? t('Запиши звук буквы русскими буквами')
                                : t('Напиши перевод на русский')}
                            </p>
                          )
                          : <QuestionPrompt prompt={question.prompt} />}
                        {/* Картинка условия. У словарной карточки она рисуется
                            на самой карточке (ниже), поэтому здесь пропускается —
                            иначе одно и то же изображение показывалось дважды. */}
                        {question.image && qType(question) !== 'flashcard' && (
                          <img
                            src={question.image}
                            alt=""
                            style={{
                              display: 'block', marginTop: 10, borderRadius: 14,
                              width: `${question.imageSize ?? DEFAULT_IMAGE_SIZE}%`, maxWidth: '100%',
                              // Потолок по высоте: ширина задана в процентах от
                              // колонки, и высокая картинка в узком экране всё
                              // равно выталкивала варианты под сгиб. contain —
                              // чтобы упереться в потолок, а не сплющиться.
                              maxHeight: '32vh', objectFit: 'contain', objectPosition: 'left top',
                              border: '1px solid var(--color-border)', background: '#fff',
                            }}
                          />
                        )}
                      </div>

                      {hinted && !isMobile && (
                        <div
                          className="flex items-start"
                          style={{
                            gap: 8, padding: '10px 12px', borderRadius: 14,
                            background: 'var(--color-amber-soft)', color: 'var(--color-amber)',
                            fontSize: 13, fontWeight: 700, maxWidth: 220, lineHeight: 1.4,
                            flexShrink: 0,
                          }}
                        >
                          <Eye size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                          <span style={balancedWrap}>{t('Подсказка')}</span>
                        </div>
                      )}
                      {/* «Верно/Неверно» стоит на самой карточке — там, где
                          ученик смотрит на ответ. Нижняя полоса вердикт не
                          дублирует: в режиме одного экрана она оставляет себе
                          только разбор («Правильный ответ: …»).
                          На телефоне плашки нет совсем: она появлялась из
                          ниоткуда и сдвигала ответ вниз, а сам вердикт и так
                          виден — рамка карточки и рамка поля ответа зеленеют
                          или краснеют. Салют перевешен на поле ответа. */}
                      {showVerdict && !isMobile && (
                        <div
                          className="flex items-start"
                          style={{
                            gap: 8,
                            padding: '10px 12px',
                            borderRadius: 14,
                            background: isCorrect ? 'var(--color-green-soft)' : 'var(--color-red-soft)',
                            color: isCorrect ? 'var(--color-green-text)' : 'var(--color-red-text)',
                            fontSize: 13,
                            fontWeight: 700,
                            maxWidth: 220,
                            lineHeight: 1.4,
                            flexShrink: 0,
                            position: 'relative',
                          }}
                        >
                          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                          <span style={balancedWrap}>
                            {isCorrect ? t('Верно') : t('Неверно')}
                          </span>
                        </div>
                      )}
                      {showReview && (
                        // Просто подпись: это не действие и не вердикт, а
                        // состояние ожидания. Плашка в две строки с иконкой
                        // читалась кнопкой и перевешивала соседние «Верно».
                        <div style={{
                          color: 'var(--color-accent)',
                          fontSize: 13, fontWeight: 600, lineHeight: 1.3,
                          whiteSpace: 'nowrap', flexShrink: 0,
                        }}>
                          {t('На проверке')}
                        </div>
                      )}
                    </div>

                    <div style={{ position: 'relative' }}>
                    {broken ? (
                    /* Пустой экран вместо задания — то же самое, что молчание:
                       ученик сидит и ждёт, что сейчас дорисуется. Говорим прямо
                       и не держим на нём: кнопка внизу пропускает задание. */
                    <Alert tone="warning" text={t('Это задание приехало без содержимого — решать нечего. Пропусти его, оно не пойдёт в ошибки.')} />
                    ) : isChoice ? (
                    <div className="grid" style={{ gap: 10 }}>
                      {/* Стимул — звук, а не текст: «что вы услышали?» (ступень 2,
                          Р2). Без плеера такое задание нечем решить — варианты
                          подписаны по-русски, и слушать было бы нечего. У
                          обычного выбора ttsText не задан, и строки здесь нет. */}
                      {!!question.ttsText && (
                        <AudioPlayer
                          audioUrl={question.audioUrl}
                          ttsText={question.ttsText}
                          ttsVoice={question.ttsVoice}
                          allowSlow={question.allowSlow}
                          lang={question.lang}
                        />
                      )}
                      {question.options.map(option => {
                        const multi = questionIsMulti(question)
                        const active = multi
                          ? parseIds(selectedAnswer).includes(option.id)
                          : selectedAnswer === option.id
                        const correct = multi
                          ? (question.correctOptionIds ?? []).includes(option.id)
                          : option.id === question.correctOptionId
                        // Разбор верных/неверных у множественного выбора — только
                        // по «Проверить» или после сдачи: иначе он подсвечивал бы
                        // ответ на лету, пока набирается комбинация.
                        const reveal = multi ? checked : answered
                        const wrongSelected = reveal && active && !correct
                        const correctSelected = reveal && correct
                        return (
                          <button data-hover="layer"
                            key={option.id}
                            // НЕ `disabled`: внутри плитки живёт динамик
                            // ScriptHint, а у выключенной кнопки браузер гасит
                            // события всей ветки — озвучку было не нажать после
                            // ответа. Блокируем сам выбор, а не поддерево.
                            aria-disabled={multi ? locked : answered}
                            onClick={() => {
                              if (multi ? locked : answered) return
                              answerQuestion(index, question.id, option.id)
                            }}
                            className="cursor-pointer text-left"
                            style={{
                              padding: '14px 16px',
                              borderRadius: 18,
                              border: `1px solid ${
                                correctSelected ? 'var(--color-green-border)'
                                  : wrongSelected ? 'var(--color-red-border)'
                                  : active ? 'rgba(var(--accent-rgb), 0.38)'
                                  : 'var(--color-border)'
                              }`,
                              background: correctSelected ? 'var(--color-green-soft)'
                                : wrongSelected ? 'var(--color-red-soft)'
                                : active ? 'var(--color-purple-soft)'
                                : 'var(--color-bg-input)',
                              color: 'var(--color-text)',
                              fontSize: 14,
                              lineHeight: 1.45,
                              fontWeight: 600,
                              transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s ease',
                              opacity: answered && !correctSelected && !wrongSelected && !active ? 0.84 : 1,
                              position: 'relative',
                              ...proseWrap,
                            }}
                          >
                            {bindShortWords(option.text)}
                            {/* Незнакомое письмо в варианте — с транскрипцией и
                                озвучкой (Р14): выбор между четырьмя строками,
                                которые ещё не читаются, — это выбор картинок. */}
                            <ScriptHint text={option.text} lang={question.lang} />
                            {active && correctSelected && burst?.id === question.id && (
                              <StarBurst key={burst.n} />
                            )}
                          </button>
                        )
                      })}
                    </div>
                    /* Письменность: обводка буквы и сборка слога из букв. */
                    ) : qType(question) === 'trace' && question.chamo ? (
                    <ChamoTrace
                      chamo={question.chamo}
                      value={selectedAnswer}
                      disabled={locked}
                      onChange={v => (v === 'done'
                        ? completeSelfEvident(question.id, v)
                        : setFreeAnswer(question.id, v))}
                    />
                    ) : qType(question) === 'buildSyllable' && question.syllable ? (
                    <SyllableBuilder
                      syllable={question.syllable}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    ) : qType(question) === 'sequence' && (question.sequenceItems?.length ?? 0) > 0 ? (
                    <SequenceSolver
                      items={question.sequenceItems!}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Сборка последовательности тапами: блоки берут из банка. */
                    ) : qType(question) === 'blockOrder' && (question.sequenceItems?.length ?? 0) > 0 ? (
                    <BlockOrderSolver
                      items={question.sequenceItems!}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Пересобрать неправильно написанное слово / собрать слово
                       из ряда слогов с обманками — сборка тапами по плиткам. */
                    ) : (qType(question) === 'unscramble' || qType(question) === 'charBank')
                        && charUnits(question.referenceAnswer ?? '').length >= 2 ? (
                    <CharTilesSolver
                      mode={qType(question) === 'unscramble' ? 'unscramble' : 'bank'}
                      answer={question.referenceAnswer!}
                      distractors={question.distractors}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Набор по буквам: экранная клавиатура, слоги складываются
                       на глазах — ㅇ+ㅏ+ㄴ → 안. */
                    ) : qType(question) === 'jamoType'
                        && charUnits(question.referenceAnswer ?? '').flatMap(keysOf).length >= 2 ? (
                    <JamoTypeSolver
                      answer={question.referenceAnswer!}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Утверждения к тексту: верно / неверно / не указано. */
                    ) : qType(question) === 'trueFalse' && tfRows(question).length > 0 ? (
                    <TrueFalseSolver
                      rows={tfRows(question)}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Найди на экране: нажатие на реконструкции окна и есть ответ. */
                    ) : qType(question) === 'screenHotspot' && hotspotGradable(question.hotspot) ? (
                    <ScreenHotspotSolver
                      spec={question.hotspot}
                      value={selectedAnswer}
                      disabled={state.basicSubmitted}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Тренажёр Excel: таблица пересчитывается на глазах. */
                    ) : qType(question) === 'excelTrainer' && trainerGradable(question.trainer) ? (
                    <Suspense fallback={null}>
                      <ExcelTrainer
                        spec={question.trainer}
                        value={selectedAnswer}
                        disabled={state.basicSubmitted}
                        onChange={v => setFreeAnswer(question.id, v)}
                      />
                    </Suspense>
                    /* Пропуски со списками: форма выбирается прямо в строке. */
                    ) : qType(question) === 'dropdownGap' && gapChoiceRows(question).length > 0 ? (
                    <DropdownGapSolver
                      text={question.gapText ?? ''}
                      gaps={gapChoiceRows(question)}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Раскладка по столбцам: предмет тапом уходит в корзину. */
                    ) : qType(question) === 'columnSort' && sortRows(question).length > 0
                        && namedColumns(question).length >= 2 ? (
                    <ColumnSortSolver
                      columns={namedColumns(question)}
                      items={sortRows(question)}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Чужое упражнение: рамка и отметка о прохождении. */
                    ) : qType(question) === 'embed' && !!question.embedUrl?.trim() ? (
                    <EmbedTask
                      url={question.embedUrl}
                      value={selectedAnswer}
                      disabled={locked}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Пропуски по банку слов: одна пачка строк, один банк. */
                    /* Тест из Тестли: проходится на его сайте, сюда — отметка сдачи. */
                    ) : qType(question) === 'testly' ? (
                    <TestlyTask
                      key={`${question.testly?.id ?? question.id}:${basicProgress?.result?.attemptId ?? "first"}`}
                      lessonRef={lessonId}
                      hideResult={basicReviewCount > 0 || !!basicProgress?.result?.pending}
                      hideReview={autoTestlyRework}
                      singleTest={singleTestly}
                      receiptAbove={testlyReceiptShown}
                      test={question.testly}
                      value={selectedAnswer}
                      disabled={locked}
                      onReopen={() => {
                        if (basicProgress?.result?.attemptId && !basicProgress.result.draft) return
                        syncedTestly.current = ''
                        setShowResultModal(null)
                        setState(current => ({ ...current, basicSubmitted: false, submittedAt: undefined,
                          basicAnswers: { ...current.basicAnswers, [question.id]: '' },
                          basicChecked: Object.fromEntries(Object.entries(current.basicChecked).filter(([id]) => id !== question.id)),
                        }))
                        void useStudentData.getState().load()
                      }}
                      // Обновление результата из Testly — синхронизация оценки,
                      // она должна переживать сдачу домашки и блокировку ответов.
                      onChange={v => {
                        if (state.basicSubmitted) {
                          setState(current => ({
                            ...current,
                            basicAnswers: { ...current.basicAnswers, [question.id]: v },
                          }))
                        } else setFreeAnswer(question.id, v)
                      }}
                    />
                    ) : qType(question) === 'wordDrop' && dropRows(question).length > 0 ? (
                    <WordDropSolver
                      rows={dropRows(question)}
                      distractors={question.distractors}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      rowCorrect={(i, given) => dropRowCorrect(dropRows(question)[i], given)}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Кроссворд: слово вспоминается по значению. */
                    ) : qType(question) === 'crossword' && crosswordRows(question).length >= 2 ? (
                    <CrosswordSolver
                      clues={crosswordRows(question)}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Пропуск в диалоге: реплики озвучены разными голосами,
                       недостающее вставляет ученик. */
                    ) : qType(question) === 'dialogGap'
                        && (question.dialog?.length ?? 0) >= 2 && question.referenceAnswer ? (
                    <DialogGapSolver
                      dialog={question.dialog!}
                      answer={question.referenceAnswer}
                      distractors={question.distractors}
                      lang={question.lang}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      correct={isCorrect}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />
                    /* Подстановочный дрилл — шаблон сверху, строки замен ниже. */
                    ) : qType(question) === 'pattern' && drillItems(question).length > 0 ? (
                    <DrillSolver
                      pattern={question.pattern}
                      gloss={question.patternGloss}
                      items={drillItems(question)}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      revealed={drillRevealed(question)}
                      accent={palette.accent}
                      soft={palette.soft}
                      onChange={v => setFreeAnswer(question.id, v)}
                      onReveal={i => revealDrillRow(question.id, i)}
                    />

                    ) : qType(question) === 'tableFill' && question.table ? (
                    <TableSolver
                      table={question.table}
                      value={selectedAnswer}
                      disabled={locked}
                      showVerdict={showVerdict}
                      onChange={v => setFreeAnswer(question.id, v)}
                    />

                    /* Сопоставление: правые части перемешаны в банке — ученик
                       соединяет пары сам, а не переписывает готовый ответ. */
                    ) : qType(question) === 'matching' && (question.pairs?.length ?? 0) >= 2 ? (
                    <MatchingSolver
                      pairs={question.pairs!}
                      value={parseMatchingCsv(selectedAnswer, question.pairs!.length)}
                      disabled={locked}
                      showVerdict={showVerdict}
                      // Пока задание решается — вердикт по каждой паре сразу
                      // (Р10). После сдачи/разбора включается обычный показ
                      // эталона, иначе распавшаяся пара осталась бы без ответа.
                      instant={!showVerdict && !locked}
                      lang={question.lang}
                      onChange={next => setFreeAnswer(question.id, matchingCsv(next))}
                    />

                    /* ── языковые задания ── */

                    /* Собрать предложение из плиток. listenBank — то же самое,
                       но сверху плеер: сначала слушаешь, потом собираешь. */
                    ) : (qType(question) === 'wordBank' || qType(question) === 'listenBank')
                        && (question.sentence ?? '').trim() ? (
                    <div className="flex flex-col" style={{ gap: 12 }}>
                      {qType(question) === 'listenBank' && (
                        <AudioPlayer
                          audioUrl={question.audioUrl}
                          ttsText={question.ttsText || question.sentence}
                          ttsVoice={question.ttsVoice}
                          allowSlow={question.allowSlow}
                          lang={question.lang}
                        />
                      )}
                      <WordBankSolver
                        tokens={sentenceTokens(question.sentence!)}
                        distractors={question.distractors ?? []}
                        value={parseWords(selectedAnswer)}
                        disabled={locked}
                        showVerdict={showVerdict}
                        onChange={words => setFreeAnswer(question.id, joinWords(words))}
                      />
                    </div>

                    /* Видео: ролик, серия, фильм. Ответ набирает плеер —
                       засчитанный просмотр и есть выполненное задание. */
                    ) : qType(question) === 'videoWatch' && question.videoUrl ? (
                    <TaskVideo
                      url={question.videoUrl}
                      title={question.prompt}
                      credit={question.videoCredit}
                      startSeconds={question.videoStart}
                      watchSeconds={question.videoWatchSeconds}
                      value={selectedAnswer}
                      disabled={locked}
                      onChange={v => setFreeAnswer(question.id, v)}
                      stickerStudentId={ownerStudentIdFor(subject)}
                      stickerRef={`taskvideo:${lessonId}:${question.id}`}
                    />

                    /* Диктант: слушаешь и печатаешь. */
                    ) : qType(question) === 'listenType' ? (
                    <div className="flex flex-col" style={{ gap: 12 }}>
                      <AudioPlayer
                        audioUrl={question.audioUrl}
                        ttsText={question.ttsText || question.referenceAnswer}
                        ttsVoice={question.ttsVoice}
                        allowSlow={question.allowSlow}
                        lang={question.lang}
                      />
                      <GrowTextarea
                        value={selectedAnswer ?? ''}
                        onChange={v => setFreeAnswer(question.id, v)}
                        disabled={locked}
                        minHeight={HW_ANSWER_MIN_H}
                        placeholder={t('Запиши, что услышал…')}
                        inputMode={scriptKeyboardCovers(question.referenceAnswer) ? 'none' : undefined}
                        style={{
                          width: '100%', boxSizing: 'border-box', padding: '12px 14px',
                          borderRadius: 16, fontFamily: 'inherit', fontSize: 14,
                          color: 'var(--color-text)', background: 'var(--color-bg-input)', outline: 'none',
                          border: `1px solid ${showVerdict ? (isCorrect ? 'var(--color-green-border)' : 'var(--color-red-border)') : 'var(--color-border)'}`,
                          opacity: locked ? 0.85 : 1,
                        }}
                      />
                      {/* Раскладку выбирает САМ ЭТАЛОН: своей у ученика нет, а
                          буквы диктанту не подсказывают ничего — они одни и те
                          же в каждом задании. */}
                      {needsScriptKeyboard(question.referenceAnswer) && !locked && (
                        <ScriptKeyboard
                          answer={question.referenceAnswer}
                          value={selectedAnswer}
                          onChange={v => setFreeAnswer(question.id, v)}
                        />
                      )}
                    </div>

                    /* Похожие звуки: прозвучал один из двух — какой? */
                    ) : qType(question) === 'minimalPair' && question.pairA && question.pairB ? (
                    <div className="flex flex-col" style={{ gap: 12 }}>
                      <AudioPlayer
                        audioUrl={question.audioUrl}
                        ttsText={question.ttsText || (question.correctPair === 'B' ? question.pairB : question.pairA)}
                        ttsVoice={question.ttsVoice}
                        allowSlow={question.allowSlow}
                        lang={question.lang}
                      />
                      <div className="grid" style={{ gap: 10, gridTemplateColumns: '1fr 1fr' }}>
                        {(['A', 'B'] as const).map(side => {
                          const text = side === 'A' ? question.pairA! : question.pairB!
                          const active = selectedAnswer === side
                          const right = question.correctPair === side
                          return (
                            <button data-hover="layer"
                              key={side}
                              disabled={locked}
                              onClick={() => setFreeAnswer(question.id, side)}
                              className="cursor-pointer"
                              style={{
                                padding: '16px 14px', borderRadius: 18, fontFamily: 'inherit',
                                fontSize: 18, fontWeight: 700, color: 'var(--color-text)',
                                border: `1px solid ${
                                  showVerdict && right ? 'var(--color-green-border)'
                                    : showVerdict && active ? 'var(--color-red-border)'
                                    : active ? 'rgba(var(--accent-rgb), 0.38)' : 'var(--color-border)'
                                }`,
                                background: showVerdict && right ? 'var(--color-green-soft)'
                                  : showVerdict && active ? 'var(--color-red-soft)'
                                  : active ? 'var(--color-purple-soft)' : 'var(--color-bg-input)',
                              }}
                            >
                              <OpticalText as="iskra-button-label">{text}</OpticalText>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    /* Словарная карточка: показываем лицо, ученик вписывает перевод.
                       Без этой ветки карточка проваливалась в общий текстареа с
                       подписью «развёрнутый ответ» — то есть выглядела как эссе. */
                    ) : qType(question) === 'flashcard' ? (
                    <div className="flex flex-col" style={{ gap: 10 }}>
                      <div style={{
                        padding: '18px 16px', borderRadius: 16, textAlign: 'center',
                        background: 'var(--color-teal-pill-bg)', color: 'var(--color-teal-pill-text)',
                        fontSize: 24, fontWeight: 700, lineHeight: 1.3,
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
                      }}>
                        {/* Картинка на лицевой стороне: слово вспоминается от
                            предмета, а не от русского перевода — перевод ученик
                            как раз и вписывает. */}
                        {question.image && (
                          <img
                            src={question.image}
                            alt=""
                            style={{ display: 'block', width: 148, maxWidth: '70%', borderRadius: 12, background: '#fff' }}
                          />
                        )}
                        <span style={proseWrap}>{question.front || bindShortWords(question.prompt)}</span>
                        {/* Чтение — по тумблеру из блока «Слова урока»: пока
                            ученик не читает письмо, оно опора, дальше помеха. */}
                        {readingVisible && question.reading && (
                          <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.75, marginTop: -6 }}>
                            {question.reading}
                          </span>
                        )}
                      </div>
                      <GrowTextarea
                        value={selectedAnswer ?? ''}
                        onChange={v => setFreeAnswer(question.id, v)}
                        disabled={locked}
                        minHeight={HW_ANSWER_MIN_H}
                        placeholder={[...(question.front ?? '').trim()].length === 1 ? t('Звук буквы…') : t('Перевод…')}
                        inputMode={scriptKeyboardCovers(question.back) ? 'none' : undefined}
                        style={{
                          width: '100%', boxSizing: 'border-box', padding: '12px 14px',
                          borderRadius: 16, fontFamily: 'inherit', fontSize: 14,
                          color: 'var(--color-text)', background: 'var(--color-bg-input)', outline: 'none',
                          border: `1px solid ${showVerdict ? (isCorrect ? 'var(--color-green-border)' : 'var(--color-red-border)') : 'var(--color-border)'}`,
                          opacity: locked ? 0.85 : 1,
                        }}
                      />
                      {needsScriptKeyboard(question.back) && !locked && (
                        <ScriptKeyboard
                          answer={question.back}
                          value={selectedAnswer}
                          onChange={v => setFreeAnswer(question.id, v)}
                        />
                      )}
                      {showVerdict && !isCorrect && question.back && (
                        <div style={{ fontSize: 13, color: 'var(--color-green-text)', fontWeight: 600 }}>
                          {t('Правильно')}: {question.back}
                        </div>
                      )}
                    </div>

                    /* Устный ответ. «Прочитайте вслух» (есть targetText) проверяет
                       себя сам и отвечает сразу; свободный устный — у преподавателя. */
                    ) : qType(question) === 'speaking' ? (
                    <VoiceAnswer
                      value={selectedAnswer}
                      maxSeconds={question.responseSeconds ?? 120}
                      disabled={state.basicSubmitted}
                      onChange={v => setFreeAnswer(question.id, v)}
                      target={question.targetText}
                      lang={question.lang}
                    />

                    /* Описать картинку — письменно или голосом. */
                    ) : (qType(question) === 'imageDescribe' || qType(question) === 'imageCompare') ? (
                    <div className="flex flex-col" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        {(question.images ?? []).filter(Boolean).map((src, ii) => (
                          <img
                            key={ii} src={src} alt=""
                            style={{
                              maxWidth: (question.images ?? []).length > 1 ? 'calc(50% - 5px)' : '100%',
                              borderRadius: 16, border: '1px solid var(--color-border)',
                            }}
                          />
                        ))}
                      </div>
                      {question.responseMode === 'speak' ? (
                        <VoiceAnswer
                          value={selectedAnswer}
                          maxSeconds={question.responseSeconds ?? 90}
                          disabled={state.basicSubmitted}
                          onChange={v => setFreeAnswer(question.id, v)}
                        />
                      ) : (
                        <GrowTextarea
                          value={selectedAnswer ?? ''}
                          onChange={v => setFreeAnswer(question.id, v)}
                          disabled={locked}
                          minHeight={HW_ANSWER_MIN_H}
                          placeholder={t('Опиши, что видишь…')}
                          style={{
                            width: '100%', boxSizing: 'border-box', padding: '12px 14px',
                            borderRadius: 16, fontFamily: 'inherit',
                            fontSize: 14, color: 'var(--color-text)',
                            background: 'var(--color-bg-input)', outline: 'none',
                            border: '1px solid var(--color-border)',
                            opacity: locked ? 0.85 : 1,
                          }}
                        />
                      )}
                      {/* Слова автора о работе. Только после отправки: прочитав
                          трактовку раньше, ученик опишет её, а не то, что видит
                          сам, — и задание перестанет быть описанием. */}
                      {question.afterNote && state.basicSubmitted && (
                        <div style={{
                          padding: '14px 16px', borderRadius: 18,
                          background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)',
                        }}>
                          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--color-text-3)', marginBottom: 8 }}>
                            {t('Что говорил автор')}
                          </p>
                          <div style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--color-text-2)', whiteSpace: 'pre-wrap', ...proseWrap }}>
                            {question.afterNote}
                          </div>
                        </div>
                      )}
                    </div>
                    ) : qType(question) === 'numeric' ? (
                    <div className="flex items-center" style={{ gap: 10 }}>
                      {/* Число: одно поле, родной нампад (inputMode), единица
                          суффиксом. Шрифт ≥16px — иначе iOS зумит страницу при
                          фокусе (см. skill no-jank-screen, приём 5). */}
                      <input
                        value={selectedAnswer ?? ''}
                        onChange={e => setFreeAnswer(question.id, e.target.value)}
                        disabled={locked}
                        inputMode={question.numpad === false ? undefined : ((question.decimal ?? true) ? 'decimal' : 'numeric')}
                        placeholder={t('Число…')}
                        aria-label={t('Ваш ответ — число')}
                        style={{
                          flex: '0 1 220px', minWidth: 0, boxSizing: 'border-box', padding: '12px 14px',
                          borderRadius: 16, fontFamily: 'inherit', fontSize: 17, fontWeight: 600,
                          color: 'var(--color-text)', background: 'var(--color-bg-input)', outline: 'none',
                          border: `1px solid ${showVerdict ? (isCorrect ? 'var(--color-green-border)' : 'var(--color-red-border)') : 'var(--color-border)'}`,
                          opacity: locked ? 0.85 : 1,
                        }}
                      />
                      {!!question.unit && (
                        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text-3)', flexShrink: 0 }}>{question.unit}</span>
                      )}
                      {/* Допуск виден ученику: «до копеек» и «± 1 ₽» — разные
                          задания, и гадать, засчитают ли округление, не нужно. */}
                      {Math.abs(question.numTolerance ?? 0) > 0 && (
                        <span style={{
                          fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999, flexShrink: 0,
                          color: 'var(--color-accent)', background: 'rgba(var(--accent-rgb), 0.12)',
                        }}>
                          {t('допуск ±')} {String(Math.abs(question.numTolerance ?? 0)).replace('.', ',')}{question.unit ? ` ${question.unit}` : ''}
                        </span>
                      )}
                    </div>
                    ) : (
                    <div className="flex flex-col" style={{ gap: 10 }}>
                      {/* Ступень 5 (Р7): припоминание с опорой. Скелет показывает
                          длину и начало, динамик даёт звук — этого хватает,
                          чтобы достать слово из памяти, и не хватает, чтобы его
                          не вспоминать. Пустое поле без скелета — уже ступень 6. */}
                      {qType(question) === 'fill' && !!question.answerSkeleton && (
                        <div className="flex items-center" style={{
                          gap: 10, padding: '10px 14px', borderRadius: 14, alignSelf: 'flex-start',
                          background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)',
                        }}>
                          <span style={{
                            fontSize: 15, fontWeight: 700, letterSpacing: 0.5,
                            color: 'var(--color-text-2)', whiteSpace: 'pre',
                          }}>
                            {question.answerSkeleton}
                          </span>
                          {!!question.ttsText && !!question.lang && hasVoiceFor(question.lang) && (
                            <span data-hover="layer"
                              role="button"
                              tabIndex={-1}
                              aria-label={t('Озвучить')}
                              onClick={e => {
                                e.preventDefault()
                                e.stopPropagation()
                                stopSpeech()
                                speak(question.ttsText!, { lang: question.lang })
                              }}
                              style={{
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                width: 24, height: 24, borderRadius: 9, flexShrink: 0,
                                color: 'var(--color-accent)', background: 'var(--color-purple-soft)',
                                cursor: 'pointer',
                              }}
                            >
                              <Volume2 size={14} />
                            </span>
                          )}
                        </div>
                      )}
                      {qType(question) === 'fill' && !!question.cells ? (
                        /* Клетки бланка ЕГЭ: ответ по одной клетке, цифры по порядку. */
                        <CellsInput
                          value={selectedAnswer ?? ''}
                          count={question.cells}
                          onChange={v => setFreeAnswer(question.id, v)}
                          disabled={locked}
                          status={showVerdict ? (isCorrect ? 'ok' : 'bad') : 'none'}
                        />
                      ) : (
                      <GrowTextarea
                        value={selectedAnswer ?? ''}
                        onChange={v => setFreeAnswer(question.id, v)}
                        disabled={locked}
                        minHeight={HW_ANSWER_MIN_H}
                        placeholder={
                          qType(question) === 'fill' ? t('Впиши слово или фразу…')
                            : qType(question) === 'whiteboard' ? t('Опиши решение (рисунок на доске приложишь учителю)…')
                            : t('Развёрнутый ответ…')
                        }
                        inputMode={scriptKeyboardCovers(question.referenceAnswer) ? 'none' : undefined}
                        style={{
                          width: '100%', boxSizing: 'border-box', padding: '12px 14px',
                          borderRadius: 16, fontFamily: 'inherit',
                          fontSize: 14, color: 'var(--color-text)',
                          background: 'var(--color-bg-input)', outline: 'none',
                          border: `1px solid ${showVerdict ? (isCorrect ? 'var(--color-green-border)' : 'var(--color-red-border)') : 'var(--color-border)'}`,
                          opacity: locked ? 0.85 : 1,
                        }}
                      />
                      )}
                      {qType(question) === 'extended' && question.voiceInput && (
                        <VoiceDictation
                          value={selectedAnswer ?? ''}
                          onChange={v => setFreeAnswer(question.id, v)}
                          disabled={locked}
                          lang={dictationLang(question.lang, uiLang)}
                          keep={question.voiceKeep !== false}
                          clips={state.basicVoice?.[question.id] ?? []}
                          onClips={c => setVoiceClips(question.id, c)}
                          studentId={ownerStudentIdFor(subject)}
                        />
                      )}
                      {/* Ответ ждут письмом, которого нет на клавиатуре ученика
                          (см. ScriptKeyboard). */}
                      {needsScriptKeyboard(question.referenceAnswer) && !locked && (
                        <ScriptKeyboard
                          answer={question.referenceAnswer}
                          value={selectedAnswer}
                          onChange={v => setFreeAnswer(question.id, v)}
                        />
                      )}
                    </div>
                    )}
                    {/* Салют разлетается вокруг самого ответа — холста, поля,
                        собранной фразы, — там, куда смотрит ученик. У выбора он
                        уже на нажатой плитке. На плашке «Верно» он стоял в
                        стороне от ответа, у верхнего края карточки: вспышка
                        читалась как «где-то там», а не «вот это верно». */}
                    {isCorrect && !isChoice && burst?.id === question.id && (
                      <StarBurst key={burst.n} radius={64} />
                    )}
                    </div>

                    {/* Подсказка — ответ здесь же, не в словаре наверху. */}
                    {hinted && !!hintText && (
                      <div className="flex items-center" style={{
                        gap: 10, padding: '12px 14px', borderRadius: 16,
                        background: 'var(--color-amber-soft)', border: '1px solid var(--color-amber-border)',
                      }}>
                        <Eye size={16} style={{ color: 'var(--color-amber)', flexShrink: 0 }} />
                        <span style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)' }}>
                          {t('Ответ')}: <b style={{ color: 'var(--color-text)' }}>{hintText}</b>
                          {!checked && (
                            <span style={{ color: 'var(--color-muted)' }}> · {t('балл за это задание не начисляется, слово уйдёт на повторение')}</span>
                          )}
                        </span>
                      </div>
                    )}

                    {/* Проверка на месте: разбор сразу после ответа, а не через
                        двадцать заданий, когда своё рассуждение уже не вспомнить. */}
                    {/* В режиме одного экрана «Проверить» уезжает в нижнюю
                        полосу — там она одна на весь экран и не переезжает.
                        «Подсказка» остаётся здесь, у задания. */}
                    {((canCheck && !flowMode) || canHint) && (
                      <div className="flex items-center flex-wrap" style={{ gap: 10 }}>
                        {canCheck && !flowMode && (
                          <motion.button
                            whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}
                            onClick={() => checkQuestion(question.id)}
                            className="flex items-center cursor-pointer"
                            style={{
                              gap: 8, padding: '10px 18px', borderRadius: 999, border: 'none',
                              background: palette.accent, color: '#fff',
                              fontFamily: 'inherit', fontSize: 14, fontWeight: 700,
                            }}
                          >
                            <CheckCircle2 size={16} />
                            <OpticalText as="iskra-button-label">{t('Проверить')}</OpticalText>
                          </motion.button>
                        )}
                        {canHint && (
                          <button data-hover="layer"
                            onClick={() => revealHint(question.id)}
                            className="flex items-center cursor-pointer"
                            style={btn('M', 'secondary')}
                          >
                            <Eye size={14} />
                            <OpticalText as="iskra-button-label">{t('Подсказка')}</OpticalText>
                          </button>
                        )}
                      </div>
                    )}

                    {showVerdict && !isChoice && !isCorrect && question.referenceAnswer && (
                      <div style={{ padding: '12px 14px', borderRadius: 16, background: 'var(--color-green-soft)', border: '1px solid rgba(110,231,160,0.38)' }}>
                        <p style={{ fontSize: 12, fontWeight: 800, color: 'var(--color-green-text)', marginBottom: 4 }}>{t('Правильный ответ')}</p>
                        <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)' }}>{question.referenceAnswer}</p>
                      </div>
                    )}

                    {showVerdict && question.explanation && (
                      <div
                        style={{
                          padding: '14px 16px',
                          borderRadius: 18,
                          background: isCorrect ? 'var(--color-green-soft)' : 'var(--color-red-soft)',
                          border: `1px solid ${isCorrect ? 'rgba(110,231,160,0.38)' : 'rgba(244,139,145,0.38)'}`,
                        }}
                      >
                        <p
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            color: isCorrect ? 'var(--color-green-text)' : 'var(--color-red-text)',
                            marginBottom: 6,
                          }}
                        >
                          {isCorrect ? t('Справился с заданием') : t('Разберём ошибку')}
                        </p>
                        <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)', ...proseWrap }}>
                          {bindShortWords(isCorrect
                            ? `${t('Пояснение:')} ${question.explanation}`
                            : question.explanation)}
                        </p>
                      </div>
                    )}
                  </section>
                  {showCheckpoint && <SectionCheckpoint part={partIdx + 1} />}
                  </React.Fragment>
                )
              })}

              {!!basicProgress?.result?.attemptCount && <HomeworkAttemptHistorySection
                result={basicProgress.result}
                studentId={ownerStudentIdFor(subject)}
                lessonRef={lessonId}
              />}

              {/* В конце списка оставляем только нужные действия: вернуться к
                  первому пропуску или сдать работу. Номера отдельными чипсами
                  дублировали основную кнопку и звучали как просьба что-то дописать. */}
              {(!flowMode || flowFinished) && !state.basicSubmitted && !basicCompleted && basicUnanswered.length > 0 && (
                <section
                  className="flex flex-col"
                  style={{
                    gap: 14, padding: 20, borderRadius: 24,
                    background: 'rgba(var(--glass-rgb), 0.96)',
                    border: '1px solid var(--color-amber-border)',
                  }}
                >
                  <div className="flex items-start" style={{ gap: 12 }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 14, flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'var(--color-amber-soft)', color: 'var(--color-amber)',
                    }}>
                      <CircleAlert size={20} />
                    </div>
                    <div>
                      <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>
                        {basicUnanswered.length === 1 ? t('Осталось одно задание') : t('Остались задания без ответа')}
                      </p>
                      <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--color-muted)' }}>
                        {t('Без ответа')}: {basicUnanswered.length} {t('из')} {basicQuestions.length}.{' '}
                        {t('Можно вернуться к ним — или сдать как есть: пропущенные пойдут в ошибки.')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-stretch" style={{ gap: 10 }}>
                    <motion.button
                      whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}
                      onClick={() => jumpToQuestion(basicUnanswered[0].q.id)}
                      className="flex items-center justify-center cursor-pointer"
                      style={{
                        flex: '1 1 200px', minWidth: 0,
                        gap: 8, padding: '12px 22px', borderRadius: 16, border: 'none',
                        background: PURPLE.gradient, color: '#fff', fontFamily: 'inherit',
                        fontSize: 14, fontWeight: 700, boxShadow: '0 12px 28px rgba(var(--accent-rgb), 0.28)',
                      }}
                    >
                      <OpticalText as="iskra-button-label">{t('Вернуться к заданию')} {basicUnanswered[0].number}</OpticalText>
                      <ArrowRight size={16} />
                    </motion.button>
                    <motion.button
                      whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }}
                      onClick={() => {
                        if (!confirmSubmitAsIs) { setConfirmSubmitAsIs(true); return }
                        void submitBasic()
                      }}
                      className="flex items-center justify-center cursor-pointer"
                      style={{
                        flex: '1 1 200px', minWidth: 0,
                        gap: 8, padding: '12px 20px', borderRadius: 16,
                        border: `1px solid ${confirmSubmitAsIs ? 'var(--color-amber)' : 'var(--color-border-medium)'}`,
                        background: confirmSubmitAsIs ? 'var(--color-amber-soft)' : 'var(--color-bg-input)',
                        color: confirmSubmitAsIs ? 'var(--color-amber)' : 'var(--color-text)',
                        fontFamily: 'inherit', fontSize: 14, fontWeight: 700,
                      }}
                    >
                      <Send size={16} style={{ flexShrink: 0 }} />
                      {/* Подтверждение длиннее обычной подписи, и по умолчанию
                          оно разрывалось на вторую строку — кнопка прыгала в
                          высоту прямо под пальцем. Держим в одну строку. */}
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
                        {confirmSubmitAsIs
                          ? `${t('Точно сдать?')} ${basicUnanswered.length} ${t('без ответа')}`
                          : t('Сдать как есть')}
                      </span>
                    </motion.button>
                  </div>
                </section>
              )}

              {/* Одна полоса на экран. В режиме одного задания это лента с
                  единственной кнопкой, в списке — точки прогресса с переходами:
                  вместе они спорили бы за один и тот же низ экрана. */}
              {flowMode && !flowFinished && (
                <HomeworkViewportChrome bottom><HomeworkFlowBar
                  step={flowStep}
                  total={flowTotal}
                  label={flowLabel}
                  disabled={flowOnReview
                    ? !reviewCardDone
                    : !flowOnIntro && !flowAnswered && !flowDone}
                  isMobile={isMobile}
                  navCollapsed={navCollapsed}
                  onPrimary={flowPrimary}
                  onSkip={flowQuestion && !flowAnswered ? () => goToFlowStep(nextFlowStep(flowStep)) : undefined}
                /></HomeworkViewportChrome>
              )}

              <HomeworkViewportChrome bottom>
              {state.basicSubmitted ? (
                <HomeworkResultActions
                  isMobile={isMobile}
                  navCollapsed={navCollapsed}
                  onSummary={jumpToSummary}
                  onBack={onBack}
                  onReview={basicWrong.length > 0 ? () => jumpToQuestion(basicWrong[0].q.id) : undefined}
                  reviewUrl={!autoTestlyRework && testlyReview?.review && !testlyReview.pending ? testlyReviewUrl(testlyReview.review) : undefined}
                  onHard={showHard && hardUnlocked ? () => {
                    setState(current => ({ ...current, selectedLevel: 'hard' }))
                    clearHomeworkWidgetFeedback()
                  } : undefined}
                  onNext={nextLessonId ? () => useDashboard.getState().openLesson(nextLessonId) : undefined}
                  onHeightChange={setResultActionsHeight}
                />
              ) : <motion.div
                initial={false}
                animate={isMobile
                  // Канон Дани: нижние панели — одна семья с нав-баром и
                  // синхронно с ним сворачиваются (Android/веб, где нав —
                  // MobileBottomNav: 88→76 вниз за верхом mini-бара + scale 0.94,
                  // та же кривая useNavCollapse · 0.22s). На iPhone нижний нав —
                  // НАТИВНЫЙ таб-бар, он не сворачивается, поэтому панель стоит
                  // неподвижно на отступе нативного дока ДЗ (safe-bottom + 58),
                  // без привязки к скроллу — иначе рассинхрон с нативом.
                  ? PLATFORM === 'iphone'
                    ? { bottom: 58, scale: 1 }
                    : { bottom: navCollapsed ? 76 : 88, scale: navCollapsed ? 0.94 : 1 }
                  : { bottom: 24, scale: 1 }}
                transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                style={{
                  position: 'fixed',
                  display: studyNavigation || (flowMode && !flowFinished) ? 'none' : undefined,
                  // env() safe-area is folded into the animated `bottom` via marginBottom
                  // so framer can tween the numeric part while the inset stays applied.
                  marginBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : 0,
                  left: HW_COLUMN_LEFT, x: '-50%', transformOrigin: 'bottom center',
                  zIndex: 100, width: hwColumnWidth(560, 48),
                }}
              >
                <BottomProgressBar
                  total={basicQuestions.length}
                  answers={state.basicAnswers}
                  questions={basicQuestions}
                  activeIndex={basicQuestions.findIndex(q => !questionAnswered(q, state.basicAnswers[q.id]))}
                  submitted={state.basicSubmitted}
                  checked={state.basicChecked}
                  hints={state.basicHints}
                  score={basicScore}
                  recommendationScore={passingScore}
                  onSubmit={() => { void submitBasic() }}
                  onShowSummary={() => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  onJump={jumpToQuestion}
                />
              </motion.div>}
              </HomeworkViewportChrome>
            </div>
          ) : (
            <div className="flex flex-col" style={{ gap: 18 }}>

              {!hardUnlocked ? (
                <section
                  className="flex flex-col items-center justify-center"
                  style={{
                    minHeight: 420,
                    padding: 28,
                    borderRadius: 24,
                    border: '1px solid transparent',
                    background: 'rgba(var(--glass-rgb), 0.78)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 24,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'var(--color-purple-soft)',
                      color: 'var(--color-accent)',
                      marginBottom: 18,
                    }}
                  >
                    <Lock size={28} />
                  </div>
                  <h4 style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
                    {t('Сначала закрываем базовый уровень')}
                  </h4>
                  <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--color-muted)', maxWidth: 520 }}>
                    {t('Хард открывается только после уверенного результата на тесте. Это оставляет его добровольным и отправляет на проверку только тем, кто уже хорошо справился с базой.')}
                  </p>
                </section>
              ) : (
                /* Сложные задания — вкладки + датированная переписка (решение →
                   комментарий → … → принято) с полем для нового решения. */
                <section
                  className="flex flex-col"
                  style={{
                    gap: 18,
                    padding: 22,
                    borderRadius: 24,
                    background: 'rgba(var(--glass-rgb), 0.96)',
                    border: '1px solid var(--color-border-soft)',
                  }}
                >
                  <HardConversation
                    tabs={hardTabs}
                    studentBlocks={studentBlocks}
                    reviewBlocks={reviewBlocks}
                    role="student"
                    activeKey={hardActiveKey || hardTabs[0]?.key || ''}
                    onSelectTab={setHardActiveKey}
                    onZoomPhoto={setLightbox}
                    onSubmitSolution={submitTabSolution}
                    uploadAnswerFile={file => uploadAnswerFile(file, ownerStudentIdFor(subject))}
                    draftScope={studentDraftOwner ? JSON.stringify([studentDraftOwner, subject, lessonId, courseReset ?? null]) : undefined}
                    busy={hardBusy}
                    palette={{ accent: palette.accent, soft: palette.soft, text: palette.text, ring: palette.ring }}
                  />
                </section>
              )}
            </div>
          )}
        </main>
        {studyNavigation && <HomeworkStudyTasks items={navigationItems} activeId={readingQuestionId}
          submitted={state.basicSubmitted} onJump={jumpToQuestion} onSummary={jumpToSummary}
          facts={<HomeworkFacts level={basicLevel} t={t} />}
          onSubmit={!flowMode || flowFinished ? () => { void submitBasic() } : undefined} />}
      </motion.div>
    </div>

    <HomeworkViewportChrome>
    {/* Full-screen image viewer for teacher's attached photos */}
    <AnimatePresence>
      {lightbox && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setLightbox(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.85)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
            cursor: 'zoom-out', backdropFilter: 'blur(4px)',
          }}
        >
          <button data-hover="layer"
            onClick={() => setLightbox(null)}
            style={{ position: 'absolute', top: 20, right: 20, width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.14)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} />
          </button>
          <motion.img
            src={lightbox}
            alt=""
            initial={{ scale: 0.92 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.92 }}
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 12, cursor: 'default', boxShadow: 'var(--shadow-5)' }}
          />
        </motion.div>
      )}
    </AnimatePresence>
    </HomeworkViewportChrome>
    </>
  )
}


/**
 * Плитка метрики итогов. Все три одинаковой плотности: залитая «Верно» на
 * --color-purple-soft читалась как «выбрано», а не как «хорошо», и была самым
 * тяжёлым элементом карточки под наименее важным числом. Цвет остался только
 * у числа и только там, где он что-то значит (tone).
 */
function MetricPill({ label, value, tone }: { label: string; value: string; tone?: 'amber' }) {
  return (
    <div
      style={{
        flex: '1 1 120px',
        padding: '10px 12px',
        borderRadius: 16,
        background: 'var(--color-bg-3)',
        border: '1px solid var(--color-border-soft)',
        minWidth: 92,
      }}
    >
      <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', marginBottom: 4 }}>
        {label}
      </p>
      <p style={{ fontSize: 18, fontWeight: 700, color: tone === 'amber' ? 'var(--color-amber)' : 'var(--color-text)' }}>
        {value}
      </p>
    </div>
  )
}

function ProgressStrip({
  total,
  answers,
  questions,
  activeIndex,
}: {
  total: number
  answers: Record<string, string>
  questions: HomeworkQuizQuestion[]
  activeIndex: number
}) {
  const t = useT()
  if (total === 0) return null
  // -1 means all answered; treat last question as "active" display position
  const active = activeIndex === -1 ? total - 1 : activeIndex
  const answeredCount = questions.filter(q => questionAnswered(q, answers[q.id])).length
  const correctCount = questions.filter(q => questionCorrect(q, answers[q.id])).length
  // Auto-gradable answered questions — only these can read "wrong"; free-text
  // pending teacher review is neither correct nor wrong.
  const gradedCount = questions.filter(q => questionAnswered(q, answers[q.id]) && questionAutoGradable(q)).length

  return (
    <div
      className="flex flex-col"
      style={{
        gap: 10,
        marginTop: 'auto',
        padding: 16,
        borderRadius: 22,
        background: 'rgba(var(--glass-rgb), 0.94)',
        border: '1px solid var(--color-border-soft)',
      }}
    >
      <div className="flex items-center justify-between">
        <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('Прогресс')}</p>
        {answeredCount > 0 && (
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-accent)' }}>
            {answeredCount}/{total}
          </span>
        )}
      </div>

      {/* bar + circle track */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: 28 }}>
        {Array.from({ length: total }).map((_, index) => {
          const question = questions[index]
          const answer = question ? answers[question.id] : undefined
          const gradable = !!question && questionAutoGradable(question)
          const isCorrect = !!question && gradable && questionCorrect(question, answer)
          const isWrong = !!question && gradable && questionAnswered(question, answer) && !questionCorrect(question, answer)
          const isActive = index === active

          if (isActive) {
            return (
              <motion.div
                key={index}
                layout
                style={{
                  width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: isCorrect ? '#6EE7A0' : isWrong ? '#F48B91' : PURPLE.gradient,
                  color: isCorrect ? '#0B4020' : isWrong ? '#6B0007' : '#fff',
                  fontSize: 11, fontWeight: 800,
                  boxShadow: isCorrect
                    ? '0 4px 12px rgba(110,231,160,0.4)'
                    : isWrong
                      ? '0 4px 12px rgba(244,139,145,0.4)'
                      : '0 4px 14px rgba(var(--accent-rgb), 0.35)',
                }}
              >
                {index + 1}
              </motion.div>
            )
          }

          const bg = isCorrect ? '#6EE7A0' : isWrong ? '#F48B91' : '#E4E4E9'
          return (
            <div
              key={index}
              style={{
                flex: 1, height: index < active ? 8 : 5,
                borderRadius: 4, background: bg,
                minWidth: 3, transition: 'height 0.22s ease',
              }}
            />
          )
        })}
      </div>

      {/* micro stats row */}
      {answeredCount > 0 && (
        <div className="flex items-center" style={{ gap: 8 }}>
          {correctCount > 0 && (
            <span style={{
              fontSize: 11, fontWeight: 700, color: 'var(--color-green-text)',
              background: 'var(--color-green-soft)', padding: '4px 8px', borderRadius: 999,
            }}>
              <LoopTextIcon icon={LoopMarkCheck}>{'✓ '}</LoopTextIcon>{correctCount} {t('верно')}
            </span>
          )}
          {(gradedCount - correctCount) > 0 && (
            <span style={{
              fontSize: 11, fontWeight: 700, color: 'var(--color-red-text)',
              background: 'var(--color-red-soft)', padding: '4px 8px', borderRadius: 999,
            }}>
              <LoopTextIcon icon={LoopMarkX}>{'✗ '}</LoopTextIcon>{gradedCount - correctCount} {t('нет')}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** Геометрия штриха нижней полосы: меньше — уже не палец и не читается. */
const TICK_GAP = 2
const TICK_MIN = 5
const TICK_ACTIVE = 20
type TickState = 'correct' | 'wrong' | 'plain'
const TICK_COLOR: Record<TickState, string> = {
  correct: '#6EE7A0',
  wrong: '#F48B91',
  plain: 'var(--color-border-strong)',
}

function BottomProgressBar({
  total,
  answers,
  questions,
  activeIndex,
  submitted,
  checked,
  hints,
  score,
  recommendationScore,
  onSubmit,
  onShowSummary,
  onJump,
}: {
  total: number
  answers: Record<string, string>
  questions: HomeworkQuizQuestion[]
  activeIndex: number
  submitted: boolean
  /** Задания, проверенные досрочно, — только их полоса красит в зелёный/красный. */
  checked: Record<string, true>
  hints: Record<string, true>
  score: number
  recommendationScore: number
  onSubmit: () => void
  onShowSummary: () => void
  /** Прокрутка к заданию по клику в полосу — полоса и есть карта домашки. */
  onJump: (questionId: string) => void
}) {
  const t = useT()
  const [hovered, setHovered] = useState<number | null>(null)
  const active = activeIndex === -1 ? total - 1 : activeIndex
  const answeredCount = questions.filter(q => questionAnswered(q, answers[q.id])).length
  const basicCompleted = answeredCount === total && total > 0
  // Первое задание без ответа — цель клика по счётчику «18 / 19».
  const firstUnanswered = questions.find(q => !questionAnswered(q, answers[q.id]))

  // Полоса не резиновая. 48 заданий на телефоне — это 48 штрихов по два
  // пикселя: каша, в которую не попасть пальцем и по которой ничего не
  // прочитать. Меряем ширину дорожки и рисуем ровно столько штрихов, сколько
  // помещается: если заданий больше, один штрих берёт на себя пачку подряд
  // идущих и красится долями их цветов — сколько внутри верного и неверного,
  // столько зелёного и красного в самом штрихе. Помещается всё (обычно ПК) —
  // рисуем один к одному, как раньше.
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const measure = () => setTrackWidth(el.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const capacity = trackWidth > 0
    ? Math.max(1, 1 + Math.floor((trackWidth - TICK_ACTIVE) / (TICK_MIN + TICK_GAP)))
    : total
  const groups = useMemo<number[][]>(() => {
    if (total <= capacity) return Array.from({ length: total }, (_, index) => [index])
    return Array.from({ length: capacity }, (_, slot) => {
      const from = Math.floor((slot * total) / capacity)
      const to = Math.floor(((slot + 1) * total) / capacity)
      return Array.from({ length: to - from }, (_, k) => from + k)
    }).filter(group => group.length > 0)
  }, [total, capacity])

  // Цвет одного задания. Полоса красится только по проверенному: раньше она
  // подсвечивала печатный ответ красным сразу после ввода — вердикт без
  // разбора, ученик видел, что ошибся, и не мог узнать, в чём.
  const stateOf = (index: number): TickState => {
    const question = questions[index]
    if (!question) return 'plain'
    const answer = answers[question.id]
    const gradable = questionAutoGradable(question)
    const revealed = submitted
      || !!checked[question.id]
      || (questionIsChoice(question) && !questionIsMulti(question) && questionAnswered(question, answer))
    if (!revealed || !gradable) return 'plain'
    const hinted = !!hints[question.id]
    if (!hinted && questionCorrect(question, answer)) return 'correct'
    if (questionAnswered(question, answer) && (hinted || !questionCorrect(question, answer))) return 'wrong'
    return 'plain'
  }

  /** Заливка штриха: один цвет на однородной пачке, доли — на смешанной. */
  const tickBackground = (group: number[]) => {
    const states = group.map(stateOf)
    const correct = states.filter(state => state === 'correct').length
    const wrong = states.filter(state => state === 'wrong').length
    const plain = states.length - correct - wrong
    if (correct === states.length) return TICK_COLOR.correct
    if (wrong === states.length) return TICK_COLOR.wrong
    if (plain === states.length) return TICK_COLOR.plain
    const stops: string[] = []
    let filled = 0
    const push = (color: string, count: number) => {
      if (!count) return
      const from = (filled / states.length) * 100
      filled += count
      stops.push(`${color} ${from}% ${(filled / states.length) * 100}%`)
    }
    push(TICK_COLOR.correct, correct)
    push(TICK_COLOR.wrong, wrong)
    push(TICK_COLOR.plain, plain)
    return `linear-gradient(90deg, ${stops.join(', ')})`
  }

  return (
    <div
      className="flex items-center"
      style={{
        gap: 20,
      }}
    >
      {/* mini track */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flex: 1,
          minWidth: 0,
          height: 44,
          padding: '12px 16px',
          borderRadius: 18,
          background: 'rgba(var(--glass-rgb), 0.62)',
          border: '1px solid var(--color-border-glass)',
          backdropFilter: 'var(--blur-glass)',
          WebkitBackdropFilter: 'var(--blur-glass)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div ref={trackRef} style={{ display: 'flex', alignItems: 'center', gap: TICK_GAP, flex: 1, minWidth: 0, height: 20 }}>
          {groups.map((group, slot) => {
            const first = group[0]
            const last = group[group.length - 1]
            const state = tickBackground(group)
            const isActive = active >= first && active <= last
            // Штрих — карта домашки, а не индикатор: по клику он везёт к
            // заданию (к первому без ответа в пачке — туда и надо). Кликабельная
            // зона на всю высоту строки, чтобы попадать пальцем не в 4 пикселя.
            const targetIndex = group.find(index => {
              const question = questions[index]
              return !!question && !questionAnswered(question, answers[question.id])
            }) ?? first
            const target = questions[targetIndex]
            const jump = target ? () => onJump(target.id) : undefined
            const label = group.length === 1
              ? `${t('Задание')} ${first + 1}`
              : `${t('Задания')} ${first + 1}–${last + 1}`

            if (isActive) {
              const activeState = stateOf(active)
              const isCorrect = activeState === 'correct'
              const isWrong = activeState === 'wrong'
              return (
                <button
                  key={slot}
                  onClick={jump}
                  title={label}
                  aria-label={label}
                  className={jump ? 'cursor-pointer' : undefined} data-hover={jump ? 'layer' : undefined}
                  style={{
                    width: TICK_ACTIVE, height: TICK_ACTIVE, borderRadius: '50%', flexShrink: 0,
                    padding: 0, border: 'none', fontFamily: 'inherit',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: isCorrect ? TICK_COLOR.correct : isWrong ? TICK_COLOR.wrong : PURPLE.gradient,
                    color: isCorrect ? '#0B4020' : isWrong ? '#6B0007' : '#fff',
                    fontSize: 10, fontWeight: 800,
                    boxShadow: isCorrect
                      ? '0 2px 8px rgba(110,231,160,0.4)'
                      : isWrong
                        ? '0 2px 8px rgba(244,139,145,0.4)'
                        : '0 2px 10px rgba(var(--accent-rgb), 0.35)',
                  }}
                >
                  <OpticalText as="iskra-button-label">{active + 1}</OpticalText>
                </button>
              )
            }

            const isHovered = hovered === slot
            return (
              <button
                key={slot}
                onClick={jump}
                onMouseEnter={() => setHovered(slot)}
                onMouseLeave={() => setHovered(current => (current === slot ? null : current))}
                title={label}
                aria-label={label}
                className={jump ? 'cursor-pointer' : undefined}
                style={{
                  flex: 1, minWidth: TICK_MIN, height: 20, padding: 0,
                  border: 'none', background: 'transparent',
                  display: 'flex', alignItems: 'center',
                }}
              >
                <span style={{
                  width: '100%', height: isHovered ? 10 : last < active ? 6 : 4,
                  borderRadius: 3, background: state,
                  transition: 'height 0.22s ease',
                }} />
              </button>
            )
          })}
        </div>
      </div>

      {/* right side */}
      {(() => {
        const isSubmitButton = basicCompleted && !submitted
        // После сдачи полоса ведёт к итогам: сама по себе надпись «Сдано ✓»
        // ученику ничего не отвечала на вопрос «и что теперь».
        const isSummaryButton = submitted
        // Счётчик «18 / 19» сам по себе только констатировал недоделанное.
        // Теперь он ведёт к ближайшему заданию без ответа.
        const isJumpButton = !submitted && !basicCompleted && !!firstUnanswered
        const clickable = isSubmitButton || isSummaryButton || isJumpButton
        return (
          <motion.div
            whileHover={clickable ? { y: -1 } : undefined}
            whileTap={clickable ? { scale: 0.97 } : undefined}
            title={isJumpButton ? t('Перейти к заданию без ответа') : undefined}
            onClick={isSubmitButton ? onSubmit : isSummaryButton ? onShowSummary : isJumpButton ? () => onJump(firstUnanswered.id) : undefined}
            role={clickable ? 'button' : undefined}
            className={clickable ? 'cursor-pointer' : undefined}
            style={{
              flexShrink: 0,
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 16px',
              borderRadius: 18,
              background: 'rgba(var(--glass-rgb), 0.62)',
              border: '1px solid var(--color-border-glass)',
              backdropFilter: 'var(--blur-glass)',
              WebkitBackdropFilter: 'var(--blur-glass)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {submitted ? (
              <span
                className="flex items-center"
                style={{
                  gap: 8, fontSize: 12, fontWeight: 800,
                  color: score >= recommendationScore ? 'var(--color-accent)' : '#9A6000',
                }}
              >
                {score >= recommendationScore ? t('Сдано ✓') : `${score} / 100`}
                <span style={{ fontWeight: 700, opacity: 0.75 }}>· {t('итоги')}</span>
              </span>
            ) : basicCompleted ? (
              <span
                className="flex items-center"
                style={{ gap: 8, color: 'var(--color-accent)', fontSize: 13, fontWeight: 700 }}
              >
                <Send size={14} />
                {t('Сдать домашку')}
              </span>
            ) : (
              <span style={{ fontSize: 12, color: 'var(--color-muted)', fontWeight: 600 }}>
                {answeredCount} / {total}
              </span>
            )}
          </motion.div>
        )
      })()}
    </div>
  )
}
