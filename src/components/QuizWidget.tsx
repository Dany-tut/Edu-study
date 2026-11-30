import CanonicalWidgetQuiz from './CanonicalWidgetQuiz'
import OpticalText from './OpticalText'
import QuizDialogContent from './QuizDialogContent'
import { textFadeLines } from '../lib/textFades'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Clock, ChevronLeft, ChevronRight, Pause, Trophy, Check, X } from './icons/appIcons'
import { quizTimeLimit, type QuizAnswer } from '../data/mockData'
import { useDashboard } from '../store/dashboardStore'
import { useStudentData } from '../store/studentDataStore'
import SpoilerText from './SpoilerText'
import { useT } from '../lib/i18n'
import { bindShortWords, balancedWrap } from '../lib/typography'

function shuffleAnswers(id: string, answers: QuizAnswer[]): QuizAnswer[] {
  let seed = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    seed ^= id.charCodeAt(i)
    seed = Math.imul(seed, 0x01000193)
  }
  const rand = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 0x85ebca6b)
    seed = Math.imul(seed ^ (seed >>> 13), 0xc2b2ae35)
    seed ^= seed >>> 16
    return ((seed >>> 0) % 100000) / 100000
  }
  const out = answers.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

type QuizState = 'preview' | 'active' | 'answered' | 'timeout' | 'done'
type Result = 'correct' | 'wrong' | 'timeout'

const RESULT_DELAY = 1600

const cardStyle: React.CSSProperties = {
  background: 'rgba(var(--glass-rgb), 0.92)',
  backdropFilter: 'var(--blur-solid)',
  WebkitBackdropFilter: 'var(--blur-solid)',
  border: '1px solid var(--color-border-glass)',
  boxShadow: '0 4px 32px rgba(0,0,0,0.07), 0 1px 2px rgba(0,0,0,0.04)',
}

type Props = { active?: boolean; columns?: number; dialog?: boolean }

export default function QuizWidget({ active = true, columns = 1, dialog = false }: Props) {
  const t = useT()
  const scale = columns >= 3 ? 0.82 : columns >= 2 ? 0.9 : 1
  const padX = 22 * scale
  const padY = 18 * scale
  const { quizResumeIndex, setQuizResumeIndex } = useDashboard()
  const quizQuestions = useStudentData(s => s.quizQuestions)
  const TOTAL = quizQuestions.length || 1
  const [quizState, setQuizState] = useState<QuizState>('preview')
  const [current, setCurrent] = useState(quizResumeIndex)
  const [timeLeft, setTimeLeft] = useState(quizTimeLimit)
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null)
  const [results, setResults] = useState<(Result | undefined)[]>([])
  // Окно викторины: выбранный ответ по каждому вопросу (для разбора) и время
  // вопроса, на котором ученик остановился, пока он смотрит уже отвеченные.
  const [picks, setPicks] = useState<(string | null)[]>([])
  const liveTimeRef = useRef<number | null>(null)
  // Вопрос, до которого дошёл ученик: дальше него в окне прыгать нельзя.
  const [liveIndex, setLiveIndex] = useState(quizResumeIndex)

  const question = quizQuestions[current] ?? quizQuestions[0] ?? { id: 'q1', title: '…', subject: 'Химия', answers: [] }
  const shuffledAnswers = useMemo(
    () => shuffleAnswers(question.id + '|' + question.title, question.answers),
    [question.id, question.title, question.answers],
  )

  useEffect(() => {
    if (quizState !== 'active' || !active) return
    if (timeLeft <= 0) {
      setResults(r => { const n = [...r]; n[current] = 'timeout'; return n })
      setLiveIndex(i => (i === current ? current + 1 : i))
      setQuizState('timeout')
      return
    }
    const id = setTimeout(() => setTimeLeft(t => t - 1), 1000)
    return () => clearTimeout(id)
  }, [quizState, timeLeft, active, current])

  useEffect(() => {
    // В окне ученик сам жмёт «Дальше»: автопереход сбивал бы разбор ответа.
    if (dialog || (quizState !== 'answered' && quizState !== 'timeout')) return
    const id = setTimeout(() => {
      if (current + 1 >= TOTAL) {
        setQuizResumeIndex(0)
        setQuizState('done')
      } else {
        setCurrent(c => c + 1)
        setSelectedAnswer(null)
        setTimeLeft(quizTimeLimit)
        setQuizState('active')
      }
    }, RESULT_DELAY)
    return () => clearTimeout(id)
  }, [dialog, quizState, current, setQuizResumeIndex, TOTAL])

  const handleStart = () => {
    setSpoilerRevealed(true)
    if (quizResumeIndex === 0) { setResults(Array(TOTAL).fill(undefined)); setPicks([]) }
    liveTimeRef.current = null
    setLiveIndex(Math.min(Math.max(0, quizResumeIndex), TOTAL - 1))
    setCurrent(Math.min(Math.max(0, quizResumeIndex), TOTAL - 1))
    setSelectedAnswer(null)
    setTimeLeft(quizTimeLimit)
    setQuizState('active')
  }

  const handleStop = useCallback(() => {
    setQuizResumeIndex(dialog ? Math.min(liveIndex, TOTAL - 1) : current)
    setSelectedAnswer(null)
    setSpoilerRevealed(false)
    setQuizState('preview')
  }, [dialog, liveIndex, TOTAL, current, setQuizResumeIndex])

  const handleAnswer = useCallback((answerId: string) => {
    if (quizState !== 'active') return
    setSelectedAnswer(answerId)
    setPicks(p => { const n = [...p]; n[current] = answerId; return n })
    setResults(r => {
      const n = [...r]
      n[current] = question.answers.find(a => a.id === answerId)?.correct ? 'correct' : 'wrong'
      return n
    })
    setLiveIndex(i => (i === current ? current + 1 : i))
    setQuizState('answered')
  }, [quizState, current, question.answers])

  const goToQuestion = useCallback((index: number) => {
    if (index < 0 || index >= TOTAL) return
    setCurrent(index)
    setSelectedAnswer(null)
    setTimeLeft(quizTimeLimit)
    setQuizState('active')
  }, [TOTAL])

  // Окно: отвеченный вопрос открывается только для разбора (ответ не меняется),
  // неотвеченный — только текущий, с тем временем, что на нём оставалось.
  const reviewQuestion = useCallback((index: number) => {
    const result = results[index]
    if (index < 0 || index >= TOTAL || index === current || (index !== liveIndex && !result)) return
    if (quizState === 'active') liveTimeRef.current = timeLeft
    setCurrent(index)
    if (result) {
      setSelectedAnswer(picks[index] ?? null)
      setQuizState(result === 'timeout' ? 'timeout' : 'answered')
    } else {
      setSelectedAnswer(null)
      setTimeLeft(liveTimeRef.current ?? quizTimeLimit)
      liveTimeRef.current = null
      setQuizState('active')
    }
  }, [liveIndex, TOTAL, current, quizState, timeLeft, results, picks])

  const handleNext = useCallback(() => {
    if (quizState !== 'answered' && quizState !== 'timeout') return
    if (current + 1 >= TOTAL) {
      setQuizResumeIndex(0)
      setQuizState('done')
      return
    }
    reviewQuestion(current + 1)
  }, [quizState, current, TOTAL, setQuizResumeIndex, reviewQuestion])

  const handleRestart = () => {
    setResults(Array(TOTAL).fill(undefined))
    setPicks([])
    liveTimeRef.current = null
    setLiveIndex(0)
    setQuizResumeIndex(0)
    setCurrent(0)
    setSelectedAnswer(null)
    setTimeLeft(quizTimeLimit)
    setSpoilerRevealed(false)
    setQuizState('preview')
  }

  const [spoilerRevealed, setSpoilerRevealed] = useState(false)

  const timerPct = (timeLeft / quizTimeLimit) * 100
  const compact = quizState !== 'preview'

  const dotColor = (i: number) => {
    if (i === current && quizState === 'active') return 'var(--color-accent)'
    if (results[i] === 'correct') return '#3FCC8A'
    if (results[i] === 'wrong' || results[i] === 'timeout') return '#F48B91'
    return 'var(--color-border-medium)'
  }

  const authored = quizQuestions.filter(question => question.task && question.widgetKind !== 'qod')
  if (authored.length) return <CanonicalWidgetQuiz questions={authored} dialog={dialog}/>
  if (dialog) return <QuizDialogContent state={quizState} question={question} answers={shuffledAnswers} current={current} questions={quizQuestions} timeLeft={timeLeft} selected={selectedAnswer} results={results} resumeIndex={quizResumeIndex} onStart={handleStart} onStop={handleStop} onAnswer={handleAnswer} onNavigate={reviewQuestion} onNext={handleNext} liveIndex={liveIndex} onRestart={handleRestart}/>

  // Done state — score summary
  if (quizState === 'done') {
    const correct = results.filter(r => r === 'correct').length
    const pct = Math.round((correct / TOTAL) * 100)
    return (
      <div
        className="h-full w-full rounded-[24px] flex flex-col items-center justify-center gap-3"
        style={{ ...cardStyle, padding: '18px 22px', containerType: 'inline-size' }}
      >
        <div
          style={{
            width: 44, height: 44, borderRadius: 14, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: pct >= 60 ? 'var(--color-green-soft)' : 'var(--color-red-soft)',
            color: pct >= 60 ? 'var(--color-green-text)' : 'var(--color-red-text)',
          }}
        >
          <Trophy size={24} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1 }}>
            {correct}/{TOTAL}
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 4 }}>{t('правильных ответов')}</div>
        </div>
        {/* Result dots row */}
        <div className="flex items-center gap-1 flex-wrap justify-center" style={{ maxWidth: 260 }}>
          {results.map((r, i) => (
            <div
              key={i}
              style={{
                width: 8, height: 8, borderRadius: 999,
                background: r === 'correct' ? '#3FCC8A' : r === 'wrong' || r === 'timeout' ? '#F48B91' : 'var(--color-border-medium)',
              }}
            />
          ))}
        </div>
        <motion.button
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          onClick={handleRestart}
          style={{ height: 40,
            padding: '0 16px', borderRadius: 12, border: 'none', cursor: 'pointer',
            background: 'var(--grad-purple)',
            color: '#fff', fontSize: 13, fontWeight: 700, lineHeight: 1,
          }}
        >
          <OpticalText as="iskra-button-label">{t('Начать заново')}</OpticalText>
        </motion.button>
      </div>
    )
  }

  return (
    <div
      className="h-full w-full rounded-[24px] flex flex-col"
      style={{ ...cardStyle, padding: compact ? `${12 * scale}px ${18 * scale}px` : `${padY}px ${padX}px`, overflow: 'hidden', containerType: 'inline-size' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 ww-quiz-heading" style={{ marginBottom: compact ? 8 : 0, flexShrink: 0 }}>
        <div className="flex min-w-0 flex-1 flex-col items-start" style={{ gap: compact ? 6 : 8 }}>
          {!compact && (
            <span style={{ fontSize: 12 * scale, fontWeight: 600, color: 'var(--color-accent)', background: 'var(--color-purple-soft)', padding: '6px 12px', borderRadius: 999, lineHeight: 1, flexShrink: 0 }}>
              {t('Викторина дня')}
            </span>
          )}
          {compact && (
            <h3
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--color-text)',
                lineHeight: 1.2,

                ...textFadeLines(3),
                maxHeight: '3.6em',
                overflow: 'hidden',
                ...balancedWrap,
              }}
            >
              {bindShortWords(question.title)}
            </h3>
          )}
        </div>

        {quizState === 'active' && (
          <div className="flex-shrink-0 flex items-center gap-2">
            <Clock size={16} style={{ color: timerPct < 30 ? 'var(--color-red-text)' : 'var(--color-muted)' }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: timerPct < 30 ? 'var(--color-red-text)' : 'var(--color-muted)', minWidth: 46 }}>
              {timeLeft} {t('сек')}
            </span>
            <motion.button
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleStop}
              style={{ width: 30, height: 30, borderRadius: 999, flexShrink: 0, background: 'var(--color-bg-3)', color: 'var(--color-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              aria-label={t('Остановить')}
            >
              <Pause size={16} fill="currentColor" />
            </motion.button>
          </div>
        )}
      </div>

      {/* Centered spoiler — preview only */}
      {quizState === 'preview' && (
        <div className="ww-quiz-preview" style={{ flex: 1, minHeight: 0 }}>
          <SpoilerText
            fill
            revealed={spoilerRevealed}
            style={{ fontSize: 20 * scale, fontWeight: 700, lineHeight: 1.3, color: 'var(--color-text)', textAlign: 'center', ...balancedWrap }}
          >
            {bindShortWords(question.title)}
          </SpoilerText>
        </div>
      )}

      {/* Preview: start */}
      {quizState === 'preview' && (
        <div className="flex items-center gap-3 flex-wrap ww-quiz-start" style={{ flexShrink: 0 }}>
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleStart}
            style={{
              height: 44 * scale, padding: `0 ${22 * scale}px`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--grad-purple)',
              borderRadius: 16, color: '#fff', fontSize: 14 * scale, fontWeight: 600, lineHeight: 1, cursor: 'pointer',
            }}
          >
            <OpticalText as="iskra-button-label">{quizResumeIndex > 0 ? t('Продолжить') : t('Начать')}</OpticalText>
          </motion.button>
          <span style={{ fontSize: 14, color: 'var(--color-muted)' }}>
            {quizResumeIndex > 0
              ? `${t('Остановлено на вопросе')} ${quizResumeIndex + 1} ${t('из')} ${TOTAL}`
              : `${TOTAL} ${TOTAL === 1 ? t('вопрос') : TOTAL >= 2 && TOTAL <= 4 ? t('вопроса') : t('вопросов')} · ${quizTimeLimit} ${t('сек на каждый')}`}
          </span>
        </div>
      )}

      {/* Active: answers + pagination */}
      {quizState === 'active' && (
        <div className="ww-quiz-active" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="quiz-answers" style={{ flex: 1, minHeight: 0 }}>
            {shuffledAnswers.map(ans => (
              <motion.button
                key={ans.id}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => handleAnswer(ans.id)}
                className="rounded-2xl text-left cursor-pointer"
                style={{
                  padding: '4px 12px', fontSize: 13, fontWeight: 500,
                  background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)',
                  minHeight: 0, lineHeight: 1.2, display: 'flex', alignItems: 'center', overflow: 'hidden',
                }}
              >
                <span style={{   ...textFadeLines(2), maxHeight: '2.4em', overflow: 'hidden', ...balancedWrap }}>
                  {bindShortWords(ans.text)}
                </span>
              </motion.button>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between" style={{ flexShrink: 0 }}>
            <motion.button
              whileHover={{ scale: current === 0 ? 1 : 1.1 }}
              whileTap={{ scale: current === 0 ? 1 : 0.9 }}
              onClick={() => goToQuestion(current - 1)}
              disabled={current === 0}
              style={{ width: 26, height: 26, borderRadius: 999, flexShrink: 0, background: 'var(--color-bg-3)', color: 'var(--color-muted)', cursor: current === 0 ? 'default' : 'pointer', opacity: current === 0 ? 0.4 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label={t('Предыдущий вопрос')}
            >
              <ChevronLeft size={16} />
            </motion.button>

            <div className="flex items-center gap-1.5">
              {quizQuestions.map((q, i) => (
                <button data-hover="layer"
                  key={q.id}
                  onClick={() => goToQuestion(i)}
                  aria-label={`${t('Вопрос')} ${i + 1}`}
                  className="cursor-pointer"
                  style={{ width: i === current ? 18 : 7, height: 7, borderRadius: 999, background: dotColor(i), transition: 'width 0.38s ease, background 0.38s ease' }}
                />
              ))}
            </div>

            <motion.button
              whileHover={{ scale: current === TOTAL - 1 ? 1 : 1.1 }}
              whileTap={{ scale: current === TOTAL - 1 ? 1 : 0.9 }}
              onClick={() => goToQuestion(current + 1)}
              disabled={current === TOTAL - 1}
              style={{ width: 26, height: 26, borderRadius: 999, flexShrink: 0, background: 'var(--color-bg-3)', color: 'var(--color-muted)', cursor: current === TOTAL - 1 ? 'default' : 'pointer', opacity: current === TOTAL - 1 ? 0.4 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label={t('Следующий вопрос')}
            >
              <ChevronRight size={16} />
            </motion.button>
          </div>
        </div>
      )}

      {/* Result flash states */}
      <AnimatePresence mode="wait">
        {(quizState === 'answered' || quizState === 'timeout') && (
          <motion.div
            key={quizState}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-3 rounded-2xl"
            style={{
              padding: '12px 20px',
              marginTop: 'auto', marginBottom: 'auto',
              background: quizState === 'answered'
                ? (results[current] === 'correct' ? 'var(--color-green-soft)' : 'var(--color-red-soft)')
                : 'var(--color-red-soft)',
              borderRadius: 16,
            }}
          >
            <span style={{ fontSize: 18, flexShrink: 0, color: quizState === 'timeout' ? 'var(--color-red-text)' : results[current] === 'correct' ? 'var(--color-green-text)' : 'var(--color-red-text)' }}>
              {quizState === 'timeout' ? <Clock size={18} /> : results[current] === 'correct' ? <Check size={18} /> : <X size={18} />}
            </span>
            <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, color: quizState === 'timeout' ? 'var(--color-red-text)' : results[current] === 'correct' ? 'var(--color-green-text)' : 'var(--color-red-text)' }}>
              {quizState === 'timeout'
                ? t('Время вышло')
                : results[current] === 'correct'
                  ? `${t('Верно')}: ${shuffledAnswers.find(a => a.id === selectedAnswer)?.text ?? ''}`
                  : `${t('Неверно')}: ${shuffledAnswers.find(a => a.id === selectedAnswer)?.text ?? ''}`}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
