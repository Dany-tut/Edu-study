import TaskAnswerControl from './TaskAnswerControl'
import OpticalText from './OpticalText'
import HomeworkAttemptPanel from './HomeworkAttemptPanel'
import HomeworkAttemptHistorySection from './HomeworkAttemptHistorySection'
import { isHomeworkSubmissionStatus, type HomeworkResult } from '../lib/homeworkResult'
import { Suspense, lazy, useRef, useState } from 'react'
import { CheckboxMark } from './Checkbox'
import BackCircle from './BackCircle'
import { usePersistentState, clearDraft } from '../lib/useDraft'
import { motion } from 'framer-motion'
import { ClipboardCheck, CheckCircle2, ArrowUp, ArrowDown } from './icons/appIcons'
import { type Lesson, type TestTask } from '../data/mockData'
import { normalizeTaskType } from '../data/taskTypeVisuals'
import {
  charUnits, crosswordClues, gapChoiceRows, sentenceTokens, sortRows,
  tfRows, type TaskAnswer,
} from '../data/taskTypes'
import WordBankSolver from './WordBankSolver'
import CharTilesSolver from './CharTilesSolver'
import BlockOrderSolver from './BlockOrderSolver'
import JamoTypeSolver from './JamoTypeSolver'
import WordDropSolver from './WordDropSolver'
import TrueFalseSolver from './TrueFalseSolver'
import ScreenHotspotSolver from './ScreenHotspotSolver'
import { hotspotGradable } from '../lib/screenHotspot'
import { trainerGradable } from '../lib/excelLab/spec'
const ExcelTrainer = lazy(() => import('./excelLab/ExcelTrainer'))
import DropdownGapSolver from './DropdownGapSolver'
import ColumnSortSolver from './ColumnSortSolver'
import EmbedTask from './EmbedTask'
import CrosswordSolver from './CrosswordSolver'
import DialogGapSolver from './DialogGapSolver'
import { keysOf } from '../data/hangul'
import ChamoTrace from './ChamoTrace'
import SyllableBuilder from './SyllableBuilder'
import MatchingSolver, { matchingFromMap, matchingToMap } from './MatchingSolver'
import AudioPlayer from './AudioPlayer'
import TaskVideo from './TaskVideo'
import { saveFinalTestSubmission } from '../lib/finalTestSubmission'
import { Alert } from './Alert'
import { ownerStudentIdFor } from '../store/studentDataStore'
import { getStudentSession } from '../lib/studentSession'
import { useStudentData } from '../store/studentDataStore'
import { useIsDesktop } from '../lib/useIsDesktop'
import { useSwipeBack } from '../lib/useSwipeBack'
import QuestionTable from './QuestionTable'
import GrowTextarea, { growMinHeight } from './GrowTextarea'
import CellsInput from './CellsInput'
import ScriptKeyboard, { needsScriptKeyboard, scriptKeyboardCovers } from './ScriptKeyboard'
import { useT } from '../lib/i18n'
import { bindShortWords, proseWrap } from '../lib/typography'
import { DEFAULT_IMAGE_SIZE } from '../data/taskTypes'
import { PAGE_WIDTH } from '../lib/pageWidth'

/**
 * Поля ответа в тесте живут по тем же правилам, что и в домашке: обнимают
 * текст (внутреннего скролла нет), дно — четыре строки, уголка ручного
 * ресайза нет. Разные высоты у одинаковых по смыслу полей в двух режимах
 * сбивали с толку — тест и домашка для ученика одно и то же поле ответа.
 */
const TEST_ANSWER_MIN_H = growMinHeight(4, 14, 11, 1.5)

function taskType(t: TestTask) { return normalizeTaskType(t.type) }

export default function TestFlow({ lesson, onBack }: { lesson: Lesson; onBack: () => void }) {
  const t = useT()
  const tasks = lesson.testTasks ?? []
  const isDesktop = useIsDesktop()
  // Свайп от левого края = кнопка «Назад» в шапке теста.
  useSwipeBack(onBack, !isDesktop)
  const reload = useStudentData(s => s.load)
  const progress = useStudentData(s => s.progress[lesson.id])
  // Ответы переживают перезагрузку: тест из пятнадцати заданий заполняют не в
  // один присест, и F5 (или автоперезагрузка после деплоя) не должен стирать
  // работу. Черновик привязан к уроку и снимается только после отправки.
  const ANSWERS_KEY = `test.${lesson.id}.answers`
  const [answers, setAnswers] = usePersistentState<Record<string, TaskAnswer>>(ANSWERS_KEY, {})
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const [submitError, setSubmitError] = useState(false)
  const [result, setResult] = useState<{ score: number; correct: number; gradable: number; homework: HomeworkResult } | null>(null)

  function setAnswer(id: string, value: TaskAnswer) {
    setAnswers(a => ({ ...a, [id]: value }))
  }

  /** Табличный ответ — вложенный объект «ключ ячейки → значение» под id задания.
   *  Раньше ячейки лежали плоско под `${id}_${key}`, из-за чего проверить таблицу
   *  целиком было нечем и она не оценивалась вовсе. */
  function setCell(id: string, key: string, value: string) {
    setAnswers(a => ({ ...a, [id]: { ...(a[id] as Record<string, string> | undefined), [key]: value } }))
  }

  function toggleMulti(id: string, idx: number) {
    const prev = (answers[id] as number[] | undefined) ?? []
    const next = prev.includes(idx) ? prev.filter(x => x !== idx) : [...prev, idx]
    setAnswer(id, next)
  }

  function moveSeq(id: string, items: string[], pos: number, dir: -1 | 1) {
    const order = (answers[id] as number[] | undefined) ?? items.map((_, i) => i)
    const to = pos + dir
    if (to < 0 || to >= order.length) return
    const next = [...order];[next[pos], next[to]] = [next[to], next[pos]]
    setAnswer(id, next)
  }

  async function submit() {
    const session = getStudentSession()
    if (submittingRef.current) return
    if (!session) { setSubmitError(true); return }
    submittingRef.current = true
    setSubmitting(true)
    setSubmitError(false)
    try {
      const saved = await saveFinalTestSubmission(ownerStudentIdFor(lesson.subject), lesson, answers, progress?.result?.attemptId)
      clearDraft(ANSWERS_KEY)
      setResult(saved)
      // The write succeeded. A failed dashboard refresh must not invite a duplicate submission.
      void reload().catch(error => console.error('[test refresh]', error))
    } catch (error) {
      console.error('[test submit]', error)
      setSubmitError(true)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  // ── Result screen ──
  if (result || (progress?.result?.attemptId && !progress.result.draft)) {
    const useSavedSubmission = !!result && (!progress?.result || progress.result.draft || !isHomeworkSubmissionStatus(progress.status))
    return (
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '40px 20px', textAlign: 'center' }}>
        <HomeworkAttemptPanel kind="test" result={useSavedSubmission ? result.homework : progress?.result}
          status={useSavedSubmission ? 'submitted' : progress?.status} studentId={ownerStudentIdFor(lesson.subject)} lessonRef={lesson.id}
          onRetake={async () => { setAnswers({}); setResult(null); await reload() }} />
        <HomeworkAttemptHistorySection result={useSavedSubmission ? result.homework : progress?.result}
          studentId={ownerStudentIdFor(lesson.subject)} lessonRef={lesson.id} />
        <button data-hover="layer" onClick={onBack} style={{ height: 40, padding: '0 16px', borderRadius: 12, border: 'none', background: 'var(--grad-purple)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
          <OpticalText as="iskra-button-label">{t('К курсу')}</OpticalText>
        </button>
      </div>
    )
  }

  const answeredCount = tasks.filter(t => {
    const a = answers[t.id]
    if (Array.isArray(a)) return a.length > 0
    return a !== undefined && a !== ''
  }).length

  return (
    <div style={{ maxWidth: PAGE_WIDTH.reading, margin: '0 auto', padding: '12px 20px 80px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
        <BackCircle onClick={onBack} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 999, background: 'var(--color-green-soft)', color: 'var(--color-green-text)', fontSize: 12, fontWeight: 700 }}>
          <ClipboardCheck size={14} /> {t('Финальный тест')}
        </div>
      </div>

      <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--color-text)', marginBottom: 4 }}>{lesson.title || t('Тест')}</h1>
      <p style={{ fontSize: 13, color: 'var(--color-muted)', marginBottom: 24 }}>{tasks.length} {t(tasks.length === 1 ? 'вопрос' : 'вопросов')}</p>

      {tasks.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--color-muted)' }}>{t('В тесте пока нет вопросов')}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {tasks.map((task, i) => {
            const tp = taskType(task)
            const seqItems = task.sequenceItems ?? []
            const seqOrder = (answers[task.id] as number[] | undefined) ?? seqItems.map((_, idx) => idx)

            return (
              <div key={task.id} style={{ background: 'rgba(var(--glass-rgb), 0.7)', border: '1px solid var(--color-border-glass)', borderRadius: 16, padding: '18px 20px' }}>
                <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                  <div style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--color-purple-soft)', color: 'var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{i + 1}</div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text)', paddingTop: 4, ...proseWrap }}>{bindShortWords(task.question || task.label)}</div>
                </div>

                <TaskAnswerControl task={task} value={answers[task.id]} onChange={value => setAnswer(task.id, value)} />
              </div>
            )
          })}
        </div>
      )}

      {tasks.length > 0 && (
        <>
        {submitError && <Alert tone="danger" text={t('Ответы не отправлены — проверьте связь и повторите.')} />}
        <div style={{ position: 'sticky', bottom: 16, marginTop: 24, display: 'flex', justifyContent: 'center' }}>
          <motion.button
            whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
            onClick={submit}
            disabled={submitting}
            style={{ height: 40,
              padding: '0 16px', borderRadius: 12, border: 'none',
              background: 'var(--grad-purple)', color: '#fff', fontSize: 13, fontWeight: 700,
              cursor: submitting ? 'wait' : 'pointer', fontFamily: 'inherit',
              boxShadow: '0 8px 24px rgba(var(--accent-rgb), 0.35)', opacity: submitting ? 0.7 : 1,
            }}>
            <OpticalText as="iskra-button-label">{submitting ? t('Отправляем…') : `${t('Отправить тест')} (${answeredCount}/${tasks.length})`}</OpticalText>
          </motion.button>
        </div>
        </>
      )}
    </div>
  )
}
