import { courseEditorDraftNamespace, courseEditorOwner, writeCourseEditorSession } from '../../lib/courseEditorStorage'
import { courseScheduleDate } from '../../lib/courseScheduleDate'
import CourseTaskSources from '../../components/teacher/CourseTaskSources'
import { useIsDesktop } from '../../lib/useIsDesktop'
import '../../components/taskControls.css'
import CodeHomeworkPreview from '../../components/teacher/CodeHomeworkPreview'
import OpticalText from '../../components/OpticalText'
import '../../components/teacher/courseTitleOptical.css'
import '../../components/teacher/choiceOptionLetter.css'
import MediaCaptionInput from '../../components/teacher/MediaCaptionInput'
import { SubjectMark } from '../../components/icons/SubjectMark'
import { LessonRecordingPreview } from '../../components/LessonRecordingView'
import { enqueueChapterSave } from '../../lib/chapterSaveQueue'
import { createLatestSave } from '../../lib/latestSaveQueue'
import Segmented from '../../components/Segmented'
import { rebaseChapterLessons, sentenceTitle, type ChapterControls, type ChapterVariants } from '../../lib/chapterVariants'
import { buildWholeWitnessChapterArgs } from '../../lib/courseChapterWriteArgs'
import { prepareConfirmedChapterDispatch, advanceConfirmedChapter } from '../../lib/courseChapterConfirmed'
import { buildWholeWitnessPublicationArgs, prepareConfirmedPublicationDispatch, advanceConfirmedPublication } from '../../lib/coursePublicationConfirmed'
import { saveLessonChapters } from '../../lib/saveLessonChapters'
import { makeExamTaskDraft, needsExamCondition } from '../../lib/examTaskDraft'
import { importBankTask } from '../../lib/bankTaskImport'
import './lessonRow.css'
import './teacherCourseEditorLayout.css'
import { writingFocusLayout } from '../../components/teacher/konspektRich/writingFocusLayout'
import { LessonRecordingCloud, ModuleRecordingsButton } from '../../components/teacher/ModuleRecordings'
import { copiedSource, followCourseCopy, rebindDraftRecordings, recordingCopy, singleCopyCandidate, type RecordingCopy } from '../../lib/recordingCopy'
import { useCourseRecordings, useLessonDriveCopy, useLessonRemuxCopy, verifyRecordingCopy, type RecordingItem } from '../../lib/recordingImports'
import { isModelRef, modelRefLabel } from '../../lib/models3d/registry'
import Model3DThumb from '../../components/Model3DThumb'
import Model3DPicker from '../../components/teacher/Model3DPicker'
import { joinBlocks, splitBlocks } from '../../lib/konspektBlocks'
import { lessonShortIdMap, newEditorLessonId } from '../../lib/lessonReferences'
import { textFadeLines, textFadeStyle } from '../../lib/textFades'
import { Table as LoopUiTable } from '../../components/icons/appIcons'
import { recordCourseAccessEdit, accessChangesForSave, acknowledgeCourseAccess, type CourseAccessChanges } from '../../lib/courseAccessChanges'
import { planCourseSchedule, readGroupScheduleConflict, type CourseSlot } from '../../lib/courseScheduleSync'
import { trackEvent, trackNow } from '../../lib/analytics'
import { conflictSummary, conflictDiscardedAgo, markConflictDiscarded, clearConflictDiscarded, type ConflictTabSource } from '../../lib/courseConflictTelemetry'
import { courseSaveProbeMetrics } from '../../lib/courseSaveProbeMetrics'
import { courseAtomicModules, courseAtomicRows, eligibleCourseAtomicModules } from '../../lib/courseAtomicRows'
import { omittedLegacyLessonRefs, planLegacyLessonWrites, type StoredLessonMetadata } from '../../lib/courseLegacyLessonPreservation'
import { prepareFullDispatch as prepareFullContentDispatch, advanceConfirmedFull as advanceFullContentDispatch } from '../../lib/courseFullAcknowledgement'
import { compactFullLessons } from '../../lib/courseFullCompact'
import { prepareFullPreservedSnapshot } from '../../lib/courseFullPreservation'
import { ordinaryContentPlan, noCourseAccessIntents, type OrdinaryContentPlan } from '../../lib/courseOrdinaryDelta'
import { EXPLICIT_CLEAR_HEADER, explicitClearHeader, lessonExplicitClears } from '../../lib/lessonExplicitClears'
import { approvedFileClears, approvedPartClears, confirmedLessonFiles, filesClearPair, heldLessonFiles, heldPartsByLesson, partClearPair, pruneApprovedFileClears, pruneApprovedPartClears, restoreLessonPart, transcriptMatchesVideo, withHeldLessonFiles, withHeldLessonParts, type HeldPart } from '../../lib/lessonHeldFiles'
import { courseSaveProvenance, courseSnapshotStamp } from '../../lib/courseSaveProvenance'
import { createCourseSaveReport, type ReportContext } from '../../lib/courseSaveReport'
import { submitCourseSaveReport } from '../../lib/submitCourseSaveReport'
import { classifyCourseSaveFailure, courseSaveCause, courseSaveReason as describeCourseSaveFailure, courseSaveStageText, type CourseSaveError, type CourseSaveStage } from '../../lib/courseSaveReason'
import { LoopTextIcon } from '../../components/icons/LoopIcon'
import { X as LoopMarkX } from '../../components/icons/appIcons'
import { Eye, MoreHorizontal } from '../../components/icons/appIcons'
import { loadCourseEditorMetadata } from '../../lib/courseEditorLoad'
import { createAuthDataChangeGuard } from '../../lib/authDataChange'
import { captureConfirmedBaseline, baselineCanDriveDelta, stampKey, type ConfirmedBaseline, type MetadataRead, type ReadToken, type Scope, type Witness } from '../../lib/courseConfirmedBaseline'
import { prepareConfirmedSnapshot, advanceConfirmedContent } from '../../lib/courseContentAcknowledgement'
import { createWideContentDelta, prepareWideConfirmedSnapshot, createWideContentAcknowledgement, WideContentPreservationError, type WideContentDelta } from '../../lib/courseWideDelta'
import { courseRosterChange, courseRosterTabId } from '../../lib/courseRosterDiagnostics'
import { isScheduledDeletionBlocked, keepOmittedCourseLessons } from '../../lib/courseScheduledSaveRecovery'
import { applyCourseDraftIntent, courseDraftIntent, isAmbiguousLegacyRecovery, normalizeLegacyDraftFiles, openCourseRecovery, rebaseCourseAfterVideoUpdate, type CourseDraft } from '../../lib/courseDraftRecovery'
import { courseContentSnapshot, courseContentDelta, courseDeltaProbeEnabled, type CourseContentSnapshot } from '../../lib/courseContentDelta'
import CourseVisibilityButton from '../../components/teacher/CourseVisibilityButton'
import { isUuid } from '../../lib/db'
import { handoutAttempt } from '../../lib/courseGroupHandout'
import { archiveCourseLessons, archivedCourseLessonRefs, useCourseVisibility, courseVisibilityReadyForCopy, flushCourseVisibility, loadCourseVisibility } from '../../lib/courseVisibility'
import { courseModuleIdentitiesFor } from '../../lib/courseModuleIdentity'
import { courseModuleWrites } from '../../lib/courseModuleWrites'
import { useState, useEffect, useRef, useMemo, useLayoutEffect, useCallback, useSyncExternalStore, lazy, Suspense } from 'react'
import { scrollFadeMask } from '../../lib/useScrollFades'
import SaveStatusLine from '../../components/SaveStatusLine'
import { getWriteActivity, subscribeWriteActivity } from '../../lib/sync/writeActivity'
import { SAVE_RETRY_MS, shouldAutoRetry } from '../../lib/sync/saveStatus'
import { FIELD } from '../../lib/fieldStyle'
import { ModalClose } from '../../components/Modal'
import { Alert, AlertStack } from '../../components/Alert'
import CourseEditorAlerts from '../../components/teacher/CourseEditorAlerts'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Video, Link2, Upload,
  BookOpen, AlignLeft, CheckSquare, Type, Shuffle,
  PenLine, Star, ChevronRight, ChevronDown, Users,
  X, FileText, NotebookPen, FolderOpen, Layers,
  GripVertical, ChevronLeft, ChevronUp, Unlock, Check, Calendar,
  TimedTest, Clock, Trash2, FolderInput, Table as TableIcon, Search, ArrowUpDown, ArrowUp, ArrowDown, Camera, Atom, Copy, RefreshCw,
  ListVideo, Play, ListPlus, RotateCcw, Loader2, ExternalLink, Info, Sparkles, Cloud,
} from '../../components/icons/appIcons'
import { optimizePhoto, ImageTooLargeError } from '../../lib/imageOptim'
import FadeText from '../../components/FadeText'
import DraftPublishToggle from '../../components/teacher/DraftPublishToggle'
import Switch from '../../components/Switch'
import { LessonLinkPanel } from '../../components/teacher/LessonLinkAttach'
import { detectDisk, DiskLogo } from '../../components/teacher/DiskLink'
import { useTeacher } from '../../store/teacherStore'
import { useT, t, tc, tn } from '../../lib/i18n'
import type { Task as BankTask } from '../../data/taskBankData'
import { courseSubjectOptionsFor, getSubject, isLanguageSubject, ICON_GAP } from '../../lib/subjects'
import { useTeacherTz, isMsk, tzOffsetMs } from '../../lib/teacherTz'
import { useTeacherAccess } from '../../lib/teacherAccess'
import CourseLevelPicker from '../../components/teacher/CourseLevelPicker'
import AudioStimulusEditor from '../../components/teacher/AudioStimulusEditor'
import { useGroups, useAllStudents, groupStudentsByPerson, type PersonRow } from '../../lib/useGroups'
import { ensureCardFillTask } from '../../lib/cardFillTask'
import type { Group, Student } from '../../data/teacherMockData'
import TeacherSaveButton, { teacherSaveStyle, SAVE_ACCENTS } from '../../components/teacher/TeacherSaveButton'
import RecordingLinkForm, { RecordingInlineEdit } from '../../components/teacher/RecordingLinkForm'
import TeacherSelect from '../../components/teacher/TeacherSelect'
import { CourseLinkTab, courseLinkCount, useCourseLink } from '../../components/teacher/CourseLinkPanel'
import { TaskTypeRow } from '../../components/teacher/TaskTypeRow'
import { testlyRef } from '../../components/teacher/TestlyPicker'
import ScrollFade from '../../components/ScrollFade'
import Checkbox from '../../components/Checkbox'
import { useOverlayScroll, ScrollOverlays, OverlayScrollArea, fadeMask } from '../../components/teacher/OverlayScroll'
import { getOwnerId, getSessionUser } from '../../lib/owner'
import { useFeature } from '../../lib/teacherFeatures'
import TableEditor from '../../components/teacher/TableEditor'
import GrowTextarea, { growMinHeight, TASK_TEXT_LH } from '../../components/GrowTextarea'
import { typeVisual } from '../../data/taskTypeVisuals'
import {
  taskTypesFor, makeTask, charUnits, scrambleUnits, TASK_TYPES as TASK_TYPES_BY_ID,
  type TaskTypeId, type TaskPayload, type PatternItem,
} from '../../data/taskTypes'
import ExtraTaskEditors from '../../components/teacher/ExtraTaskEditors'
import { supabase } from '../../lib/supabase'
import { courseResetRef, isCourseResetRef } from '../../lib/homeworkReset'
import { readDraft, writeDraft, clearDrafts } from '../../lib/useDraft'
import { readDurableCourseDraft, writeDurableCourseDraft, clearDurableCourseDraft, discardDurableCourseDraft } from '../../lib/courseDurableDraft'
import { restoreSeedTheory } from '../../data/seedTheory'
import { diffAgainstSeed, applySeedChanges, type SeedDiff } from '../../lib/seedSync'
import SeedSyncDialog from '../../components/teacher/SeedSyncDialog'
import ConflictDialog from '../../components/teacher/ConflictDialog'
// Окно «Новый ученик» — то же, что в «Группах»: ученик создаётся одним путём
// и сразу виден везде. Грузится по требованию вместе с чанком страницы групп.
// Lazy declarations follow the React import (also in the development module graph).
const KonspektRichEditor = lazy(() => import('../../components/teacher/konspektRich/KonspektRichEditor'))
const AddIndividualStudentModal = lazy(() => import('./TeacherGroupsPage').then(m => ({ default: m.AddIndividualStudentModal })))
import { compareCourseVersions, isQuietConflict, type CourseConflict } from '../../lib/courseConflictComparison'
import {
  paragraphsToTheory, appendTheoryImage, removeTheoryImage, orderedTheoryImages,
  cutTheoryAtFigures, joinTheoryAtFigures, setFigureCaption, moveTheoryFigure,
  type TheoryImage,
} from '../../lib/theoryImages'
import { authoredLesson } from '../../data/authoredLessons'
import { DEFAULT_IMAGE_SIZE } from '../../data/taskTypes'
import LessonVideoPlayer, { PLAYER_MAX_H, PLAYER_MAX_W, type LessonVideoHandle } from '../../components/LessonVideoPlayer'
import { isDriveFileLink, isDriveLink, parseVideoSource } from '../../lib/videoSource'
import {
  uploadLessonFile, uploadLessonFileToR2, deleteLessonFile, parseLessonFiles, formatFileSize, isLinkFile,
  LessonFileTooLargeError, type LessonFile, type LessonFiles,
} from '../../lib/lessonFiles'
import { emptyWatch } from '../../lib/videoProgress'
import { activeTimecodeIndex, type LessonParagraph, type LessonTimecode, type SelfCheckQuestion } from '../../data/lessonContent'
import { ALL_CHAMO, CHAMO, chamoOf, isSyllable, keysOf, type ChamoKind } from '../../data/hangul'
import { buildCrossword } from '../../lib/crossword'
import { confirmDialog, alertDialog } from '../../components/ConfirmHost'
import { extraHwLabel, newExtraHwId } from '../../lib/extraHomework'
import { alertMissingAnswers, isMissingAnswer } from '../../lib/answerCheck'
import { SEED_CARDS } from '../../data/courseSeedCards'
import BackCircle from '../../components/BackCircle'
import { PAGE_WIDTH } from '../../lib/pageWidth'
import { btn } from '../../lib/pillStyles'

// ─── Types ────────────────────────────────────────────────────────────────────

type LessonMode = 'recording' | 'lesson' | 'homework' | 'students'

type HWTaskType = TaskTypeId

/**
 * Задание в редакторе курса. Поля берутся из TaskPayload (src/data/taskTypes.ts)
 * — единый источник правды. Это был пятый по счёту рукописный дубликат той же
 * структуры, и он успел отстать: в нём не было ни front/back у словарной
 * карточки, ни passage у заданий на чтение, поэтому эти типы приезжали в
 * редактор пустыми. Отличие от TaskPayload одно: тип здесь только канонический,
 * легаси-написания в редактор не попадают.
 */
type HWTask = Omit<TaskPayload, 'type'> & { type: HWTaskType }


import { RecordingLines, TranscriptionAction, useTranscriptionOwner, type TranscriptRail, type TranscriptionStatus } from '../../components/teacher/LocalTranscription'
import { useLessonRecap, useRecapAvailable } from '../../components/teacher/useLessonRecap'
import { RecapAppliedToast, RecapEntryCard, applyRecap, undoRecapPart, type RecapCourseCtx } from '../../components/teacher/LessonRecapEntry'
import type { RecapControl } from '../../components/teacher/LessonRecapPanel'
import type { RecapPublished } from '../../lib/lessonRecap'
import '../../components/teacher/lessonRecapPanel.css'
import { termsSubject } from '../../lib/transcriptTerms'
import { readTranscript, transcriptTime, type LessonTranscript } from '../../lib/localTranscription'
import { readEdit, editFor, mergePlan, playerClips, clipOffsets, initialEdit, appendClipToCurrentRecording, addCut, moveClip, removeClip, editTotal, keptDuration, type LessonEdit } from '../../lib/lessonEdit'
import { MontageCard, MontageStrip, RecordingClipsCard, ReviewCard, clipsKey, fmtTime, probeDuration, type ReviewStats } from '../../components/teacher/RecordingMontage'
import Modal from '../../components/Modal'
import { useIpadScreenActions } from '../../store/ipadRailActionsStore'
import { PLATFORM } from '../../lib/platform'
import { Clapperboard, Plus as PlusIcon, Scissors } from '../../components/icons/appIcons'
import { List as ListIcon, SlidersHorizontal, ChevronRight as NextIcon } from '../../components/icons/appIcons'
import { IS_PC, usePcNarrow, useWidthTier } from '../../lib/pcNarrow'
import { playbackPlan, type LessonStatsSummary } from '../../lib/lessonMontage'
import { lessonNumberShift } from '../../lib/lessonNumber'

export interface CELesson {
  transcript?: LessonTranscript
  /** Только в копии для записи: держать прежнюю расшифровку, даже если видео сменилось (lib/lessonHeldFiles). */
  keepTranscript?: boolean
  /** Монтаж записи до разбора: файлы подряд, подрезка, вырезки (lessons.content.edit). */
  edit?: LessonEdit
  id: string
  /** Authoritative lesson reference; copied courses may use a random short_id. */
  persistedShortId?: string
  title: string
  number: number
  /** Node kind: a normal lesson, or a final test that opens a quiz. */
  kind?: 'lesson' | 'test'
  /** Quiz tasks when kind === 'test'. */
  testTasks?: HWTask[]
  videoUrl?: string
  /**
   * Главы записи — то, по чему ученик прыгает внутри ролика. Ложатся в
   * lessons.timecodes, откуда их читает плеер урока (см. lib/db.ts). Секунды
   * держим рядом со строкой времени: по ним и сортировка, и подсветка главы.
   */
  timecodes?: LessonTimecode[]
  chapterVariants?: ChapterVariants
  description?: string
  /**
   * Конспект урока — то, что ученик читает на вкладке «Конспект».
   * Хранится в lessons.content как массив абзацев; здесь держим одной строкой,
   * абзацы разделяются пустой строкой. Раньше поля не было вовсе: объяснить
   * грамматику внутри курса было негде, и языковые уроки состояли из одной
   * строки описания и домашки.
   */
  theory?: string
  /**
   * Иллюстрации конспекта. В тексте конспекта на них ссылается строка-маркер
   * `![подпись](img:1)` — она задаёт место картинки между абзацами, а сам
   * data-URI держится здесь, иначе поле «Конспект» превращается в простыню
   * base64. Разбор и сборка — в lib/theoryImages.ts.
   */
  theoryImages?: TheoryImage[]
  /**
   * «Итоги занятия» из записи урока (lib/lessonRecap): абзацы с таймкодами,
   * origin: 'recap'. Живут отдельно от поля «Конспект», потому что текстовое
   * поле не хранит ни таймкодов, ни пометки происхождения; при сохранении
   * встают в lessons.content.paragraphs после конспекта.
   */
  recapParagraphs?: LessonParagraph[]
  /** «Проверь себя» из итогов урока → lessons.content.selfCheck. */
  selfCheck?: SelfCheckQuestion[]
  /** Набор карточек урока из итогов и его группа-обёртка. */
  recapCardSetId?: string
  recapCardGroupId?: string
  /**
   * Прикреплённые файлы урока: рабочая тетрадь, конспект-PDF, материалы.
   * Едут в lessons.materials, сами файлы — в бакете lesson-materials
   * (см. lib/lessonFiles). Раньше здесь лежали три строки с ИМЕНАМИ выбранных
   * файлов: они не уходили ни в Storage, ни в базу, и ученик их не видел.
   */
  files?: LessonFiles
  // lesson-level audience (extra students beyond course audience)
  extraStudentIds?: string[]
  extraGroupIds?: string[]
  // homework for the LESSON (Урок) node
  hwTitle?: string
  hwTarget?: string
  hwDate?: string
  hwTime?: string   // HH:MM — auto-filled as lesson start + 1.5h
  /** true once the teacher edits the homework due date by hand — stops it mirroring the lesson date. */
  hwDateManual?: boolean
  hwTasks?: HWTask[]
  // homework for the RECORDING (Запись) node
  recHwTitle?: string
  recHwTarget?: string
  recHwDate?: string
  recHwTime?: string
  recHwDateManual?: boolean
  recHwTasks?: HWTask[]
  /** Доп. домашки урока («Доп», «Доп 1», «Доп 2»…) — см. lib/extraHomework. */
  extraHw?: CEExtraHw[]
  // calendar scheduling — LESSON (Урок) event
  scheduledDate?: string   // DD.MM.YYYY
  scheduledTime?: string   // HH:MM
  scheduledDuration?: number // minutes (default 90)
  // calendar scheduling — RECORDING (Запись / live session) event
  recDate?: string   // DD.MM.YYYY
  recTime?: string   // HH:MM
  recDuration?: number // minutes (default 90)
  /**
   * true once the teacher sets the lesson (Урок) date by hand — detaches it from
   * the recording date so the two become separate track nodes. While false, the
   * lesson schedule mirrors the recording schedule (one node).
   */
  lessonSchedManual?: boolean
  deliveryMode?: 'live' | 'recording'
}

export interface CEModule {
  id: string
  label: string
  expanded: boolean
  lessonIds: string[]
}

export interface CourseEdData {
  id: string
  title: string
  subject: string
  level: string
  status: 'draft' | 'published'
  color: string
  bg: string
  groupIds: string[]
  studentIds: string[]
  /** Explicit access actions survive draft recovery; content snapshots never revoke access. */
  accessChanges?: CourseAccessChanges
  modules: CEModule[]
  lessons: CELesson[]
  description?: string
  dbCourseId?: string
  lastEdited?: string
  /** Server version that produced this snapshot; retained with recovered drafts. */
  serverStamp?: string
  /**
   * Отпечаток сида на момент последней синхронизации — см. Course.seedStamp
   * в TeacherConstructorPage. Ставится при сборке курса из сида и при
   * применении «Из сида»; собственные правки учителя его не меняют.
   */
  seedStamp?: string
  /**
   * С какого номера курс нумерует уроки на экране (courses.number_start).
   * Курс с середины года: 63 → первый урок «#63». Только показ — см. lessonNumber.ts.
   */
  numberStart?: number
  /**
   * Курс открыт «лёгким»: уроки приехали без конспектов, домашек и файлов —
   * это мегабайты, из-за которых открытие ждало по 2–6 секунд. Пока флаг
   * стоит, тяжёлую половину догружает useHeavyLessons, а сохранение (и ручное,
   * и автоматическое) заблокировано: запись идёт курсом целиком и затёрла бы
   * недоехавшее пустотой.
   */
  heavyPending?: boolean
  /** Shelf snapshot: load authoritative modules, lessons and audience before editing. */
  metadataPending?: boolean
}

function uid() { return Math.random().toString(36).slice(2, 8) }

function addMinutes(date: string, time: string, mins: number): { date: string; time: string } {
  const [d, mo, y] = date.split('.').map(Number)
  const [h, m] = time.split(':').map(Number)
  const dt = new Date(y, mo - 1, d, h, m + mins)
  return {
    date: `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`,
    time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
  }
}
// Модули необязательны. Уроки «без модуля» живут в модуле с пустым названием:
// в базе урок обязан висеть на модуле (ученик читает уроки через course_modules),
// а в редакторе и у ученика у такого модуля нет заголовка.
function isLooseModule(m: { label: string }) { return !m.label.trim() }

/** Поле с сохранённым названием/описанием: без фокуса в английском режиме
 *  показывает перевод (tc), в фокусе — исходник, так что правится оригинал.
 *  Перевод никогда не пишется в состояние. */
function useContentField(raw: string) {
  const [focused, setFocused] = useState(false)
  useT()
  return { value: focused ? raw : tc(raw), onFocus: () => setFocused(true), onBlur: () => setFocused(false) }
}
function ContentInput({ value, onFocus, onBlur, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  const f = useContentField(value)
  return <input {...rest} value={f.value} onFocus={e => { f.onFocus(); onFocus?.(e) }} onBlur={e => { f.onBlur(); onBlur?.(e) }} />
}

/** Функцией, а не константой: t() на уровне модуля замерзает на языке загрузки. */
const HEAVY_WAIT_MSG = () => t('Уроки ещё догружаются — секунду, и можно сохранять.')

export { lessonShortIdMap } from '../../lib/lessonReferences'

// ─── Style constants ──────────────────────────────────────────────────────────

const inputSt: React.CSSProperties = { ...FIELD }
/** Низ списка уроков в одном формате с рядом «Таймкод»/«Добавлено» панели
 *  глав: высота 40, скругление 12, текст 13. */
const RAIL_CONTROL_H = 40
/** Шаг между рядами низа рейки — как у рядов панели глав (gap:5px у
 *  .timecode-editor в localTranscription.css): ряды обеих колонок на одной линии. */
const RAIL_ROW_GAP = 5
/** Поле от края карточки до содержимого во всех боковых колонках
 *  конструктора: мета курса, расписание, ДЗ, тест, ученики, список уроков,
 *  реплики и главы записи (у последних — в localTranscription.css). */
const RAIL_PAD = 12
const railFieldSt: React.CSSProperties = { ...inputSt, height: RAIL_CONTROL_H, padding: '0 12px' }

/** Три строки под смысловые поля задания — правило описано в GrowTextarea. */
const TASK_TEXT_MIN_H = growMinHeight(3, 13, 9)
const taskTextSt: React.CSSProperties = { ...inputSt, lineHeight: TASK_TEXT_LH }

/**
 * Общее авто-растущее поле под старым именем — вызовов много. Обёртка нужна
 * ради базового inputSt: без него поля урока потеряли бы рамку и фон.
 */
function AutoTextarea({ style, ...rest }: React.ComponentProps<typeof GrowTextarea>) {
  return <GrowTextarea {...rest} style={{ ...inputSt, ...style }} />
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    // Отступ = начало текста в поле под подписью (поле: 12 + рамка 1.5), а не край рамки.
    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: 0.4, marginBottom: 6, paddingLeft: 13 }}>
      {children}
    </div>
  )
}

/**
 * «Нумерация с N» — курс, начатый с середины года, показывает уроки как #63,
 * #64… Подпись внутри поля (правило платформы), число справа. Пока пишут —
 * держим строку; в курс уходит только целое 1…NUMBER_START_MAX, пустое → 1.
 */
function NumberStartField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useT()
  const [draft, setDraft] = useState(String(value))
  useEffect(() => { setDraft(String(value)) }, [value])
  const commit = (raw: string) => {
    const n = lessonNumberShift(raw) + 1
    setDraft(String(n))
    if (n !== value) onChange(n)
  }
  return (
    <label style={{ ...inputSt, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', height: 44, flexShrink: 0, cursor: 'text' }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--color-text-3)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{t('Нумерация уроков с')}</span>
      <input
        aria-label={t('Нумерация уроков с')}
        value={draft}
        inputMode="numeric"
        onChange={e => setDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        // Ширина — по числу, а не 56 px: пустая часть поля съедала место
        // подписи, и «Нумерация уроков с» уходила под фейд при свободной строке.
        // Фейд подписи — измеряемый (textFades): только при реальном упоре.
        style={{ width: `${Math.max(draft.length, 1) + 1}ch`, flexShrink: 0, border: 'none', outline: 'none', background: 'transparent', textAlign: 'right', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', fontVariantNumeric: 'tabular-nums', padding: 0 }}
      />
    </label>
  )
}

/**
 * Многострочное поле с фейдами прокрутки (docs/ui-rules.md): верхний — когда
 * прокручено, нижний — пока ниже есть текст. Рамка и фон — у обёртки, маска —
 * только на тексте: иначе фейд съедал бы и рамку поля. Фокус рисует обёртка
 * (field-fade-shell, :focus-within) тем же контуром, что у обычных полей.
 */
function FadingTextarea({ style, onScroll, onInput, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.maskImage = scrollFadeMask(el.scrollTop, el.clientHeight, el.scrollHeight)
  }, [])
  useLayoutEffect(update, [update, props.value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [update])
  return (
    <div className="field-fade-shell" style={{ ...inputSt, padding: 0, display: 'flex', minHeight: 160, flexShrink: 0, overflow: 'hidden', ...style }}>
      <textarea
        ref={ref}
        {...props}
        onScroll={e => { update(); onScroll?.(e) }}
        onInput={e => { update(); onInput?.(e) }}
        style={{
          flex: 1, minHeight: 157, width: '100%', boxSizing: 'border-box', resize: 'none',
          border: 'none', outline: 'none', background: 'transparent', color: 'inherit',
          font: 'inherit', fontSize: inputSt.fontSize, lineHeight: 1.6, padding: '9px 12px',
        }}
      />
    </div>
  )
}

function GlassCard({ children, style, className, ...dragHandlers }: {
  children: React.ReactNode
  className?: string
  'data-task-type'?: string
  'data-task-id'?: string
  'data-narrow-drawer'?: boolean
  style?: React.CSSProperties
} & Pick<React.HTMLAttributes<HTMLDivElement>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop' | 'className'>) {
  return (
    <div className={className} {...dragHandlers} style={{
      background: 'rgba(var(--glass-rgb), 0.88)',
      backdropFilter: 'var(--blur-glass)',
      WebkitBackdropFilter: 'var(--blur-glass)',
      border: '1px solid var(--color-border-glass)',
      borderRadius: 18,
      boxShadow: 'var(--shadow-sm-page)',
      ...style,
    }}>
      {children}
    </div>
  )
}

// ─── Task type definitions ────────────────────────────────────────────────────

// Палитра, подписи и дефолты берутся из единого реестра (src/data/taskTypes.ts).
// Чтобы добавить новый тип задания, правится только реестр — здесь ничего.
// All types (incl. language) — panels filter to what the current course should
// show. `languageOnly` gates the language types behind a language subject.
const TASK_TYPES: { type: HWTaskType; label: string; hint: string; Icon: React.ElementType; color: string; bg: string; fill: string; languageOnly: boolean }[] =
  taskTypesFor({ language: true }).map(d => ({
    type: d.id, label: d.label, hint: d.hint, Icon: d.Icon, ...d.visual, languageOnly: d.languageOnly,
  }))

// Тест из Тестли в палитру не входит — карточке нужна та же запись.
const TESTLY_CFG = (() => {
  const d = TASK_TYPES_BY_ID.testly
  return { type: d.id, label: d.label, hint: d.hint, Icon: d.Icon, ...d.visual, languageOnly: false }
})()

// Свежее задание с дефолтами по типу — общая фабрика для всех мест добавления.
function makeHWTask(type: HWTaskType, isHard: boolean): HWTask {
  return makeTask(type, isHard, uid()) as HWTask
}

// Задание «из тренажёра»: переносим условие + ответ, а табличные задания —
// сразу как тип «Таблица».
function hwTaskFromBank(bt: BankTask, isHard: boolean): HWTask {
  return importBankTask(bt, uid(), isHard)
}

// ─── LEFT: Course title + description (no lesson selected) ───────────────────

function LeftCourseMeta({
  course, setCourse,
}: {
  course: CourseEdData
  setCourse: React.Dispatch<React.SetStateAction<CourseEdData>>
}) {
  const t = useT()
  const mySubjects = useTeacherAccess(s => s.subjects)
  const titleField = useContentField(course.title)
  const descField = useContentField(course.description ?? '')
  // Title is a textarea so long names wrap onto a 2nd line instead of clipping;
  // auto-grow it to fit its content (1–2+ lines) on mount and on edit.
  const titleRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [course.title, titleField.value])
  return (
    <OverlayScrollArea style={{ flex: 1 }} padding={RAIL_PAD} scrollStyle={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Title */}
      <textarea className="editor-course-title"
        ref={titleRef}
        rows={1}
        {...titleField}
        onChange={e => setCourse(c => ({ ...c, title: e.target.value }))}
        // flexShrink 0: колонка — флекс, и в низком окне она ужимала поле по высоте
        style={{ ...inputSt, fontSize: 14, fontWeight: 600, padding: '12px 14px', lineHeight: 1.3, resize: 'none', overflow: 'hidden', flexShrink: 0 }}
        placeholder={t('Название курса')}
      />

      {/* Subject + level */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <Label>{t('Предмет')}</Label>
          <TeacherSelect
            value={course.subject}
            options={courseSubjectOptionsFor(mySubjects, course.subject).map(o => ({ ...o, label: t(o.label) }))}
            onChange={v => setCourse(c => ({ ...c, subject: v }))}
            placeholder={t('Выберите предмет')}
            clearable={false}
            accent="var(--color-green-text)"
            accentBg="var(--color-green-soft)"
          />
        </div>
        {/* Уровень: справочник по предмету + свои уровни учителя + подсказка ИИ
            (Figma стр. 43, вариант B). Уже проставленный вручную уровень
            («A2 → B1 (JLPT N5)» у сидов) пикер дописывает чипом сам. */}
        <CourseLevelPicker
          subject={course.subject}
          level={course.level}
          title={course.title}
          description={course.description ?? ''}
          onChange={l => setCourse(c => ({ ...c, level: l }))}
        />
      </div>

      {/* Без колонки в базе (миграция ещё не накатана) поля нет — см. loadNumberStart. */}
      {course.numberStart != null && (
        <NumberStartField value={course.numberStart} onChange={v => setCourse(c => ({ ...c, numberStart: v }))} />
      )}

      {/* Description */}
      <FadingTextarea
        {...descField}
        onChange={e => setCourse(c => ({ ...c, description: e.target.value }))}
        placeholder={t('Описание курса — что разберём, для кого курс, что получит ученик…')}
      />
    </OverlayScrollArea>
  )
}

// ─── CENTER: Course access — who gets the course (no lesson selected) ─────────

// Subjects a course can belong to — sourced from the subject registry.

type AccessMode = 'full' | 'custom' | 'by_date'
const ACCESS_MODE_OPTIONS: Array<{ value: AccessMode; label: string }> = [
  { value: 'custom', label: 'Настраиваемый' },
  { value: 'full', label: 'Всё открыто' },
  { value: 'by_date', label: 'По датам' },
]

/**
 * Ширина дропдауна доступа — фиксированная, не резиновая.
 *
 * Раньше стоял minWidth, а ширину задавал сам TeacherSelect (width: 100%).
 * Во флекс-строке это значит «занять всё»: дропдаун раздувался на всю
 * карточку, а имени оставался огрызок, и «Анна Петровна» ломалась на две
 * строки. Причём ломалось только длинное имя — на коротких строка выглядела
 * нормально, поэтому баг и жил.
 *
 * Фиксированная ширина решает и вторую задачу: дропдауны выстраиваются в
 * одну вертикаль по всему списку, а не пляшут по длине имени.
 */
const ACCESS_SELECT_W = 168

/**
 * Имя — всегда одна строка.
 *
 * Перенос здесь ничего не спасает: он не показывает больше текста, а делает
 * строку списка вдвое выше, из-за чего соседние строки перестают читаться как
 * ряд. Длинное имя обрезается многоточием, целиком его показывает title.
 */
const oneLine: React.CSSProperties = {
  whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle,
}

function AccessModeSelect({
  value, onChange, placeholder,
}: {
  value: AccessMode | ''
  onChange: (v: AccessMode) => void
  placeholder?: string
}) {
  const t = useT()
  return (
    <div style={{ flex: `0 0 ${ACCESS_SELECT_W}px`, width: ACCESS_SELECT_W }}>
      <TeacherSelect
        value={value}
        options={ACCESS_MODE_OPTIONS.map(o => ({ ...o, label: t(o.label) }))}
        onChange={v => onChange(v as AccessMode)}
        placeholder={placeholder ?? t('Доступ')}
        clearable={false}
        small
        accent="var(--color-green-text)"
        accentBg="var(--color-green-soft)"
        triggerStyle={{ background: 'var(--color-bg-5)', border: '1px solid var(--color-border-medium)' }}
      />
    </div>
  )
}

// Assign list with a search box on top and a 5-item preview (rest collapsed) so a
// long roster never dumps the whole list into the editor. Selected items always
// show regardless of the preview cap so they can be toggled off.
//
// Ученик в списке — ЧЕЛОВЕК, а не строка students: у 1:1-ученика отдельная
// карточка на каждый предмет, и плоский список двоил одного и того же человека.
// Карточки при этом не исчезают — выбор обязан приземлиться на конкретную (от
// неё зависит, под какой карточкой копится прогресс и в чьё расписание встают
// занятия), поэтому у человека с несколькими предметами под именем идут чипсы:
// активный = карточка, которая получит курс.
type AssignItem = {
  /** id группы — для групп; ключ человека (personKey) — для учеников. */
  id: string
  name: string
  subject?: string
  cards?: Array<{ id: string; subject: string }>
}

const ASSIGN_PREVIEW = 5
/**
 * Крестик «снять выбор» в углу карточки.
 *
 * Отдельной кнопкой, а не значком внутри строки-кнопки: вложенная кнопка в
 * кнопке невалидна, поэтому крестик лежит абсолютом поверх карточки. Область
 * нажатия 26×26 (по значку 12px промахивались), ховер — заливка акцентом.
 */
function RemoveDot({ onClick, label }: { onClick: () => void; label: string }) {
  const [hover, setHover] = useState(false)
  return (
    <button data-hover="own"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-label={label}
      title={label}
      style={{
        position: 'absolute', top: 9, right: 9,
        width: 26, height: 26, borderRadius: 8,
        display: 'grid', placeItems: 'center',
        border: 'none', cursor: 'pointer', padding: 0,
        background: hover ? 'var(--color-green-text)' : 'transparent',
        color: hover ? 'var(--color-bg)' : 'var(--color-green-text)',
        opacity: hover ? 1 : 0.7,
        transition: 'background 0.15s, color 0.15s, opacity 0.15s',
      }}
    >
      <X size={14} strokeWidth={2.5} />
    </button>
  )
}

function AssignPicker({
  items, selectedIdOf, onToggle, onPickCard, onCreateCard, creatingId, pickHintId, wantSubject, kind, onCreateNew,
}: {
  items: AssignItem[]
  /** Завести нового ученика прямо отсюда (то же окно, что в «Группах»). */
  onCreateNew?: (name: string) => void
  /** Выбранная карточка элемента (для группы — её же id) либо null. */
  selectedIdOf: (item: AssignItem) => string | null
  onToggle: (item: AssignItem) => void
  onPickCard?: (item: AssignItem, cardId: string) => void
  /** Человек, которому не удалось выбрать карточку автоматически. */
  pickHintId?: string | null
  /** Завести человеку карточку по предмету курса (её у него нет). */
  onCreateCard?: (item: AssignItem) => void
  /** Кому карточку прямо сейчас заводим — на нём крутилка. */
  creatingId?: string | null
  /** Предмет курса — чтобы объяснить, почему карточка не выбралась сама. */
  wantSubject?: string
  kind: 'group' | 'student'
}) {
  const t = useT()
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState(false)
  const query = q.trim().toLowerCase()
  const haystack = (i: AssignItem) =>
    `${i.name} ${i.subject ?? ''} ${(i.cards ?? []).map(c => c.subject).join(' ')}`.toLowerCase()
  const filtered = query ? items.filter(i => haystack(i).includes(query)) : items
  const isOn = (i: AssignItem) => selectedIdOf(i) !== null
  const selectedCount = items.filter(isOn).length
  // Always surface selected items; fill the rest up to the preview cap.
  const shown = (query || expanded)
    ? filtered
    : [...filtered.filter(isOn), ...filtered.filter(i => !isOn(i))].slice(0, Math.max(ASSIGN_PREVIEW, selectedCount))
  const hiddenCount = filtered.length - shown.length

  // Один чипс на предмет. Две карточки одного предмета (дубль в данных) не дают
  // двух неразличимых чипсов: побеждает выбранная, иначе первая.
  function subjectChips(item: AssignItem, selected: string | null) {
    const out: Array<{ id: string; subject: string }> = []
    for (const c of item.cards ?? []) {
      const twin = out.findIndex(o => o.subject === c.subject)
      if (twin === -1) out.push(c)
      else if (c.id === selected) out[twin] = c
    }
    return out
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'var(--color-bg)', border: '1px solid var(--color-border-soft)',
        borderRadius: 10, padding: '8px 12px',
      }}>
        <Search size={16} style={{ color: 'var(--color-text-3)' }} />
        <input
          value={q} onChange={e => setQ(e.target.value)}
          placeholder={kind === 'group' ? t('Поиск группы…') : t('Поиск ученика…')}
          style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--color-text)' }}
        />
        {q && <X size={14} style={{ color: 'var(--color-text-3)', cursor: 'pointer' }} onClick={() => setQ('')} />}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {shown.map(item => {
          const selected = selectedIdOf(item)
          const on = selected !== null
          const chips = subjectChips(item, selected)
          // Подпись: у выбранного — карточка, которая получила курс; у остальных
          // — все его предметы, чтобы человека можно было опознать.
          const subtitle = tc(chips.length > 0
            ? (on ? chips.find(c => c.id === selected)?.subject ?? '' : chips.map(c => c.subject).join(' · '))
            : item.subject ?? '')
          const needsPick = pickHintId === item.id && !on
          // Есть ли у человека карточка ровно по предмету курса — от этого
          // зависит, о чём подсказка: «выбери из своих» или «такой карточки нет».
          const want = (wantSubject ?? '').trim().toLowerCase()
          const hasWantCard = !!want && chips.some(c => c.subject.trim().toLowerCase() === want)
          return (
            // Ховер — на всю карточку, а не только на строку с именем: иначе
            // у ученика с чипсами предметов подсвечивалась половина карточки
            // (25.11.2026). Слой под содержимым, у чипсов — свой ховер.
            <div key={item.id} data-hover="layer" data-hover-under style={{
              position: 'relative',
              borderRadius: 12,
              border: on ? '1.5px solid var(--color-green-text)'
                : needsPick ? '1.5px solid var(--color-yellow-text)'
                : '1px solid var(--color-border)',
              background: on ? 'var(--color-green-soft)' : 'transparent',
              transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
            }}>
              <button onClick={() => onToggle(item)} style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                padding: on ? '10px 42px 10px 14px' : '10px 14px', border: 'none', background: 'transparent',
                cursor: 'pointer', fontFamily: 'inherit',
              }}>
                <div style={{
                  width: 26, height: 26, borderRadius: '50%',
                  background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 11, fontWeight: 700,
                  color: on ? '#fff' : 'var(--color-muted)', flexShrink: 0,
                }}>
                  {kind === 'group' ? <Users size={14} style={{ color: on ? '#fff' : 'var(--color-muted)' }} /> : tn(item.name).slice(0, 1).toUpperCase()}
                </div>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: on ? 'var(--color-green-text)' : 'var(--color-text)', ...oneLine }}>
                    {tn(item.name)}
                  </span>
                  {subtitle && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: on ? 'var(--color-green-text)' : 'var(--color-muted)', opacity: on ? 0.75 : 1, ...oneLine }} title={subtitle}>
                      {subtitle}
                    </span>
                  )}
                </span>
              </button>

              {/* Крестик — своя кнопка поверх карточки, а не значок внутри
                  строки: у значка не было ни своей области нажатия, ни ховера,
                  а с чипсами предметов он ещё и уезжал от имени. */}
              {on && (
                <RemoveDot onClick={() => onToggle(item)} label={kind === 'group' ? t('Убрать группу') : t('Убрать ученика')} />
              )}

              {(chips.length > 1 || (needsPick && chips.length > 0)) && onPickCard && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 14px 10px 48px' }}>
                  {chips.map(c => {
                    const active = c.id === selected
                    return (
                      <button data-hover="layer" key={c.id} onClick={() => onPickCard(item, c.id)} style={{
                        padding: '4px 10px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                        fontSize: 11, fontWeight: 700,
                        border: '1px solid transparent',
                        borderColor: active ? 'transparent' : 'var(--color-border-soft)',
                        background: active ? 'var(--color-green-soft)' : 'var(--color-bg-3)',
                        color: active ? 'var(--color-green-text)' : 'var(--color-text-2)',
                        transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
                      }}>
                        <OpticalText as="iskra-button-label">{tc(c.subject) || t('Без предмета')}</OpticalText>
                      </button>
                    )
                  })}
                  {/* Карточки по предмету курса у человека нет — заводим её
                      отсюда, а не через Группы. Кнопка, а не автоматика: строка
                      students упирается в квоту тарифа, и молча тратить её
                      нельзя. */}
                  {needsPick && !hasWantCard && wantSubject && onCreateCard && (
                    <button data-hover="layer" onClick={() => onCreateCard(item)} disabled={creatingId === item.id} style={{
                      padding: '4px 10px', borderRadius: 999, cursor: creatingId === item.id ? 'default' : 'pointer',
                      fontFamily: 'inherit', fontSize: 11, fontWeight: 700,
                      border: '1px solid transparent', background: 'var(--color-green-soft)',
                      color: 'var(--color-green-text)', opacity: creatingId === item.id ? 0.6 : 1,
                    }}>
                      <OpticalText as="iskra-button-label">{creatingId === item.id ? t('Завожу…') : `＋ ${wantSubject}`}</OpticalText>
                    </button>
                  )}
                  {needsPick && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-yellow-text)', alignSelf: 'center' }}>
                      {hasWantCard
                        ? t('— выбери, в какую карточку записать курс')
                        : `${t('— нет карточки по предмету')} «${wantSubject}»: ${t('заведи направление или выбери карточку')}`}
                    </span>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {onCreateNew && (
          <button data-hover="layer" type="button" onClick={() => onCreateNew(q.trim())} style={{
            display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 14px',
            borderRadius: 12, border: '1px solid transparent', background: 'var(--color-bg-3)',
            cursor: 'pointer', fontFamily: 'inherit', color: 'var(--color-green-text)', textAlign: 'left',
          }}>
            <span style={{
              width: 26, height: 26, borderRadius: '50%', background: 'var(--color-green-soft)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}><Plus size={14} /></span>
            <span style={{ fontSize: 13, fontWeight: 700, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', ...textFadeStyle }}>
              {q.trim() && shown.length === 0 ? `${t('Создать')} «${q.trim()}»` : t('Новый ученик')}
            </span>
          </button>
        )}
        {shown.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '12px 0' }}>
            {items.length === 0
              ? (kind === 'group' ? t('Обычных групп нет — раздайте курс во вкладке «Ученику»') : t('Ученики не найдены'))
              : t('Ничего не нашлось')}
          </div>
        )}
      </div>

      {!query && !expanded && hiddenCount > 0 && (
        <button data-hover="layer" onClick={() => setExpanded(true)} style={{ ...btn('S', 'secondary'), alignSelf: 'flex-start' }}>
          <OpticalText as="iskra-button-label">{t('Показать всех')} ({hiddenCount})</OpticalText>
        </button>
      )}
      {!query && expanded && (
        <button data-hover="layer" onClick={() => setExpanded(false)} style={{ ...btn('S', 'secondary'), alignSelf: 'flex-start' }}>
          <OpticalText as="iskra-button-label">{t('Свернуть')}</OpticalText>
        </button>
      )}
    </div>
  )
}

function CenterCourseAccess({
  course, setCourse, groups, allStudents, addIndividualCard, addIndividualStudent, accessModes, onAccessModesChange,
}: {
  course: CourseEdData
  setCourse: React.Dispatch<React.SetStateAction<CourseEdData>>
  groups: Array<{ id: string; name: string; isIndividual?: boolean }>
  allStudents: Student[]
  /** Завести человеку ещё одно направление (карточку) — из useGroups. */
  addIndividualCard: ReturnType<typeof useGroups>['addIndividualCard']
  /** Завести нового ученика (как «Новый ученик» в «Группах»). */
  addIndividualStudent: ReturnType<typeof useGroups>['addIndividualStudent']
  accessModes: Record<string, AccessMode>
  onAccessModesChange: (changes: Record<string, AccessMode>) => void
}) {
  const t = useT()
  const [assignTab, setAssignTab] = useState<'group' | 'student' | 'link'>('group')
  // Запись по ссылке: карточка над списком и вкладка «По ссылке · N».
  const courseLink = useCourseLink(course.dbCourseId)
  const linkCount = courseLinkCount(courseLink)
  // Человек, у которого нет карточки по предмету курса и несколько карточек на
  // выбор: клик по имени не может решить за учителя — просим ткнуть в чипс.
  const [pickHintKey, setPickHintKey] = useState<string | null>(null)
  // Карточки, заведённые прямо отсюда. useAllStudents тянет список один раз при
  // монтировании и перезапрашивать себя не умеет, поэтому новую карточку
  // подмешиваем в список сами — иначе она появлялась бы только после F5, уже
  // выбранной, но без имени и предмета в интерфейсе.
  const [freshCards, setFreshCards] = useState<Student[]>([])
  const [creatingKey, setCreatingKey] = useState<string | null>(null)
  const [createErr, setCreateErr] = useState<string | null>(null)
  // Новый ученик прямо из «Кому дать доступ»: имя — из строки поиска.
  const [newStudentName, setNewStudentName] = useState<string | null>(null)
  const students = useMemo(() => {
    if (!freshCards.length) return allStudents
    const known = new Set(allStudents.map(s => s.id))
    return [...allStudents, ...freshCards.filter(s => !known.has(s.id))]
  }, [allStudents, freshCards])
  // Сброс прогресса по курсу. Снять ученика из «Кому дать доступ» и вернуть —
  // НЕ обнуление: назначение живёт в courses.student_ids, а прогресс в
  // lesson_progress, и строки там остаются. Чистим их адресно по курсу.
  // Ключ строки (id ученика или id группы), а не id ученика: у групповой строки
  // чистим сразу всех её участников, и «крутилка» должна гореть на строке.
  const [resetting, setResetting] = useState<string | null>(null)
  const [resetDone, setResetDone] = useState<string | null>(null)
  // Что реально лежит в базе по этому курсу: сколько строк прогресса у каждого
  // ученика и когда их последний раз трогали. Без этой подписи крутилка —
  // кнопка в никуда: нажал, а было ли что обнулять и обнулилось ли, видно
  // только сходив в кабинет ученика.
  const [progressInfo, setProgressInfo] = useState<Record<string, { n: number; last: string }>>({})
  // Момент обнуления: строк в базе больше нет, и «когда это случилось» хранить
  // негде — держим локально, чтобы после сброса подпись не превращалась в
  // безымянное «прогресса нет».
  const resetLogKey = `course-reset:${course.dbCourseId ?? ''}`
  const [resetAt, setResetAt] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(resetLogKey) ?? '{}') } catch { return {} }
  })
  // Момент обнуления со стороны БАЗЫ — служебная строка `course-reset:<курс>`
  // (см. lib/homeworkReset.ts). Она одна и та же на всех устройствах, поэтому
  // подпись больше не зависит от того, в каком браузере нажали кнопку.
  const [resetAtDb, setResetAtDb] = useState<Record<string, number>>({})
  async function loadProgressInfo() {
    if (!course.dbCourseId) return
    const { data } = await supabase
      .from('lesson_progress')
      .select('student_id, lesson_ref, comment, updated_at')
      .eq('subject', course.dbCourseId)
    const next: Record<string, { n: number; last: string }> = {}
    const marks: Record<string, number> = {}
    for (const r of (data ?? []) as Array<{ student_id: string; lesson_ref: string; comment: string | null; updated_at: string | null }>) {
      // Отметка об обнулении — не прогресс: попав в счёт, она сама себя
      // прятала бы за подписью «прогресс: 1».
      if (isCourseResetRef(r.lesson_ref)) {
        const at = Date.parse(r.comment || r.updated_at || '')
        if (Number.isFinite(at)) marks[r.student_id] = Math.max(marks[r.student_id] ?? 0, at)
        continue
      }
      const cur = next[r.student_id] ?? { n: 0, last: '' }
      cur.n += 1
      if ((r.updated_at ?? '') > cur.last) cur.last = r.updated_at ?? ''
      next[r.student_id] = cur
    }
    setProgressInfo(next)
    setResetAtDb(marks)
  }
  useEffect(() => { void loadProgressInfo() }, [course.dbCourseId])
  // Локальные отметки перечитываем при СМЕНЕ курса: useState-инициализатор
  // отработал один раз, и на соседнем курсе редактор показывал время сброса
  // того курса, с которым его открыли.
  useEffect(() => {
    try { setResetAt(JSON.parse(localStorage.getItem(resetLogKey) ?? '{}')) } catch { setResetAt({}) }
  }, [resetLogKey])
  const fmtWhen = (v: string | number) =>
    new Date(v).toLocaleString(undefined, {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    })
  /** Подпись под именем: есть прогресс — сколько и от какого числа; нет — когда обнулили. */
  const progressLine = (rowKey: string, studentIds: string[]) => {
    const rows = studentIds.map(id => progressInfo[id]).filter(Boolean) as Array<{ n: number; last: string }>
    const n = rows.reduce((s, r) => s + r.n, 0)
    if (n > 0) {
      const last = rows.map(r => r.last).filter(Boolean).sort().pop()
      return `${t('прогресс')}: ${n} · ${last ? fmtWhen(last) : '—'}`
    }
    // Из двух отметок берём позднюю: в базе лежат сбросы с любого устройства,
    // в браузере — старые, сделанные до появления серверной отметки.
    const local = studentIds.reduce((m, id) => Math.max(m, resetAtDb[id] ?? 0), resetAt[rowKey] ?? 0)
    return local > 0 ? `${t('обнулено')} ${fmtWhen(local)}` : t('прогресса нет')
  }
  async function resetCourseProgress(rowKey: string, studentIds: string[], name: string) {
    if (!course.dbCourseId) { void alertDialog(t('Курс ещё не сохранён в базе — прогресса нет.')); return }
    if (studentIds.length === 0) { void alertDialog(t('В группе нет учеников.')); return }
    const who = studentIds.length > 1
      ? `${t('всех участников группы')} «${name}» (${studentIds.length})`
      : `«${name}»`
    const ok = await confirmDialog({
      title: `${t('Обнулить весь прогресс по курсу у')} ${who}?`,
      message: t('Ответы, баллы и открытые уроки будут удалены безвозвратно.'),
      confirmLabel: t('Обнулить'),
      tone: 'danger',
    })
    if (!ok) return
    setResetting(rowKey)
    setResetDone(null)
    // Сколько строк было ДО — единственный способ понять, что удаление
    // состоялось. RLS без политики DELETE режет строки молча: postgrest
    // возвращает error: null и пустой список, а прогресс остаётся на месте
    // (так этот сброс и «работал» с зелёной галочкой). Поэтому считаем сами и
    // сверяем с тем, что реально удалилось.
    const { count: before } = await supabase
      .from('lesson_progress')
      .select('id', { count: 'exact', head: true })
      .in('student_id', studentIds)
      .eq('subject', course.dbCourseId)
    const { data: removed, error } = await supabase
      .from('lesson_progress')
      .delete()
      .in('student_id', studentIds)
      .eq('subject', course.dbCourseId)
      .select('id')
    setResetting(null)
    if (error) void alertDialog({ title: t('Не удалось сбросить прогресс'), message: error.message, tone: 'danger' })
    else if ((before ?? 0) > 0 && (removed?.length ?? 0) === 0) {
      void alertDialog({
        title: t('Прогресс не сброшен'),
        message: t('База отклонила удаление — у вас нет прав на эти строки. Обновите базу (миграция 0063) и попробуйте снова.'),
        tone: 'danger',
      })
    } else {
      setResetDone(rowKey)
      setTimeout(() => setResetDone(null), 2500)
      // Отметка ставится ВСЕГДА, а не только когда было что удалять. Раньше
      // сброс по уже пустому курсу молча оставлял на экране время прошлого
      // сброса — «обнулил только что, а написано 12:13».
      const at = new Date().toISOString()
      const { error: markError } = await supabase.from('lesson_progress').upsert(
        studentIds.map(id => ({
          student_id: id,
          lesson_ref: courseResetRef(course.dbCourseId!),
          subject: course.dbCourseId!,
          status: 'locked',
          score: 0,
          // Время сброса: ProgressMap не носит updated_at, а ученику нужен
          // именно момент — по нему он стирает свои ответы (lib/homeworkReset.ts).
          comment: at,
          updated_at: at,
        })),
        { onConflict: 'student_id,lesson_ref' },
      )
      // Отметка не дошла — сам сброс состоялся, поэтому не пугаем ученика
      // модалкой: подпись просто останется на локальном времени.
      if (markError) console.error('[course reset mark]', markError)
      const log = { ...resetAt, [rowKey]: Date.parse(at) }
      setResetAt(log)
      try { localStorage.setItem(resetLogKey, JSON.stringify(log)) } catch { /* приватный режим */ }
      void loadProgressInfo()
    }
  }
  const resetBtn = (rowKey: string, studentIds: string[], name: string) => (
    <button data-hover="layer"
      onClick={() => resetCourseProgress(rowKey, studentIds, name)}
      disabled={resetting === rowKey}
      title={t('Сбросить прогресс по курсу — начать курс заново')}
      style={{
        width: 30, height: 30, flexShrink: 0, borderRadius: 999,
        border: '1px solid var(--color-border-medium)',
        background: resetDone === rowKey ? 'var(--color-green-soft)' : 'var(--color-bg-4)',
        color: resetDone === rowKey ? 'var(--color-green-text)' : 'var(--color-text-3)',
        cursor: resetting === rowKey ? 'default' : 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        opacity: resetting === rowKey ? 0.5 : 1, transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
      }}
    >
      {resetDone === rowKey ? <Check size={14} /> : <RotateCcw size={14} />}
    </button>
  )

  /**
   * Все карточки одного человека.
   *
   * У 1:1-ученика на каждый предмет своя строка students, а прогресс курса
   * пишется под ту, которую выбрал кабинет ученика (ownerStudentIdFor) — она
   * не обязана совпадать с той, которой курс назначен. У живого примера курс
   * IELTS назначен карточке «Английский», а 21 строка прогресса из 22 лежит под
   * карточкой «Корейский»: подпись показывала «прогресс: 1», а «обнулить»
   * стирало одну строку из двадцати двух и уходило с зелёной галочкой.
   * Человек один — значит и курс у него один, поэтому и считаем, и чистим по
   * всем его карточкам сразу.
   */
  const personIdsOf = (studentId: string): string[] => {
    const row = students.find(s => s.id === studentId)
    if (!row?.personId) return [studentId]
    const ids = students.filter(s => s.personId === row.personId).map(s => s.id)
    return ids.includes(studentId) ? ids : [studentId, ...ids]
  }

  const modeOf = (id: string): AccessMode => accessModes[id] ?? 'by_date'
  const setStudentMode = (id: string, mode: AccessMode) =>
    onAccessModesChange({ [id]: mode })
  // A group's mode is applied to every current member (stored per-student).
  const memberIdsOf = (groupId: string) =>
    students.filter(s => s.groupId === groupId).map(s => s.id)
  /** Участники группы вместе со всеми их карточками — для счёта и обнуления. */
  const groupPersonIds = (groupId: string): string[] =>
    [...new Set(memberIdsOf(groupId).flatMap(personIdsOf))]
  const groupMode = (groupId: string): AccessMode | 'mixed' => {
    const ids = memberIdsOf(groupId)
    if (ids.length === 0) return 'by_date'
    const first = modeOf(ids[0])
    return ids.every(id => modeOf(id) === first) ? first : 'mixed'
  }
  const setGroupMode = (groupId: string, mode: AccessMode) =>
    onAccessModesChange(Object.fromEntries(memberIdsOf(groupId).map(id => [id, mode])))

  // Во вкладке «Группе» — только настоящие группы. 1:1-карточка тоже лежит в
  // groups (каждый индивидуальный ученик = своя группа), и в списке это был тот
  // же человек по разу на предмет — рядом с вкладкой «Ученику», где он один.
  // Раздавать курс через 1:1-группу и не нужно: карточка ученика делает то же
  // самое, но прогресс копится под ней, а не «группой».
  // Уже выбранную оставляем видимой — иначе старое назначение молча пропадёт.
  const pickableGroups = groups.filter(g => !g.isIndividual || course.groupIds.includes(g.id))

  // У репетитора без обычных групп вкладка по умолчанию открывалась пустой.
  // Переключаем один раз, когда группы приехали и выбирать в них нечего.
  const tabAutoPicked = useRef(false)
  useEffect(() => {
    if (tabAutoPicked.current || groups.length === 0) return
    tabAutoPicked.current = true
    if (pickableGroups.length === 0) setAssignTab('student')
  }, [groups.length, pickableGroups.length])

  function toggleGroup(id: string) {
    setCourse(c => ({
      ...c,
      groupIds: c.groupIds.includes(id) ? c.groupIds.filter(x => x !== id) : [...c.groupIds, id],
    }))
  }

  // ── Ученики: один человек — одна строка ─────────────────────────────────────
  // В списке человек, в course.studentIds — по-прежнему id карточки: от неё
  // зависит, под какой карточкой копится прогресс (ownerStudentId в
  // db.fetchCourseStructure) и в чьё расписание встают занятия курса.
  const persons = useMemo(() => groupStudentsByPerson(students), [students])
  const personItems: AssignItem[] = useMemo(
    () => persons.map(p => ({ id: p.key, name: p.name, cards: p.cards.map(c => ({ id: c.id, subject: c.subject })) })),
    [persons],
  )
  const cardsOf = (item: AssignItem) => item.cards ?? []
  const selectedCardOf = (item: AssignItem) =>
    cardsOf(item).find(c => course.studentIds.includes(c.id))?.id ?? null
  // Карточка по предмету курса. Единственная карточка берётся автоматом ТОЛЬКО
  // когда сверять нечего: у курса не проставлен предмет или он не проставлен у
  // карточки. Раньше единственная карточка бралась всегда — и японский курс
  // молча приземлялся в карточку «Физика», а с ним туда же уезжали расписание,
  // прогресс и журнал. Не совпало — решает учитель.
  const autoCard = (item: AssignItem): string | null => {
    const want = course.subject.trim().toLowerCase()
    const cards = cardsOf(item)
    const bySubject = cards.find(c => c.subject.trim().toLowerCase() === want)
    if (bySubject) return bySubject.id
    if (cards.length === 1 && (!want || !cards[0].subject.trim())) return cards[0].id
    return null
  }
  /** Курс уходит ровно в одну карточку человека — прежние выборы снимаем. */
  const setPersonCard = (item: AssignItem, cardId: string | null) => {
    const own = new Set(cardsOf(item).map(c => c.id))
    setCourse(c => ({
      ...c,
      studentIds: cardId
        ? [...c.studentIds.filter(id => !own.has(id)), cardId]
        : c.studentIds.filter(id => !own.has(id)),
    }))
  }

  function togglePerson(item: AssignItem) {
    if (selectedCardOf(item)) { setPersonCard(item, null); setPickHintKey(null); return }
    const pick = autoCard(item)
    if (!pick) { setPickHintKey(item.id); return }
    setPickHintKey(null)
    setPersonCard(item, pick)
  }

  /**
   * Завести человеку карточку по предмету курса и сразу записать курс в неё.
   *
   * Карточка — отдельная 1:1-группа плюс строка students на том же person_id:
   * addIndividualCard копирует контакты И связку с аккаунтом, поэтому ученик
   * видит курс своим прежним логином, без повторной регистрации. Предмет,
   * уровень и цвет берутся из курса и реестра предметов.
   */
  async function createCardFor(item: AssignItem) {
    const src = students.find(s => cardsOf(item).some(c => c.id === s.id))
    if (!src || !course.subject.trim() || creatingKey) return
    setCreatingKey(item.id)
    setCreateErr(null)
    const { error, studentId, groupId } = await addIndividualCard({
      student: src,
      subject: course.subject as Group['subject'],
      level: course.level,
    })
    setCreatingKey(null)
    // Квота тарифа (STUDENT_LIMIT) приходит сюда уже человеческим текстом —
    // молча проглотить её нельзя: учитель жмёт и не понимает, почему пусто.
    if (error || !studentId || !groupId) {
      setCreateErr((error as { message?: string } | null)?.message ?? t('Не удалось завести направление'))
      return
    }
    const card: Student = { ...src, id: studentId, groupId, subject: course.subject, isIndividual: true }
    setFreshCards(prev => [...prev, card])
    setPickHintKey(null)
    setPersonCard(item, studentId)
    ensureCardFillTask({ studentId, groupId, name: src.name, subject: course.subject })
  }

  function pickPersonCard(item: AssignItem, cardId: string) {
    setPickHintKey(null)
    // Повторный клик по активному чипсу снимает выбор целиком.
    setPersonCard(item, selectedCardOf(item) === cardId ? null : cardId)
  }

  const assignedGroups = groups.filter(g => course.groupIds.includes(g.id))
  const assignedStudents = students.filter(s => course.studentIds.includes(s.id))

  return (
    <OverlayScrollArea style={{ flex: 1 }} padding="32px var(--ce-content-gutter, 48px)">
      <div style={{ maxWidth: `var(--ce-content-max-width, ${PAGE_WIDTH.form}px)`, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>

        {/* Who gets the course */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Users size={16} style={{ color: 'var(--color-green-text)' }} />
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Кому дать доступ')}</span>
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('— кому виден весь курс')}</span>
          </div>

          {/* Tabs */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {(['group', 'student', 'link'] as const).map(tab => (
              <button data-hover="layer" key={tab} onClick={() => setAssignTab(tab)} style={{
                padding: '6px 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
                fontSize: 12, fontWeight: 700,
                background: assignTab === tab ? 'var(--color-green-soft)' : 'var(--color-bg-3)',
                color: assignTab === tab ? 'var(--color-green-text)' : 'var(--color-text-2)',
                transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s', fontFamily: 'inherit',
              }}>
                <OpticalText as="iskra-button-label">{tab === 'group' ? t('Группе') : tab === 'student' ? t('Ученику') : (linkCount ? `${t('По ссылке')} · ${linkCount}` : t('По ссылке'))}</OpticalText>
              </button>
            ))}
          </div>

          {assignTab === 'group' && (
            <AssignPicker
              kind="group"
              items={pickableGroups}
              selectedIdOf={g => course.groupIds.includes(g.id) ? g.id : null}
              onToggle={g => toggleGroup(g.id)}
            />
          )}

          {assignTab === 'link' && <CourseLinkTab handle={courseLink} published={course.status === 'published'} />}

          {assignTab === 'student' && (
            <AssignPicker
              kind="student"
              items={personItems}
              selectedIdOf={selectedCardOf}
              onToggle={togglePerson}
              onPickCard={pickPersonCard}
              onCreateCard={createCardFor}
              creatingId={creatingKey}
              pickHintId={pickHintKey}
              wantSubject={course.subject}
              onCreateNew={name => setNewStudentName(name)}
            />
          )}
          {/* В body, а не внутри центральной колонки: у колонки свой слой
              прокрутки, и окно открывалось в ней — ниже шапки и обрезанным. */}
          {newStudentName !== null && createPortal(
            <Suspense fallback={null}>
              <AddIndividualStudentModal
                initial={{ name: newStudentName, subject: course.subject, level: course.level }}
                onClose={() => { setNewStudentName(null); clearDrafts('groups.addIndiv.') }}
                onSave={async s => {
                  const result = await addIndividualStudent(s as Parameters<typeof addIndividualStudent>[0])
                  // Создан — сразу даём доступ к этому курсу. Остальное (группы,
                  // журнал, выбор для ДЗ) он получает тем же путём, что из «Групп».
                  if (result.studentId) {
                    const id = result.studentId
                    setCourse(c => c.studentIds.includes(id) ? c : { ...c, studentIds: [...c.studentIds, id] })
                  }
                  return { inviteToken: result.inviteToken, studentId: result.studentId ?? null, groupId: result.groupId ?? null, error: (result.error as { message?: string } | null)?.message ?? null }
                }}
              />
            </Suspense>,
            document.body,
          )}
          {createErr && (
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: 'var(--color-red-text)' }}>
              {createErr}
            </div>
          )}

          {/* Assigned + access mode per audience member */}
          {(assignedGroups.length > 0 || assignedStudents.length > 0) && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-2)', marginBottom: 8 }}>
                {t('Уровень доступа')}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {assignedGroups.map(g => {
                  const gm = groupMode(g.id)
                  return (
                    <div key={g.id} style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '8px 8px 8px 12px', borderRadius: 18, background: 'var(--color-green-soft)',
                    }}>
                      <Users size={14} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                      <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
                        <span style={{
                          fontSize: 13, fontWeight: 600, color: 'var(--color-green-text)', ...oneLine,
                        }} title={g.name}>{g.name}</span>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', ...oneLine }}>
                          {progressLine(g.id, groupPersonIds(g.id))}
                        </span>
                      </span>
                      <AccessModeSelect
                        value={gm === 'mixed' ? '' : gm}
                        onChange={v => setGroupMode(g.id, v)}
                        placeholder={gm === 'mixed' ? t('Разный') : undefined}
                      />
                      {resetBtn(g.id, groupPersonIds(g.id), g.name)}
                    </div>
                  )
                })}
                {assignedStudents.map(s => (
                  <div key={s.id} style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    padding: '8px 8px 8px 12px', borderRadius: 18, background: 'var(--color-bg-3)',
                  }}>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', ...oneLine }} title={tn(s.name)}>
                        {tn(s.name)}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', ...oneLine }}>
                        {s.subject ? `${tc(s.subject)} · ` : ''}{progressLine(s.id, personIdsOf(s.id))}
                      </span>
                    </span>
                    <AccessModeSelect value={modeOf(s.id)} onChange={v => setStudentMode(s.id, v)} />
                    {resetBtn(s.id, personIdsOf(s.id), s.name)}
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 11, color: 'var(--color-muted)', lineHeight: 1.5 }}>
                <b>{t('Всё открыто')}</b> {t('— доступны все уроки сразу ·')} <b>{t('Настраиваемый')}</b> {t('— открываешь уроки вручную ·')}{' '}
                <b>{t('По датам')}</b> {t('— урок открывается, когда наступает его дата (для онгоинг-курса)')}
              </div>
            </div>
          )}
        </div>
      </div>
    </OverlayScrollArea>
  )
}

// ─── CENTER: Recording tab ────────────────────────────────────────────────────

function mskTimeToLocal(hhmm: string, tz: string): string | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm)
  if (!m) return null
  const mskOff = 3 * 3600_000
  const utc = Date.UTC(2026, 0, 1, +m[1], +m[2]) - mskOff
  const localOff = tzOffsetMs(tz, new Date(utc))
  const local = new Date(utc + localOff)
  return `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`
}

// ─── Reusable "Дата и время" glass card ──────────────────────────────────────
// Used on BOTH the «Запись» and «Урок» tabs. scope='rec' edits the recording
// (live-session) schedule; scope='lesson' edits the lesson schedule. Setting the
// recording date/time/duration mirrors into the lesson schedule (date+time+
// duration) until the teacher edits the lesson date by hand (lessonSchedManual) —
// at which point the two diverge into separate track nodes.
export function ScheduleCard({
  scope, lesson, onUpdate,
}: {
  scope: 'rec' | 'lesson'
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
}) {
  const t = useT()
  const isRec = scope === 'rec'
  const date = isRec ? lesson.recDate : lesson.scheduledDate
  const time = isRec ? lesson.recTime : lesson.scheduledTime
  const duration = isRec ? lesson.recDuration : lesson.scheduledDuration
  const mirrors = !lesson.lessonSchedManual // recording → lesson mirror is active

  function mirrorHw(next: CELesson) {
    if (lesson.hwDateManual) return
    const d = next.scheduledDate
    const t = next.scheduledTime
    if (d && t) {
      const hw = addMinutes(d, t, 90)
      next.hwDate = hw.date; next.hwTime = hw.time
    } else {
      next.hwDate = d; next.hwTime = undefined
    }
  }

  function setDate(v: string) {
    const next: CELesson = { ...lesson }
    if (isRec) {
      next.recDate = v || undefined
      if (mirrors) {
        next.scheduledDate = v || undefined
        mirrorHw(next)
      }
    } else {
      next.scheduledDate = v || undefined
      next.lessonSchedManual = !!v
      if (!v) {
        next.scheduledDate = lesson.recDate
        next.scheduledTime = lesson.recTime
        next.scheduledDuration = lesson.recDuration
      }
      mirrorHw(next)
    }
    onUpdate(next)
  }
  function setTime(v: string) {
    const next: CELesson = { ...lesson }
    if (isRec) {
      next.recTime = v || undefined
      if (mirrors) {
        next.scheduledTime = v || undefined
        mirrorHw(next)
      }
    } else {
      next.scheduledTime = v || undefined
      if (v) next.lessonSchedManual = true
      mirrorHw(next)
    }
    onUpdate(next)
  }
  function setDuration(v: number) {
    const next: CELesson = { ...lesson }
    if (isRec) {
      next.recDuration = v
      if (mirrors) next.scheduledDuration = v
    } else {
      next.scheduledDuration = v
      next.lessonSchedManual = true
    }
    onUpdate(next)
  }
  function clearAll() {
    if (isRec) {
      const next: CELesson = { ...lesson, recDate: undefined, recTime: undefined, recDuration: undefined }
      if (mirrors) {
        next.scheduledDate = undefined; next.scheduledTime = undefined; next.scheduledDuration = undefined
        if (!lesson.hwDateManual) { next.hwDate = undefined; next.hwTime = undefined }
      }
      onUpdate(next)
    } else {
      const next: CELesson = {
        ...lesson, lessonSchedManual: false,
        scheduledDate: undefined, scheduledTime: undefined, scheduledDuration: undefined,
      }
      if (mirrors) {
        next.recDate = undefined; next.recTime = undefined; next.recDuration = undefined
      }
      if (!lesson.hwDateManual) { next.hwDate = undefined; next.hwTime = undefined }
      onUpdate(next)
    }
  }

  const teacherTz = useTeacherTz(s => s.tz)
  const notMsk = !isMsk(teacherTz)

  const accent = 'var(--color-green-text)'
  // Запись — узел «Запись» или урок «В записи» — открывается в момент и не
  // длится: вместо длительности подпись «Запись доступна с».
  const noDuration = isRec || lesson.deliveryMode === 'recording'
  const footerText = noDuration && !isRec
    ? `${t('Ученик увидит запись')} ${date} ${t('с')} ${time}`
    : isRec
    ? (mirrors
        ? t('Появится у ученика как запись · урок зеркалит эту дату')
        : `${t('Появится у ученика как запись')} ${date} ${t('в')} ${time}`)
    : (lesson.lessonSchedManual
        ? `${t('Отдельный узел «Урок»')} ${date} ${t('в')} ${time}`
        : t('Зеркалит «Запись» — пока даты совпадают, это один узел'))

  const localHint = notMsk && time ? mskTimeToLocal(time, teacherTz) : null

  return (
    <div style={{
      width: 248, flexShrink: 0,
      background: 'rgba(var(--glass-rgb), 0.88)',
      backdropFilter: 'var(--blur-glass)',
      WebkitBackdropFilter: 'var(--blur-glass)',
      border: '1px solid var(--color-border-glass)',
      boxShadow: 'var(--shadow-sm-page)',
      borderRadius: 18, padding: RAIL_PAD,
    }}>
      <div style={{ display: 'grid', gap: 7, marginBottom: 16, fontSize: 13, fontWeight: 700 }}>
        {t('Формат урока')}
        <PickerSelect
          value={lesson.deliveryMode ?? 'live'}
          onChange={v => onUpdate({ ...lesson, deliveryMode: v as 'live' | 'recording' })}
          options={[
            { value: 'live', label: t('С преподавателем') },
            { value: 'recording', label: t('В записи') },
          ]}
        />
        <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--color-muted)', lineHeight: 1.4 }}>
          {lesson.deliveryMode === 'recording'
            ? t('Урок засчитывается после просмотра 90% записи, тогда откроется ДЗ.')
            : t('Онлайн или очно: ДЗ откроется после «Завершить урок», а если не нажали — в конце урока по расписанию. Пропустившие смотрят запись.')}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
        <Calendar size={14} style={{ color: date ? accent : 'var(--color-muted)' }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: date ? 'var(--color-text)' : 'var(--color-text-3)' }}>
          {noDuration ? t('Запись доступна с') : t('Дата урока')}
        </span>
        {date && (
          <button data-hover="layer"
            onClick={clearAll}
            style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-4)', padding: 0 }}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <CalendarPicker value={date ?? ''} onChange={setDate} placeholder={t('Дата')} />
        <PickerSelect
          value={time ?? ''}
          onChange={setTime}
          icon={Clock}
          placeholder={noDuration ? t('Время') : t('Начало')}
          allowEmpty
          options={Array.from({ length: 32 }, (_, i) => {
            const h = Math.floor(i / 2) + 7
            const m = i % 2 === 0 ? '00' : '30'
            const tm = `${String(h).padStart(2, '0')}:${m}`
            return { value: tm, label: tm }
          })}
        />
        {!noDuration && <PickerSelect
          value={String(duration ?? 90)}
          onChange={v => setDuration(Number(v))}
          icon={Clock}
          options={[45, 60, 90, 120, 150, 180].map(m => ({
            value: String(m),
            // Часы — целой частью: 90 мин это «1 ч 30 м», а не «1.5 ч 30 м».
            label: m < 60 ? `${m} ${t('мин')}` : `${Math.floor(m / 60)} ${t('ч')}${m % 60 ? ` ${m % 60} ${t('м')}` : ''}`,
          }))}
        />}
      </div>
      {date && time && (
        <div style={{ marginTop: 12, fontSize: 11, color: accent, display: 'flex', alignItems: 'flex-start', gap: 6, lineHeight: 1.4 }}>
          <Check size={12} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{footerText}</span>
        </div>
      )}
      {localHint && (
        <div style={{ marginTop: 6, fontSize: 11, color: 'var(--color-text-4)', paddingLeft: 2 }}>
          {`= ${localHint} ${t('у вас')} · ${time} ${t('МСК')}`}
        </div>
      )}
    </div>
  )
}

// ─── «Запись»: главы ролика ───────────────────────────────────────────────────

/** «12:30» / «1:02:03» → секунды. Мусор и пустая строка дают 0. */
function clockToSeconds(raw: string): number {
  const parts = raw.trim().split(':')
  if (parts.length > 3 || parts.some(p => !/^\d{1,2}$/.test(p.trim()))) return 0
  return parts.reduce((acc, p) => acc * 60 + Number(p.trim()), 0)
}

/** Время главы: «17:39» или, если ролик длиннее часа, «00:17:39» — у всех
 *  глав одной записи одинаково, чтобы колонка шла ровно. */
function chapterClock(total: number, withHours: boolean): string {
  const s = Math.max(0, Math.floor(total))
  const two = (n: number) => String(n).padStart(2, '0')
  const tail = `${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`
  return withHours ? `${two(Math.floor(s / 3600))}:${tail}` : tail
}

/** Набор времени без двоеточий: только цифры, двоеточие встаёт само после
 *  каждой пары — «0136» → «01:36». Нулей не дописываем: стёртое стирается
 *  совсем, вплоть до пустого поля, а набранное остаётся там, где печатали, —
 *  каретка не прыгает. Полный вид время получает при выходе из поля. */
function maskChapterClock(raw: string, withHours: boolean): string {
  const digits = raw.replace(/\D/g, '').slice(0, withHours ? 6 : 4)
  return (digits.match(/\d{1,2}/g) ?? []).join(':')
}

/** Секунды → «12:30». Часы появляются только у длинных записей: у получасового
 *  ролика «0:12:30» читается как чужой формат. */
function secondsToClock(total: number): string {
  const s = Math.max(0, Math.floor(total))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
}

function sortCodes(codes: LessonTimecode[]): LessonTimecode[] {
  return [...codes].sort((a, b) => a.seconds - b.seconds)
}

/**
 * Разбор списка глав, скопированного из описания ролика: «0:00 Интро»,
 * «[12:30] — Разбор», «1:02:03. Итог». Строки без времени или без названия
 * пропускаем молча — в таком списке всегда есть посторонний текст.
 */
function parseTimecodeList(text: string): LessonTimecode[] {
  const out: LessonTimecode[] = []
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*\[?(\d{1,2}(?::\d{1,2}){1,2})\]?\s*[-–—.:)|]*\s*(.*)$/)
    if (!m) continue
    const label = m[2].trim()
    if (!label) continue
    const seconds = clockToSeconds(m[1])
    out.push({ time: secondsToClock(seconds), label, seconds })
  }
  return out
}

/**
 * Панель глав рядом с плеером. Время не набирают руками: кнопка ставит главу на
 * той секунде, где сейчас стоит ролик, — поэтому в редакторе и живёт настоящий
 * плеер, а не карточка со ссылкой. Поле времени всё же редактируемое: главы
 * часто переносят из описания ролика, где секунды уже посчитаны.
 */
export function TimecodeRail({
  codes, onChange, at, total, onSeek, transcriptionAction, rail, chapters,
}: {
  rail?: TranscriptRail
  chapters?: ChapterControls
  transcriptionAction?: React.ReactNode
  codes: LessonTimecode[]
  onChange: (next: LessonTimecode[]) => void
  at: number
  total: number
  onSeek?: (seconds: number) => void
}) {
  const t = useT()
  const [bulk, setBulk] = useState<string | null>(null)
  const rowRefs = useRef<Array<HTMLTextAreaElement | null>>([])
  const active = activeTimecodeIndex(codes, at)
  // Формат времени один на весь ролик: длиннее часа — у всех глав «00:17:39»,
  // короче — «17:39». Иначе «59:27» и «1:02:30» стоят в колонке вразнобой.
  const withHours = Math.max(total, ...codes.map(c => c.seconds)) >= 3600
  const clock = (sec: number) => chapterClock(sec, withHours)
  const [editingTime, setEditingTime] = useState<number | null>(null)
  // Клик по ▶ перематывает не сразу, а когда ясно, что это не двойной клик:
  // двойной открывает правку времени и ролик трогать не должен.
  const seekTimer = useRef<number | undefined>(undefined)
  const timeBefore = useRef(0)
  useEffect(() => () => window.clearTimeout(seekTimer.current), [])

  function patch(i: number, p: Partial<LessonTimecode>) {
    onChange(codes.map((c, j) => (j === i ? { ...c, ...p } : c)))
  }

  function addHere() {
    const s = Math.floor(at)
    const next = sortCodes([...codes, { time: clock(s), label: '', seconds: s }])
    onChange(next)
    // Фокус — в название новой главы: время уже проставлено, набирать осталось
    // только его. setTimeout, а не rAF: в превью кадры не идут.
    const idx = next.findIndex(c => c.seconds === s && !c.label)
    setTimeout(() => rowRefs.current[idx]?.focus(), 0)
  }

  function applyBulk() {
    const parsed = parseTimecodeList(bulk ?? '')
    if (parsed.length) {
      const busy = new Set(codes.map(c => c.seconds))
      onChange(sortCodes([...codes, ...parsed.filter(p => !busy.has(p.seconds))]))
    }
    setBulk(null)
  }

  return (
    <div className="timecode-editor" style={{
      '--time-chars': clock(0).length,
      width: 320, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8,
      borderRadius: 24, padding: RAIL_PAD, minHeight: 0, maxHeight: PLAYER_MAX_H,
      background: 'rgba(var(--glass-rgb), 0.96)',
      border: '1px solid var(--color-border-soft)',
      boxShadow: 'var(--shadow-2)',
    } as React.CSSProperties}>
      <div className={`chapter-header${chapters ? ' chapter-header--modes' : ''}`}>
        <div className="chapter-header-title">
          <ListVideo size={16} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{rail || chapters ? 'Главы' : t('Таймкоды')}</span>
          {(rail || chapters) && <small className="chapter-count">{codes.length}</small>}
        </div>
        {total > 0 && (
          <span className="chapter-header-clock" style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'var(--color-text-3)' }}>
            {clock(at)} / {clock(total)}
          </span>
        )}
        {chapters && <div className="chapter-header-modes">
          <Segmented variant="filter" value={chapters.mode} onChange={value => { setEditingTime(null); if (!chapters.saving) chapters.select(value as 'text' | 'slides') }}
            items={[{id:'slides',label:'По слайдам'},{id:'text',label:'По тексту'}]} />
        </div>}
      </div>
      {chapters && !chapters.available && <button type="button" className="transcription-rail-action" disabled={chapters.saving} onClick={chapters.generate}><OpticalText as="iskra-button-label">Создать главы {chapters.mode === 'slides' ? 'по слайдам' : 'по тексту'}</OpticalText></button>}
      <ScrollFade maxHeight="100%" fadeHeight={14} style={{ flex:1,minHeight:0 }}>
        {codes.map((tc, i) => {
          const isActive = i === active && total > 0
          return (
            <div key={i} className="editor-delete-row" style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: 4, borderRadius: 12,
              background: isActive ? 'var(--color-green-soft)' : 'transparent',
              transition: 'background 0.22s',
            }}>
              {/* Время у левого края; при наведении на строку поверх него — ▶.
                  Править время — двойным кликом или правой кнопкой: поле под
                  кнопкой получает фокус, и ▶ уходит, пока идёт правка. */}
              <span className="chapter-time"
                onContextMenu={e => {
                  if ((rail?.saving || chapters?.saving)) return
                  e.preventDefault()
                  const input = e.currentTarget.querySelector('input')
                  input?.focus(); input?.select()
                }}>
                <input
                  aria-label={'Время главы '+(i+1)} disabled={(rail?.saving || chapters?.saving)}
                  value={editingTime === i ? tc.time : clock(tc.seconds)}
                  onFocus={() => {
                    setEditingTime(i)
                    timeBefore.current = tc.seconds
                    if (tc.time !== clock(tc.seconds)) patch(i, { time: clock(tc.seconds) })
                  }}
                  inputMode="numeric"
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  onChange={e => {
                    const time = maskChapterClock(e.target.value, withHours)
                    patch(i, { time, seconds: clockToSeconds(time) })
                  }}
                  onBlur={() => {
                    setEditingTime(null)
                    // Стёрли всё и ушли — возвращаем прежнее время, а не 00:00.
                    const restored = tc.time.trim() ? codes : codes.map((c, j) => (j === i ? { ...c, seconds: timeBefore.current } : c))
                    onChange(sortCodes(restored.map(c => ({ ...c, time: clock(c.seconds) }))))
                  }}
                  placeholder="00:00"
                  className="chapter-time-input"
                  // background: transparent — без фиолетовой рамки фокуса, как у названия главы
                  style={{ background: 'transparent' }}
                />
                <button className="chapter-play"
                  onClick={e => {
                    window.clearTimeout(seekTimer.current)
                    if (e.detail > 1) return
                    // detail 0 — нажатие с клавиатуры: двойного не будет, перематываем сразу.
                    if (e.detail === 0) { onSeek?.(tc.seconds); return }
                    seekTimer.current = window.setTimeout(() => onSeek?.(tc.seconds), 250)
                  }}
                  onDoubleClick={e => {
                    window.clearTimeout(seekTimer.current)
                    if ((rail?.saving || chapters?.saving)) return
                    const input = e.currentTarget.parentElement?.querySelector('input')
                    input?.focus(); input?.select()
                  }}
                  disabled={!onSeek}
                  aria-label={t('Перейти к главе')}
                  title={t('Перейти к главе')}
                >
                  <Play size={12} fill="currentColor" />
                </button>
              </span>
              <div style={{flex:1,minWidth:0}}><span className="transcript-line-text chapter-title" data-text={tc.label + ' '}>
                <FadeText lines={2} fadeMode="last-line">{tc.label || t('Название главы')}</FadeText>
                <textarea rows={1} ref={el => { rowRefs.current[i] = el }}
                  aria-label={'Название главы '+(i+1)} disabled={(rail?.saving || chapters?.saving)}
                  value={tc.label} onFocus={e => { e.currentTarget.dataset.original = e.currentTarget.value }}
                  onBlur={e => { const before = e.currentTarget.dataset.original ?? tc.label; const after = sentenceTitle(e.currentTarget.value); if (after !== tc.label) patch(i, {label:after}); chapters?.corrected?.(before, after) }}
                  onChange={e => patch(i, { label: e.target.value })}
                  placeholder={t('Название главы')} />
              </span>
              </div>
              <button className="editor-delete-action"
                aria-label={'Удалить главу '+(i+1)} title={t('Удалить')}
                disabled={(rail?.saving || chapters?.saving)} onClick={() => onChange(codes.filter((_, j) => j !== i))}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )
        })}

        {codes.length === 0 && bulk === null && (
          <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: 12, lineHeight: 1.5, color: 'var(--color-muted)' }}>
            {t('Смотрите запись и жмите «Таймкод» — глава встанет на текущей секунде ролика')}
          </div>
        )}

        {bulk !== null && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <textarea
              autoFocus
              value={bulk}
              onChange={e => setBulk(e.target.value)}
              placeholder={`0:00 ${t('Интро')}\n2:15 ${t('Новые слова')}\n12:30 ${t('Разбор')}`}
              rows={6}
              style={{ ...inputSt, resize: 'none', lineHeight: 1.5, fontVariantNumeric: 'tabular-nums' }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button data-hover="layer" onClick={() => setBulk(null)}
                style={btn('S', 'secondary')}>
                <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
              </button>
              <button data-hover="layer" onClick={applyBulk}
                style={btn('S', 'primary', { flex: 1, background: 'var(--color-green-soft)', color: 'var(--color-green-text)' })}>
                <OpticalText as="iskra-button-label">{t('Добавить')}</OpticalText>
              </button>
            </div>
          </div>
        )}
      </ScrollFade>

      {transcriptionAction}
      <div style={{ display: 'flex', gap: 6 }}>
        <button disabled={(rail?.saving || chapters?.saving)}
          onClick={addHere}
          className="rail-tone-btn" data-tone="green"
          style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            height: 'var(--rail-control-h, 40px)', padding: '0 12px', borderRadius: 12, border: 'none', cursor: 'pointer',
            background: 'var(--color-green-soft)', color: 'var(--color-green-text)',
            fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
          }}
        >
          <Plus size={16} /> {t('Таймкод')}
          <span style={{ fontVariantNumeric: 'tabular-nums', opacity: 0.75 }}>{clock(at)}</span>
        </button>
        <button disabled={(rail?.saving || chapters?.saving)}
          onClick={() => setBulk(bulk === null ? '' : null)}
          title={t('Вставить списком')} aria-label={t('Вставить списком')}
          className="rail-icon-btn"
          style={{
            width: 'var(--rail-control-h, 40px)', height: 'var(--rail-control-h, 40px)', flexShrink: 0,
            borderRadius: 12, cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <ListPlus size={16} />
        </button>
      </div>
    </div>
  )
}

/** План монтажа сохранённой расшифровки — только если она от этой же записи. */
function montagePlan(lesson: CELesson) {
  const transcript = lesson.transcript
  // Паузы разбора + монтаж записи (подрезка, вырезки) — как у ученика.
  return mergePlan(transcript && transcript.source === (lesson.videoUrl?.trim() || '') ? playbackPlan(transcript.montage) : undefined, editFor(lesson))
}

export function CenterRecording({
  lesson, verifiedCopy, confirmedRecording, onUpdate, onSaveTranscript, onSaveChapters, onSaveLink, saveUnavailable, courseKey, courseTitle, published, loading, linesSlot, trend, preview = false, subject = '', recapCourse,
}: {
  lesson: CELesson
  verifiedCopy?: RecordingCopy
  confirmedRecording?: CourseContentSnapshot['lessons'][number]
  /** Предмет курса — словарь расшифровки этого предмета. */
  subject?: string
  /** Название курса — подпись задания в виджете очереди расшифровки. */
  courseTitle?: string
  /** «Предпросмотр»: плеер пропускает вырезанное и ускоряет тихое — как у ученика. */
  preview?: boolean
  /** Курс для итогов урока: язык и предмет набора карточек, ученики курса. */
  recapCourse?: Omit<RecapCourseCtx, 'ownerId'>
  /** Уроки курса с итогами монтажа — динамика во вкладке «Итоги». */
  trend?: { id: string; title: string; current?: boolean; stats?: LessonStatsSummary }[]
  /** Слот в левой рельсе: реплики стоят там, а не под плеером. */
  linesSlot?: HTMLElement | null
  onSaveTranscript: (lesson: CELesson) => Promise<boolean>
  onSaveChapters: (variants: ChapterVariants) => Promise<boolean>
  onSaveLink: (url: string) => Promise<boolean>
  saveUnavailable?: string
  courseKey: string
  loading: boolean
  published: boolean
  onUpdate: (updated: CELesson) => void
}) {
  const t = useT()
  const owner = useTranscriptionOwner()
  const transcription = useFeature('transcription')
  const [linkMode, setLinkMode] = useState(false)

  // ── Итоги урока из расшифровки (концепт B) ────────────────────────────────
  // Вход здесь и кнопка в окне монтажа ведут в один черновик (useLessonRecap).
  // Собираются по СОХРАНЁННОЙ расшифровке: её читает функция lesson-recap.
  const recapOn = useRecapAvailable()
  const driveCopy = useLessonDriveCopy(lesson.persistedShortId, lesson.videoUrl)
  const remuxCopy = useLessonRemuxCopy(lesson.persistedShortId, lesson.videoUrl)
  // A Save may observe completion before the next polling tick. Keep the
  // same transcription component mounted while the URL changes in React.
  const copy = verifiedCopy && verifiedCopy.lesson === (lesson.persistedShortId ?? lesson.id) && verifiedCopy.to === lesson.videoUrl
    ? verifiedCopy : recordingCopy(driveCopy, lesson.persistedShortId, lesson.videoUrl) ?? remuxCopy
  const copiedFrom = copy?.to === lesson.videoUrl ? copy?.from : undefined
  const storedTranscript = lesson.transcript && copiedSource(lesson.transcript, copiedFrom, lesson.videoUrl?.trim() ?? '')
  const savedTranscript = !!storedTranscript?.segments.length && storedTranscript.source === (lesson.videoUrl?.trim() || '')
  const recap = useLessonRecap(recapOn && savedTranscript && owner ? lesson.persistedShortId ?? lesson.id : undefined, recapCourse?.lang ?? '', recapOn)
  const [recapSignal, setRecapSignal] = useState(0)
  const [recapToast, setRecapToast] = useState<{ published: RecapPublished; skipped: string[] } | null>(null)
  const latestLesson = useRef(lesson)
  latestLesson.current = lesson
  const recapControl: RecapControl | undefined = recapOn && savedTranscript && owner && recapCourse ? {
    row: recap.row, busy: recap.busy, loading: recap.loading, error: recap.error,
    build: recap.build, rebuild: recap.rebuild, save: recap.save, dismissError: recap.dismissError,
    costNote: '≈ 10 ₽ · около 40 секунд',
    apply: async draft => {
      const row = recap.row
      if (!row) return false
      recap.flush()
      try {
        const res = await applyRecap(latestLesson.current, row, draft, { ...recapCourse, ownerId: owner })
        onUpdate(res.lesson)
        recap.setRow({ ...row, draft, status: 'published', published: res.published })
        setRecapToast({ published: res.published, skipped: res.skipped })
        return true
      } catch (e) {
        console.error('lessonRecap: apply', e)
        setRecapToast({ published: { at: new Date().toISOString() }, skipped: ['Итоги не разложились. Попробуйте ещё раз.'] })
        return false
      }
    },
  } : undefined
  const recapCard = recapOn && savedTranscript && recapControl ? <RecapEntryCard row={recap.row} busy={recap.busy === 'all'} loading={recap.loading} canBuild={savedTranscript}
    onOpen={() => setRecapSignal(n => n + 1)}
    onBuild={() => { recap.build(['summary', 'questions', 'cards', 'hw', 'note']); setRecapSignal(n => n + 1) }} /> : null
  const recapToastNode = recapToast && recap.row ? <RecapAppliedToast published={recapToast.published} skipped={recapToast.skipped}
    hwAssigned={lesson.hwDate} coursePublished={published} onClose={() => setRecapToast(null)}
    onUndo={async part => {
      const row = recap.row
      if (!row) return
      const res = await undoRecapPart(latestLesson.current, row, part)
      onUpdate(res.lesson)
      recap.setRow({ ...row, published: res.published, status: res.published ? 'published' : 'ready' })
      setRecapToast(tt => tt && { ...tt, published: res.published ?? { at: tt.published.at } })
    }} /> : null
  // Крестик взводится первым нажатием: вторым уходит запись вместе с главами и
  // расшифровкой — часы разбора не должны пропадать от промаха мышью.
  const [removeArmed, setRemoveArmed] = useState(false)

  // Плеер прямо в редакторе: главу ставят с текущей секунды ролика, а не
  // переписывают время из соседнего окна. Прогресс просмотра учителя никуда не
  // пишется — плееру нужен только неизменный стартовый объект (иначе он на
  // каждый ре-рендер сбрасывал бы своё состояние).
  const [localFile, setLocalFile] = useState<File | null>(null)
  const [localUrl, setLocalUrl] = useState('')
  useEffect(() => {
    if (!localFile) return
    const url = URL.createObjectURL(localFile)
    setLocalUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [localFile])
  // Файл с компьютера при ссылке — тот же ролик: учитель смотрит и ставит главы
  // по нему (Google Диск в iframe не перематывается), ученики — по ссылке.
  // media_sync_finish already wrote the URL. Switching playback is not an
  // editor edit: do not arm autosave or remount an in-flight transcription.
  const playbackUrl = copy?.to ?? lesson.videoUrl
  const linkSource = useMemo(() => parseVideoSource(playbackUrl), [playbackUrl])
  const driveFile = isDriveFileLink(lesson.videoUrl)
  const source = useMemo(() => localFile && localUrl ? { kind: 'file' as const, url: localUrl } : linkSource,
    [localFile, localUrl, linkSource])
  const localInput = useRef<HTMLInputElement>(null)
  // Ссылку сменили на другую — прикреплённый файл был от прежней записи.
  // Первая ссылка к уже открытому файлу (запись без ссылки) его сохраняет.
  const linkedUrl = useRef(lesson.videoUrl)
  useEffect(() => {
    if (linkedUrl.current && lesson.videoUrl !== linkedUrl.current && linkedUrl.current !== copiedFrom) setLocalFile(null)
    linkedUrl.current = lesson.videoUrl
  }, [lesson.videoUrl, copiedFrom])
  // Ссылка на облачный диск — показываем бренд-логотип и название (приписку).
  const disk = useMemo(() => detectDisk(lesson.videoUrl), [lesson.videoUrl])
  const playerRef = useRef<LessonVideoHandle>(null)
  const startWatch = useRef(emptyWatch()).current
  const [at, setAt] = useState(0)
  const [total, setTotal] = useState(0)
  const codes = useMemo(() => lesson.timecodes ?? [], [lesson.timecodes])

  // ── Монтаж записи: шаг перед разбором (концепт стр. 34, вариант A) ────────
  // Склейка, подрезка и вырезки — правило плеера в lessons.content.edit.
  const savedEdit = editFor(lesson)
  const playbackClips = playerClips(savedEdit)?.map((clip, index) =>
    index === 0 && copy && clip.url === copy.from ? { ...clip, url: copy.to } : clip)
  const [probed, setProbed] = useState(0)
  useEffect(() => {
    // Длина записи нужна шкале до запуска плеера: метаданные файла, без скачивания.
    if (savedEdit || !source || source.kind !== 'file') return
    let alive = true
    probeDuration(source.url).then(d => { if (alive) setProbed(d) }, () => {})
    return () => { alive = false }
  }, [source, savedEdit])
  const editBase = probed || total
  const edit = savedEdit ?? (lesson.videoUrl && editBase > 0 ? initialEdit(lesson.videoUrl.trim(), editBase) : undefined)
  const montageReady = !!lesson.videoUrl && !!source && ['file', 'youtube', 'rutube'].includes(source.kind)
  // Окно «Монтаж» (концепт стр. 36): работа с дорожкой — в окне, во вкладке — карточка.
  const [montageOpen, setMontageOpen] = useState(false)
  const montagePlayer = useRef<LessonVideoHandle>(null)
  const [montageAt, setMontageAt] = useState(0)
  const onMontage = montageReady && montageOpen
  const openMontage = (student = false) => {
    playerRef.current?.pause()
    setSel(null); setAsStudent(student); setMontageOpen(true)
  }
  const [asStudent, setAsStudent] = useState(false)
  const [sel, setSel] = useState<[number, number] | null>(null)
  const [history, setHistory] = useState<(LessonEdit | undefined)[]>([])
  const [clipMenu, setClipMenu] = useState(false)
  const [clipBusy, setClipBusy] = useState('')
  const [clipError, setClipError] = useState('')
  const firstClips = useRef(clipsKey(savedEdit))
  const clipsChanged = clipsKey(savedEdit) !== firstClips.current
  const updateEdit = (next: LessonEdit) => {
    const previous = editFor(latestLesson.current)
    setHistory(h => [...h.slice(-49), previous])
    onUpdate({ ...latestLesson.current, edit: next })
  }
  const undoEdit = () => {
    const prev = history[history.length - 1]
    setHistory(h => h.slice(0, -1))
    const { edit: _drop, ...rest } = latestLesson.current
    onUpdate(prev ? { ...rest, edit: prev } : { ...rest, edit: { clips: [(editFor(latestLesson.current) ?? edit)!.clips[0]] } })
  }
  const canGlue = linkSource?.kind === 'file' && !localFile
  async function addClipFile(file: File) {
    if (!edit) return
    if (!canGlue) { setClipError('Склеивать можно, когда основная запись — файл (R2 или .mp4).'); return }
    setClipError(''); setClipBusy('Загружаем файл…')
    try {
      const duration = await probeDuration(file)
      const uploaded = await uploadLessonFileToR2(file)
      if (!active.current) return
      if (!uploaded.url) throw new Error()
      const next = appendClipToCurrentRecording(latestLesson.current, edit, uploaded.url, duration)
      if (next) updateEdit(next)
    } catch { if (active.current) setClipError('Не удалось добавить файл. Попробуйте ещё раз.') }
    finally { if (active.current) setClipBusy('') }
  }
  async function addClipLink(url: string) {
    if (!edit) return
    if (!canGlue) { setClipError('Склеивать можно, когда основная запись — файл (R2 или .mp4).'); return }
    if (parseVideoSource(url)?.kind !== 'file') { setClipError('Склеить можно только файл записи (R2 или ссылка на .mp4). Запись с Диска или YouTube загрузите файлом.'); return }
    setClipError(''); setClipBusy('Читаем длину записи…')
    try {
      const duration = await probeDuration(url)
      if (!active.current) return
      const next = appendClipToCurrentRecording(latestLesson.current, edit, url, duration)
      if (!next) return
      updateEdit(next); setClipMenu(false)
    } catch { if (active.current) setClipError('Файл по ссылке не открылся. Проверьте, что он доступен по ссылке.') }
    finally { if (active.current) setClipBusy('') }
  }
  // Разбор склеенной записи: модуль берёт файлы по одному, время — на общей шкале.
  const transcriptionParts = canGlue && savedEdit && savedEdit.clips.length > 1
    ? savedEdit.clips.map((c, i) => ({ url: c.url, offset: clipOffsets(savedEdit)[i], duration: c.duration })) : undefined
  const cutSelection = () => { if (edit && sel) { updateEdit(addCut(edit, sel[0], sel[1])); setSel(null) } }
  useIpadScreenActions(PLATFORM === 'ipad' && onMontage && edit ? [
    { id: 'add', icon: PlusIcon, label: 'Добавить запись', onClick: () => setClipMenu(true), disabled: !canGlue },
    { id: 'cut', icon: Scissors, label: sel ? `Вырезать ${fmtTime(sel[1] - sel[0])}` : 'Вырезать', pressed: !!sel, disabled: !sel, onClick: cutSelection },
    { id: 'preview', icon: Eye, label: 'Как будет', pressed: asStudent, onClick: () => setAsStudent(p => !p) },
  ] : null)

  const fileInput = useRef<HTMLInputElement>(null)
  const active = useRef(true)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  async function addVideo(file?: File) {
    if (!file || uploading || saveUnavailable) return
    setUploading(true)
    setUploadError('')
    try {
      let uploaded: LessonFile
      try {
        uploaded = await uploadLessonFileToR2(file)
      } catch {
        if (active.current && file.size <= 2 * 1024 ** 3) {
          setLocalFile(file)
          setLinkMode(false)
          return
        }
        throw new Error()
      }
      if (!active.current) return
      if (!uploaded.url || !await onSaveLink(uploaded.url)) throw new Error()
      if (active.current) setLinkMode(false)
    } catch {
      if (active.current) setUploadError('Не удалось добавить видео. Попробуйте ещё раз или вставьте ссылку на запись.')
    } finally {
      if (active.current) setUploading(false)
    }
  }
  function removeRecording() {
    setRemoveArmed(false)
    setLocalFile(null)
    // Незавершённую расшифровку этой записи тоже забываем — иначе карточка
    // «Расшифровка урока» продолжала бы ждать удалённый ролик.
    if (owner) localStorage.removeItem('iskra.transcription.job.' + JSON.stringify([owner, JSON.stringify([courseKey, lesson.id])]))
    onUpdate({ ...lesson, videoUrl: undefined, timecodes: undefined, transcript: undefined })
  }
  const canSeek = !!source && ['file','gdrive','youtube','rutube'].includes(source.kind)
  const content = (transcriptionAction: React.ReactNode, rail?: TranscriptRail, chapters?: ChapterControls, status?: TranscriptionStatus) => {
  // Keep TranscriptionAction mounted: switching views must not discard its draft/job.
  // Preview renders the same read-only recording component as LessonPage.
  if (preview) return <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ padding: '18px 16px 22px' }}>
    {source ? <LessonRecordingPreview key={JSON.stringify([lesson.id, source])}
      recordingKey={lesson.id} source={source} title={tc(lesson.title)}
      badge={getSubject(subject) ? <><SubjectMark subject={subject} size={14} />{ICON_GAP}{t(getSubject(subject)!.name)}</> : undefined}
      timecodes={chapters?.codes ?? rail?.draft.timecodes ?? codes} montage={montagePlan(lesson)}
      clips={source.kind === 'file' && !localFile ? playbackClips : undefined} />
      : <p role="status">{t('Запись урока пока недоступна')}</p>}
  </ScrollFade>
  // Во вкладке с карточками инструменты расшифровки живут в карточке «Разбор»,
  // в панели глав — только у записи с диска без плеера (там карточек нет).
  const timecodeRail = (action?: React.ReactNode) => <TimecodeRail rail={rail} chapters={chapters} transcriptionAction={action}
    codes={chapters?.codes ?? rail?.draft.timecodes ?? codes} at={at} total={total}
    onChange={timecodes => chapters ? chapters.change(timecodes) : rail ? rail.change({...rail.draft, timecodes}) : onUpdate({...lesson, timecodes})}
    onSeek={canSeek ? seconds => playerRef.current?.playFrom(seconds) : undefined} />
  const timecodePanel = timecodeRail(transcriptionAction)
  // Итоги разбора для карточки: слова, паузы, голоса.
  const reviewStats: ReviewStats | undefined = rail ? (() => {
    const tr = rail.draft.transcript
    const quiet = tr.montage?.quiet ?? []
    return {
      words: tr.segments.reduce((n, seg) => n + (seg.text.match(/\S+/g)?.length ?? 0), 0),
      pauses: quiet.length, pauseTime: quiet.reduce((a, q) => a + q.end - q.start, 0),
      voices: tr.speakers?.length ?? new Set(tr.segments.map(seg => seg.speaker ?? 'v1')).size,
    }
  })() : undefined
  const montageLocked = !montageReady ? (linkSource?.kind === 'iframe'
    ? 'Монтаж — для файла записи, YouTube и RuTube. Запись с Диска загрузите файлом.' : 'Монтаж недоступен для этой ссылки.') : undefined
  const stageCards = <div className="rmc-stage-cards">
    <MontageCard edit={montageReady ? edit : undefined} locked={montageLocked}
      note={montageReady && !edit ? 'Запустите запись — появится шкала монтажа.' : undefined}
      onOpen={() => openMontage()} onStudent={() => openMontage(true)} />
    {status && <ReviewCard status={status} stats={reviewStats} tools={status.state === 'ready' ? transcriptionAction : undefined}
      length={edit && montageReady ? (keptDuration(edit) < editTotal(edit) - 0.5 ? fmtTime(keptDuration(edit)) + ' после монтажа' : fmtTime(editTotal(edit))) : undefined}
      stale={clipsChanged && !!lesson.transcript} />}
  </div>
  if (lesson.videoUrl || localFile) {
    // Строка ссылки стоит над плеером, а не на всю ширину: главы справа
    // поднимаются до верха вкладки и показывают больше пунктов.
    // Высота строки одна во всех режимах (ссылка / правка / «удалить?») —
    // 40 по кнопке M: при переключении плеер под строкой не сдвигается.
    const linkRow = (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 40, flexShrink: 0, position: 'relative' }}>
        {/* В правке значок уступает место полю ссылки. */}
        {!linkMode && <div style={{ width: 30, height: 30, borderRadius: 9, background: disk ? 'var(--color-bg-3)' : 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--color-text-3)' }}>
          {disk
            ? <DiskLogo provider={disk.id} size={16} />
            : <Video size={14} style={{ color: 'var(--color-green-text)' }} />}
        </div>}
        {linkMode ? (
          <RecordingInlineEdit initialUrl={lesson.videoUrl ?? ''} onSave={onSaveLink}
            onClose={() => { setLinkMode(false); setUploadError('') }} unavailable={saveUnavailable}
            onPickFile={file => void addVideo(file)} uploading={uploading} uploadError={uploadError} />
        ) : removeArmed ? (
          <>
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
              {t('Удалить запись и главы?')}
            </span>
            <button data-hover="layer" type="button" onClick={() => setRemoveArmed(false)} style={{ ...btn('M', 'secondary'), flexShrink: 0 }}><OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText></button>
            <button data-hover="layer" type="button" autoFocus onClick={removeRecording}
              style={{ ...btn('M', 'secondary'), flexShrink: 0, background: 'var(--color-red-soft)', color: 'var(--color-red-text)' }}>
              <Trash2 size={14} /> <OpticalText as="iskra-button-label">{t('Удалить')}</OpticalText>
            </button>
          </>
        ) : (<>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
          <span style={{ fontSize: 13, color: 'var(--color-text-3)', minWidth: 0, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
            {lesson.videoUrl || localFile?.name}
          </span>
          {/* С прикреплённым файлом бренд диска уже в значке слева — место чипу файла. */}
          {disk && !localFile && (
            <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px 2px 7px', borderRadius: 999, background: 'var(--color-bg-3)', color: 'var(--color-text-3)' }}>
              <DiskLogo provider={disk.id} size={11} />
              <span style={{ fontSize: 11, fontWeight: 700 }}>{disk.name}</span>
            </span>
          )}
        </div>
        {lesson.videoUrl && (localFile ? (
          <span title={t('Файл с компьютера — для плеера и расшифровки')} style={{ flexShrink: 1, minWidth: 90, maxWidth: 220, display: 'inline-flex', alignItems: 'center', gap: 5, height: 26, padding: '0 4px 0 9px', borderRadius: 999, background: 'var(--color-green-soft)', color: 'var(--color-green-text)' }}>
            <Upload size={12} style={{ flexShrink: 0 }} />
            <span style={{ fontSize: 11, fontWeight: 700, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', ...textFadeStyle }}>{localFile.name}</span>
            <button data-hover="layer" type="button" onClick={() => setLocalFile(null)} aria-label={t('Открепить файл с компьютера')} title={t('Открепить файл')}
              style={{ width: 20, height: 20, borderRadius: 999, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>
              <LoopMarkX size={11} />
            </button>
          </span>
        ) : (<>
          <input ref={localInput} type="file" accept="video/*,audio/*,.mkv" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) setLocalFile(file)
          }} />
          <button data-hover="layer" type="button" onClick={() => localInput.current?.click()}
            title={t('Тот же ролик с компьютера: расшифровка без скачивания с диска, плеер с перемоткой. Ученики смотрят по ссылке.')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--color-text-3)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, flexShrink: 0 }}>
            <Upload size={13} /> <OpticalText as="iskra-button-label">{t('Файл с компьютера')}</OpticalText>
          </button>
        </>))}
        <button data-hover="layer" onClick={() => setLinkMode(true)}
          style={{ fontSize: 12, color: 'var(--color-green-text)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, flexShrink: 0 }}>
          <OpticalText as="iskra-button-label">{t('Изменить')}</OpticalText>
        </button>
        <button data-hover="layer" type="button" onClick={() => setRemoveArmed(true)} title={t('Удалить запись')} aria-label={t('Удалить запись')}
          style={{ width: 28, height: 28, borderRadius: 9, border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-text-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <LoopMarkX size={15} />
        </button>
        </>)}
      </div>
    )
    // Google Диск встраивается страницей /preview (kind 'iframe'), а не заглушкой.
    const diskOnly = !!disk && source?.kind === 'iframe' && !isDriveLink(lesson.videoUrl)
    return (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, padding: '18px 16px 22px 16px' }}>
        {diskOnly && linkRow}
        {diskOnly ? (
          // Диск, который не встраивается в iframe (Яндекс, Dropbox, OneDrive,
          // Облако Mail.ru, MEGA): плеера и таймкодов нет — ученик открывает
          // запись по ссылке. Google Диск сюда не попадает (isDriveLink).
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center', maxWidth: 380 }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--color-bg-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}>
                <DiskLogo provider={disk.id} size={30} />
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-muted)' }}>
                {t('Запись на диске не встраивается в плеер — ученик откроет её в новой вкладке. Таймкоды здесь недоступны.')}
              </div>
              <a data-hover="link" href={lesson.videoUrl} target="_blank" rel="noopener noreferrer"
                style={{ ...btn('M', 'secondary'), textDecoration: 'none' }}>
                <ExternalLink size={14} /> {t('Открыть запись')}
              </a>
              {recapCard}
              {rail && (linesSlot ? createPortal(<RecordingLines rail={rail} fill at={at} onSeek={canSeek ? seconds => playerRef.current?.playFrom(seconds) : undefined}/>, linesSlot) : <RecordingLines rail={rail} at={at} onSeek={canSeek ? seconds => playerRef.current?.playFrom(seconds) : undefined}/>)}
              {rail || chapters ? timecodePanel : transcriptionAction}
            </div>
          </div>
        ) : (
        // Прокрутка режет всё за своими краями, а тень плеера (--shadow-4)
        // выходит на ~28px вбок и ~50px вниз. Поэтому область растянута
        // на поля колонки и возвращает их внутренним отступом: раскладка
        // стоит на месте, а тени есть куда лечь.
        // Снизу область уходит ещё и в нижнее поле страницы (центр «Записи»
        // для этого опущен на RECORDING_BLEED, а .recording-workspace его
        // возвращает): карточка глав кончается на одной линии с рельсой
        // реплик и списком уроков, а тени остаётся место под ней.
        <ScrollFade overlayScrollbar maxHeight="100%" style={{flex:1,minHeight:0,margin:`-12px -16px ${-22 - RECORDING_BLEED}px ${-16 - RECORDING_SIDE_BLEED}px`}}
          scrollStyle={{height:'100%',boxSizing:'border-box',padding:`12px 16px ${RECORDING_BLEED}px ${16 + RECORDING_SIDE_BLEED}px`}}>
        <div className="recording-player-layout" style={{ '--recording-player-max-width': PLAYER_MAX_W, flex: 'none', display: 'flex', alignItems: 'stretch', gap: 14 } as React.CSSProperties}>
          <div style={{ flex: 1, minWidth: 0, maxWidth: PLAYER_MAX_W, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {source ? (
              <>
                <LessonVideoPlayer
                  key={JSON.stringify([playbackUrl, localUrl])}
                  ref={playerRef}
                  source={source}
                  title={tc(lesson.title)}
                  timecodes={chapters?.codes ?? codes}
                  initialWatch={startWatch}
                  onPersist={() => {}}
                  onTime={(s, d) => { setAt(s); setTotal(d) }}
                  clips={canGlue ? playbackClips : undefined}
                />
                {/* У Диска нет внешнего API: если файл не расшарен, его страница
                    /preview сама покажет «Нет доступа» внутри iframe, и перехватить
                    это снаружи нельзя (другой домен). Поэтому не ловим ошибку, а
                    заранее подсказываем учителю единственную её причину — так ему
                    не нужно гадать по чужой заглушке. */}
                {linkSource?.kind === 'iframe' && isDriveLink(linkSource.url) && (
                  <div style={{
                    display: 'flex', alignItems: 'flex-start', gap: 8, padding: '9px 12px',
                    borderRadius: 12, background: 'var(--color-bg-2)',
                    border: '1px solid var(--color-border-soft)',
                    fontSize: 12, lineHeight: 1.45, color: 'var(--color-text-3)',
                  }}>
                    {driveFile
                      ? <span className="rec-cloud" data-tone={!driveCopy || driveCopy.status === 'confirmed' || driveCopy.status === 'copying' ? 'busy' : driveCopy.status === 'applied' ? 'ok' : 'bad'}
                          aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}>
                          <Cloud size={14} />
                          <span className="rec-cloud-dot" />
                        </span>
                      : <Info size={14} style={{ flexShrink: 0, marginTop: 1, color: 'var(--color-text-3)' }} />}
                    {driveFile ? (
                      <span role="status">
                        {!driveCopy || driveCopy.status === 'confirmed' || driveCopy.status === 'copying'
                          ? <>{t('Копируем в хранилище Искры… Пока копия не готова, ученик смотрит запись на Диске. Доступ на Диске: ')}<b style={{ color: 'var(--color-text-2)' }}>{t('«Все, у кого есть ссылка»')}</b>.</>
                          : driveCopy.status === 'applied'
                            ? t('Готово: запись в хранилище Искры, просмотр засчитывается. Обновите страницу, чтобы открыть её в своём плеере.')
                            : <>{t('Не удалось перенести запись с Диска')}{driveCopy.error ? `: ${driveCopy.error}` : ''}. {t('Поставьте доступ ')}<b style={{ color: 'var(--color-text-2)' }}>{t('«Все, у кого есть ссылка»')}</b>{t(' и сохраните ссылку ещё раз.')}</>}
                      </span>
                    ) : (
                    <span>
                      {t('Видео с Google Диска играет в плеере Google, без ускорения и таймкодов. Для своего плеера загрузите файл записи кнопкой «Файл». Если вместо записи — «Нет доступа», поставьте на Диске доступ ')}
                      <b style={{ color: 'var(--color-text-2)' }}>{t('«Все, у кого есть ссылка»')}</b>.
                    </span>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div style={{
                flex: 1, borderRadius: 24, border: '1.5px solid transparent', background: 'var(--color-bg-3)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24, textAlign: 'center',
              }}>
                <Video size={24} style={{ color: 'var(--color-muted)' }} />
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('Ссылку не удалось разобрать')}</div>
                <div style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Предпросмотра нет — таймкоды справа можно проставить вручную')}</div>
              </div>
            )}
          </div>
          {timecodeRail()}
        </div>
        {/* Сразу под видео — действия монтажа и разбора; служебная ссылка ниже. */}
        <div className="recording-under" style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
          {stageCards}
          {linkRow}
          {localFile && !lesson.videoUrl && <small role="status">Видео открыто с компьютера. Текст и главы можно сохранить в уроке. Чтобы ученики могли смотреть запись, добавьте ссылку через «Изменить».</small>}
          {localFile && lesson.videoUrl && <small role="status">{t('Плеер и расшифровка берут файл с компьютера — скачивать с диска не нужно. Ученики смотрят запись по ссылке.')}</small>}
          {recapCard}
          {rail && (linesSlot ? createPortal(<RecordingLines rail={rail} fill at={at} onSeek={canSeek ? seconds => playerRef.current?.playFrom(seconds) : undefined}/>, linesSlot) : <RecordingLines rail={rail} at={at} onSeek={canSeek ? seconds => playerRef.current?.playFrom(seconds) : undefined}/>)}
        </div>
        </ScrollFade>
        )}
        <AnimatePresence>{onMontage && edit && source && <Modal key="montage" width={1240} padding={20} onClose={() => { setMontageOpen(false); setSel(null); setAsStudent(false) }}
          title="Монтаж записи" subtitle={`${fmtTime(editTotal(edit))} → ${fmtTime(keptDuration(edit))} у ученика`}
          icon={<span className="rmc-card-mark is-purple"><Clapperboard size={17} /></span>}
          footer={<div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 20px 18px' }}>
            <button data-hover="layer" type="button" style={btn('M', 'primary')} onClick={() => { setMontageOpen(false); setSel(null); setAsStudent(false) }}><Check size={15} /><OpticalText as="iskra-button-label">{t('Готово')}</OpticalText></button>
          </div>}>
          <div className="rmc-window">
            <div className="rmc-window-top">
              <LessonVideoPlayer key={'montage' + JSON.stringify([lesson.videoUrl, localUrl])} ref={montagePlayer} source={source} title={tc(lesson.title)}
                timecodes={[]} initialWatch={startWatch} onPersist={() => {}} onTime={s => setMontageAt(s)}
                clips={canGlue ? playbackClips : undefined} montage={asStudent ? montagePlan(lesson) : undefined} />
              <RecordingClipsCard edit={edit} busy={clipBusy} menu={clipMenu} onMenu={open => { setClipMenu(open); setClipError('') }}
                error={clipError || (clipsChanged && lesson.transcript ? 'Записи изменились после разбора — запустите расшифровку заново, чтобы текст и паузы легли на новую шкалу.' : !canGlue ? 'Подрезать и вырезать можно и здесь. Склеить несколько записей — когда основная запись лежит файлом (R2 или .mp4).' : '')}
                onMove={(from, to) => updateEdit(moveClip(edit, from, to))} onRemove={index => updateEdit(removeClip(edit, index))}
                onAddFile={file => void addClipFile(file)} onAddLink={url => void addClipLink(url)} />
            </div>
            <MontageStrip edit={edit} at={montageAt} preview={asStudent} onPreview={setAsStudent} sel={sel} onSel={setSel}
              onChange={updateEdit} canUndo={history.length > 0} onUndo={undoEdit}
              onSeek={seconds => montagePlayer.current?.seekPaused(seconds)} onPlay={seconds => montagePlayer.current?.playFrom(seconds)}
              onAdd={() => { if (canGlue) setClipMenu(true); else setClipError('Склеивать можно, когда основная запись — файл (R2 или .mp4).') }} />
          </div>
        </Modal>}</AnimatePresence>
      </div>
    )
  }

  if (linkMode) return <RecordingLinkForm initialUrl={lesson.videoUrl ?? ''} onSave={onSaveLink}
    onClose={() => setLinkMode(false)} unavailable={saveUnavailable} />

  // Записи нет: на месте плеера — приёмник (ссылка, файл, перетаскивание),
  // справа место глав, ниже карточки этапов ждут запись (концепт стр. 36, шаг 1).
  return (
    <ScrollFade overlayScrollbar maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ padding: '18px 16px 22px' }}>
    <div className="recording-player-layout" style={{ '--recording-player-max-width': PLAYER_MAX_W, display: 'flex', alignItems: 'stretch', gap: 14 } as React.CSSProperties}>
    <div onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDrop={e => { const file = e.dataTransfer.files?.[0]; if (file) { e.preventDefault(); void addVideo(file) } }}
      style={{ flex: 1, minWidth: 0, maxWidth: PLAYER_MAX_W, aspectRatio: '16 / 9', minHeight: 280, boxSizing: 'border-box', borderRadius: 24, border: '1.5px solid transparent', background: 'var(--color-bg-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Video size={26} style={{ color: 'var(--color-green-text)' }} />
        </div>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>{t('Добавьте запись урока')}</div>
          <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('После созвона — вставьте ссылку RuTube, YouTube или на диск')}</div>
          <div style={{ display: 'flex', gap: 10, marginTop: 6, color: 'var(--color-muted)', opacity: 0.55, justifyContent: 'center' }}>
            {(['googledrive', 'yandexdisk', 'dropbox', 'onedrive', 'mailru', 'mega'] as const).map(p => (
              <DiskLogo key={p} provider={p} size={16} />
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button data-hover="layer" disabled={uploading} onClick={() => setLinkMode(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 22px', borderRadius: 14, border: 'none', background: 'var(--color-green-soft)', color: 'var(--color-green-text)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            <Link2 size={14} /> <OpticalText as="iskra-button-label">{t('Вставить ссылку')}</OpticalText>
          </button>
          <input ref={fileInput} type="file" accept="video/mp4,video/webm,video/quicktime,.m4v,.ogv" hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            void addVideo(file)
          }} />
          <button data-hover="layer" disabled={uploading || !!saveUnavailable} title={saveUnavailable} onClick={() => fileInput.current?.click()} style={btn('M', 'secondary')}>
            <Upload size={14} /> <OpticalText as="iskra-button-label">{uploading ? 'Загружаем видео…' : t('Загрузить файл')}</OpticalText>
          </button>
        </div>
        {uploadError && <p role="alert">{uploadError}</p>}
        <div style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('Или перетащите файл записи сюда')}</div>
      </div>
    </div>
    <div className="rmc-card" style={{ width: 320, maxWidth: '100%', flexShrink: 0, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <ListVideo size={20} style={{ color: 'var(--color-text-3)' }} />
      <strong style={{ fontSize: 14, color: 'var(--color-text)' }}>{t('Глав пока нет')}</strong>
      <p className="rmc-card-note">{t('Появятся после разбора записи. Или ставьте их сами кнопкой «Таймкод».')}</p>
    </div>
    </div>
    <div className="rmc-stage-cards" style={{ marginTop: 12 }}>
      <MontageCard locked={t('Появится, когда добавите запись')} onOpen={() => {}} onStudent={() => {}} />
      {transcription && <ReviewCard locked={t('Нужна запись урока')} />}
    </div>
    </ScrollFade>
  )
  }

  return (
    <div className="recording-workspace" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingBottom: RECORDING_BLEED }}>
      {loading || !transcription || (linkMode && !lesson.videoUrl && !localFile) ? content(null) : <TranscriptionAction copiedFrom={copiedFrom} confirmedRecording={confirmedRecording} trend={trend} subject={termsSubject(subject)} lessonTitle={lesson.title} courseTitle={courseTitle} lessonText={[lesson.description, lesson.theory, ...(lesson.timecodes ?? []).map(c => c.label)].filter(Boolean).join('\n')} owner={owner} lessonKey={JSON.stringify([courseKey,lesson.id])} source={lesson.videoUrl ?? ''} parts={transcriptionParts} file={lesson.videoUrl ? null : localFile} localFile={lesson.videoUrl ? localFile : null} published={published}
        existing={savedTranscript && storedTranscript ? { transcript: storedTranscript, timecodes: codes } : undefined}
        recap={recapControl} recapSignal={recapSignal}
        chapterVariants={lesson.chapterVariants} existingChapters={codes}
        onApplyChapters={onSaveChapters}
        onApply={({ transcript, timecodes }, chapterVariants) => onSaveTranscript({ ...lesson, videoUrl: transcript.source, transcript, timecodes, chapterVariants })}>{content}</TranscriptionAction>}
      {!preview && recapToastNode}
    </div>
  )
}

// ─── CENTER: Lesson content tab ───────────────────────────────────────────────

type FileSlot = 'workbook' | 'notebook' | 'materials'

/** Заголовки алертов «убрано только в редакторе» (lib/lessonHeldFiles). */
const HELD_PART_TITLE: Record<HeldPart, string> = {
  'timecodes': 'Главы записи убраны только в редакторе.',
  'test_tasks': 'Задания теста убраны только в редакторе.',
  'content.paragraphs': 'Конспект убран только в редакторе.',
  'content.transcript': 'Расшифровка убрана только в редакторе.',
  'content.selfCheck': '«Проверь себя» убрано только в редакторе.',
  'content.cardSetId': 'Карточки к уроку убраны только в редакторе.',
  'content.cardGroupId': 'Группа карточек убрана только в редакторе.',
  'content.edit': 'Монтаж записи убран только в редакторе.',
}

const FILE_CARDS: Array<{ slot: FileSlot; Icon: React.ElementType; label: string; multiple?: boolean }> = [
  { slot: 'workbook',  Icon: NotebookPen, label: 'Рабочая тетрадь' },
  { slot: 'notebook',  Icon: FileText,    label: 'Конспект' },
  { slot: 'materials', Icon: FolderOpen,  label: 'Материалы', multiple: true },
]

/** Чип действия под карточкой файла («Файл» / «Ссылка»). active — поле ссылки открыто. */
function chipSt(active: boolean): React.CSSProperties {
  return {
    display: 'inline-flex', alignItems: 'center', gap: 3,
    padding: '3px 9px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
    fontSize: 10.5, fontWeight: 600,
    background: active ? 'var(--color-green-soft)' : 'var(--color-bg-3)',
    color: active ? 'var(--color-green-text)' : 'var(--color-text-3)',
  }
}

/** Файлы слота: у «Материалов» их сколько угодно, у остальных — один. */
function slotFiles(files: LessonFiles | undefined, slot: FileSlot): LessonFile[] {
  if (!files) return []
  if (slot === 'materials') return files.materials ?? []
  const one = files[slot]
  return one ? [one] : []
}

/** Положить файлы в слот. Одиночный слот заменяется, «Материалы» пополняются. */
function withSlotFiles(files: LessonFiles | undefined, slot: FileSlot, add: LessonFile[]): LessonFiles {
  const base = files ?? {}
  if (slot === 'materials') return { ...base, materials: [...(base.materials ?? []), ...add] }
  return { ...base, [slot]: add[0] }
}

/** Убрать файл из слота по пути объекта. */
function withoutSlotFile(files: LessonFiles | undefined, slot: FileSlot, path: string): LessonFiles {
  const base = { ...(files ?? {}) }
  if (slot === 'materials') {
    const rest = (base.materials ?? []).filter(f => f.path !== path)
    if (rest.length) base.materials = rest; else delete base.materials
    return base
  }
  delete base[slot]
  return base
}

/** Кнопка при картинке конспекта: стрелки и крестик. */
function FigureBtn({ onClick, disabled, title, children }: {
  onClick: () => void
  disabled?: boolean
  title: string
  children: React.ReactNode
}) {
  return (
    <button data-hover="layer" onClick={onClick} disabled={disabled} title={title}
      style={{
        width: 24, height: 24, borderRadius: 8, border: 'none',
        background: 'var(--color-bg-3)', color: 'var(--color-text-3)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1,
      }}
    >
      {children}
    </button>
  )
}

/**
 * Картинка внутри текста конспекта.
 *
 * Стоит между кусками прозы ровно там, где в тексте её маркер, — так учитель
 * видит урок так же, как ученик. Подпись правится на месте (подчёркивание, а не
 * коробка), стрелки двигают картинку на абзац вверх-вниз: строки маркера в
 * блочном редакторе не видно, и переставить её иначе нечем.
 */
function TheoryFigure({
  src, caption, canUp, canDown, onCaption, onMove, onRemove, onReplace,
}: {
  src: string
  caption: string
  canUp: boolean
  canDown: boolean
  onCaption: (v: string) => void
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
  /** Только у 3D-модели: открыть выбор заново. */
  onReplace?: () => void
}) {
  const t = useT()
  const model = isModelRef(src)
  return (
    <div style={{
      display: 'flex', gap: 10, alignItems: 'flex-start',
      padding: 10, borderRadius: 14,
      border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-2)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {model ? (
          // Живая миниатюра, а не сцена с кнопками: редактор — не урок, и
          // крутить модель здесь незачем. Полная сцена — в окне выбора.
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', maxWidth: 520 }}>
            <Model3DThumb src={src} className="m3d-thumb" style={{ width: 132, aspectRatio: '4 / 3', borderRadius: 10, overflow: 'hidden', flex: 'none' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{modelRefLabel(src)}</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.4 }}>
                {t('У ученика здесь живая сцена: вращение, разбор, справка по частям.')}
              </div>
              {onReplace && (
                <button type="button" data-hover="layer" onClick={onReplace}
                  style={{ alignSelf: 'flex-start', marginTop: 2, padding: '5px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', color: 'var(--color-text-3)', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  <OpticalText as="iskra-button-label">{t('Заменить модель')}</OpticalText>
                </button>
              )}
            </div>
          </div>
        ) : (
          <img src={src} alt="" style={{
            display: 'block', width: '100%', maxWidth: 340, borderRadius: 10, background: '#fff',
          }} />
        )}
        <MediaCaptionInput
          value={caption}
          onChange={onCaption}
          placeholder={model ? t('Подпись к модели (необязательно)') : t('Подпись к картинке')}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <FigureBtn onClick={() => onMove(-1)} disabled={!canUp} title={t('Выше на абзац')}>
          <ChevronUp size={14} />
        </FigureBtn>
        <FigureBtn onClick={() => onMove(1)} disabled={!canDown} title={t('Ниже на абзац')}>
          <ChevronDown size={14} />
        </FigureBtn>
        <FigureBtn onClick={onRemove} title={model ? t('Убрать модель') : t('Убрать картинку')}>
          <X size={12} />
        </FigureBtn>
      </div>
    </div>
  )
}

/**
 * Конспект урока: текст с картинками внутри.
 *
 * Место картинки задаёт строка-маркер `![подпись](img:N)` в самом тексте —
 * поэтому схему можно поставить ровно после правила, которое она объясняет.
 * Но маркер как строка нечитаем: учитель видит «![Фразы темы в деле](img:1)», а
 * картинки — отдельной полосой внизу, и собрать урок глазами нельзя. Поэтому
 * текст режется по маркерам: между кусками прозы стоит сама картинка.
 *
 * Куски прозы держим в своём состоянии, а не выводим из `lesson.theory` на
 * каждый ввод: сборка обратно в строку схлопывает хвостовые переводы строки, и
 * пустая строка нового абзаца исчезала бы прямо под руками.
 */
type PatchLesson = (id: string, patch: (lesson: CELesson) => CELesson) => void

function TheoryEditor({
  lesson, onUpdate, onPatchLesson, subject, writingFocus = false, onWritingFocusChange, structureTarget,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  onPatchLesson: PatchLesson
  writingFocus?: boolean
  structureTarget?: HTMLElement | null
  onWritingFocusChange?: (focus: boolean) => void
  /** Предмет курса — с него открывается выбор 3D-модели. */
  subject?: string
}) {
  const t = useT()
  const fileRef = useRef<HTMLInputElement>(null)
  /** Окно выбора модели: 'new' — вставить, ключ — заменить эту. */
  const [modelPicker, setModelPicker] = useState<null | 'new' | string>(null)
  /**
   * «Блоки» — конспект абзацами-блоками (Figma стр. 33), «Текстом» — прежнее
   * поле. Выбор помнит браузер учителя; хранение конспекта одно и то же.
   */
  /**
   * Конспект правится сразу в виде ученика (KonspektRichEditor, Дани 29.11).
   * «Исходник» — прежнее поле с разметкой, спрятан в «⋯» для отладки и
   * авторов, которые пишут разметкой. Хранение одно и то же.
   */
  const [mode, setMode] = useState<'rich' | 'source'>('rich')
  const [moreOpen, setMoreOpen] = useState(false)
  /** Куда встанет картинка/модель из меню блоков; null — в конец (кнопки снизу). */
  const insertAt = useRef<number | null>(null)
  /** Новый маркер (последний абзац) — на место `insertAt`. */
  function placeLast(text: string, at: number | null): string {
    if (at === null) return text
    const blocks = splitBlocks(text)
    const marker = blocks.pop()
    if (marker === undefined) return text
    blocks.splice(Math.min(at, blocks.length), 0, marker)
    return joinBlocks(blocks)
  }
  const theory = lesson.theory ?? ''
  const images = lesson.theoryImages ?? []
  const cut = useMemo(() => cutTheoryAtFigures(theory), [theory])
  const byKey = useMemo(() => new Map(images.map(img => [img.key, img.src])), [images])
  // Картинки, чей маркер из текста пропал: нигде не показываются, но и молча
  // терять их нельзя — учитель их загружал.
  const orphans = orderedTheoryImages(theory, images).filter(p => p.position === null)

  const [segments, setSegments] = useState<string[]>(cut.segments)
  /** Текст, который отправили наверх сами: по нему отличаем чужую правку. */
  const pushed = useRef(theory)
  useEffect(() => {
    if (theory !== pushed.current) {
      pushed.current = theory
      setSegments(cutTheoryAtFigures(theory).segments)
    }
  }, [theory])

  /**
   * Конспект предметного курса, написанный в коде, — в состояние редактора.
   *
   * ПОЧЕМУ ИМЕННО ЗДЕСЬ, А НЕ В ТЯЖЁЛОЙ ДОГРУЗКЕ. Та выполняется только при
   * `heavyPending`, а редактор открывается из черновика localStorage, где этот
   * флаг уже снят. Курс, открытый хоть раз до появления запасного конспекта,
   * оставался с пустым «Конспектом» навсегда — черновик переживает и
   * перезагрузку, и деплой.
   *
   * Текст сразу поднимаем наверх, а не просто показываем: иначе учитель видит
   * конспект, нажимает «Сохранить» — и в БД уезжает пустота.
   */
  useEffect(() => {
    if (theory.trim()) return
    const authored = authoredLesson(lesson.id)
    if (!authored?.paragraphs.length) return
    const built = paragraphsToTheory(authored.paragraphs)
    if (!built.theory.trim()) return
    pushed.current = built.theory
    setSegments(cutTheoryAtFigures(built.theory).segments)
    onUpdate({ ...lesson, theory: built.theory, theoryImages: [...images, ...built.images] })
    // Один раз на урок: дальше текст живёт как обычная правка учителя.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id])

  function pushTheory(next: string) {
    pushed.current = next
    onUpdate({ ...lesson, theory: next })
  }

  function editSegment(i: number, v: string) {
    const next = segments.map((s, idx) => (idx === i ? v : s))
    setSegments(next)
    pushTheory(joinTheoryAtFigures({ segments: next, figures: cut.figures }))
  }

  function add(file: File) {
    const at = insertAt.current
    insertAt.current = null
    optimizePhoto(file)
      .then(url => {
        onPatchLesson(lesson.id, current => {
          const next = appendTheoryImage(current.theory ?? '', current.theoryImages ?? [], url, '')
          return { ...current, theory: placeLast(next.theory, at), theoryImages: next.images }
        })
      })
      .catch(err => { if (err instanceof ImageTooLargeError) void alertDialog({ title: err.message, tone: 'danger' }); else throw err })
  }

  /**
   * 3D-модель — та же «картинка» конспекта, только src у неё `model:…`.
   * theoryToParagraphs кладёт его в paragraph.image, а страница урока по
   * isModelRef рисует сцену вместо <img>. Формат хранения не меняется.
   */
  function addModel(ref: string) {
    const next = appendTheoryImage(theory, images, ref, '')
    const placed = placeLast(next.theory, insertAt.current)
    insertAt.current = null
    pushed.current = placed
    setSegments(cutTheoryAtFigures(placed).segments)
    onUpdate({ ...lesson, theory: placed, theoryImages: next.images })
  }

  function replaceModel(key: string, ref: string) {
    onUpdate({ ...lesson, theoryImages: images.map(img => (img.key === key ? { ...img, src: ref } : img)) })
  }

  function remove(key: string) {
    const next = removeTheoryImage(theory, images, key)
    pushed.current = next.theory
    setSegments(cutTheoryAtFigures(next.theory).segments)
    onUpdate({ ...lesson, theory: next.theory, theoryImages: next.images })
  }

  function move(key: string, dir: -1 | 1) {
    const next = moveTheoryFigure(theory, key, dir)
    pushed.current = next
    setSegments(cutTheoryAtFigures(next).segments)
    onUpdate({ ...lesson, theory: next })
  }

  /** Вернуть «потеряшку» в текст — маркером в самый конец. */
  function restore(key: string) {
    const next = joinTheoryAtFigures({
      segments: [...cut.segments, ''],
      figures: [...cut.figures, { key, caption: '' }],
    })
    pushed.current = next
    setSegments(cutTheoryAtFigures(next).segments)
    onUpdate({ ...lesson, theory: next })
  }

  const placeholder = t('Объяснение темы, правила, таблицы, разбор ошибок. Пустая строка — новый абзац. Это ученик читает на вкладке «Конспект».')
  return (
    <div className="ce-theory-editor" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Подпись поля и переключатель вида — одной строкой, как у других
          полей урока (Label) и переключателей конструктора (Segmented). */}
      <div className="ce-theory-label" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: -2, position: 'relative' }}>
        <div style={{ flex: 1 }}><Label>{t('Конспект')}</Label></div>
        <FigureBtn onClick={() => setMoreOpen(v => !v)} title={t('Ещё')}><MoreHorizontal size={14} /></FigureBtn>
        {moreOpen && (
          <div role="menu" style={{ position: 'absolute', right: 0, top: 30, zIndex: 20, padding: 4, borderRadius: 12, border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-card)', boxShadow: 'var(--shadow-2)' }}>
            <button type="button" role="menuitem" data-hover="layer" onClick={() => { setMode(mode === 'rich' ? 'source' : 'rich'); setMoreOpen(false) }}
              style={{ display: 'block', padding: '7px 12px', border: 'none', borderRadius: 8, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap' }}>
              {mode === 'rich' ? t('Показать исходник (разметка)') : t('Вернуться к виду ученика')}
            </button>
          </div>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) add(f); else insertAt.current = null; e.target.value = '' }}
      />

      {mode === 'rich' ? (
        <Suspense fallback={<div style={{ ...inputSt, minHeight: 140 }} />}>
          <KonspektRichEditor structureTarget={structureTarget} writingFocus={writingFocus} onWritingFocusChange={onWritingFocusChange}
            theory={theory}
            placeholder={placeholder}
            onTheory={next => pushTheory(next)}
            figureSrc={key => byKey.get(key)}
            isModel={src => isModelRef(src)}
            renderModelThumb={src => <Model3DThumb src={src} className="m3d-thumb" style={{ width: 160, aspectRatio: '4 / 3', borderRadius: 10, overflow: 'hidden', flex: 'none' }} />}
            removeFigure={key => remove(key)}
            replaceModel={key => setModelPicker(key)}
            onInsertMedia={(kind, at) => { insertAt.current = at; if (kind === 'image') fileRef.current?.click(); else setModelPicker('new') }}
          />
        </Suspense>
      ) : segments.map((seg, i) => {
        const fig = cut.figures[i]
        const src = fig ? byKey.get(fig.key) : undefined
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <AutoTextarea
              value={seg}
              onChange={v => editSegment(i, v)}
              minHeight={i === 0 ? 96 : 56}
              style={{ lineHeight: 1.6 }}
              placeholder={i === 0
                ? placeholder
                : cut.figures[i - 1] && isModelRef(byKey.get(cut.figures[i - 1].key)) ? t('Текст после модели…') : t('Текст после картинки…')}
            />
            {/* Маркер без картинки не рисуем вовсе: пустая рамка на месте схемы
                читается как поломка урока. */}
            {fig && src && (
              <TheoryFigure
                src={src}
                caption={fig.caption}
                canUp={i > 0 || seg.trim().length > 0}
                canDown={i < cut.figures.length - 1 || segments[i + 1]?.trim().length > 0}
                onCaption={v => pushTheory(setFigureCaption(theory, fig.key, v))}
                onMove={dir => move(fig.key, dir)}
                onRemove={() => remove(fig.key)}
                onReplace={isModelRef(src) ? () => setModelPicker(fig.key) : undefined}
              />
            )}
          </div>
        )
      })}

      {orphans.length > 0 && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 8, padding: 8, borderRadius: 12,
          border: '1px solid transparent', background: 'var(--color-bg-3)',
        }}>
          <div style={{ width: '100%', fontSize: 11, color: 'var(--color-muted)' }}>
            {t('Не стоят в тексте — ученик их не увидит')}
          </div>
          {orphans.map(({ image }) => (
            <div key={image.key} style={{ width: 96 }}>
              {isModelRef(image.src)
                ? <div style={{ padding: '10px 6px', borderRadius: 8, border: '1px solid transparent', background: 'var(--color-bg-3)', fontSize: 10.5, color: 'var(--color-muted)', textAlign: 'center', lineHeight: 1.3 }}>{modelRefLabel(image.src)}</div>
                : <img src={image.src} alt="" style={{ display: 'block', width: '100%', borderRadius: 8, background: '#fff', opacity: 0.55 }} />}
              <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                <button data-hover="layer" onClick={() => restore(image.key)}
                  style={{
                    flex: 1, padding: '4px 0', borderRadius: 8, border: 'none',
                    background: 'var(--color-bg-3)', color: 'var(--color-text-3)',
                    fontSize: 10, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >
                  <OpticalText as="iskra-button-label">{t('в текст')}</OpticalText>
                </button>
                <FigureBtn onClick={() => remove(image.key)} title={t('Убрать картинку')}>
                  <X size={12} />
                </FigureBtn>
              </div>
            </div>
          ))}
        </div>
      )}

      {mode === 'source' && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button data-hover="layer" onClick={() => fileRef.current?.click()}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10,
            border: '1.5px solid transparent', background: 'var(--color-bg-3)',
            cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)', fontFamily: 'inherit',
          }}
        >
          <Camera size={14} /> <OpticalText as="iskra-button-label">{t('Картинка в конспект')}</OpticalText>
        </button>
        <button data-hover="layer" onClick={() => setModelPicker('new')}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10,
            border: '1.5px solid transparent', background: 'var(--color-bg-3)',
            cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)', fontFamily: 'inherit',
          }}
        >
          <Atom size={14} /> <OpticalText as="iskra-button-label">{t('3D-модель')}</OpticalText>
        </button>
        <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
          {t('Картинка или модель встаёт в конец конспекта — стрелками поднимите её к нужному абзацу.')}
        </span>
      </div>}

      <AnimatePresence>
        {modelPicker && (
          <Model3DPicker
            courseSubject={subject}
            current={modelPicker === 'new' ? undefined : byKey.get(modelPicker)}
            onClose={() => setModelPicker(null)}
            onPick={ref => {
              if (modelPicker === 'new') addModel(ref)
              else replaceModel(modelPicker, ref)
              setModelPicker(null)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * Итоги урока, разложенные из записи: «Итоги занятия» и «Проверь себя».
 * Здесь — только показ и «Убрать»: править их удобнее рядом с источником,
 * в окне монтажа (вкладка «Запись» → «Итоги урока» → «Применить снова»).
 */
function RecapInLesson({ lesson, onUpdate }: { lesson: CELesson; onUpdate: (updated: CELesson) => void }) {
  const paras = lesson.recapParagraphs ?? []
  const qs = lesson.selfCheck ?? []
  if (!paras.length && !qs.length) return null
  return <section className="rce rce-lesson" aria-label="Итоги занятия из записи">
    <header className="rce-head">
      <span className="rp-mark"><Sparkles size={18} /></span>
      <div className="rp-head-text"><strong>Итоги занятия</strong><small>Из записи урока · таймкоды ведут в видео · править — во вкладке «Запись»</small></div>
      <span className="rp-pill">из записи</span>
    </header>
    {paras.map(p => <div key={p.id} className="rce-para">
      {p.title && <b>{p.title}</b>}<span>{p.text}</span>
      {!!p.at?.length && <span className="rp-times">{p.at.slice(0, 3).map(s => <span key={s} className="rp-tc">{transcriptTime(s)}</span>)}</span>}
    </div>)}
    {qs.length > 0 && <p className="rce-text"><b>Проверь себя:</b> {qs.length} {qs.length === 1 ? 'вопрос' : qs.length < 5 ? 'вопроса' : 'вопросов'}, без оценки.</p>}
    <div className="rce-foot">
      {paras.length > 0 && <button type="button" style={btn('S', 'secondary')} onClick={() => onUpdate({ ...lesson, recapParagraphs: undefined })}><OpticalText as="iskra-button-label">Убрать итоги занятия</OpticalText></button>}
      {qs.length > 0 && <button type="button" style={btn('S', 'secondary')} onClick={() => onUpdate({ ...lesson, selfCheck: undefined })}><OpticalText as="iskra-button-label">Убрать «Проверь себя»</OpticalText></button>}
    </div>
  </section>
}

export function CenterLesson({
  lesson, onUpdate, onPatchLesson, subject, heldFiles, onClearHeldFiles, writingFocus = false, onWritingFocusChange, structureTarget,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  subject?: string
  writingFocus?: boolean
  structureTarget?: HTMLElement | null
  onWritingFocusChange?: (focus: boolean) => void
  onPatchLesson: PatchLesson
  /** Файлы, которые убраны только здесь: у учеников они ещё есть (lib/lessonHeldFiles). */
  heldFiles?: LessonFiles | null
  /** «Убрать у учеников» — очистить файлы урока и на сервере. */
  onClearHeldFiles?: () => void
}) {
  const t = useT()
  // ПК в узком окне — те же поля, что на десктопе, без «телефонной» формы по центру.
  const isDesktop = useIsDesktop() || IS_PC
  const refWorkbook = useRef<HTMLInputElement>(null)
  const refNotebook = useRef<HTMLInputElement>(null)
  const refMaterial = useRef<HTMLInputElement>(null)
  const inputRefs: Record<FileSlot, React.RefObject<HTMLInputElement | null>> = {
    workbook: refWorkbook,
    notebook: refNotebook,
    materials: refMaterial,
  }
  const [pastePicker, setPastePicker] = useState<File | null>(null)
  // Какой слот сейчас заливается и что в нём сломалось. Заливка идёт сразу при
  // выборе файла — к моменту «Сохранить» в уроке уже лежат пути объектов.
  const [busySlot, setBusySlot] = useState<FileSlot | null>(null)
  const [slotErr, setSlotErr] = useState<Partial<Record<FileSlot, string>>>({})
  // Какому слоту сейчас вводят ссылку (широкое поле под строкой карточек) и над
  // какой карточкой держат файл при перетаскивании — ради подсветки дропзоны.
  const [linkSlot, setLinkSlot] = useState<FileSlot | null>(null)
  const [dragSlot, setDragSlot] = useState<FileSlot | null>(null)

  async function applyFiles(slot: FileSlot, picked: File[]) {
    if (picked.length === 0 || busySlot) return
    setBusySlot(slot)
    setSlotErr(e => ({ ...e, [slot]: undefined }))
    const uploaded: LessonFile[] = []
    try {
      // Применяем всю пачку к актуальному уроку после завершения загрузки.
      for (const f of picked) uploaded.push(await uploadLessonFile(f))
      onPatchLesson(lesson.id, current => ({ ...current, files: withSlotFiles(current.files, slot, uploaded) }))
    } catch (err) {
      // Уже залитое из этой пачки убираем, чтобы в бакете не оставался мусор,
      // на который никто не ссылается.
      await Promise.all(uploaded.map(u => deleteLessonFile(u.path)))
      const msg = err instanceof LessonFileTooLargeError ? err.message
        : (err as { message?: string })?.message || t('не удалось загрузить')
      setSlotErr(e => ({ ...e, [slot]: msg }))
    } finally {
      setBusySlot(null)
    }
  }

  // Снимаем файл только с урока; сам объект в бакете НЕ трогаем. Учитель может
  // убрать файл и закрыть редактор, не сохраняясь, — тогда урок в базе всё ещё
  // ссылается на этот путь, и удалённый объект превратился бы у ученика в
  // плитку, которая не скачивается. Осиротевший файл в бакете безобиднее.
  function removeFile(slot: FileSlot, file: LessonFile) {
    onUpdate({ ...lesson, files: withoutSlotFile(lesson.files, slot, file.path) })
  }

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const file = e.clipboardData?.files?.[0]
      if (!file) return
      e.preventDefault()
      setPastePicker(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  return (
    <OverlayScrollArea style={{ flex: 1 }} padding={writingFocus ? '0' : isDesktop ? '28px 16px' : '28px 36px'} scrollStyle={writingFocus ? { height: '100%', display: 'flex', flexDirection: 'column', overflowY: 'hidden' } : undefined}>
      <div className="ce-lesson-fields" style={{ maxWidth: isDesktop ? undefined : PAGE_WIDTH.form, margin: isDesktop ? undefined : '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <Label>{t('Название урока')}</Label>
          <ContentInput
            value={lesson.title}
            onChange={e => onUpdate({ ...lesson, title: e.target.value })}
            style={{ ...inputSt, fontSize: 15, fontWeight: 600 }}
          />
        </div>

        <div className="ce-lesson-files" style={{ display: 'grid', gap: 12, alignItems: 'start' }}>
          {FILE_CARDS.map(({ slot, Icon, label, multiple }) => {
            const files = slotFiles(lesson.files, slot)
            const has = files.length > 0
            const busy = busySlot === slot
            const err = slotErr[slot]
            const dragOver = dragSlot === slot
            // Чипы «Файл / Ссылка» нужны, пока в слот можно что-то добавить:
            // у одиночных — пока пусто, у «Материалов» — всегда.
            const canAdd = (multiple || !has) && !busy
            const link = has && !multiple && isLinkFile(files[0])

            return (
              <div
                key={slot}
                onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!busy) setDragSlot(slot) }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragSlot(s => (s === slot ? null : s)) }}
                onDrop={e => {
                  e.preventDefault(); setDragSlot(null)
                  const dropped = Array.from(e.dataTransfer.files ?? [])
                  if (dropped.length) { setLinkSlot(s => (s === slot ? null : s)); void applyFiles(slot, multiple ? dropped : [dropped[0]]) }
                }}
                style={{ position: 'relative' }}
              >
                <input
                  ref={inputRefs[slot]}
                  type="file"
                  multiple={multiple}
                  style={{ display: 'none' }}
                  onChange={e => { void applyFiles(slot, Array.from(e.target.files ?? [])); e.target.value = '' }}
                />
                <button data-hover="layer"
                  onClick={() => !busy && inputRefs[slot].current?.click()}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                    padding: '16px 12px', borderRadius: 16, width: '100%',
                    border: err ? '1.5px solid var(--color-red-text)'
                      : (has || dragOver) ? '1.5px solid var(--color-green-text)'
                      : '1.5px solid transparent',
                    background: (has || dragOver) ? 'var(--color-green-soft)' : 'var(--color-bg-3)',
                    boxShadow: dragOver ? '0 0 0 3px rgba(74,222,128,0.18)' : 'none',
                    cursor: busy ? 'progress' : 'pointer', fontFamily: 'inherit',
                    opacity: busy ? 0.7 : 1, transition: 'border-color .12s, background .12s, box-shadow .12s',
                  }}
                >
                  <div style={{ position: 'relative', width: 40, height: 40, borderRadius: 12, background: has ? 'var(--color-bg)' : 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={18} style={{ color: 'var(--color-green-text)' }} />
                    {link && (
                      <span style={{
                        position: 'absolute', right: -3, bottom: -3, width: 16, height: 16, borderRadius: '50%',
                        background: 'var(--color-green-fill)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <Link2 size={9} style={{ color: '#fff' }} />
                      </span>
                    )}
                  </div>
                  <div style={{ textAlign: 'center', width: '100%', minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: (has || dragOver) ? 'var(--color-green-text)' : 'var(--color-text-2)' }}>
                      {t(label)}{has && multiple ? ` · ${files.length}` : ''}
                    </div>
                    <div style={{
                      fontSize: 10, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3,
                      overflow: 'hidden', color: err ? 'var(--color-red-text)' : (has || dragOver) ? 'var(--color-green-text)' : 'var(--color-muted)',
                    }}>
                      {busy ? <span>{t('Загружаем…')}</span>
                        : err ? <span style={{ overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{err}</span>
                        : dragOver ? <span>{t('Отпустите сюда')}</span>
                        : !has ? <span>{multiple ? t('Перетащите файлы') : t('Перетащите файл')}</span>
                        : multiple ? <span>{files.length === 1 ? t('1 файл') : `${files.length} ${t('файлов')}`}</span>
                        : link ? <><span style={{ overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{files[0].name}</span><ExternalLink size={10} style={{ flexShrink: 0 }} /></>
                        : <span style={{ overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{files[0].name} · {formatFileSize(files[0].size)}</span>}
                    </div>
                  </div>
                </button>

                {/* Список файлов «Материалов»: имя/размер (или адрес ссылки), крестик.
                    У одиночных слотов крестик стоит прямо на карточке — списка не нужно. */}
                {has && multiple && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                    {files.map(f => (
                      <div key={f.path} style={{
                        display: 'flex', alignItems: 'center', gap: 5, padding: '4px 7px', borderRadius: 8,
                        background: 'var(--color-bg-2)', fontSize: 10, color: 'var(--color-text-3)',
                      }}>
                        {isLinkFile(f)
                          ? <Link2 size={11} style={{ flexShrink: 0, color: 'var(--color-green-text)' }} />
                          : <FileText size={11} style={{ flexShrink: 0, color: 'var(--color-muted)' }} />}
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{f.name}</span>
                        {!isLinkFile(f) && <span style={{ flexShrink: 0, color: 'var(--color-muted)' }}>{formatFileSize(f.size)}</span>}
                        <button data-hover="layer"
                          onClick={() => removeFile(slot, f)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-muted)', padding: 0, display: 'flex', flexShrink: 0 }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Одинаковый ряд действий у всех слотов: загрузить файл или дать ссылку. */}
                {canAdd && (
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 7 }}>
                    <button data-hover="layer"
                      onClick={() => inputRefs[slot].current?.click()}
                      style={chipSt(false)}
                    >
                      <Upload size={12} /> <OpticalText as="iskra-button-label">{t('Файл')}</OpticalText>
                    </button>
                    <button data-hover="layer"
                      onClick={() => { setLinkSlot(s => (s === slot ? null : slot)) }}
                      style={chipSt(linkSlot === slot)}
                    >
                      <Link2 size={12} /> <OpticalText as="iskra-button-label">{t('Ссылка')}</OpticalText>
                    </button>
                  </div>
                )}

                {has && !multiple && (
                  <button data-hover="layer"
                    onClick={e => { e.stopPropagation(); removeFile(slot, files[0]) }}
                    style={{
                      position: 'absolute', top: 6, right: 6,
                      border: 'none', background: 'var(--color-green-soft)',
                      borderRadius: '50%', width: 18, height: 18,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      cursor: 'pointer', color: 'var(--color-green-text)', padding: 0,
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* Все файлы убраны, но у учеников ещё прежние: автосохранение их не
            стирает (защита данных). Новый файл снимает алерт сам. */}
        {heldFiles && (
          <Alert
            tone="info"
            title={t('Файлы убраны только в редакторе.')}
            text={<>
              {t('Ученики пока видят прежние — добавьте новые или')}{' '}
              <button type="button" data-hover="layer" onClick={() => onUpdate({ ...lesson, files: structuredClone(heldFiles) })}
                style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--color-purple-text)', textDecoration: 'underline', cursor: 'pointer' }}>
                {t('верните прежние')}
              </button>.
            </>}
            action={onClearHeldFiles ? { label: t('Убрать у учеников'), onClick: onClearHeldFiles } : undefined}
          />
        )}

        {/* Широкое поле ссылки на всю строку — ниже карточек, не в тесной колонке. */}
        {linkSlot && (
          <LessonLinkPanel
            slotLabel={t(FILE_CARDS.find(c => c.slot === linkSlot)!.label)}
            onAdd={file => {
              setSlotErr(e => ({ ...e, [linkSlot]: undefined }))
              onUpdate({ ...lesson, files: withSlotFiles(lesson.files, linkSlot, [file]) })
            }}
            onCancel={() => setLinkSlot(null)}
          />
        )}

        <div>
          <Label>{t('Описание урока')}</Label>
          <AutoTextarea
            value={lesson.description ?? ''}
            onChange={v => onUpdate({ ...lesson, description: v })}
            minHeight={64}
            style={{ lineHeight: 1.6 }}
            placeholder={t('Краткое содержание урока, что разобрали, ключевые моменты…')}
          />
        </div>

        <div className="ce-theory-host">
          <TheoryEditor lesson={lesson} onUpdate={onUpdate} onPatchLesson={onPatchLesson} subject={subject} structureTarget={structureTarget} writingFocus={writingFocus} onWritingFocusChange={onWritingFocusChange} />
        </div>
        <RecapInLesson lesson={lesson} onUpdate={onUpdate} />
      </div>

      {/* Ctrl+V paste picker */}
      <AnimatePresence>
        {pastePicker && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0, zIndex: 300,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
            }}
            onClick={() => setPastePicker(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 8 }}
              transition={{ duration: 0.22, ease: [0.34, 1.56, 0.64, 1] }}
              onClick={e => e.stopPropagation()}
              style={{
                background: 'var(--color-bg-card, var(--color-bg))',
                border: '1px solid var(--color-border-glass)',
                borderRadius: 20, padding: '20px 20px 16px',
                display: 'flex', flexDirection: 'column', gap: 8,
                width: 290, boxShadow: 'var(--shadow-5)',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', marginBottom: 2 }}>{t('Куда добавить файл?')}</div>
              <div style={{
                fontSize: 11, color: 'var(--color-muted)', wordBreak: 'break-all',
                padding: '6px 10px', borderRadius: 8, background: 'var(--color-bg-3)', marginBottom: 4,
              }}>
                {pastePicker.name}
              </div>
              {FILE_CARDS.map(({ slot, Icon, label, multiple }) => {
                const taken = slotFiles(lesson.files, slot).length > 0
                return (
                  <button data-hover="layer" key={slot}
                    onClick={() => { void applyFiles(slot, [pastePicker]); setPastePicker(null) }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 12,
                      border: '1px solid var(--color-border)',
                      background: taken ? 'var(--color-green-soft)' : 'transparent',
                      cursor: 'pointer', fontFamily: 'inherit',
                      color: taken ? 'var(--color-green-text)' : 'var(--color-text)',
                      fontSize: 13, fontWeight: 600,
                    }}
                  >
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Icon size={14} style={{ color: 'var(--color-green-text)' }} />
                    </div>
                    {t(label)}
                    {taken && (
                      <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--color-muted)', fontWeight: 400 }}>
                        {multiple ? t('добавить') : t('заменить')}
                      </span>
                    )}
                  </button>
                )
              })}
              <button data-hover="layer" onClick={() => setPastePicker(null)}
                style={{ padding: '8px', borderRadius: 10, border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--color-muted)', fontSize: 12, fontFamily: 'inherit', marginTop: 2 }}>
                <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </OverlayScrollArea>
  )
}

// ─── Calendar picker ─────────────────────────────────────────────────────────

const navBtnSt: React.CSSProperties = {
  width: 26, height: 26, borderRadius: 8, border: 'none',
  background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex',
  alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)',
}
const RU_MONTHS_CAL = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const RU_DAYS_SHORT = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']

function parseDateDot(s: string): Date | null {
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) return null
  return new Date(+m[3], +m[2]-1, +m[1])
}
function formatDateDot(d: Date) {
  return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`
}
function todayDotStr() {
  const d = new Date()
  return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`
}

// Custom styled dropdown (matches CalendarPicker) — replaces native <select>.
function pickerOptionStyle(active: boolean): React.CSSProperties {
  // Rounded inset rows — same recipe as the student trainer's MultiSelectField.
  return {
    width: '100%', textAlign: 'left', padding: '8px 12px', borderRadius: 9, border: 'none',
    cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: active ? 700 : 500,
    background: active ? 'var(--color-green-soft)' : 'transparent',
    color: active ? 'var(--color-green-text)' : 'var(--color-text)',
    transition: 'background 0.15s',
  }
}

function PickerSelect({ value, onChange, options, placeholder, width, icon: Icon, allowEmpty }: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  width?: number
  icon?: React.ElementType
  allowEmpty?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  // Dropdown is portaled to <body> so the rail's overflow:hidden can't clip it.
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const r = ref.current?.getBoundingClientRect()
      if (r) setPos({ top: r.bottom + 6, left: r.left, width: r.width })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      const tgt = e.target as Node
      if (ref.current?.contains(tgt) || popRef.current?.contains(tgt)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const selected = options.find(o => o.value === value)

  return (
    <div ref={ref} style={{ position: 'relative', width: width ?? '100%' }}>
      <button data-hover="layer"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
          padding: '8px 10px', borderRadius: 11, border: 'none',
          cursor: 'pointer', background: 'var(--color-bg-input)',
          fontFamily: 'inherit', textAlign: 'left', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s', fontSize: 12,
        }}
      >
        {Icon && <Icon size={13} style={{ flexShrink: 0, color: value ? 'var(--color-text)' : 'var(--color-text-3)' }} />}
        <span style={{ flex: 1, color: value ? 'var(--color-text)' : 'var(--color-text-3)', fontWeight: value ? 600 : 400, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
          {selected?.label ?? placeholder ?? '—'}
        </span>
        <ChevronDown size={12} style={{ flexShrink: 0, color: 'var(--color-purple-text)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      {createPortal(
        <AnimatePresence>
        {open && pos && (
          <motion.div
            ref={popRef}
            initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.15 }}
            style={{
              position: 'fixed', top: pos.top, left: pos.left, zIndex: 4000, width: pos.width,
              minWidth: width ?? 110,
              background: 'rgba(var(--glass-rgb), 0.97)',
              backdropFilter: 'var(--blur-glass)',
              WebkitBackdropFilter: 'var(--blur-glass)',
              border: '1px solid var(--color-border-medium)',
              borderRadius: 14, boxShadow: 'var(--shadow-4)',
              padding: 6, overflow: 'hidden',
            }}
          >
            <ScrollFade maxHeight={224} bg="rgba(var(--glass-rgb), 0.97)" overlayScrollbar>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {allowEmpty && (
                  <button data-hover="own" onClick={() => { onChange(''); setOpen(false) }} style={pickerOptionStyle(value === '')}
                    onMouseEnter={e => { if (value !== '') (e.currentTarget as HTMLElement).style.background = 'var(--color-bg-5)' }}
                    onMouseLeave={e => { if (value !== '') (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                  ><OpticalText as="iskra-button-label">—</OpticalText></button>
                )}
                {options.map(o => (
                  <button data-hover="own" key={o.value} onClick={() => { onChange(o.value); setOpen(false) }} style={pickerOptionStyle(o.value === value)}
                    onMouseEnter={e => { if (o.value !== value) (e.currentTarget as HTMLElement).style.background = 'var(--color-bg-5)' }}
                    onMouseLeave={e => { if (o.value !== value) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                  >
                    <OpticalText as="iskra-button-label">{o.label}</OpticalText>
                  </button>
                ))}
              </div>
            </ScrollFade>
          </motion.div>
        )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}

function CalendarPicker({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const t = useT()
  const ph = placeholder ?? t('Выберите дату')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  // Dropdown is portaled to <body> so the rail's overflow:hidden can't clip it.
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const parsed = parseDateDot(value)
  const todayDate = parseDateDot(todayDotStr())!
  const [viewYear, setViewYear] = useState(() => parsed ? parsed.getFullYear() : todayDate.getFullYear())
  const [viewMonth, setViewMonth] = useState(() => parsed ? parsed.getMonth() : todayDate.getMonth())

  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const r = ref.current?.getBoundingClientRect()
      if (r) setPos({ top: r.bottom + 6, left: r.left })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      const tgt = e.target as Node
      if (ref.current?.contains(tgt) || popRef.current?.contains(tgt)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function prevMonth() { viewMonth === 0 ? (setViewMonth(11), setViewYear(y => y-1)) : setViewMonth(m => m-1) }
  function nextMonth() { viewMonth === 11 ? (setViewMonth(0), setViewYear(y => y+1)) : setViewMonth(m => m+1) }

  const firstDay = new Date(viewYear, viewMonth, 1)
  const startOffset = (firstDay.getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [...Array(startOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)

  function pickDay(day: number) {
    onChange(formatDateDot(new Date(viewYear, viewMonth, day)))
    setOpen(false)
  }

  const todayStr = todayDotStr()

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button data-hover="layer"
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 8,
          padding: '8px 10px', borderRadius: 11, border: 'none',
          cursor: 'pointer', background: 'var(--color-bg-input)',
          fontFamily: 'inherit', textAlign: 'left', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s', fontSize: 12,
        }}
      >
        <Calendar size={14} style={{ flexShrink: 0, color: value ? 'var(--color-text)' : 'var(--color-text-3)' }} />
        {/* Без TEXT_LIFT: рядом с иконкой календаря подъём уводил буквы на
            1,4px выше её центра (замер 29.10.2026). */}
        <span style={{ flex: 1, color: value ? 'var(--color-text)' : 'var(--color-text-3)', fontWeight: value ? 600 : 400 }}>
          {value || ph}
        </span>
        {value ? (
          <button data-hover="layer" onClick={e => { e.stopPropagation(); onChange('') }}
            style={{ width: 18, height: 18, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'rgba(52,168,83,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-green-text)', flexShrink: 0, padding: 0 }}>
            <X size={12} />
          </button>
        ) : (
          <ChevronDown size={12} style={{ flexShrink: 0, color: 'var(--color-purple-text)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
        )}
      </button>
      {createPortal(
        <AnimatePresence>
        {open && pos && (
          <motion.div
            ref={popRef}
            initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.15 }}
            style={{
              position: 'fixed', top: pos.top, left: pos.left, zIndex: 4000, minWidth: 260,
              background: 'rgba(var(--glass-rgb), 0.97)',
              backdropFilter: 'var(--blur-glass)',
              WebkitBackdropFilter: 'var(--blur-glass)',
              border: '1px solid var(--color-border-medium)',
              borderRadius: 16, boxShadow: 'var(--shadow-4)', padding: '14px 12px 12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <button data-hover="layer" style={navBtnSt} onClick={prevMonth}><ChevronLeft size={14} /></button>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t(RU_MONTHS_CAL[viewMonth])} {viewYear}</span>
              <button data-hover="layer" style={navBtnSt} onClick={nextMonth}><ChevronRight size={14} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
              {RU_DAYS_SHORT.map(d => (
                <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 600, color: 'var(--color-text-3)', padding: '2px 0' }}>{t(d)}</div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
              {cells.map((day, idx) => {
                if (!day) return <div key={idx} />
                const thisStr = formatDateDot(new Date(viewYear, viewMonth, day))
                const isSelected = thisStr === value
                const isToday = thisStr === todayStr
                return (
                  <button data-hover="own" key={idx} onClick={() => pickDay(day)} style={{
                    width: '100%', aspectRatio: '1', borderRadius: 8, border: 'none',
                    cursor: 'pointer', fontSize: 12, fontWeight: isSelected || isToday ? 700 : 400,
                    background: isSelected ? 'var(--grad-purple)' : 'transparent',
                    boxShadow: !isSelected && isToday ? 'inset 0 0 0 1.5px var(--color-accent)' : 'none',
                    color: isSelected ? '#fff' : 'var(--color-text)',
                    transition: 'background 0.15s',
                  }}
                    onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'var(--color-bg-3)' }}
                    onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                  >
                    <OpticalText as="iskra-button-label">{day}</OpticalText>
                  </button>
                )
              })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
              <button data-hover="layer" onClick={() => { onChange(''); setOpen(false) }}
                style={{ fontSize: 12, color: 'var(--color-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }}>
                <OpticalText as="iskra-button-label">{t('Очистить')}</OpticalText>
              </button>
              <button data-hover="layer" onClick={() => { onChange(todayStr); setOpen(false) }}
                style={{ fontSize: 12, color: 'var(--color-green-text)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>
                <OpticalText as="iskra-button-label">{t('Сегодня')}</OpticalText>
              </button>
            </div>
          </motion.div>
        )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}

// ─── Task card (inline editor, same design as TeacherHomeworkCreatePage) ─────

const IMG_SIZES: { label: string; value: number }[] = [
  { label: 'S', value: 25 },
  { label: 'M', value: 50 },
  { label: 'L', value: 75 },
  { label: '↔', value: 100 },
]

/**
 * Подпись словарной карточки в списке заданий: слово и чтение в скобках.
 *
 * Ученику слово и чтение показываются раздельно (чтение выключается тумблером),
 * а в редакторе нужна одна читаемая строка: список из тридцати карточек на
 * хангыле без романизации учитель глазами не разберёт.
 */
function cardLabel(front: string | undefined, reading: string | undefined): string {
  const word = (front ?? '').trim()
  const r = (reading ?? '').trim()
  return r ? `${word} (${r})` : word
}

/**
 * Выбор буквы для обводки — весь алфавит плитками, согласные и гласные порознь.
 *
 * Списком, а не полем ввода: обводка ведёт палец по чертам из data/hangul.ts, и
 * буквы вне этого списка (слог, латиница, опечатка) дали бы пустой холст. Здесь
 * же видно название и звук — учитель ставит задание, не сверяясь с таблицей.
 */
function ChamoPicker({ value, onChange, accent, accentBg }: {
  value: string
  onChange: (chamo: string) => void
  accent: string
  accentBg: string
}) {
  const t = useT()
  const chosen = value ? CHAMO[value] : undefined
  const groups: { kind: ChamoKind; title: string }[] = [
    { kind: 'consonant', title: t('Согласные') },
    { kind: 'vowel', title: t('Гласные') },
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {groups.map(g => (
        <div key={g.kind}>
          <div style={{ fontSize: 11, color: 'var(--color-text-4)', marginBottom: 6 }}>{g.title}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {ALL_CHAMO.filter(c => c.kind === g.kind).map(c => {
              const on = c.ch === value
              return (
                <button data-hover="layer"
                  key={c.ch}
                  onClick={() => onChange(on ? '' : c.ch)}
                  title={`${c.name} · ${c.sound}`}
                  style={{
                    width: 36, height: 36, borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                    fontSize: 18, lineHeight: 1, fontWeight: on ? 700 : 500,
                    border: `1.5px solid ${on ? accent : 'var(--color-border-soft)'}`,
                    background: on ? accentBg : 'var(--color-bg-input)',
                    color: on ? accent : 'var(--color-text)',
                    transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
                  }}
                >
                  <OpticalText as="iskra-button-label">{c.ch}</OpticalText>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <div style={{ fontSize: 11, color: chosen ? 'var(--color-text-3)' : 'var(--color-text-4)' }}>
        {chosen
          ? `${chosen.ch} · ${chosen.name} · ${chosen.sound}`
          : t('Пока буква не выбрана, задание покажется ученику обычным полем ответа.')}
      </div>
    </div>
  )
}

/**
 * Картинка на стороне пары сопоставления.
 *
 * ЗАЧЕМ ОНА ЗДЕСЬ. Пока пара была «текст ↔ текст», словарное задание проверяло
 * связь иностранного слова с РУССКИМ — то есть с посредником. Картинка убирает
 * посредника: слово соединяется с предметом. Текст стороны при этом остаётся —
 * он ключ сверки и то, что учитель видит при разборе (см. MatchingSolver).
 */
function PairSideImage({ image, onPick }: { image?: string; onPick: (url: string | undefined) => void }) {
  const t = useT()
  const ref = useRef<HTMLInputElement | null>(null)
  return (
    <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
      <input
        ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0]
          if (!file) return
          optimizePhoto(file)
            .then(url => onPick(url))
            .catch(err => { if (err instanceof ImageTooLargeError) void alertDialog({ title: err.message, tone: 'danger' }); else throw err })
          e.target.value = ''
        }}
      />
      {image ? (
        <>
          <img src={image} alt="" style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 7, border: '1px solid var(--color-border-medium)' }} />
          <button data-hover="layer"
            onClick={() => onPick(undefined)}
            title={t('Убрать картинку')}
            style={{ width: 22, height: 22, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}
          >
            <X size={12} />
          </button>
        </>
      ) : (
        <button data-hover="layer"
          onClick={() => ref.current?.click()}
          title={t('Картинка вместо текста')}
          style={{ width: 30, height: 30, borderRadius: 8, border: '1.5px solid transparent', background: 'var(--color-bg-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-4)' }}
        >
          <Camera size={14} />
        </button>
      )}
    </div>
  )
}

export function CourseTaskEditor({ task, index = 0, onUpdate, onPhotoChange, onDelete, onGripDown }: {
  task: HWTask; index?: number
  onUpdate: (t: HWTask) => void
  onPhotoChange: (image: string | undefined) => void
  onDelete?: () => void
  onGripDown?: () => void
}) {
  const t = useT()
  const cfg = task.type === 'testly' ? TESTLY_CFG : TASK_TYPES.find(x => x.type === task.type)!
  const [expanded, setExpanded] = useState(true)
  const imgInputRef = useRef<HTMLInputElement>(null)
  const photoRequest = useRef(0)
  const dragDepth = useRef(0)
  const [photoDragOver, setPhotoDragOver] = useState(false)
  const supportsPhoto = task.type !== 'testly'

  function attachPhoto(file: File) {
    const request = ++photoRequest.current
    void optimizePhoto(file).then(image => {
      if (request !== photoRequest.current) return
      if (!image) throw new Error('Photo could not be read')
      onPhotoChange(image)
      setExpanded(true)
    }).catch(error => {
      if (request !== photoRequest.current) return
      void alertDialog({
        title: error instanceof ImageTooLargeError ? error.message : t('Не удалось загрузить фото. Попробуйте ещё раз.'),
        tone: 'danger',
      })
    })
  }

  function canDropPhoto(data: DataTransfer) {
    if (!supportsPhoto || !data.types.includes('Files')) return false
    const files = Array.from(data.items).filter(item => item.kind === 'file')
    return files.length === 0 || files.some(item => !item.type || item.type.startsWith('image/'))
  }

  const choices = task.choices ?? ['', '', '', '']
  const correctChoices = task.correctChoices ?? [0]
  const pairs = task.pairs ?? [{ left: '', right: '' }, { left: '', right: '' }]

  return (
    <GlassCard className="course-task-editor" data-task-type={task.type} data-task-id={task.id}
      style={{ position: 'relative', overflow: 'hidden' }}
      onDragEnter={e => {
        if (!canDropPhoto(e.dataTransfer)) return
        e.preventDefault()
        dragDepth.current++
        setPhotoDragOver(true)
      }}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = canDropPhoto(e.dataTransfer) ? 'copy' : 'none'
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setPhotoDragOver(false)
      }}
      onDrop={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.stopPropagation()
        dragDepth.current = 0
        setPhotoDragOver(false)
        if (!supportsPhoto) return
        const photo = Array.from(e.dataTransfer.files).find(file => file.type.startsWith('image/'))
        if (photo) attachPhoto(photo)
      }}
    >
      {photoDragOver && (
        <div aria-hidden="true" data-photo-drop-highlight style={{
          position: 'absolute', inset: 0, zIndex: 5, borderRadius: 'inherit', pointerEvents: 'none',
          background: 'linear-gradient(90deg, rgba(var(--accent-rgb), .16), rgba(var(--accent-rgb), .035) 24%, rgba(var(--accent-rgb), .035) 76%, rgba(var(--accent-rgb), .16))',
          boxShadow: 'inset 0 0 0 1px rgba(var(--accent-rgb), .72), inset 0 0 16px rgba(var(--accent-rgb), .18)',
        }} />
      )}
      {/* Header */}
      <div data-hover="layer"
        onClick={() => setExpanded(e => !e)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
          borderBottom: expanded ? '1px solid var(--color-border-soft)' : 'none',
          cursor: 'pointer',
        }}
      >
        {onGripDown && <GripVertical
          size={14}
          style={{ color: 'var(--color-text-2)', flexShrink: 0, cursor: 'grab' }}
          onClick={e => e.stopPropagation()}
          onMouseDown={() => onGripDown?.()}
        />}
        {task.isHard && <Star size={12} style={{ color: '#F59E0B', fill: '#F59E0B', flexShrink: 0 }} />}
        <div style={{
          fontSize: 11, fontWeight: 700, color: cfg.color, background: cfg.bg,
          borderRadius: 7, padding: '2px 8px', flexShrink: 0,
        }}>
          {index + 1}. {t(cfg.label)}
        </div>
        <div style={{ flex: 1, fontSize: 12, color: 'var(--color-text-3)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
          {task.question || <span style={{ fontStyle: 'italic' }}>{t('без текста')}</span>}
        </div>
        {onDelete && <button data-hover="layer"
          onClick={e => { e.stopPropagation(); onDelete() }}
          style={{ width: 26, height: 26, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'var(--color-bg-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-2)', flexShrink: 0 }}
        >
          <X size={12} />
        </button>}
        <div style={{ color: 'var(--color-purple-text)', flexShrink: 0 }}>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </div>

      {/* Body */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Question — у теста из Тестли ни условия, ни фото: вопросы в самом тесте. */}
              {task.type !== 'testly' && <AutoTextarea
                value={task.question ?? ''}
                onChange={v => onUpdate({ ...task, question: v })}
                placeholder={t('Условие задания...')}
                minHeight={TASK_TEXT_MIN_H}
                style={taskTextSt}
              />}

              {/* Условие-картинка */}
              <input ref={imgInputRef} type="file" accept="image/*" style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) attachPhoto(file)
                  e.target.value = ''
                }}
              />
              {task.type !== 'testly' && (task.image ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {IMG_SIZES.map(s => (
                      <button data-hover="layer" key={s.value} onClick={() => onUpdate({ ...task, imageSize: s.value })}
                        style={{ padding: '4px 10px', borderRadius: 7, border: `1.5px solid ${(task.imageSize ?? DEFAULT_IMAGE_SIZE) === s.value ? cfg.color : 'var(--color-border-medium)'}`, background: (task.imageSize ?? DEFAULT_IMAGE_SIZE) === s.value ? cfg.bg : 'var(--color-bg-2)', color: (task.imageSize ?? DEFAULT_IMAGE_SIZE) === s.value ? cfg.color : 'var(--color-text-3)', cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: 'inherit' }}>
                        <OpticalText as="iskra-button-label">{s.label}</OpticalText>
                      </button>
                    ))}
                    <span style={{ fontSize: 11, color: 'var(--color-text-3)', marginLeft: 2 }}>{task.imageSize ?? DEFAULT_IMAGE_SIZE}%</span>
                    <button data-hover="layer" onClick={() => imgInputRef.current?.click()} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 11, color: 'var(--color-text-3)', fontFamily: 'inherit' }}>
                      <Camera size={12} /> <OpticalText as="iskra-button-label">{t('Заменить')}</OpticalText>
                    </button>
                    <button data-hover="layer" onClick={() => { photoRequest.current++; onPhotoChange(undefined) }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', color: 'var(--color-text-3)' }}>
                      <X size={12} />
                    </button>
                  </div>
                  <div style={{ alignSelf: 'flex-start', width: `${task.imageSize ?? DEFAULT_IMAGE_SIZE}%` }}>
                    <img src={task.image} alt="" style={{ display: 'block', width: '100%', borderRadius: 10, border: '1px solid var(--color-border-medium)' }} />
                  </div>
                </div>
              ) : (
                <button data-hover="layer" onClick={() => imgInputRef.current?.click()}
                  style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: '1.5px solid transparent', background: 'var(--color-bg-2)', cursor: 'pointer', fontSize: 12, color: 'var(--color-text-3)', fontFamily: 'inherit' }}>
                  <Camera size={14} /> <OpticalText as="iskra-button-label">{t('Добавить фото к условию')}</OpticalText>
                </button>
              ))}

              {/* Choice options */}
              {(task.type === 'single' || task.type === 'multi') && (
                <div>
                  <Label>{t('Варианты ответа')}</Label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {choices.map((ch, ci) => {
                      const isCorrect = correctChoices.includes(ci)
                      const letter = 'АБВГДЕЖЗИ'[ci] ?? String(ci + 1)
                      return (
                      <div key={ci} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button data-hover="layer"
                          type="button"
                          aria-label={`${t('Верный ответ')} ${letter}`}
                          aria-pressed={isCorrect}
                          onClick={() => {
                            if (task.type === 'single') {
                              onUpdate({ ...task, correctChoices: [ci] })
                            } else {
                              onUpdate({ ...task, correctChoices: isCorrect ? correctChoices.filter(x => x !== ci) : [...correctChoices, ci] })
                            }
                          }}
                          style={{
                            width: 24, height: 24,
                            borderRadius: task.type === 'single' ? '50%' : 7,
                            // Заливка — приглушённый cfg.fill, а не cfg.color: тот подобран
                            // как цвет текста и рамок, под белой галочкой давал 1.7:1.
                            border: `2px solid ${isCorrect ? cfg.fill : 'var(--color-border-medium)'}`,
                            background: isCorrect ? cfg.fill : 'transparent',
                            cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                            position: 'relative', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
                          }}
                        >
                          {isCorrect && <Check size={14} strokeWidth={2.5} style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', color: '#fff' }} />}
                        </button>
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', borderRadius: 12, border: `2px solid ${isCorrect ? cfg.color : 'var(--color-border-medium)'}`, background: 'var(--color-bg-input)', overflow: 'hidden', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s' }}>
                          <div className="editor-choice-letter" style={{ width: 32, display: 'flex', justifyContent: 'center', fontWeight: 700, color: isCorrect ? cfg.color : 'var(--color-text-2)', flexShrink: 0, alignSelf: 'flex-start', padding: '10px 0', lineHeight: 1.4 }}>{letter}</div>
                          <AutoTextarea className="editor-choice-answer"
                            value={ch}
                            onChange={v => { const next = [...choices]; next[ci] = v; onUpdate({ ...task, choices: next }) }}
                            placeholder={`${t('Вариант')} ${letter}…`}
                            style={{ flex: 1, padding: '10px 12px 10px 0', border: 'none', borderRadius: 0, background: 'transparent', color: 'var(--color-text)', fontSize: 14, lineHeight: 1.4, fontFamily: 'inherit', outline: 'none' }}
                          />
                        </div>
                        {choices.length > 2 && (
                          <button data-hover="layer"
                            type="button"
                            aria-label={`${t('Удалить вариант')} ${letter}`}
                            onClick={() => {
                              const next = choices.filter((_, i) => i !== ci)
                              const correct = correctChoices.filter(i => i !== ci).map(i => i > ci ? i - 1 : i)
                              onUpdate({ ...task, choices: next, correctChoices: correct })
                            }}
                            style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'var(--color-red-soft)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-red-text)', flexShrink: 0 }}
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                      )
                    })}
                    <button data-hover="layer"
                      onClick={() => onUpdate({ ...task, choices: [...choices, ''] })}
                      style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}
                    >
                      <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить вариант')}</OpticalText>
                    </button>
                  </div>
                </div>
              )}

              {/* Match pairs */}
              {task.type === 'matching' && (
                <div>
                  <Label>{t('Пары для сопоставления')}</Label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {pairs.map((pair, pi) => (
                      <div key={pi} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <AutoTextarea
                          value={pair.left}
                          onChange={v => { const next = [...pairs]; next[pi] = { ...pair, left: v }; onUpdate({ ...task, pairs: next }) }}
                          placeholder={`${t('Левая')} ${pi + 1}`}
                          style={{ ...taskTextSt, flex: 1 }}
                        />
                        <PairSideImage
                          image={pair.leftImage}
                          onPick={url => { const next = [...pairs]; next[pi] = { ...pair, leftImage: url }; onUpdate({ ...task, pairs: next }) }}
                        />
                        <div style={{ color: 'var(--color-text-4)', fontSize: 16, flexShrink: 0 }}>↔</div>
                        <AutoTextarea
                          value={pair.right}
                          onChange={v => { const next = [...pairs]; next[pi] = { ...pair, right: v }; onUpdate({ ...task, pairs: next }) }}
                          placeholder={`${t('Правая')} ${pi + 1}`}
                          style={{ ...taskTextSt, flex: 1 }}
                        />
                        <PairSideImage
                          image={pair.rightImage}
                          onPick={url => { const next = [...pairs]; next[pi] = { ...pair, rightImage: url }; onUpdate({ ...task, pairs: next }) }}
                        />
                        {pairs.length > 2 && (
                          <button data-hover="layer"
                            onClick={() => onUpdate({ ...task, pairs: pairs.filter((_, i) => i !== pi) })}
                            style={{ width: 22, height: 22, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button data-hover="layer"
                      onClick={() => onUpdate({ ...task, pairs: [...pairs, { left: '', right: '' }] })}
                      style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}
                    >
                      <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить пару')}</OpticalText>
                    </button>
                    <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>
                      {t('Картинка у стороны пары заменяет её текст на экране ученика: слово соединяется с предметом, а не с переводом. Текст остаётся — по нему идёт сверка и он виден вам при разборе.')}
                    </div>
                  </div>
                </div>
              )}

              {/* Sequence / blockOrder — items stored in the correct order.
                  Разница только у ученика: sequence двигают стрелками,
                  blockOrder собирают тапами из перемешанного банка блоков. */}
              {(task.type === 'sequence' || task.type === 'blockOrder') && (() => {
                const items = task.sequenceItems ?? ['', '']
                const setItems = (next: string[]) => onUpdate({ ...task, sequenceItems: next })
                const reorderBtn = (disabled: boolean): React.CSSProperties => ({
                  width: 24, height: 24, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)',
                  cursor: disabled ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--color-text-3)', flexShrink: 0, opacity: disabled ? 0.4 : 1,
                })
                return (
                  <div>
                    <Label>{t('Элементы в правильном порядке')}</Label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {items.map((it, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 24, height: 24, borderRadius: 8, flexShrink: 0, background: cfg.bg, color: cfg.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>{i + 1}</span>
                          <AutoTextarea value={it} onChange={v => { const n = [...items]; n[i] = v; setItems(n) }} placeholder={`${t('Шаг')} ${i + 1}`} style={{ ...taskTextSt, flex: 1 }} />
                          <button data-hover="layer" onClick={() => { if (i > 0) { const n = [...items];[n[i - 1], n[i]] = [n[i], n[i - 1]]; setItems(n) } }} disabled={i === 0} style={reorderBtn(i === 0)} title={t('Выше')}><ArrowUp size={12} /></button>
                          <button data-hover="layer" onClick={() => { if (i < items.length - 1) { const n = [...items];[n[i + 1], n[i]] = [n[i], n[i + 1]]; setItems(n) } }} disabled={i === items.length - 1} style={reorderBtn(i === items.length - 1)} title={t('Ниже')}><ArrowDown size={12} /></button>
                          {items.length > 2 && (
                            <button data-hover="layer" onClick={() => setItems(items.filter((_, j) => j !== i))} style={{ width: 24, height: 24, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}><X size={12} /></button>
                          )}
                        </div>
                      ))}
                      <button data-hover="layer" onClick={() => setItems([...items, ''])} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}>
                        <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить шаг')}</OpticalText>
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-3)', marginTop: 6 }}>
                      {task.type === 'blockOrder'
                        ? t('Ученик соберёт эти блоки тапами из перемешанного банка — в этом порядке.')
                        : t('Ученик увидит элементы вперемешку и расставит их в этом порядке.')}
                    </div>
                  </div>
                )
              })()}

              {/* Table builder */}
              {task.type === 'tableFill' && (
                <div>
                  <Label>{t('Таблица — нажмите «Вписать» в ячейках, куда ученик пишет ответ')}</Label>
                  <TableEditor
                    value={task.table ?? { headers: [t('Заголовок 1'), t('Заголовок 2')], rows: [['', ''], ['', '']] }}
                    onChange={table => onUpdate({ ...task, table })}
                    accent={cfg.color}
                    accentBg={cfg.bg}
                    allowCellImages
                  />
                </div>
              )}

              {/* Whiteboard — ученик нарисует ответ */}
              {task.type === 'whiteboard' && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
                  borderRadius: 12, border: '1.5px solid transparent',
                  background: 'var(--color-blue-pill-bg)',
                }}>
                  <PenLine size={16} style={{ color: 'var(--color-blue-pill-text)', flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--color-blue-pill-text)', fontWeight: 600 }}>
                    {t('Ученик нарисует решение по этому вопросу на доске')}
                  </span>
                </div>
              )}

              {/* Answer for extended / fill */}
              {(task.type === 'extended' || task.type === 'fill') && (
                <AutoTextarea
                  value={task.answer ?? ''}
                  onChange={v => onUpdate({ ...task, answer: v })}
                  placeholder={t('Правильный ответ…')}
                  minHeight={TASK_TEXT_MIN_H}
                  style={taskTextSt}
                />
              )}

              {/* Ответ голосом (extended): ученик диктует, в поле печатается
                  текст; отправляется текст, запись — учителю. Figma стр. 29. */}
              {task.type === 'extended' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <Switch checked={!!task.voiceInput} onChange={v => onUpdate({ ...task, voiceInput: v || undefined })} label={t('Ответ голосом')} />
                    <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{t('Ответ голосом')} <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('ученик диктует — текст печатается в поле')}</span></span>
                  </label>
                  {task.voiceInput && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                      <Switch checked={task.voiceKeep ?? true} onChange={v => onUpdate({ ...task, voiceKeep: v })} label={t('Сохранять запись для учителя')} />
                      <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{t('Сохранять запись для учителя')} <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('отправляется текст, запись прикрепляется')}</span></span>
                    </label>
                  )}
                </div>
              )}

              {/* Число (numeric): эталон + допуск ± + единицы, подписи внутри полей, свои тумблеры */}
              {task.type === 'numeric' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input
                      style={inputSt} inputMode="decimal"
                      value={task.answer ?? ''}
                      onChange={e => onUpdate({ ...task, answer: e.target.value })}
                      placeholder={t('Правильный ответ, число')} aria-label={t('Правильный ответ, число')}
                    />
                    <input
                      style={inputSt} inputMode="decimal"
                      value={task.numTolerance ?? ''}
                      onChange={e => { const v = e.target.value.replace(',', '.').trim(); onUpdate({ ...task, numTolerance: v ? Number(v) : undefined }) }}
                      placeholder={t('Допуск ±')} aria-label={t('Допуск ±')}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input
                      style={inputSt}
                      value={task.unit ?? ''}
                      onChange={e => onUpdate({ ...task, unit: e.target.value || undefined })}
                      placeholder={t('Единицы — покажем ученику')} aria-label={t('Единицы измерения')}
                    />
                    <input
                      style={inputSt} inputMode="numeric"
                      value={task.decimals ?? ''}
                      onChange={e => { const v = e.target.value.replace(/\D/g, ''); onUpdate({ ...task, decimals: v ? Number(v) : undefined }) }}
                      placeholder={t('Знаков после запятой')} aria-label={t('Знаков после запятой')}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <Switch checked={task.decimal ?? true} onChange={v => onUpdate({ ...task, decimal: v })} label={t('Десятичное число')} />
                    <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{t('Десятичное число')} <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('принимать 69,94 и 69.94')}</span></span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <Switch checked={task.numpad ?? true} onChange={v => onUpdate({ ...task, numpad: v })} label={t('Нампад на телефоне')} />
                    <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{t('Нампад на телефоне')} <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('цифровая клавиатура у ученика')}</span></span>
                  </label>
                </div>
              )}

              {/* fill — ответ по клеткам бланка ЕГЭ: число клеток (пусто — обычное поле) */}
              {task.type === 'fill' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
                  <input
                    style={{ ...inputSt, width: 160 }} inputMode="numeric"
                    value={task.cells ?? ''}
                    onChange={e => { const v = e.target.value.replace(/\D/g, ''); onUpdate({ ...task, cells: v ? Number(v) : undefined }) }}
                    placeholder={t('Клеток бланка ЕГЭ')} aria-label={t('Число клеток бланка')}
                  />
                  {!!task.cells && <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('ответ по клеткам, цифры по порядку')}</span>}
                </div>
              )}

              {/* wordBank / listenBank — reference sentence + optional distractor tiles (listenBank adds audio) */}
              {(task.type === 'wordBank' || task.type === 'listenBank') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {task.type === 'listenBank' && (
                    <AudioStimulusEditor
                      value={{ audioUrl: task.audioUrl, ttsText: task.ttsText, allowSlow: task.allowSlow }}
                      onChange={patch => onUpdate({ ...task, ...patch })}
                      inputStyle={inputSt}
                    />
                  )}
                  <AutoTextarea
                    value={task.sentence ?? ''}
                    onChange={v => onUpdate({ ...task, sentence: v })}
                    placeholder={t('Правильное предложение — разобьётся на плитки по словам')}
                    minHeight={TASK_TEXT_MIN_H}
                    style={taskTextSt}
                  />
                  <AutoTextarea
                    value={(task.distractors ?? []).join(', ')}
                    onChange={v => onUpdate({ ...task, distractors: v.split(',').map(s => s.trim()).filter(Boolean) })}
                    placeholder={t('Лишние слова-обманки через запятую (необязательно)')}
                    style={taskTextSt}
                  />
                </div>
              )}

              {/* pattern — подстановочный дрилл: шаблон конструкции и строки
                  замен. Строк ровно столько, сколько задал учитель: пустая
                  строка в конце добавляется кнопкой, а не висит всегда — иначе
                  дрилл на четыре подстановки всегда выглядел бы недоделанным. */}
              {task.type === 'pattern' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AutoTextarea
                    value={task.pattern ?? ''}
                    onChange={v => onUpdate({ ...task, pattern: v })}
                    placeholder={t('Шаблон конструкции, место подстановки — многоточие: «저는 …이에요»')}
                    style={taskTextSt}
                  />
                  <AutoTextarea
                    value={task.patternGloss ?? ''}
                    onChange={v => onUpdate({ ...task, patternGloss: v })}
                    placeholder={t('Перевод шаблона — «Я …»')}
                    style={taskTextSt}
                  />
                  {(task.patternItems ?? []).map((item, ii) => {
                    const patch = (next: Partial<PatternItem>) => onUpdate({
                      ...task,
                      patternItems: (task.patternItems ?? []).map((x, k) => k === ii ? { ...x, ...next } : x),
                    })
                    return (
                      <div key={ii} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <AutoTextarea
                          value={item.cue}
                          onChange={v => patch({ cue: v })}
                          placeholder={t('Подставляем')}
                          style={{ ...taskTextSt, flex: '0 0 30%' }}
                        />
                        <AutoTextarea
                          value={item.answer}
                          onChange={v => patch({ answer: v })}
                          placeholder={t('Что должно получиться целиком')}
                          style={{ ...taskTextSt, flex: 1 }}
                        />
                        <button data-hover="layer"
                          onClick={() => onUpdate({ ...task, patternItems: (task.patternItems ?? []).filter((_, k) => k !== ii) })}
                          aria-label={t('Удалить строку')}
                          style={{
                            flexShrink: 0, width: 34, height: 34, borderRadius: 10, cursor: 'pointer',
                            border: '1px solid var(--color-border-soft)', background: 'transparent',
                            color: 'var(--color-muted)', fontFamily: 'inherit',
                          }}
                        >
                          <LoopTextIcon icon={LoopMarkX}>×</LoopTextIcon></button>
                      </div>
                    )
                  })}
                  <button data-hover="layer"
                    onClick={() => onUpdate({ ...task, patternItems: [...(task.patternItems ?? []), { cue: '', answer: '' }] })}
                    style={{
                      alignSelf: 'flex-start', padding: '8px 14px', borderRadius: 999, cursor: 'pointer',
                      border: '1px solid transparent', background: 'var(--color-bg-3)',
                      color: 'var(--color-text-2)', fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
                    }}
                  >
                    <OpticalText as="iskra-button-label">+ {t('Строка подстановки')}</OpticalText>
                  </button>
                </div>
              )}

              {/* videoWatch — ссылка на ролик и условия зачёта. Скачивать и
                  перезаливать ничего не нужно: ролик встраивается плеером,
                  как и запись урока (см. lib/videoSource.ts). */}
              {task.type === 'videoWatch' && (() => {
                const src = parseVideoSource(task.videoUrl)
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div>
                      <Label>{t('Ссылка на видео')}</Label>
                      <input
                        value={task.videoUrl ?? ''}
                        onChange={e => onUpdate({ ...task, videoUrl: e.target.value.trim() })}
                        placeholder="https://youtu.be/…"
                        style={{ ...inputSt, width: '100%' }}
                      />
                      <div style={{
                        fontSize: 11, marginTop: 6,
                        color: src ? 'var(--color-text-3)' : 'var(--color-red-text)',
                      }}>
                        {src
                          ? t('Ссылка распознана — ролик откроется прямо в домашке.')
                          : task.videoUrl
                            ? t('Ссылка не распознана: нужен YouTube, RuTube, своя страница записи или файл видео.')
                            : t('Без ссылки задание покажется ученику обычным полем ответа.')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <Label>{t('Начать с минуты')}</Label>
                        <input
                          value={task.videoStart ? String(Math.round(task.videoStart / 60)) : ''}
                          onChange={e => {
                            const min = Number(e.target.value.replace(/[^0-9]/g, ''))
                            onUpdate({ ...task, videoStart: min > 0 ? min * 60 : undefined })
                          }}
                          placeholder="0"
                          style={{ ...inputSt, width: 90, textAlign: 'center' }}
                        />
                      </div>
                      <div>
                        <Label>{t('Сколько смотреть, минут')}</Label>
                        <input
                          value={task.videoWatchSeconds ? String(Math.round(task.videoWatchSeconds / 60)) : ''}
                          onChange={e => {
                            const min = Number(e.target.value.replace(/[^0-9]/g, ''))
                            onUpdate({ ...task, videoWatchSeconds: min > 0 ? min * 60 : undefined })
                          }}
                          placeholder={t('весь ролик')}
                          style={{ ...inputSt, width: 150, textAlign: 'center' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <Label>{t('Чей ролик')}</Label>
                        <input
                          value={task.videoCredit ?? ''}
                          onChange={e => onUpdate({ ...task, videoCredit: e.target.value })}
                          placeholder={t('Канал или автор')}
                          style={{ ...inputSt, width: '100%' }}
                        />
                      </div>
                    </div>
                    {/* Порог считается по РЕАЛЬНО отсмотренному, а не по позиции
                        ползунка: перемотка в конец не засчитывает ничего. */}
                    <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>
                      {task.videoWatchSeconds
                        ? t('Задание закроется, когда ученик просмотрит столько минут. Перемотка не засчитывается.')
                        : t('Задание закроется, когда просмотрено 90% ролика. Для серии или фильма поставь минуты — иначе домашка займёт весь вечер.')}
                    </div>
                  </div>
                )
              })()}

              {/* trace — какую букву обводят. Выбор из алфавита, а не поле
                  ввода: черты берутся из data/hangul.ts по самой букве, и
                  напечатанный слог (이) или латиница дали бы пустой холст. */}
              {task.type === 'trace' && (
                <div>
                  <Label>{t('Буква для обводки')}</Label>
                  <ChamoPicker value={task.chamo ?? ''} onChange={chamo => onUpdate({ ...task, chamo, ttsText: chamo })} accent={cfg.color} accentBg={cfg.bg} />
                </div>
              )}

              {/* buildSyllable — эталонный слог. Состав считается по нему же,
                  поэтому проверяем ввод сразу: слог, а не буква и не слово. */}
              {task.type === 'buildSyllable' && (() => {
                const syl = task.syllable ?? ''
                const parts = chamoOf(syl)
                const ok = [...syl].length === 1 && parts.length >= 2
                return (
                  <div>
                    <Label>{t('Слог, который собирают')}</Label>
                    <input
                      value={syl}
                      onChange={e => {
                        // Один слог, не строка: задание про состав ОДНОГО слога.
                        const next = [...e.target.value.trim()].slice(-1).join('')
                        onUpdate({ ...task, syllable: next, ttsText: next })
                      }}
                      placeholder={t('Например 김')}
                      style={{ ...inputSt, width: 120, fontSize: 24, textAlign: 'center', padding: '8px 12px' }}
                    />
                    <div style={{ fontSize: 11, color: ok ? 'var(--color-text-3)' : 'var(--color-red-text)', marginTop: 6 }}>
                      {ok
                        ? `${syl} = ${parts.join(' + ')} — ${t('ученик соберёт слог из этих букв')}`
                        : syl
                          ? t('Это не слог хангыля — буква, латиница или знак. Разбирать на буквы нечего.')
                          : t('Пока слог не указан, задание покажется ученику обычным полем ответа.')}
                    </div>
                  </div>
                )
              })()}

              {/* unscramble — «написано неправильно»: учитель задаёт только
                  правильное слово, неправильное написание считается само (и
                  показывается тут же — чтобы было видно, что увидит ученик). */}
              {task.type === 'unscramble' && (() => {
                const units = charUnits(task.answer ?? '')
                const ok = units.length >= 2
                return (
                  <div>
                    <Label>{t('Правильное слово или фраза')}</Label>
                    <AutoTextarea
                      value={task.answer ?? ''}
                      onChange={v => onUpdate({ ...task, answer: v })}
                      placeholder={t('Например 안녕하세요')}
                      style={taskTextSt}
                    />
                    <div style={{ fontSize: 11, color: ok ? 'var(--color-text-3)' : 'var(--color-red-text)', marginTop: 6 }}>
                      {ok
                        ? `${t('Ученик увидит')} «${scrambleUnits(units).join('')}» ${t('и пересоберёт правильно из плиток.')}`
                        : t('Нужно хотя бы два знака — иначе переставлять нечего, и задание покажется обычным полем ответа.')}
                    </div>
                  </div>
                )
              })()}

              {/* charBank — ряд слогов с обманками: собрать слово тапами. */}
              {task.type === 'charBank' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AutoTextarea
                    value={task.answer ?? ''}
                    onChange={v => onUpdate({ ...task, answer: v })}
                    placeholder={t('Слово или фраза, которую собирают — разобьётся на слоги-плитки')}
                    style={taskTextSt}
                  />
                  <AutoTextarea
                    value={(task.distractors ?? []).join(', ')}
                    onChange={v => onUpdate({ ...task, distractors: v.split(',').map(s => s.trim()).filter(Boolean) })}
                    placeholder={t('Слоги-обманки через запятую (пусто — похожие подберутся сами)')}
                    style={taskTextSt}
                  />
                  <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>
                    {t('Ученик собирает слово тапами из ряда слогов; часть слогов — обманки, клавиатура не нужна.')}
                  </div>
                </div>
              )}

              {/* jamoType — набор слова по буквам на экранной клавиатуре. */}
              {task.type === 'jamoType' && (() => {
                const units = charUnits(task.answer ?? '')
                const keys = units.flatMap(keysOf)
                const hangul = units.length > 0 && units.every(isSyllable)
                const ok = hangul && units.length >= 2
                return (
                  <div>
                    <Label>{t('Слово, которое набирают')}</Label>
                    <AutoTextarea
                      value={task.answer ?? ''}
                      onChange={v => onUpdate({ ...task, answer: v })}
                      placeholder={t('Например 안녕')}
                      style={taskTextSt}
                    />
                    <div style={{ fontSize: 11, color: ok ? 'var(--color-text-3)' : 'var(--color-red-text)', marginTop: 6 }}>
                      {ok
                        ? `${t('Нажатия')}: ${keys.join(' ')} — ${t('слоги соберутся у ученика на глазах.')}`
                        : !task.answer
                          ? t('Пока слово не задано, задание покажется ученику обычным полем ответа.')
                          : !hangul
                            ? t('Нужно слово хангылем: набор по буквам собирает слоги, латинице и кириллице собираться не из чего.')
                            // Один слог — это «Собрать слог»: там буквы встают по местам
                            // квадрата, здесь буквы перетекают через границу слога. На
                            // одном слоге второе не наступает, и задания совпадают.
                            : t('Нужно слово от двух слогов: на одном слоге это то же самое, что «Собрать слог» — возьмите тот тип.')}
                    </div>
                  </div>
                )
              })()}

              {/* dialogGap — реплики диалога, в одной пропуск «____». */}
              {task.type === 'dialogGap' && (() => {
                const lines = task.dialog ?? []
                const hasGap = lines.some(l => l.text.includes('____'))
                const setLines = (next: typeof lines) => onUpdate({ ...task, dialog: next })
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Label>{t('Реплики диалога — пропуск отметьте «____»')}</Label>
                    {lines.map((line, li) => (
                      <div key={li} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <input
                          value={line.speaker}
                          onChange={e => setLines(lines.map((x, k) => k === li ? { ...x, speaker: e.target.value } : x))}
                          placeholder="A"
                          style={{ ...inputSt, width: 64, textAlign: 'center', flexShrink: 0 }}
                        />
                        <AutoTextarea
                          value={line.text}
                          onChange={v => setLines(lines.map((x, k) => k === li ? { ...x, text: v } : x))}
                          placeholder={`${t('Реплика')} ${li + 1}`}
                          style={{ ...taskTextSt, flex: 1 }}
                        />
                        {lines.length > 2 && (
                          <button data-hover="layer"
                            onClick={() => setLines(lines.filter((_, k) => k !== li))}
                            style={{ width: 24, height: 24, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0, marginTop: 6 }}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button data-hover="layer"
                      onClick={() => setLines([...lines, { speaker: lines.length % 2 ? 'A' : 'B', text: '' }])}
                      style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}
                    >
                      <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить реплику')}</OpticalText>
                    </button>
                    <AutoTextarea
                      value={task.answer ?? ''}
                      onChange={v => onUpdate({ ...task, answer: v })}
                      placeholder={t('Что стоит на месте пропуска — правильный ответ')}
                      style={taskTextSt}
                    />
                    <AutoTextarea
                      value={(task.distractors ?? []).join(', ')}
                      onChange={v => onUpdate({ ...task, distractors: v.split(',').map(s => s.trim()).filter(Boolean) })}
                      placeholder={t('Варианты-обманки через запятую (пусто — ученик впишет сам)')}
                      style={taskTextSt}
                    />
                    <div style={{ fontSize: 11, color: hasGap ? 'var(--color-text-3)' : 'var(--color-red-text)' }}>
                      {hasGap
                        ? t('Реплики озвучатся разными голосами: у каждого спикера свой. Пропуск голос не читает.')
                        : t('Ни в одной реплике нет «____» — отметьте пропуск, иначе вставлять нечего.')}
                    </div>
                  </div>
                )
              })()}

              {/* Четыре типа, редактор которых общий с «Домашками», — он один
                  на две страницы, чтобы поля не разъезжались (компонент
                  components/teacher/ExtraTaskEditors). */}
              <ExtraTaskEditors task={task} onUpdate={onUpdate} accent={cfg} />

              {/* wordDrop — строки с пропуском и общий банк слов. */}
              {task.type === 'wordDrop' && (() => {
                const rows = task.gaps ?? []
                const setRows = (next: typeof rows) => onUpdate({ ...task, gaps: next })
                const noMark = rows.filter(r => r.text && !r.text.includes('____'))
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Label>{t('Строки с пропуском — место пропуска отметьте «____»')}</Label>
                    {rows.map((row, ri) => {
                      const patch = (next: Partial<typeof row>) =>
                        setRows(rows.map((x, k) => k === ri ? { ...x, ...next } : x))
                      return (
                        <div key={ri} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                          <span style={{ width: 24, height: 24, marginTop: 6, borderRadius: 8, flexShrink: 0, background: cfg.bg, color: cfg.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>{ri + 1}</span>
                          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <AutoTextarea
                              value={row.text}
                              onChange={v => patch({ text: v })}
                              placeholder={t('친구와 ____이 있는데 늦었어요.')}
                              style={taskTextSt}
                            />
                            <div style={{ display: 'flex', gap: 6 }}>
                              <AutoTextarea
                                value={row.answer}
                                onChange={v => patch({ answer: v })}
                                placeholder={t('Слово в пропуск')}
                                style={{ ...taskTextSt, flex: '0 0 34%' }}
                              />
                              <AutoTextarea
                                value={row.gloss ?? ''}
                                onChange={v => patch({ gloss: v })}
                                placeholder={t('Перевод строки — условие задачи, а не подсказка ответа')}
                                style={{ ...taskTextSt, flex: 1 }}
                              />
                            </div>
                          </div>
                          {rows.length > 1 && (
                            <button data-hover="layer"
                              onClick={() => setRows(rows.filter((_, k) => k !== ri))}
                              style={{ width: 24, height: 24, marginTop: 6, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                    <button data-hover="layer"
                      onClick={() => setRows([...rows, { text: '', answer: '' }])}
                      style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}
                    >
                      <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить строку с пропуском')}</OpticalText>
                    </button>
                    <AutoTextarea
                      value={(task.distractors ?? []).join(', ')}
                      onChange={v => onUpdate({ ...task, distractors: v.split(',').map(x => x.trim()).filter(Boolean) })}
                      placeholder={t('Лишние слова в банк через запятую (иначе последнее слово встанет само)')}
                      style={taskTextSt}
                    />
                    <div style={{ fontSize: 11, color: noMark.length ? 'var(--color-red-text)' : 'var(--color-text-3)' }}>
                      {noMark.length
                        ? t('В строке нет «____» — отметьте место пропуска, иначе вставлять некуда.')
                        : t('Банк собирается из ответов и общий на все строки: слово, поставленное не туда, пропадёт у другой строки.')}
                    </div>
                  </div>
                )
              })()}

              {/* crossword — слова и подсказки; сетка считается сама. */}
              {task.type === 'crossword' && (() => {
                const items = task.clues ?? []
                const setItems = (next: typeof items) => onUpdate({ ...task, clues: next })
                const ready = items.filter(c => c.answer.trim() && c.clue.trim())
                const grid = ready.length >= 2 ? buildCrossword(ready) : null
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <Label>{t('Слова кроссворда и подсказки-значения')}</Label>
                    {items.map((item, ci) => {
                      const patch = (next: Partial<typeof item>) =>
                        setItems(items.map((x, k) => k === ci ? { ...x, ...next } : x))
                      return (
                        <div key={ci} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                          <AutoTextarea
                            value={item.answer}
                            onChange={v => patch({ answer: v })}
                            placeholder={t('Слово-ответ')}
                            style={{ ...taskTextSt, flex: '0 0 32%' }}
                          />
                          <AutoTextarea
                            value={item.clue}
                            onChange={v => patch({ clue: v })}
                            placeholder={t('Подсказка — значение слова')}
                            style={{ ...taskTextSt, flex: 1 }}
                          />
                          {items.length > 2 && (
                            <button data-hover="layer"
                              onClick={() => setItems(items.filter((_, k) => k !== ci))}
                              style={{ width: 24, height: 24, marginTop: 6, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                    <button data-hover="layer"
                      onClick={() => setItems([...items, { answer: '', clue: '' }])}
                      style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--color-bg-3)', cursor: 'pointer', fontSize: 12, color: 'var(--color-muted)', fontFamily: 'inherit' }}
                    >
                      <Plus size={12} /> <OpticalText as="iskra-button-label">{t('Добавить слово')}</OpticalText>
                    </button>
                    <div style={{ fontSize: 11, color: grid ? 'var(--color-text-3)' : 'var(--color-red-text)' }}>
                      {grid
                        ? `${t('Сетка')}: ${grid.rows}×${grid.cols}, ${t('пересечений')} ${grid.words.filter(w => w.dir === 'down').length}. ${t('Слова без общих слогов встают отдельными строками — это нормально.')}`
                        : t('Нужно хотя бы два слова с подсказками — иначе сетку не из чего строить.')}
                    </div>
                  </div>
                )
              })()}

              {/* flashcard — словарная карточка: лицо (слово) и оборот (перевод).
                  Без этого блока карточки выглядели в редакторе пустыми: у них
                  нет ни вариантов, ни эталона в обычном поле, только front/back. */}
              {task.type === 'flashcard' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AutoTextarea
                    value={task.front ?? ''}
                    onChange={v => onUpdate({ ...task, front: v, question: cardLabel(v, task.reading) })}
                    placeholder={t('Лицевая сторона — слово на изучаемом языке')}
                    style={taskTextSt}
                  />
                  {/* Чтение отдельным полем, а не в скобках внутри слова: ученик
                      может его выключить, когда начнёт читать письмо сам. В
                      подписи задания оно остаётся — иначе список словарных
                      карточек в редакторе не читается для чужого письма. */}
                  <AutoTextarea
                    value={task.reading ?? ''}
                    onChange={v => onUpdate({ ...task, reading: v, question: cardLabel(task.front, v) })}
                    placeholder={t('Чтение — романизация, кана, транскрипция (можно пусто)')}
                    style={taskTextSt}
                  />
                  <AutoTextarea
                    value={task.back ?? ''}
                    onChange={v => onUpdate({ ...task, back: v })}
                    placeholder={t('Оборот — перевод. Несколько вариантов через запятую')}
                    style={taskTextSt}
                  />
                </div>
              )}

              {/* minimalPair — audio + two look-alike options, pick which was heard */}
              {task.type === 'minimalPair' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AudioStimulusEditor
                    value={{ audioUrl: task.audioUrl, ttsText: task.ttsText, allowSlow: task.allowSlow }}
                    onChange={patch => onUpdate({ ...task, ...patch })}
                    inputStyle={inputSt}
                  />
                  {/* Верный вариант отмечается галочкой внутри самого поля —
                      отдельной подписи «верный» под полем нет. Выбор один:
                      клик по галочке переносит её со второго варианта. */}
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['A', 'B'] as const).map(side => {
                      const isCorrect = (task.correctPair ?? 'A') === side
                      return (
                        <div key={side} style={{
                          flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8,
                          padding: '0 10px 0 0', borderRadius: 11,
                          border: `1.5px solid ${isCorrect ? 'var(--color-control-accent)' : 'var(--color-border-medium)'}`,
                          background: 'var(--color-bg-input)', transition: 'border-color 0.15s',
                        }}>
                          <AutoTextarea
                            value={(side === 'A' ? task.pairA : task.pairB) ?? ''}
                            onChange={v => onUpdate({ ...task, [side === 'A' ? 'pairA' : 'pairB']: v })}
                            placeholder={side === 'A' ? t('Вариант A') : t('Вариант B')}
                            style={{
                              flex: 1, minWidth: 0, padding: '10px 0 10px 12px', border: 'none', borderRadius: 0,
                              background: 'transparent', fontSize: 13, lineHeight: TASK_TEXT_LH, color: 'var(--color-text)',
                              fontFamily: 'inherit', outline: 'none',
                            }}
                          />
                          <span title={t('Верный ответ')} style={{ display: 'flex', flexShrink: 0 }}>
                            <Checkbox
                              checked={isCorrect}
                              // Снять галочку нельзя: верный из двух всегда один,
                              // её можно только перенести на соседнее поле.
                              onChange={() => onUpdate({ ...task, correctPair: side })}
                              size={20}
                            />
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* listenType — audio stimulus + reference answer (auto-graded) */}
              {task.type === 'listenType' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <AudioStimulusEditor
                    value={{ audioUrl: task.audioUrl, ttsText: task.ttsText, allowSlow: task.allowSlow }}
                    onChange={patch => onUpdate({ ...task, ...patch })}
                    inputStyle={inputSt}
                  />
                  <AutoTextarea
                    value={task.answer ?? ''}
                    onChange={v => onUpdate({ ...task, answer: v })}
                    placeholder={t('Что ученик должен напечатать (правильный ответ)')}
                    minHeight={TASK_TEXT_MIN_H}
                    style={taskTextSt}
                  />
                </div>
              )}

              {/* speaking — read-aloud target + response window (teacher-reviewed) */}
              {task.type === 'speaking' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <AutoTextarea
                    value={task.targetText ?? ''}
                    onChange={v => onUpdate({ ...task, targetText: v })}
                    placeholder={t('Текст для чтения вслух (необязательно — иначе свободный ответ)')}
                    minHeight={TASK_TEXT_MIN_H}
                    style={taskTextSt}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="number" min={0} value={task.prepSeconds ?? 20}
                      onChange={e => onUpdate({ ...task, prepSeconds: Number(e.target.value) })}
                      placeholder={t('Подготовка, сек')} style={{ ...inputSt, flex: 1 }} />
                    <input type="number" min={5} value={task.responseSeconds ?? 90}
                      onChange={e => onUpdate({ ...task, responseSeconds: Number(e.target.value) })}
                      placeholder={t('Ответ, сек')} style={{ ...inputSt, flex: 1 }} />
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  )
}

// ─── Homework slots ───────────────────────────────────────────────────────────
// У урока основная домашка (hwTasks/hwDate) и сколько угодно доп. домашек
// (extraHw). hwTab — какая открыта: MAIN_HW или id доп. домашки; поднят на
// уровень страницы, чтобы левая колонка и список заданий в центре совпадали.
// Своего названия у домашки нет — у ученика это «Домашка по теме «<урок>»» и
// «Доп 1 · <урок>».

interface CEExtraHw { id: string; date?: string; tasks: HWTask[] }
const MAIN_HW = 'main'

/** Открытая домашка. Незнакомый hwTab (доп. удалили, старое 'lesson'/'rec' из
 *  sessionStorage) — основная. */
function hwSlot(lesson: CELesson, hwTab: string): { tab: string; tasks: HWTask[]; date?: string; time?: string } {
  const x = lesson.extraHw?.find(e => e.id === hwTab)
  return x
    ? { tab: x.id, tasks: x.tasks ?? [], date: x.date }
    : { tab: MAIN_HW, tasks: lesson.hwTasks ?? [], date: lesson.hwDate, time: lesson.hwTime }
}

function patchHwSlot(lesson: CELesson, hwTab: string, p: { tasks?: HWTask[]; date?: string; time?: string }): CELesson {
  if (lesson.extraHw?.some(e => e.id === hwTab)) {
    return { ...lesson, extraHw: lesson.extraHw.map(e => e.id === hwTab ? { ...e, ...p } : e) }
  }
  const next: CELesson = { ...lesson }
  if (p.tasks) next.hwTasks = p.tasks
  if ('date' in p || 'time' in p) {
    if ('date' in p) next.hwDate = p.date
    if ('time' in p) next.hwTime = p.time
    next.hwDateManual = !!(p.date || p.time || next.hwDate || next.hwTime)
  }
  return next
}

/** Вкладки «ДЗ · Доп 1 · Доп 2» и под ними кнопки «+ Доп. ДЗ» и «★ Сложное».
 *  Пока доп. домашек нет, вкладок нет вовсе — только кнопки. */
function HwSlotSwitch({ lesson, onUpdate, onPatchLesson, hwTab, setHwTab, hardMode, onToggleHard, hardCount }: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  hwTab: string
  setHwTab: (t: string) => void
  onPatchLesson: PatchLesson
  hardMode: boolean
  onToggleHard: () => void
  hardCount: number
}) {
  const t = useT()
  const extras = lesson.extraHw ?? []
  const active = hwSlot(lesson, hwTab).tab

  function addExtra() {
    const id = newExtraHwId()
    onUpdate({ ...lesson, extraHw: [...extras, { id, tasks: [] }] })
    setHwTab(id)
  }

  async function removeExtra(x: CEExtraHw, label: string) {
    if (x.tasks.length > 0) {
      const ok = await confirmDialog({
        title: `${t('Удалить')} «${label}»?`,
        message: t('Задания этой домашки удалятся вместе с ней.'),
        confirmLabel: t('Удалить'),
        tone: 'danger',
      })
      if (!ok) return
    }
    onPatchLesson(lesson.id, current => {
      const currentExtras = current.extraHw ?? []
      if (!currentExtras.some(extra => extra.id === x.id)) return current
      return { ...current, extraHw: currentExtras.filter(extra => extra.id !== x.id) }
    })
    setHwTab(MAIN_HW)
  }

  const btnBase: React.CSSProperties = {
    flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
    padding: '8px 8px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
    fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', transition: 'background 0.15s',
  }
  // «★ Сложное» переключает палитру слева на сложные задания; они ложатся в
  // домашку открытой вкладки (ДЗ или Доп).
  const addButton = (
    <div style={{ flexShrink: 0, display: 'flex', gap: 6 }}>
      <button data-hover="layer" onClick={addExtra} style={{
        ...btnBase, color: 'var(--color-green-text)',
        background: 'var(--color-green-soft)', border: '1px solid transparent',
      }}>
        <Plus size={14} strokeWidth={2} />
        <OpticalText as="iskra-button-label">{t('Доп. ДЗ')}</OpticalText>
      </button>
      <button data-hover="layer" onClick={onToggleHard} aria-pressed={hardMode} style={{
        ...btnBase, color: '#D97706',
        background: hardMode ? 'rgba(245,158,11,0.16)' : 'var(--color-amber-soft)',
        border: hardMode ? '1px solid rgba(245,158,11,0.7)' : '1px solid transparent',
      }}>
        <Star size={14} style={{ flexShrink: 0, color: '#F59E0B', fill: hardMode ? '#F59E0B' : 'none' }} />
        {t('Сложное')}
        {hardCount > 0 && (
          <span title={t('Заданий добавлено')} style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: 'rgba(245,158,11,0.18)' }}>{hardCount}</span>
        )}
      </button>
    </div>
  )
  if (extras.length === 0) return addButton

  const tabs = [
    { id: MAIN_HW, label: t('ДЗ'), n: (lesson.hwTasks ?? []).length, extra: null as CEExtraHw | null },
    ...extras.map((x, i) => ({ id: x.id, label: extraHwLabel(i, extras.length, t), n: x.tasks.length, extra: x as CEExtraHw | null })),
  ]
  return (
    <>
    {/* flexShrink 0: колонка — flex-столбец с прокруткой; без него ряд сплющивало
        в полоску, когда заданий много. Вкладки переносятся, а не режутся. */}
    <div style={{ flexShrink: 0, display: 'flex', flexWrap: 'wrap', gap: 4, padding: 4, borderRadius: 12, background: 'var(--color-bg-2)' }}>
      {tabs.map(tt => {
        const on = active === tt.id
        return (
          <div key={tt.id} role="button" tabIndex={0} data-hover="layer"
            onClick={() => setHwTab(tt.id)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setHwTab(tt.id) } }}
            style={{
              flex: '1 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '8px 8px', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
              background: on ? 'var(--color-green-soft)' : 'transparent',
              color: on ? 'var(--color-green-text)' : 'var(--color-text-3)',
              transition: 'background 0.15s',
            }}>
            {tt.label}
            {tt.n > 0 && (
              <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)', color: on ? '#fff' : 'var(--color-muted)' }}>{tt.n}</span>
            )}
            {on && tt.extra && (
              <button data-hover="layer"
                onClick={e => { e.stopPropagation(); void removeExtra(tt.extra!, tt.label) }}
                title={t('Удалить')} aria-label={`${t('Удалить')} ${tt.label}`}
                style={{ display: 'flex', padding: 0, margin: '0 -2px 0 0', border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', opacity: 0.7 }}
              >
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </div>
        )
      })}
    </div>
    {addButton}
    </>
  )
}

// ─── LEFT: Homework meta + task-type picker ──────────────────────────────────

export function HomeworkLeftPanel({
  lesson, onUpdate, onPatchLesson, hwTab, setHwTab, isLanguage = false, courseSubject, courseLessonIds,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  hwTab: string
  setHwTab: (t: string) => void
  onPatchLesson: PatchLesson
  isLanguage?: boolean
  /** Предмет курса — для подстановки в пикер ФИПИ по умолчанию. */
  courseSubject?: string
  courseLessonIds: string[]
}) {
  const t = useT()
  const slot = hwSlot(lesson, hwTab)
  const tasks = slot.tasks
  // Language types only appear for language courses; other courses keep the base palette.
  const palette = TASK_TYPES.filter(tt => isLanguage || !tt.languageOnly)

  // Режим палитры: обычные типы или сложные (кнопка «★ Сложное» наверху).
  const [hardMode, setHardMode] = useState(false)
  const [sourceExpanded, setSourceExpanded] = useState(false)
  const { ref: hwScrollRef, fade: hwFade, thumb: hwThumb, onScroll: onHwScroll } = useOverlayScroll()
  const basicCount = tasks.filter(t => !t.isHard).length
  const hardCount = tasks.filter(t => t.isHard).length


  function addTask(type: HWTaskType, isHard: boolean) {
    onUpdate(patchHwSlot(lesson, slot.tab, { tasks: [...tasks, makeHWTask(type, isHard)] }))
  }

  function addFromBank(bt: BankTask, isHard: boolean) {
    onUpdate(patchHwSlot(lesson, slot.tab, { tasks: [...tasks, hwTaskFromBank(bt, isHard)] }))
  }

  const testlyIds = new Set(tasks.flatMap(x => (x.type === 'testly' && x.testly ? [x.testly.id] : [])))

  // Сложные задания: развёрнутый ответ, выбор и доска (ребёнок рисует решение).
  const hardTaskTypes = TASK_TYPES.filter(t => t.type === 'extended' || t.type === 'single' || t.type === 'multi' || t.type === 'whiteboard')

  return (
    <div style={{
      width: 248, flexShrink: 0,
      background: 'rgba(var(--glass-rgb), 0.88)',
      backdropFilter: 'var(--blur-glass)',
      WebkitBackdropFilter: 'var(--blur-glass)',
      border: '1px solid var(--color-border-glass)',
      boxShadow: 'var(--shadow-sm-page)',
      borderRadius: 18,
      display: 'flex', flexDirection: 'column',
      // По высоте колонки, а не окна: колонка уже обрезана вьюпортом, а лишние
      // 100vh вылезали за неё и обрезали низ списка типов заданий.
      maxHeight: '100%', position: 'relative', overflow: 'hidden',
    }}>
      {!sourceExpanded && <ScrollOverlays thumb={hwThumb} />}
      <div inert={sourceExpanded} ref={hwScrollRef} onScroll={onHwScroll} className="no-scrollbar" style={{
        // overflowX hidden: с overflowY auto браузер делает auto и по X — любой
        // слишком широкий ряд (английские подписи) давал боковую прокрутку.
        flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain',
        padding: RAIL_PAD, display: 'flex', flexDirection: 'column', gap: 12,
        visibility: sourceExpanded ? 'hidden' : undefined,
        ...fadeMask(hwFade),
      }}>
      <HwSlotSwitch lesson={lesson} onUpdate={onUpdate} onPatchLesson={onPatchLesson} hwTab={hwTab} setHwTab={setHwTab}
        hardMode={hardMode} onToggleHard={() => setHardMode(m => !m)} hardCount={hardCount} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <CalendarPicker
          value={slot.date ?? ''}
          placeholder={t('Дата сдачи')}
          onChange={v => onUpdate(patchHwSlot(lesson, slot.tab, { date: v || undefined }))}
        />
        <PickerSelect
          value={slot.time ?? ''}
          onChange={v => onUpdate(patchHwSlot(lesson, slot.tab, { time: v || undefined }))}
          icon={Clock}
          placeholder={t('Время сдачи')}
          allowEmpty
          options={Array.from({ length: 48 }, (_, i) => {
            const h = Math.floor(i / 2)
            const m = i % 2 === 0 ? '00' : '30'
            const tm = `${String(h).padStart(2, '0')}:${m}`
            return { value: tm, label: tm }
          })}
        />
      </div>

      <div style={{ height: 1, background: 'var(--color-border-soft)', margin: '2px 0' }} />

      {!hardMode ? (
      <PaletteSection title={t('ТИП ЗАДАНИЯ')} count={basicCount}>
        {palette.map(tt => (
          <TaskTypeRow key={tt.type} type={tt.type} onClick={() => addTask(tt.type, false)} />
        ))}
      </PaletteSection>
      ) : (
      <PaletteSection title={t('СЛОЖНОЕ ЗАДАНИЕ')} count={hardCount} accent="#D97706">
        {hardTaskTypes.map(tt => (
          <button data-hover="own" key={tt.type + '_hard'} onClick={() => addTask(tt.type, true)} style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '10px 12px', borderRadius: 13,
            border: 'none', background: 'rgba(245,158,11,0.1)',
            cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', width: '100%',
            transition: 'opacity 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.opacity = '0.8')}
          onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
          >
            <Star size={14} style={{ color: '#F59E0B', fill: '#F59E0B', flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-peach-text)' }}>{t(tt.label)}</span>
          </button>
        ))}
      </PaletteSection>
      )}
      </div>
      <div style={{
        // Keep the hidden palette's viewport unchanged while the source is absolute.
        minHeight: 2 * 44 + 8 + 2 * RAIL_PAD + 1,
        flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8,
        padding: RAIL_PAD, borderTop: sourceExpanded ? '1px solid transparent' : '1px solid var(--color-border-soft)',
      }}>
        <CourseTaskSources expandToRail onInlineOpenChange={setSourceExpanded} key={`${lesson.id}:${slot.tab}:${hardMode}`} courseSubject={courseSubject} courseLessonIds={courseLessonIds} addedTestlyIds={testlyIds}
          onPickTask={task => addFromBank(task, hardMode)}
          onPickTestly={test => onUpdate(patchHwSlot(lesson, slot.tab, { tasks: [...tasks, { ...makeHWTask('testly', hardMode), question: test.title, testly: testlyRef(test) }] }))}
          onPickExam={(subtype, line, catalog) => onUpdate(patchHwSlot(lesson, slot.tab, { tasks: [...tasks, { ...makeExamTaskDraft(subtype, line, catalog, uid()), isHard: hardMode }] }))}
        />
      </div>
    </div>
  )
}

// ─── Palette section: header with the added-task count + its types ──────────

function PaletteSection({ title, count, accent, children }: {
  title: string
  count: number
  accent?: string
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px' }}>
        <span style={{ flex: 1, fontSize: 10, fontWeight: 700, letterSpacing: 0.8, color: accent ?? 'var(--color-text-3)' }}>
          {title}
        </span>
        {count > 0 && (
          // Счётчик — это УЖЕ ДОБАВЛЕННЫЕ задания, а не длина палитры под
          // заголовком. Рядом со словом «ТИП ЗАДАНИЯ» цифра читается как
          // «столько типов», поэтому она подписана.
          <span title={t('Заданий добавлено')} style={{
            fontSize: 10, fontWeight: 700, padding: '1px 8px', borderRadius: 999,
            background: accent ? 'rgba(245,158,11,0.15)' : 'var(--color-bg-3)',
            color: accent ?? 'var(--color-muted)',
          }}>{count}</span>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10 }}>
        {children}
      </div>
    </div>
  )
}

// ─── CENTER: Homework task list only ─────────────────────────────────────────

function CenterHomework({
  lesson, onUpdate, onTaskPhotoChange, hwTab,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  onTaskPhotoChange: (lessonId: string, slot: string | null, taskId: string, image: string | undefined) => void
  hwTab: string
}) {
  const t = useT()
  const isDesktop = useIsDesktop() || IS_PC
  const slot = hwSlot(lesson, hwTab)
  const tasks = slot.tasks
  // Пустая основная домашка у урока предметного курса: задания живут в коде
  // (authoredLessons.ts), ученик их видит — показываем их здесь же, а не «пусто».
  const codeHw = slot.tab === MAIN_HW && tasks.length === 0 ? authoredLesson(lesson.id) : undefined

  // Drag-to-reorder. The whole card can't be `draggable` (it would block text
  // selection inside the textareas), so dragging is «armed» only on grip
  // mousedown and disarmed on dragend.
  const [armedId, setArmedId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIdx, setDropIdx] = useState<number | null>(null)
  const clearDrag = () => { setDragId(null); setDropIdx(null); setArmedId(null) }

  function setTasks(next: HWTask[]) { onUpdate(patchHwSlot(lesson, slot.tab, { tasks: next })) }
  function removeTask(id: string) { setTasks(tasks.filter(t => t.id !== id)) }
  function updateTask(updated: HWTask) { setTasks(tasks.map(t => t.id === updated.id ? updated : t)) }

  function commitDrop() {
    if (dragId == null || dropIdx == null) { clearDrag(); return }
    const cur = [...tasks]
    const from = cur.findIndex(t => t.id === dragId)
    if (from === -1) { clearDrag(); return }
    const [moved] = cur.splice(from, 1)
    const insertAt = from < dropIdx ? dropIdx - 1 : dropIdx
    cur.splice(insertAt, 0, moved)
    setTasks(cur)
    clearDrag()
  }

  const DropLine = () => (
    <div style={{ height: 2, background: 'var(--color-green-text)', borderRadius: 2, margin: '-4px 0', pointerEvents: 'none' }} />
  )

  return (
    <OverlayScrollArea style={{ flex: 1 }} padding={isDesktop ? '20px 16px' : '20px 24px'}>
      {codeHw && codeHw.quiz.length > 0 ? (
        <div style={{ maxWidth: isDesktop ? undefined : PAGE_WIDTH.form, margin: isDesktop ? undefined : '0 auto' }}>
          <CodeHomeworkPreview quiz={codeHw.quiz} hardTask={codeHw.hardTask} />
        </div>
      ) : tasks.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 280, gap: 10 }}>
          <BookOpen size={36} style={{ opacity: 0.15, color: 'var(--color-muted)' }} />
          <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('Выберите тип задания слева')}</span>
          <span style={{ fontSize: 12, color: 'var(--color-text-4)', display: 'flex', alignItems: 'center', gap: 6 }}>
            {t('Сложные задания — кнопкой')}
            <Star size={12} style={{ color: '#F59E0B', fill: '#F59E0B' }} />
            {t('Сложное')}
          </span>
        </div>
      ) : (
        <div style={{ maxWidth: isDesktop ? undefined : PAGE_WIDTH.form, margin: isDesktop ? undefined : '0 auto' }}>
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            onDrop={e => { e.preventDefault(); commitDrop() }}
            onDragOver={e => e.preventDefault()}
          >
            {tasks.map((task, i) => (
              <div
                key={task.id}
                draggable={armedId === task.id}
                onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; setDragId(task.id) }}
                onDragEnd={clearDrag}
                onDragOver={e => {
                  if (dragId == null) return
                  e.preventDefault()
                  const rect = e.currentTarget.getBoundingClientRect()
                  setDropIdx(e.clientY < rect.top + rect.height / 2 ? i : i + 1)
                }}
                style={{ opacity: dragId === task.id ? 0.4 : 1 }}
              >
                {dragId != null && dropIdx === i && <DropLine />}
                <CourseTaskEditor
                  task={task}
                  index={i}
                  onUpdate={updateTask}
                  onPhotoChange={image => onTaskPhotoChange(lesson.id, slot.tab, task.id, image)}
                  onDelete={() => removeTask(task.id)}
                  onGripDown={() => setArmedId(task.id)}
                />
                {dragId != null && dropIdx === tasks.length && i === tasks.length - 1 && <DropLine />}
              </div>
            ))}
          </div>
        </div>
      )}
    </OverlayScrollArea>
  )
}

// ─── CENTER: Test node editor (final test quiz) ───────────────────────────────

function CenterTestView({
  lesson, onUpdate, onTaskPhotoChange, onBack,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  onTaskPhotoChange: (lessonId: string, slot: string | null, taskId: string, image: string | undefined) => void
  onBack: () => void
}) {
  const t = useT()
  const tasks = lesson.testTasks ?? []
  function removeTask(id: string) { onUpdate({ ...lesson, testTasks: tasks.filter(t => t.id !== id) }) }
  function updateTask(updated: HWTask) { onUpdate({ ...lesson, testTasks: tasks.map(t => t.id === updated.id ? updated : t) }) }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{ padding: '10px 16px 12px', borderBottom: '1px solid var(--color-border-soft)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 999, background: 'var(--color-green-soft)', color: 'var(--color-green-text)', fontSize: 11, fontWeight: 700 }}>
            <TimedTest size={12} /> {t('Финальный тест')}
          </div>
        </div>
        <Label>{t('Название теста')}</Label>
        <ContentInput value={lesson.title} onChange={e => onUpdate({ ...lesson, title: e.target.value })} style={{ ...inputSt, padding: '8px 12px', fontSize: 13 }} placeholder={t('Например: Контрольная по модулю 1')} />
        <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Unlock size={12} /> {t('Откроется у студента автоматически после прохождения предыдущего модуля')}
        </div>
      </div>

      {/* Task list — centred, same shape as the homework editor */}
      <OverlayScrollArea style={{ flex: 1 }} padding="20px var(--ce-content-gutter, 24px)">
        {tasks.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 280, gap: 10 }}>
            <TimedTest size={36} style={{ opacity: 0.15, color: 'var(--color-muted)' }} />
            <span style={{ fontSize: 13, color: 'var(--color-muted)', textAlign: 'center', maxWidth: 240 }}>{t('Выберите тип вопроса слева — составьте сами или возьмите из тренажёра')}</span>
          </div>
        ) : (
          <div style={{ maxWidth: `var(--ce-content-max-width, ${PAGE_WIDTH.form}px)`, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tasks.map((task, i) => (
              <CourseTaskEditor key={task.id} task={task} index={i} onUpdate={updateTask}
                onPhotoChange={image => onTaskPhotoChange(lesson.id, null, task.id, image)} onDelete={() => removeTask(task.id)} />
            ))}
          </div>
        )}
      </OverlayScrollArea>
    </div>
  )
}

// ─── LEFT: Test question-type picker (matches HomeworkLeftPanel as a rail card) ─
function TestLeftPanel({ lesson, onUpdate, isLanguage = false, courseSubject, courseLessonIds }: {
  courseSubject?: string
  courseLessonIds: string[]
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  isLanguage?: boolean
}) {
  const t = useT()
  const tasks = lesson.testTasks ?? []
  const palette = TASK_TYPES.filter(tt => isLanguage || !tt.languageOnly)
  const addTask = (type: HWTaskType) => onUpdate({ ...lesson, testTasks: [...tasks, makeHWTask(type, false)] })
  const addFromBank = (bt: BankTask) => onUpdate({ ...lesson, testTasks: [...tasks, hwTaskFromBank(bt, false)] })
  return (
    <OverlayScrollArea
      style={{ width: 248, flexShrink: 0, background: 'rgba(var(--glass-rgb), 0.7)', border: '1px solid var(--color-border-glass)', borderRadius: 18, maxHeight: '100%' }}
      padding={RAIL_PAD}
      scrollStyle={{ gap: 10, display: 'flex', flexDirection: 'column' }}
    >
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: 0.8, padding: '0 4px' }}>{t('СОСТАВИТЬ ВОПРОС')}</div>
      {palette.map(tt => <TaskTypeRow key={tt.type} type={tt.type} onClick={() => addTask(tt.type)} />)}
      <CourseTaskSources courseSubject={courseSubject} courseLessonIds={courseLessonIds}
        addedTestlyIds={new Set(tasks.flatMap(task => task.testly ? [task.testly.id] : []))}
        onPickTask={addFromBank}
        onPickTestly={test => onUpdate({ ...lesson, testTasks: [...tasks, { ...makeHWTask('testly', false), question: test.title, testly: testlyRef(test) }] })}
        onPickExam={(subtype, line, catalog) => onUpdate({ ...lesson, testTasks: [...tasks, makeExamTaskDraft(subtype, line, catalog, uid())] })}
      />
    </OverlayScrollArea>
  )
}

// ─── Students audience helpers (shared by left rail + center roster) ─────────

function useLessonAudience(
  lesson: CELesson,
  course: CourseEdData,
  groups: Array<{ id: string; name: string }>,
  allStudents: Array<{ id: string; name: string; groupId?: string }>,
) {
  const extraGroupIds = lesson.extraGroupIds ?? []
  const extraStudentIds = lesson.extraStudentIds ?? []

  const courseGroups = groups.filter(g => course.groupIds.includes(g.id))
  const courseStudents = allStudents.filter(s => course.studentIds.includes(s.id))
  const extraGroups = groups.filter(g => extraGroupIds.includes(g.id))
  const extraStudentsList = allStudents.filter(s => extraStudentIds.includes(s.id))

  const courseGroupStudents = allStudents.filter(s => courseGroups.some(g => g.id === s.groupId))
  const totalBaseline = new Set([...courseGroupStudents.map(s => s.id), ...courseStudents.map(s => s.id)])

  return { extraGroupIds, extraStudentIds, courseGroups, courseStudents, extraGroups, extraStudentsList, courseGroupStudents, totalBaseline }
}

// ─── LEFT rail: students — search + add controls ─────────────────────────────

function StudentsLeftPanel({
  lesson, onUpdate, course, groups, allStudents,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  course: CourseEdData
  groups: Array<{ id: string; name: string }>
  allStudents: Array<{ id: string; name: string; groupId?: string }>
}) {
  const t = useT()
  const [addTab, setAddTab] = useState<'group' | 'student'>('student')
  const { ref: choicesRef, fade: choicesFade, thumb: choicesThumb, onScroll: handleChoicesScroll } = useOverlayScroll()
  const [query, setQuery] = useState('')

  const { extraGroupIds, extraStudentIds, totalBaseline } = useLessonAudience(lesson, course, groups, allStudents)

  function toggleExtraGroup(id: string) {
    onUpdate({
      ...lesson,
      extraGroupIds: extraGroupIds.includes(id) ? extraGroupIds.filter(x => x !== id) : [...extraGroupIds, id],
    })
  }
  function toggleExtraStudent(id: string) {
    onUpdate({
      ...lesson,
      extraStudentIds: extraStudentIds.includes(id) ? extraStudentIds.filter(x => x !== id) : [...extraStudentIds, id],
    })
  }

  const q = query.trim().toLowerCase()
  const studentChoices = allStudents
    .filter(s => !totalBaseline.has(s.id))
    .filter(s => !q || s.name.toLowerCase().includes(q))
  const groupChoices = groups
    .filter(g => !course.groupIds.includes(g.id))
    .filter(g => !q || g.name.toLowerCase().includes(q))

  return (
    <div style={{
      width: 248, flexShrink: 0,
      background: 'rgba(var(--glass-rgb), 0.88)',
      backdropFilter: 'var(--blur-glass)',
      WebkitBackdropFilter: 'var(--blur-glass)',
      border: '1px solid var(--color-border-glass)',
      boxShadow: 'var(--shadow-sm-page)',
      borderRadius: 18, padding: RAIL_PAD,
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Users size={14} style={{ color: 'var(--color-green-text)' }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('Добавить к уроку')}</span>
      </div>

      {/* student / group toggle */}
      <div style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--color-bg-2)' }}>
        {(['student', 'group'] as const).map(tab => (
          <button data-hover="layer" key={tab} onClick={() => setAddTab(tab)} style={{
            flex: 1, padding: '6px 8px', borderRadius: 9, border: 'none', cursor: 'pointer',
            fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
            background: addTab === tab ? 'var(--color-green-soft)' : 'transparent',
            color: addTab === tab ? 'var(--color-green-text)' : 'var(--color-text-3)',
            transition: 'background 0.15s',
          }}>
            <OpticalText as="iskra-button-label">{tab === 'group' ? t('Группа') : t('Ученик')}</OpticalText>
          </button>
        ))}
      </div>

      {/* search */}
      <input
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder={addTab === 'student' ? t('Поиск ученика…') : t('Поиск группы…')}
        style={{ ...inputSt, padding: '8px 10px', fontSize: 12 }}
      />

      {/* choices list */}
      <div style={{ minHeight: 0, position: 'relative' }}>
        <ScrollOverlays thumb={choicesThumb} />
        <div ref={choicesRef} onScroll={handleChoicesScroll} className="no-scrollbar" style={{ maxHeight: 306, overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: 6, ...fadeMask(choicesFade) }}>
        {addTab === 'student' && studentChoices.map(s => {
          const on = extraStudentIds.includes(s.id)
          return (
            <button data-hover="layer" key={s.id} onClick={() => toggleExtraStudent(s.id)} style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%',
              padding: '8px 10px', borderRadius: 11,
              border: on ? '1.5px solid var(--color-green-text)' : '1.5px solid var(--color-border)',
              background: on ? 'var(--color-green-soft)' : 'transparent',
              cursor: 'pointer', fontFamily: 'inherit', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%',
                background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700,
                color: on ? '#fff' : 'var(--color-muted)', flexShrink: 0,
              }}>
                {tn(s.name).slice(0, 1).toUpperCase()}
              </div>
              <span style={{ fontSize: 13, fontWeight: 600, flex: 1, textAlign: 'left', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap', color: on ? 'var(--color-green-text)' : 'var(--color-text)' }}>
                {tn(s.name)}
              </span>
              {on ? <Check size={12} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} /> : <Plus size={12} style={{ color: 'var(--color-text-4)', flexShrink: 0 }} />}
            </button>
          )
        })}
        {addTab === 'student' && studentChoices.length === 0 && (
          <span style={{ fontSize: 12, color: 'var(--color-muted)', padding: '4px 2px' }}>
            {q ? t('Никого не найдено') : t('Все ученики уже в базовой аудитории')}
          </span>
        )}

        {addTab === 'group' && groupChoices.map(g => {
          const on = extraGroupIds.includes(g.id)
          return (
            <button data-hover="layer" key={g.id} onClick={() => toggleExtraGroup(g.id)} style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%',
              padding: '8px 10px', borderRadius: 11,
              border: on ? '1.5px solid var(--color-green-text)' : '1.5px solid var(--color-border)',
              background: on ? 'var(--color-green-soft)' : 'transparent',
              cursor: 'pointer', fontFamily: 'inherit', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s',
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: '50%',
                background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
                <Users size={14} style={{ color: on ? '#fff' : 'var(--color-muted)' }} />
              </div>
              <span style={{ fontSize: 13, fontWeight: 600, flex: 1, textAlign: 'left', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap', color: on ? 'var(--color-green-text)' : 'var(--color-text)' }}>
                {g.name}
              </span>
              {on ? <Check size={12} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} /> : <Plus size={12} style={{ color: 'var(--color-text-4)', flexShrink: 0 }} />}
            </button>
          )
        })}
        {addTab === 'group' && groupChoices.length === 0 && (
          <span style={{ fontSize: 12, color: 'var(--color-muted)', padding: '4px 2px' }}>
            {q ? t('Ничего не найдено') : t('Все группы уже в базовой аудитории')}
          </span>
        )}
        </div>
      </div>
    </div>
  )
}

// ─── CENTER: Lesson-level students tab — who actually has access ─────────────

function CenterLessonStudents({
  lesson, onUpdate, course, groups, allStudents, accessModes, onAccessModesChange,
}: {
  lesson: CELesson
  onUpdate: (updated: CELesson) => void
  course: CourseEdData
  groups: Array<{ id: string; name: string }>
  allStudents: Array<{ id: string; name: string; groupId?: string }>
  accessModes: Record<string, AccessMode>
  onAccessModesChange: (changes: Record<string, AccessMode>) => void
}) {
  const t = useT()
  const {
    extraGroupIds, extraStudentIds,
    courseGroups, courseStudents, extraGroups, extraStudentsList, totalBaseline,
  } = useLessonAudience(lesson, course, groups, allStudents)

  // Course-wide access mode (full / custom / by_date) is per-student, shared by
  // every lesson — surfaced here so it's reachable where teachers look. Editing
  // it changes the whole course, not just this lesson.
  const modeOf = (id: string): AccessMode => accessModes[id] ?? 'by_date'
  const setStudentMode = (id: string, mode: AccessMode) =>
    onAccessModesChange({ [id]: mode })
  const memberIdsOf = (groupId: string) =>
    allStudents.filter(s => s.groupId === groupId).map(s => s.id)
  const groupMode = (groupId: string): AccessMode | 'mixed' => {
    const ids = memberIdsOf(groupId)
    if (ids.length === 0) return 'by_date'
    const first = modeOf(ids[0])
    return ids.every(id => modeOf(id) === first) ? first : 'mixed'
  }
  const setGroupMode = (groupId: string, mode: AccessMode) =>
    onAccessModesChange(Object.fromEntries(memberIdsOf(groupId).map(id => [id, mode])))

  function removeExtraGroup(id: string) {
    onUpdate({ ...lesson, extraGroupIds: extraGroupIds.filter(x => x !== id) })
  }
  function removeExtraStudent(id: string) {
    onUpdate({ ...lesson, extraStudentIds: extraStudentIds.filter(x => x !== id) })
  }

  // total reach: baseline + extra students + students inside extra groups
  const extraGroupStudentIds = allStudents.filter(s => extraGroups.some(g => g.id === s.groupId)).map(s => s.id)
  const totalReach = new Set([...totalBaseline, ...extraStudentIds, ...extraGroupStudentIds])

  const baselineEmpty = totalBaseline.size === 0
  const extraEmpty = extraGroups.length === 0 && extraStudentsList.length === 0
  const n = totalReach.size
  const reachWord = n === 1 ? t('ученик') : n >= 2 && n <= 4 ? t('ученика') : t('учеников')
  const reachVerb = n === 1 ? t('видит этот урок') : t('видят этот урок')

  return (
    <OverlayScrollArea style={{ flex: 1 }} padding="24px var(--ce-content-gutter, 36px)">
      <div style={{ maxWidth: 'var(--ce-content-max-width, 560px)', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>

        {/* Total reach headline */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14,
          background: 'var(--color-green-soft)', border: '1px solid var(--color-border-glass)',
        }}>
          <div style={{ width: 38, height: 38, borderRadius: 11, background: 'var(--color-green-text)33', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Users size={18} style={{ color: 'var(--color-green-text)' }} />
          </div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--color-green-text)', lineHeight: 1.2 }}>
              {n} {reachWord}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginTop: 1 }}>{reachVerb}</div>
          </div>
        </div>

        {/* Baseline inherited from course */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-muted)' }} />
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-2)' }}>
              {t('Базовая аудитория курса')}
            </span>
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>· {totalBaseline.size} {t('уч.')}</span>
          </div>
          {baselineEmpty ? (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>
              {t('Никто не назначен на курс — задайте аудиторию в настройках курса')}
            </span>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {courseGroups.map(g => (
                <div key={g.id} style={{
                  padding: '4px 12px', borderRadius: 999,
                  background: 'var(--color-bg-3)', fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <Users size={12} /> {g.name}
                </div>
              ))}
              {courseStudents.map(s => (
                <div key={s.id} style={{
                  padding: '4px 12px', borderRadius: 999,
                  background: 'var(--color-bg-3)', fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)',
                }}>
                  {tn(s.name)}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Course-wide access mode — how lessons open for each baseline member */}
        {!baselineEmpty && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-green-text)' }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-2)' }}>
                {t('Как открываются уроки')}
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-muted)', marginBottom: 10, marginLeft: 16 }}>
              {t('Порядок открытия уроков для каждого участника курса')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {courseGroups.map(g => {
                const gm = groupMode(g.id)
                return (
                  <div key={g.id} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '8px 10px 8px 8px', borderRadius: 12, background: 'var(--color-green-soft)',
                  }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--btn-green-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Users size={14} style={{ color: '#fff' }} />
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-green-text)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{g.name}</span>
                    <AccessModeSelect
                      value={gm === 'mixed' ? '' : gm}
                      onChange={v => setGroupMode(g.id, v)}
                      placeholder={gm === 'mixed' ? t('Разный') : undefined}
                    />
                  </div>
                )
              })}
              {courseStudents.map(s => (
                <div key={s.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 10px 8px 8px', borderRadius: 12, background: 'var(--color-bg-3)',
                }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--btn-green-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                    {tn(s.name).slice(0, 1).toUpperCase()}
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{tn(s.name)}</span>
                  <AccessModeSelect value={modeOf(s.id)} onChange={v => setStudentMode(s.id, v)} />
                </div>
              ))}
            </div>
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                { label: t('По датам'), desc: t('открывается в свою дату, прошлые — сразу') },
                { label: t('Всё открыто'), desc: t('доступны все уроки') },
                { label: t('Настраиваемый'), desc: t('открываешь вручную') },
              ].map(m => (
                <div key={m.label} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 11, color: 'var(--color-muted)', lineHeight: 1.4 }}>
                  <span style={{ flexShrink: 0, fontWeight: 700, color: 'var(--color-text-3)', minWidth: 96 }}>{t(m.label)}</span>
                  <span>{t(m.desc)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Divider */}
        <div style={{ height: 1, background: 'var(--color-border-soft)' }} />

        {/* Extra audience for this lesson */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--color-green-text)' }} />
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
              {t('Дополнительно для этого урока')}
            </span>
            {!extraEmpty && (
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                · {extraGroups.length + extraStudentsList.length}
              </span>
            )}
          </div>

          {extraEmpty ? (
            <div style={{
              padding: '16px 14px', borderRadius: 12, border: '1.5px solid transparent', background: 'var(--color-bg-3)',
              fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.5, textAlign: 'center',
            }}>
              {t('Добавьте учеников или группы в панели слева — они получат доступ к этому уроку сверх базовой аудитории курса.')}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {extraGroups.map(g => (
                <div key={g.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12,
                  background: 'var(--color-green-soft)', border: '1px solid var(--color-border-glass)',
                }}>
                  <Users size={14} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 600, flex: 1, color: 'var(--color-green-text)' }}>{g.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-green-text)', opacity: 0.7 }}>{t('группа')}</span>
                  <button data-hover="layer" onClick={() => removeExtraGroup(g.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-green-text)', padding: 0, display: 'flex', flexShrink: 0 }}>
                    <X size={14} />
                  </button>
                </div>
              ))}
              {extraStudentsList.map(s => (
                <div key={s.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12,
                  background: 'var(--color-green-soft)', border: '1px solid var(--color-border-glass)',
                }}>
                  <div style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--btn-green-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                    {tn(s.name).slice(0, 1).toUpperCase()}
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 600, flex: 1, color: 'var(--color-green-text)' }}>{tn(s.name)}</span>
                  <button data-hover="layer" onClick={() => removeExtraStudent(s.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-green-text)', padding: 0, display: 'flex', flexShrink: 0 }}>
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </OverlayScrollArea>
  )
}

// ─── RIGHT panel: always lesson list ─────────────────────────────────────────

function LessonRow({
  lesson, selected, isOpen, checked, multiMode, displayIndex, onClick, onDelete, visibilityControl, recording,
}: {
  lesson: CELesson; selected: boolean; isOpen?: boolean
  checked?: boolean; multiMode?: boolean; displayIndex?: number
  onClick: (e: React.MouseEvent) => void; onDelete: () => void
  visibilityControl?: React.ReactNode
  /** Облачко записи из папки Диска (ModuleRecordings). */
  recording?: React.ReactNode
}) {
  const t = useT()
  const hasDots = lesson.kind === 'test'
    ? (lesson.testTasks?.length ?? 0) > 0
    : !!lesson.videoUrl
      || (lesson.hwTasks?.length ?? 0) > 0 || !!lesson.extraHw?.some(x => x.tasks.length > 0)
      || ((lesson.extraStudentIds?.length ?? 0) + (lesson.extraGroupIds?.length ?? 0)) > 0
  return (
    <div className="course-visibility-row" data-lesson-id={lesson.id}><motion.button
      className="lesson-row editor-delete-row"
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      onMouseEnter={e => { if (!selected && !checked) e.currentTarget.style.background = 'var(--color-bg-3)' }}
      onMouseLeave={e => { if (!selected && !checked) e.currentTarget.style.background = 'transparent' }}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 10px', borderRadius: 10, border: 'none', cursor: 'pointer',
        // Тот же зелёный, что у вкладок «ДЗ урока» / «Домашка»: green-soft + green-text.
        background: checked || selected ? 'var(--color-green-soft)' : 'transparent',
        boxShadow: checked ? 'inset 0 0 0 1.5px color-mix(in srgb, var(--color-green-text) 55%, transparent)' : undefined,
        transition: 'background 0.15s, box-shadow 0.15s', fontFamily: 'inherit', textAlign: 'left',
        marginBottom: 2,
      }}
    >
      <div style={{
        width: 24, height: 24, borderRadius: 7, flexShrink: 0,
        background: lesson.kind === 'test'
          ? (selected ? 'var(--btn-green-bg)' : 'var(--color-green-soft)')
          : (selected ? 'var(--btn-green-bg)' : 'var(--color-bg-3)'),
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 10, fontWeight: 700,
        color: lesson.kind === 'test'
          ? (selected ? '#fff' : 'var(--color-green-text)')
          : (selected ? '#fff' : 'var(--color-muted)'),
      }}>
        {lesson.kind === 'test' ? <TimedTest size={14} /> : (displayIndex ?? lesson.number)}
      </div>
      <span className={selected && !multiMode ? 'lesson-row-title has-delete' : 'lesson-row-title'} style={{
        flex: 1, fontSize: 12, fontWeight: selected ? 700 : 500,
        color: selected ? 'var(--color-green-text)' : 'var(--color-text)',
        overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap',
      }}>
        {tc(lesson.title) || (lesson.kind === 'test' ? t('Тест без названия') : t('Урок без названия'))}
      </span>
      <span className="lesson-row-recording">{recording}</span>
      {/* Multi-select check → checkmark; selected → trash; otherwise indicator dots */}
      {multiMode ? (
        <div style={{
          width: 18, height: 18, borderRadius: '50%', flexShrink: 0, margin: '0 4px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: checked ? 'var(--btn-green-bg)' : 'transparent',
          border: checked ? 'none' : '1.5px solid var(--color-border)',
          color: '#fff', transition: 'background 0.15s',
        }}>
          {checked && <Check size={12} strokeWidth={2.5} />}
        </div>
      ) : selected ? (
        <div
          role="button" tabIndex={0} className="editor-delete-action lesson-row-delete"
          aria-label={t('Удалить')} title={t('Удалить')}
          onClick={e => { e.stopPropagation(); onDelete() }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault(); e.stopPropagation(); onDelete()
            }
          }}
        >
          <Trash2 size={14} />
        </div>
      ) : hasDots ? (
        <div className="lesson-row-status-space" style={{ width: 26, display: 'flex', justifyContent: 'center', gap: 4, flexShrink: 0 }}>
          {lesson.kind === 'test'
            ? (lesson.testTasks?.length ?? 0) > 0 && <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--color-green-text)', opacity: 0.7 }} title={t('Вопросы')} />
            : <>
                {lesson.videoUrl && <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--color-green-text)', opacity: 0.7 }} title={t('Запись')} />}
                {((lesson.hwTasks?.length ?? 0) > 0 || !!lesson.extraHw?.some(x => x.tasks.length > 0)) && <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--color-green-text)', opacity: 0.7 }} title={t('ДЗ')} />}
                {((lesson.extraStudentIds?.length ?? 0) + (lesson.extraGroupIds?.length ?? 0)) > 0 && <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#F59E0B', opacity: 0.7 }} title={t('Доп. ученики')} />}
              </>}
        </div>
      ) : <span className="lesson-row-status-space" aria-hidden="true" />}
      {/* Open-for-students badge — always flush right */}
      {isOpen ? (
        <span className="lesson-row-open" title={t('Открыт ученикам')} aria-label={t('Открыт ученикам')}>
          <Unlock size={12} strokeWidth={2.5} aria-hidden="true" />
        </span>
      ) : <span className="lesson-row-lock-space" aria-hidden="true" />}
    </motion.button>{visibilityControl}</div>
  )
}

export function RightPanelLessons({
  course, setCourse, selectedLessonId, onSelectLesson, openLessonShortIds, lessonShortIdById,
}: {
  course: CourseEdData
  setCourse: React.Dispatch<React.SetStateAction<CourseEdData>>
  selectedLessonId: string | null
  onSelectLesson: (id: string) => void
  openLessonShortIds: Set<string>
  lessonShortIdById: Record<string, string>
}) {
  const t = useT()
  // Match the task-source footer on PC; keep the native layouts unchanged.
  const footerControlHeight = PLATFORM === 'pc' ? 44 : RAIL_CONTROL_H
  const footerGap = PLATFORM === 'pc' ? 8 : RAIL_ROW_GAP
  const footerColumnGap = PLATFORM === 'pc' ? 8 : 6
  const visibilityCourse = course.dbCourseId ?? course.id
  // Записи из папки Диска: папки модулей и облачко статуса у каждого урока.
  const recordings = useCourseRecordings(course.dbCourseId ? course.modules.map(m => m.id) : [])
  const recordingByShortId = useMemo(() => {
    const out: Record<string, RecordingItem> = {}
    for (const item of recordings.items) {
      if (!item.lesson_short_id || item.status === 'skipped') continue
      const prev = out[item.lesson_short_id]
      if (!prev || prev.updated_at < item.updated_at) out[item.lesson_short_id] = item
    }
    return out
  }, [recordings.items])
  const visibility = useCourseVisibility(visibilityCourse)
  const archiveLoaded = !course.dbCourseId || visibility.archiveKnown
  const activeLessonById = new Map((archiveLoaded ? course.lessons : []).filter(lesson =>
    !visibility.archived.has(lessonShortIdById[lesson.id]),
  ).map(lesson => [lesson.id, lesson]))
  const visibilityControl = (lesson: CELesson, moduleId?: string) => <CourseVisibilityButton
    key={`${visibilityCourse}/lesson/${lesson.id}`}
    course={visibilityCourse} kind="lesson" item={lessonShortIdById[lesson.id] ?? lesson.persistedShortId ?? lesson.id}
    hidden={visibility.hidden('lesson', lessonShortIdById[lesson.id] ?? lesson.persistedShortId ?? lesson.id)}
    inherited={moduleId ? visibility.hidden('module', moduleId) : false}
    disabled={!visibility.loaded || !!visibility.error || !!course.metadataPending}
    allowDraft={!course.dbCourseId} />
  const [openModuleIds, setOpenModuleIds] = useState<Set<string>>(() => new Set(
    course.modules.filter(mod => mod.lessonIds.includes(selectedLessonId ?? '')).map(mod => mod.id)
  ))
  const [newTitle, setNewTitle] = useState('')
  const [addingModule, setAddingModule] = useState(false)
  const [newModuleLabel, setNewModuleLabel] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ moduleId: string; index: number } | null>(null)
  // Multi-select (Shift/Ctrl) + active-module target for new lessons
  const removingLessons = useRef(false)
  const removalScope = useRef<string | null>(visibilityCourse)
  const removalSelection = useRef(selectedLessonId)
  removalSelection.current = selectedLessonId
  const [removalNotice, setRemovalNotice] = useState<{ course: string; text: string } | null>(null)
  useEffect(() => {
    removalScope.current = visibilityCourse
    return () => { removalScope.current = null }
  }, [visibilityCourse])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null)
  const [moveMenuOpen, setMoveMenuOpen] = useState(false)
  // Double-click a module header to rename it inline.
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [editingModuleLabel, setEditingModuleLabel] = useState('')
  const { ref: scrollRef, fade, thumb, onScroll: onScrollFade } = useOverlayScroll()
  const selectedModuleId = course.modules.find(mod => mod.lessonIds.includes(selectedLessonId ?? ''))?.id

  // Restore before paint, including courses whose metadata arrives after mount.
  useLayoutEffect(() => {
    if (!selectedModuleId) return
    setOpenModuleIds(previous => previous.has(selectedModuleId)
      ? previous : new Set([...previous, selectedModuleId]))
  }, [selectedLessonId, selectedModuleId])

  function revealSelectedLesson() {
    const list = scrollRef.current
    if (!list || !selectedLessonId) return
    const row = Array.from(list.querySelectorAll<HTMLElement>('[data-lesson-id]'))
      .find(element => element.dataset.lessonId === selectedLessonId)
    if (!row) return
    const box = list.getBoundingClientRect()
    const target = row.getBoundingClientRect()
    // Scroll only this rail; scrollIntoView also moves the surrounding editor.
    if (target.top < box.top + 8 || target.bottom > box.bottom - 8) {
      list.scrollTop += target.top - box.top - (list.clientHeight - target.height) / 2
    }
  }

  useLayoutEffect(() => {
    revealSelectedLesson()
    const frame = requestAnimationFrame(revealSelectedLesson)
    return () => cancelAnimationFrame(frame)
  }, [selectedLessonId, selectedModuleId, openModuleIds])

  // Append a new lesson into the active module (falls back to the last one).
  function appendLesson(lesson: CELesson) {
    setCourse(c => {
      const updatedLessons = [...c.lessons, lesson]
      // Выбран модуль — урок идёт в него, иначе — в уроки без модуля.
      const active = activeModuleId ? c.modules.find(m => m.id === activeModuleId) : undefined
      const target = active ?? c.modules.find(isLooseModule)
      if (!target) {
        return { ...c, lessons: updatedLessons, modules: [{ id: crypto.randomUUID(), label: '', expanded: true, lessonIds: [lesson.id] }, ...c.modules] }
      }
      const mods = c.modules.map(m =>
        m.id === target.id ? { ...m, lessonIds: [...m.lessonIds, lesson.id] } : m
      )
      return { ...c, lessons: updatedLessons, modules: mods }
    })
  }

  function addLesson() {
    const title = newTitle.trim()
    if (!title) return
    const lessonId = newEditorLessonId()
    appendLesson({ id: lessonId, title, number: course.lessons.length + 1 })
    setNewTitle('')
    onSelectLesson(lessonId)
  }

  function addTest() {
    const lessonId = newEditorLessonId()
    appendLesson({ id: lessonId, title: t('Финальный тест'), number: course.lessons.length + 1, kind: 'test', testTasks: [] })
    onSelectLesson(lessonId)
  }

  function addModule() {
    const label = newModuleLabel.trim()
    if (!label) return
    const mod: CEModule = { id: crypto.randomUUID(), label, expanded: true, lessonIds: [] }
    setCourse(c => ({ ...c, modules: [...c.modules, mod] }))
    setOpenModuleIds(previous => new Set(previous).add(mod.id))
    setNewModuleLabel('')
    setAddingModule(false)
  }

  function toggleModule(id: string) {
    setOpenModuleIds(previous => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function renameModule(id: string, label: string) {
    const trimmed = label.trim()
    if (!trimmed) return
    setCourse(c => ({
      ...c,
      modules: c.modules.map(m => m.id === id ? { ...m, label: trimmed } : m),
    }))
  }

  // Убрать модуль, не трогая уроки: они уходят в уроки без модуля.
  function dissolveModule(id: string) {
    setCourse(c => {
      const mod = c.modules.find(m => m.id === id)
      if (!mod) return c
      const rest = c.modules.filter(m => m.id !== id)
      const loose = rest.find(isLooseModule)
      return {
        ...c,
        modules: loose
          ? rest.map(m => m === loose ? { ...m, lessonIds: [...m.lessonIds, ...mod.lessonIds] } : m)
          : mod.lessonIds.length
            ? [{ id: crypto.randomUUID(), label: '', expanded: true, lessonIds: mod.lessonIds }, ...rest]
            : rest,
      }
    })
    if (activeModuleId === id) setActiveModuleId(null)
  }

  async function removeLessons(ids: ReadonlySet<string>, action: 'single' | 'bulk') {
    if (removingLessons.current || course.metadataPending || course.heavyPending || !ids.size) return
    const scope = visibilityCourse
    const notify = (text: string) => setRemovalNotice({ course: scope, text })
    setRemovalNotice(null)
    const requested = [...activeLessonById.values()].filter(lesson => ids.has(lesson.id))
    if (!requested.length) return
    if (course.dbCourseId) {
      const persisted = requested.flatMap(lesson => lesson.persistedShortId ? [lesson.persistedShortId] : [])
      const pending = requested.filter(lesson => !lesson.persistedShortId).map(lesson => lessonShortIdById[lesson.id])
      const report = (result: 'archived' | 'unconfirmed', cancelled_count?: number) => {
        try {
          trackEvent('course_lesson_removal', {
            course: scope, editor_tab: courseRosterTabId(), action, result, cancelled_count,
            selection: courseRosterChange([...persisted, ...pending], []),
          })
        } catch { /* Diagnostics do not affect course edits. */ }
      }
      removingLessons.current = true
      try {
        report('archived', await archiveCourseLessons(scope, persisted, pending))
      } catch {
        report('unconfirmed')
        if (removalScope.current === scope) notify(t('Не удалось подтвердить удаление. Попробуйте ещё раз.'))
        void loadCourseVisibility(scope)
        return
      } finally {
        removingLessons.current = false
      }
    }
    if (removalScope.current !== scope) return
    // Archived rows stay in the autosave snapshot and the server witness.
    if (!course.dbCourseId) setCourse(current => (current.dbCourseId ?? current.id) !== scope ? current : {
      ...current,
      lessons: current.lessons.filter(lesson => !ids.has(lesson.id)),
      modules: current.modules.map(module => ({ ...module, lessonIds: module.lessonIds.filter(id => !ids.has(id)) })),
    })
    if (removalSelection.current && ids.has(removalSelection.current)) onSelectLesson('')
    setSelectedIds(current => new Set([...current].filter(id => !ids.has(id))))
    setAnchorId(current => current && ids.has(current) ? null : current)
    setMoveMenuOpen(false)
  }

  function deleteLesson(lessonId: string) {
    void removeLessons(new Set([lessonId]), 'single')
  }

  function moveLessonToModule(lessonId: string, targetModuleId: string, targetIndex: number) {
    setCourse(c => {
      const srcMod = c.modules.find(m => m.lessonIds.includes(lessonId))
      let insertIndex = targetIndex
      if (srcMod?.id === targetModuleId) {
        const srcIdx = srcMod.lessonIds.indexOf(lessonId)
        if (targetIndex > srcIdx) insertIndex--
      }
      const mods = c.modules.map(m => ({ ...m, lessonIds: m.lessonIds.filter(id => id !== lessonId) }))
      return {
        ...c,
        modules: mods.map(m => {
          if (m.id !== targetModuleId) return m
          const ids = [...m.lessonIds]
          ids.splice(Math.max(0, insertIndex), 0, lessonId)
          return { ...m, lessonIds: ids }
        }),
      }
    })
  }

  function clearDrag() { setDragging(null); setDropTarget(null) }

  // Keep the row midpoint stable while dragover updates the insertion marker.
  function dropLine(edge: 'top' | 'bottom', inset = 0) {
    return (
      <div aria-hidden="true" data-lesson-drop-line style={{
        position: 'absolute', [edge]: 0, left: inset, right: 0, height: 2, zIndex: 1,
        background: 'var(--color-green-text)', borderRadius: 2, pointerEvents: 'none',
      }} />
    )
  }

  const groupedIds = new Set(course.modules.flatMap(m => m.lessonIds))
  const ungrouped = [...activeLessonById.values()].filter(l => !groupedIds.has(l.id))

  // Lesson ids in visual (top-to-bottom) order — drives Shift range-select.
  const orderedIds = [
    ...ungrouped.map(l => l.id),
    ...course.modules.flatMap(m => m.lessonIds.filter(id => activeLessonById.has(id))),
  ]
  // 1-based display position per lesson (follows visual order, not creation order).
  const displayIndexById: Record<string, number> = {}
  orderedIds.forEach((id, i) => { displayIndexById[id] = i + (course.numberStart ?? 1) })

  const multiMode = selectedIds.size > 0

  function clearSelection() { setSelectedIds(new Set()); setAnchorId(null); setMoveMenuOpen(false) }

  // Click on a lesson row. Plain → open it. Ctrl/Cmd → toggle in selection.
  // Shift → select the contiguous range from the anchor.
  function handleRowClick(id: string, e: React.MouseEvent) {
    if (e.shiftKey && anchorId) {
      const a = orderedIds.indexOf(anchorId)
      const b = orderedIds.indexOf(id)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        setSelectedIds(new Set(orderedIds.slice(lo, hi + 1)))
      }
      return
    }
    if (e.metaKey || e.ctrlKey) {
      setSelectedIds(prev => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
      setAnchorId(id)
      return
    }
    clearSelection()
    setAnchorId(id)
    onSelectLesson(id)
  }

  // Move every selected lesson into a module (appended, keeping their order).
  function bulkMoveToModule(targetModuleId: string) {
    const ids = orderedIds.filter(id => selectedIds.has(id))
    setCourse(c => {
      const mods = c.modules.map(m => ({ ...m, lessonIds: m.lessonIds.filter(id => !selectedIds.has(id)) }))
      return {
        ...c,
        modules: mods.map(m => m.id === targetModuleId ? { ...m, lessonIds: [...m.lessonIds, ...ids] } : m),
      }
    })
    clearSelection()
  }

  function bulkDelete() {
    void removeLessons(selectedIds, 'bulk')
  }

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      onDragEnd={clearDrag}
    >
      <div style={{ padding: RAIL_PAD, borderBottom: `1px solid ${thumb.overflow && fade.top > 0 ? 'var(--color-border-soft)' : 'transparent'}`, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('Уроки')}</span>
        {archiveLoaded && <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{activeLessonById.size} {t('шт.')}</span>}
      </div>

      {removalNotice?.course === visibilityCourse && (
        <Alert tone="warning" text={removalNotice.text} onClose={() => setRemovalNotice(null)} />
      )}
      {visibility.error && <div role="alert" className="course-visibility-note">
        {t(visibility.error)} <button type="button" data-hover="layer" onClick={() => void loadCourseVisibility(visibilityCourse)}><OpticalText as="iskra-button-label">{t('Повторить')}</OpticalText></button>
      </div>}
      {Object.keys(visibility.pending).length > 0 && <p className="course-visibility-note" role="status">{t('Видимость сохранится вместе с новым курсом')}</p>}

      {/* Bulk-action bar — visible once one or more lessons are multi-selected */}
      <AnimatePresence>
        {multiMode && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            style={{ flexShrink: 0, overflow: 'visible', borderBottom: '1px solid var(--color-border-soft)', position: 'relative', zIndex: 5 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', background: 'var(--color-green-soft)' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-green-text)', flex: 1 }}>
                {t('Выбрано:')} {selectedIds.size}
              </span>
              <div style={{ position: 'relative' }}>
                <button data-hover="layer"
                  onClick={() => setMoveMenuOpen(o => !o)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8,
                    border: 'none', background: 'var(--btn-green-bg)', color: '#fff', cursor: 'pointer',
                    fontSize: 11, fontWeight: 700, fontFamily: 'inherit',
                  }}
                >
                  <FolderInput size={12} /> <OpticalText as="iskra-button-label">{t('В модуль')}</OpticalText>
                </button>
                <AnimatePresence>
                  {moveMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      style={{
                        position: 'absolute', top: 'calc(100% + 4px)', right: 0, zIndex: 20,
                        minWidth: 160, padding: 4,
                        borderRadius: 10, background: 'var(--color-bg-card, var(--color-bg))',
                        border: '1px solid var(--color-border)', boxShadow: 'var(--shadow-4)',
                      }}
                    >
                      <ScrollFade maxHeight={232} bg="var(--color-bg-card, var(--color-bg))" overlayScrollbar>
                      {course.modules.length === 0 ? (
                        <div style={{ fontSize: 11, color: 'var(--color-muted)', padding: '8px 10px' }}>{t('Нет модулей')}</div>
                      ) : course.modules.map(m => (
                        <button data-hover="own"
                          key={m.id}
                          onClick={() => bulkMoveToModule(m.id)}
                          style={{
                            width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 7,
                            border: 'none', background: 'transparent', cursor: 'pointer',
                            fontSize: 12, fontWeight: 600, color: 'var(--color-text)', fontFamily: 'inherit',
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-bg-3)')}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                        >
                          <OpticalText as="iskra-button-label">{isLooseModule(m) ? t('Без модуля') : tc(m.label)}</OpticalText>
                        </button>
                      ))}
                      </ScrollFade>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <button data-hover="layer"
                onClick={bulkDelete}
                title={t('Удалить выбранные')}
                style={{
                  display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8,
                  border: 'none', background: 'rgba(192,48,58,0.14)', color: 'var(--color-red-text)',
                  cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: 'inherit',
                }}
              >
                <Trash2 size={12} /> <OpticalText as="iskra-button-label">{t('Удалить')}</OpticalText>
              </button>
              <button data-hover="layer"
                onClick={clearSelection}
                title={t('Снять выделение')}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26,
                  borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--color-text-3)', cursor: 'pointer',
                }}
              >
                <X size={14} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <ScrollOverlays thumb={thumb} />
        {/* Click on the empty area (not a row/module) clears every selection. */}
        <div
          ref={scrollRef}
          onScroll={onScrollFade}
          className="no-scrollbar"
          // overscrollBehavior: доскроллив список уроков до конца, мы раньше
          // «дотягивали» прокрутку до страницы и уезжала вся вёрстка.
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: `8px ${RAIL_PAD}px`, ...fadeMask(fade) }}
          onClick={e => {
            if (e.target !== e.currentTarget) return
            clearSelection()
            setActiveModuleId(null)
            if (selectedLessonId) onSelectLesson('')
          }}
          onDragOver={e => e.preventDefault()}
          onDragEnd={clearDrag}
          onDrop={e => {
            e.preventDefault()
            if (dragging && dropTarget) moveLessonToModule(dragging, dropTarget.moduleId, dropTarget.index)
            clearDrag()
          }}
        >
        {ungrouped.map(l => (
          <div
            key={l.id}
            draggable
            onDragStart={() => setDragging(l.id)}
            style={{ cursor: 'grab' }}
          >
            <LessonRow lesson={l} selected={l.id === selectedLessonId} isOpen={openLessonShortIds.has(lessonShortIdById[l.id])} checked={selectedIds.has(l.id)} multiMode={multiMode} displayIndex={displayIndexById[l.id]} onClick={e => handleRowClick(l.id, e)} onDelete={() => deleteLesson(l.id)} visibilityControl={visibilityControl(l)} />
          </div>
        ))}

        {course.modules.map(mod => {
          const expanded = openModuleIds.has(mod.id)
          const modLessons = mod.lessonIds.flatMap(id => {
            const lesson = activeLessonById.get(id)
            return lesson ? [lesson] : []
          })
          const isTarget = dropTarget?.moduleId === mod.id
          const isActive = activeModuleId === mod.id
          const loose = isLooseModule(mod)
          const emptyLoose = loose && modLessons.length === 0
          return (
            <div key={mod.id} style={{ marginBottom: emptyLoose ? 0 : 6 }}>
              {!loose && <div className="course-visibility-row"><button data-hover="layer"
                aria-expanded={expanded}
                onClick={e => {
                  // e.detail > 1 — это второй клик двойного, его глотаем:
                  // раскрытие/сворачивание должно реагировать только на одиночный.
                  if (e.detail > 1) return
                  setActiveModuleId(mod.id)
                  toggleModule(mod.id)
                }}
                onDoubleClick={() => {
                  // Первый клик двойного уже переключил модуль — откатываем и правим название.
                  toggleModule(mod.id)
                  setEditingModuleLabel(mod.label)
                  setEditingModuleId(mod.id)
                }}
                title={t('Клик — свернуть/раскрыть, двойной клик — переименовать')}
                onDragOver={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  // Don't auto-expand collapsed modules — just mark this one as the
                  // drop target (lesson lands at the end) and let the highlight show it.
                  setDropTarget({ moduleId: mod.id, index: modLessons.length })
                }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 6,
                  padding: '8px 10px', borderRadius: 10, border: 'none',
                  background: isActive || (dragging && isTarget) ? 'var(--color-green-soft)' : 'var(--color-bg-2)',
                  boxShadow: (dragging && isTarget) || isActive ? 'inset 0 0 0 1.5px var(--color-green-text)' : undefined,
                  cursor: 'pointer', fontFamily: 'inherit', transition: 'background 0.15s, box-shadow 0.15s',
                }}
              >
                <span
                  role="button" data-hover="layer"
                  aria-label={expanded ? t('Свернуть') : t('Развернуть')}
                  onClick={e => { e.stopPropagation(); if (e.detail > 1) return; toggleModule(mod.id) }}
                  onDoubleClick={e => e.stopPropagation()}
                  style={{ display: 'flex', flexShrink: 0, cursor: 'pointer', padding: 3, margin: -3, borderRadius: 6 }}
                >
                  <ChevronDown
                    size={14}
                    style={{
                      color: isActive ? 'var(--color-green-text)' : 'var(--color-muted)',
                      transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                      transition: 'transform 0.15s ease',
                    }}
                  />
                </span>
                {/* Ширину и высоту строки всегда задаёт текст-подложка: инпут лежит
                    абсолютным оверлеем, а его рамка уходит в отрицательные отступы —
                    поэтому по двойному клику строка не подрастает. */}
                <span style={{ flex: 1, minWidth: 0, position: 'relative' }}>
                  <span
                    style={{
                      display: 'block', fontSize: 12, fontWeight: 700,
                      color: editingModuleId === mod.id ? 'transparent' : (isActive ? 'var(--color-green-text)' : 'var(--color-text)'),
                      textAlign: 'left', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap',
                    }}
                  >
                    {tc(mod.label)}
                  </span>
                  {editingModuleId === mod.id && (
                    <input
                      autoFocus
                      value={editingModuleLabel}
                      onChange={e => setEditingModuleLabel(e.target.value)}
                      onClick={e => e.stopPropagation()}
                      onDoubleClick={e => e.stopPropagation()}
                      onBlur={() => { renameModule(mod.id, editingModuleLabel); setEditingModuleId(null) }}
                      onKeyDown={e => {
                        e.stopPropagation()
                        if (e.key === 'Enter') { renameModule(mod.id, editingModuleLabel); setEditingModuleId(null) }
                        else if (e.key === 'Escape') setEditingModuleId(null)
                      }}
                      // Рамка по периметру в узкой строке упиралась в шеврон слева
                      // и в счётчик уроков справа. Вместо коробки — подчёркивание:
                      // ширина ровно по тексту, по бокам ничего не прибавляется,
                      // и текст при входе в правку не сдвигается ни на пиксель.
                      style={{
                        position: 'absolute', left: 0, right: 0, top: 0, bottom: -3,
                        boxSizing: 'border-box', width: 'auto',
                        fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
                        color: 'var(--color-text)', background: 'transparent',
                        border: 'none', borderBottom: '1.5px solid var(--color-green-text)',
                        borderRadius: 0, padding: 0, outline: 'none',
                      }}
                    />
                  )}
                </span>
                {dragging && isTarget && !expanded && (
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-green-text)', background: 'var(--color-bg)', borderRadius: 999, padding: '2px 6px', flexShrink: 0 }}>
                    {t('в конец')}
                  </span>
                )}
                {isActive && editingModuleId !== mod.id && (
                  <span
                    role="button" data-hover="layer"
                    title={t('Убрать модуль — уроки останутся без модуля')}
                    onClick={e => { e.stopPropagation(); dissolveModule(mod.id) }}
                    onDoubleClick={e => e.stopPropagation()}
                    style={{ display: 'flex', flexShrink: 0, cursor: 'pointer', color: 'var(--color-green-text)', padding: 3, margin: -3, borderRadius: 6 }}
                  >
                    <X size={12} />
                  </span>
                )}
                <span style={{ fontSize: 10, color: isActive ? 'var(--color-green-text)' : 'var(--color-muted)', flexShrink: 0 }}>{modLessons.length}</span>
              </button><CourseVisibilityButton key={`${visibilityCourse}/module/${mod.id}`} course={visibilityCourse} kind="module" item={mod.id}
                hidden={visibility.hidden('module', mod.id)} disabled={!visibility.loaded || !!visibility.error || !!course.metadataPending || (!!course.dbCourseId && !/^[0-9a-f-]{36}$/i.test(mod.id))}
                disabledReason={course.dbCourseId && !/^[0-9a-f-]{36}$/i.test(mod.id) ? t('Сначала сохраните модуль') : undefined}
                allowDraft={!course.dbCourseId} />
                {course.dbCourseId && <ModuleRecordingsButton moduleId={mod.id} moduleLabel={tc(mod.label)}
                  source={recordings.sources[mod.id]} items={recordings.items.filter(i => i.source_id === recordings.sources[mod.id]?.id)}
                  disabledReason={!/^[0-9a-f-]{36}$/i.test(mod.id) ? t('Сначала сохраните модуль') : undefined}
                  onChanged={() => { void recordings.refresh() }} />}</div>}
              {/* Уроки без модуля видны сразу, без анимации при открытии курса. */}
              <AnimatePresence initial={false}>
                {(loose || expanded) && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    onAnimationComplete={() => { if ((loose || expanded) && mod.id === selectedModuleId) revealSelectedLesson() }}
                    style={{ position: 'relative', overflow: 'hidden', paddingLeft: loose ? 0 : 10, paddingTop: loose ? 0 : 4, paddingBottom: emptyLoose ? 10 : 4 }}
                    onDragOver={e => {
                      e.preventDefault()
                      if (dropTarget?.moduleId !== mod.id) {
                        setDropTarget({ moduleId: mod.id, index: mod.lessonIds.length })
                      }
                    }}
                  >
                    {modLessons.length === 0 ? (
                      <>
                        {!loose && <div style={{ fontSize: 11, color: 'var(--color-muted)', padding: '6px 10px', fontStyle: 'italic' }}>{t('Нет уроков')}</div>}
                        {isTarget && dropLine('bottom', loose ? 0 : 10)}
                      </>
                    ) : (
                      <>
                        {modLessons.map((l, i) => (
                          <div key={l.id} style={{ position: 'relative' }}>
                            {isTarget && dropTarget.index === mod.lessonIds.indexOf(l.id) && dropLine('top')}
                            {isTarget && dropTarget.index >= mod.lessonIds.indexOf(l.id) + 1 && i === modLessons.length - 1 && dropLine('bottom')}
                            <div
                              draggable
                              onDragStart={e => { e.stopPropagation(); setDragging(l.id) }}
                              onDragOver={e => {
                                e.preventDefault()
                                e.stopPropagation()
                                const rect = e.currentTarget.getBoundingClientRect()
                                const rowIndex = mod.lessonIds.indexOf(l.id)
                                const nextVisible = modLessons[i + 1]
                                const index = e.clientY < rect.top + rect.height / 2 ? rowIndex
                                  : nextVisible ? mod.lessonIds.indexOf(nextVisible.id) : mod.lessonIds.length
                                setDropTarget({ moduleId: mod.id, index })
                              }}
                              style={{ cursor: 'grab' }}
                            >
                              <LessonRow lesson={l} selected={l.id === selectedLessonId} isOpen={openLessonShortIds.has(lessonShortIdById[l.id])} checked={selectedIds.has(l.id)} multiMode={multiMode} displayIndex={displayIndexById[l.id]} onClick={e => handleRowClick(l.id, e)} onDelete={() => deleteLesson(l.id)} visibilityControl={visibilityControl(l, mod.id)} recording={<LessonRecordingCloud item={recordingByShortId[lessonShortIdById[l.id] ?? l.id]} />} />
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}

        {archiveLoaded && activeLessonById.size === 0 && (
          <div style={{ textAlign: 'center', padding: '28px 0', color: 'var(--color-muted)', fontSize: 12 }}>
            {t('Уроки ещё не добавлены')}
          </div>
        )}
        </div>
      </div>

      <div data-lesson-rail-footer style={{ padding: RAIL_PAD, borderTop: `1px solid ${thumb.overflow && fade.bottom > 0 ? 'var(--color-border-soft)' : 'transparent'}`, flexShrink: 0 }}>
        {addingModule ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: footerGap }}>
            <input
              value={newModuleLabel}
              onChange={e => setNewModuleLabel(e.target.value)}
              placeholder={t('Название модуля')}
              style={{ ...railFieldSt, height: footerControlHeight }}
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') addModule(); if (e.key === 'Escape') setAddingModule(false) }}
            />
            <div style={{ display: 'flex', gap: footerColumnGap }}>
              <button data-hover="layer" onClick={() => setAddingModule(false)}
                style={{ ...btn('S', 'secondary'), flex: 1, height: footerControlHeight, borderRadius: 12, fontSize: 13, fontWeight: 700 }}>
                <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
              </button>
              <button onClick={addModule}
                className="rail-tone-btn" data-tone="green"
                style={btn('S', 'primary', { flex: 1, height: footerControlHeight, borderRadius: 12, fontSize: 13, fontWeight: 700, background: 'var(--color-green-soft)', color: 'var(--color-green-text)' })}>
                <OpticalText as="iskra-button-label">{t('Создать')}</OpticalText>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: footerColumnGap, marginBottom: footerGap }}>
              <input
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder={t('Название урока…')}
                style={{ ...railFieldSt, height: footerControlHeight }}
                onKeyDown={e => { if (e.key === 'Enter') addLesson() }}
              />
              <button onClick={addLesson} aria-label={t('Добавить урок')} title={t('Добавить урок')}
                className="rail-tone-btn" data-tone="green" style={{
                width: footerControlHeight, height: footerControlHeight, borderRadius: 12, border: 'none',
                background: 'var(--color-green-soft)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--color-green-text)', flexShrink: 0,
              }}>
                <Plus size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: footerColumnGap }}>
              <button onClick={() => setAddingModule(true)} className="rail-surface-btn" style={{
                flex: 1, height: footerControlHeight, borderRadius: 12,
                border: '1.5px solid transparent', background: 'var(--color-bg-3)',
                cursor: 'pointer', fontSize: 13, fontWeight: 700, color: 'var(--color-text-2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: footerGap, fontFamily: 'inherit',
              }}>
                <Layers size={16} /> <OpticalText as="iskra-button-label">{t('Модуль')}</OpticalText>
              </button>
              <button onClick={addTest} className="rail-surface-btn" data-tone="green" style={{
                flex: 1, height: footerControlHeight, borderRadius: 12,
                border: '1.5px solid transparent', background: 'var(--color-green-soft)',
                cursor: 'pointer', fontSize: 13, fontWeight: 700, color: 'var(--color-green-text)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: footerGap, fontFamily: 'inherit',
              }}>
                <TimedTest size={16} /> <OpticalText as="iskra-button-label">{t('Тест')}</OpticalText>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Lesson mode tabs ─────────────────────────────────────────────────────────

const LESSON_MODES: { id: LessonMode; label: string }[] = [
  { id: 'lesson',    label: 'Урок' },
  { id: 'recording', label: 'Запись' },
  { id: 'homework',  label: 'Домашки' },
  { id: 'students',  label: 'Ученики' },
]

/**
 * Открытая вкладка «Запись» — две половины в той же ячейке: «Оригинал» (вставляем,
 * правим, расставляем главы) и «Предпросмотр» (как увидит ученик после монтажа).
 * Размер вкладки не меняется: половины лежат поверх подписи, а сама подпись
 * остаётся невидимой и держит высоту и ширину. Когда места на оба слова не
 * хватает, неактивная половина сжимается до иконки, а слово остаётся у активной —
 * после клика они плавно меняются местами.
 * Половины — span с ролью кнопки: настоящая кнопка внутри кнопки недопустима.
 */
export function RecordingViewSplit({ view, hasMontage, onView, label }: {
  view: 'original' | 'preview'; hasMontage: boolean; onView: (view: 'original' | 'preview') => void; label: string
}) {
  const t = useT()
  const current = view
  const pick = (next: 'original' | 'preview') => (e: React.SyntheticEvent) => {
    e.stopPropagation()
    onView(next)
  }
  const half = (id: 'original' | 'preview', Icon: typeof Video, long: string, short: string, title: string) => (
    <span role="button" tabIndex={0} className="recording-split-half" aria-pressed={current === id} aria-label={long} title={title}
      onClick={pick(id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(id)(e) } }}>
      <Icon size={15} className="recording-split-icon" aria-hidden />
      <span className="recording-split-long">{long}</span><span className="recording-split-short">{short}</span>
    </span>
  )
  return <>
    <span aria-hidden style={{ visibility: 'hidden' }}>{label}</span>
    <span className="recording-split" role="group" aria-label={label}><span className="recording-split-track" data-view={current}>
      {half('original', Video, t('Оригинал'), t('Оригинал'), t('Исходная запись: ссылка, главы, текст'))}
      <span className="recording-split-divider" aria-hidden />
      {half('preview', Eye, t('Предпросмотр'), t('Просмотр'),
        hasMontage ? t('Как увидит ученик: вырезанное пропускается, тихое ускорено') : t('Как увидит ученик: запись без изменений монтажа'))}
    </span></span>
  </>
}

// ─── Left rail geometry ───────────────────────────────────────────────────────
// Обёртки рельса режут по overflow (нужно для анимации ширины и скролла), а
// карточки внутри — с тенью. Поэтому коробка обёртки шире карточки на BLEED со
// ВСЕХ четырёх сторон, а отрицательные margin возвращают колонку ровно на место:
// тень рисуется в этот запас, карточка не выглядит обрезанной по краям.
const RAIL_W = 248
const RAIL_BLEED = 24
// Нижнее поле тела страницы (padding-bottom 3-колоночного тела). Центр «Записи»
// уходит в него, чтобы низ карточки глав совпал с рельсой и списком уроков, а
// её тень не обрезалась краем колонки.
const RECORDING_BLEED = 24
// Левый запас под тень плеера в «Записи»: зазор между рельсой и центром.
const RECORDING_SIDE_BLEED = 14
// Сверху запас меньше: тень уходит вверх всего на ~8px (blur 28 / 2 − сдвиг 6),
// а широкая полоса легла бы поверх кнопок шапки и перехватывала их клики.
const RAIL_BLEED_TOP = 12
const RAIL_BOX = RAIL_W + RAIL_BLEED * 2
const railWrapSt: React.CSSProperties = {
  flexShrink: 0, alignSelf: 'stretch', minHeight: 0, overflow: 'hidden',
  margin: `-${RAIL_BLEED_TOP}px -${RAIL_BLEED}px -${RAIL_BLEED}px`,
}
const railInnerSt: React.CSSProperties = {
  width: RAIL_BOX, height: '100%', minHeight: 0,
  padding: `${RAIL_BLEED_TOP}px ${RAIL_BLEED}px ${RAIL_BLEED}px`,
}

function mergeCourseHeavy(c: CourseEdData, rows: any[]): CourseEdData {
      const byId = new Map<string, any>(
        rows.map((l: any) => [l.short_id, l]),
      )

        if (!c.heavyPending) return c
        return {
          ...c,
          heavyPending: false,
          lessons: c.lessons.map(l => {
            const row = byId.get(l.id)
            if (!row) return l
            // Конспект берём из БД, а пока его там нет — из кода: у предметных
            // курсов он написан в коде и попадает в lessons.content только
            // после первой правки руками (см. authoredLessons.ts). Без этого
            // редактор курса открывал биологию с пустым «Конспектом», хотя
            // ученик тот же текст видел.
            const allParas: LessonParagraph[] = Array.isArray(row.content?.paragraphs) ? row.content.paragraphs : []
            // Абзацы итогов урока — отдельно от конспекта: в текстовом поле
            // они потеряли бы таймкоды и пометку происхождения.
            const dbParas = allParas.filter(p => p?.origin !== 'recap')
            const recapParas = allParas.filter(p => p?.origin === 'recap')
            const theory = paragraphsToTheory(
              dbParas.length > 0 ? dbParas : (authoredLesson(l.id)?.paragraphs ?? []),
            )
            const hw = row.homework ?? {}
            return {
              ...l,
              transcript: l.transcript ?? readTranscript(row.content?.transcript),
              edit: l.edit ?? readEdit(row.content?.edit),
              theory: l.theory ?? (theory.theory || undefined),
              theoryImages: l.theoryImages ?? theory.images,
              recapParagraphs: l.recapParagraphs ?? (recapParas.length ? recapParas : undefined),
              selfCheck: l.selfCheck ?? (Array.isArray(row.content?.selfCheck) && row.content.selfCheck.length ? row.content.selfCheck : undefined),
              recapCardSetId: l.recapCardSetId ?? row.content?.cardSetId ?? undefined,
              recapCardGroupId: l.recapCardGroupId ?? row.content?.cardGroupId ?? undefined,
              files: l.files ?? parseLessonFiles(row.materials),
              hwTitle: l.hwTitle ?? hw.hwTitle ?? undefined,
              hwTarget: l.hwTarget ?? hw.hwTarget ?? undefined,
              hwDate: l.hwDate ?? hw.hwDate ?? undefined,
              hwTime: l.hwTime ?? hw.hwTime ?? undefined,
              hwDateManual: l.hwDateManual ?? hw.hwDateManual ?? false,
              hwTasks: l.hwTasks ?? (Array.isArray(hw.hwTasks) ? hw.hwTasks : []),
              recHwTitle: l.recHwTitle ?? hw.recHwTitle ?? undefined,
              recHwTarget: l.recHwTarget ?? hw.recHwTarget ?? undefined,
              recHwDate: l.recHwDate ?? hw.recHwDate ?? undefined,
              recHwDateManual: l.recHwDateManual ?? hw.recHwDateManual ?? false,
              recHwTasks: l.recHwTasks ?? (Array.isArray(hw.recHwTasks) ? hw.recHwTasks : []),
              extraHw: l.extraHw ?? (Array.isArray(hw.extraHw) ? hw.extraHw : []),
            }
          }),
        }
}

type EditorMetadataRead = MetadataRead<{
  course: CourseEdData; rawCourse: Record<string, unknown>; rawLessons: Array<Record<string, unknown>>
}>
const heavyCourseFields = 'id,created_by,updated_at,course_modules(id,label,position),lessons(id,short_id,module_id,updated_at,content,homework,materials)'

function editorMetadataRead(token: ReadToken, loaded: Awaited<ReturnType<typeof loadCourseEditorMetadata>>): EditorMetadataRead {
  const { metadata, witness, numberStart, rawCourse, rawLessons } = loaded
  return {
    origin: 'network-metadata', token, witness, sourceStamp: metadata.serverStamp ?? '', numberStart,
    light: { course: { id: token.courseShortId, dbCourseId: token.courseShortId, ...metadata, metadataPending: false, heavyPending: true }, rawCourse, rawLessons },
  }
}

// Both first-open hydration and conflict resolution must certify exactly the
// same raw fields, owner, lesson/module identities and versions.
function matchedEditorRead(metadata: EditorMetadataRead | null, heavy: any, token: ReadToken,
  activeToken: ReadToken | null, currentScope: Scope) {
  if (!Array.isArray(heavy?.lessons)) return null
  const rows = heavy.lessons
  const courseKey = token.courseShortId
  let networkCourse: CourseEdData | undefined
  const witness: Witness = {
    courseId: heavy.id, courseShortId: courseKey, ownerId: heavy.created_by, courseUpdatedAt: heavy.updated_at,
    modules: (heavy.course_modules ?? []).map((m: any) => ({ id: m.id, label: m.label, position: m.position })),
    lessons: rows.map((l: any) => ({ id: l.id, shortId: l.short_id, moduleId: l.module_id, updatedAt: l.updated_at })),
  }
  const baseline = captureConfirmedBaseline({
    metadata, heavy: { token, witness, rows }, activeToken,
    currentScope, recoveredDraft: false, // projectClean uses only the two independent network reads.
    projectClean: (light, heavyRows) => {
      const byRef = new Map(heavyRows.map((row: any) => [row.short_id, row]))
      return { course: mergeCourseHeavy(light.course, [...heavyRows]), rawCourse: light.rawCourse,
        rawLessons: light.rawLessons.map(row => ({ ...row, ...(byRef.get(row.short_id as string) as object) })) }
    },
    serialize: clean => {
      networkCourse = clean.course
      const result = courseContentSnapshot(clean.course, witness.lessons)
      if (!result || result.lessons.some(row => !row.id)) throw new Error('Course identities are not ready for a typed delta')
      result.rawCourse = clean.rawCourse
      result.rawLessons = Object.fromEntries(clean.rawLessons.map(row => [row.short_id as string, row]))
      return result
    },
  })
  return baseline && networkCourse ? { baseline, fresh: networkCourse as CourseEdData } : null
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function TeacherCourseEditorPage() {
  const owner = courseEditorOwner()
  const openedBy = useTeacher(s => s.editingCourseOwner)
  const setActivePage = useTeacher(s => s.setActivePage)
  const stale = openedBy !== owner
  useEffect(() => { if (stale) setActivePage('constructor') }, [stale, setActivePage])
  return stale ? null : <CourseEditor key={owner ?? 'local'} editorOwner={owner} />
}

function CourseEditor({ editorOwner }: { editorOwner: string | null }) {
  const t = useT()
  const setActivePage = useTeacher(s => s.setActivePage)
  const editingCourseJson = useTeacher(s => s.editingCourseJson)
  const setCourseEdited = useTeacher(s => s.setCourseEdited)
  const { groups, addIndividualCard, addIndividualStudent } = useGroups()
  const allStudents = useAllStudents()

  const [{ course, editRevision, editedAt, recoveredDraft, recoveryIntent, needsHeavyFill, tabSource }, setCourseState] = useState(() => {
    const base: CourseEdData = editingCourseJson
      ? JSON.parse(editingCourseJson) as CourseEdData
      : {
          id: uid(), title: '', subject: 'Химия', level: 'ЕГЭ', status: 'draft',
          color: 'var(--color-purple)', bg: 'var(--color-green-soft)',
          groupIds: [], studentIds: [],
          modules: [],
          lessons: [],
        }
    const draftKeyAtOpen = courseEditorDraftNamespace(editorOwner ?? 'local', base.dbCourseId ?? base.id) + 'course'
    const sessionDraft = readDraft<CourseDraft>(draftKeyAtOpen)
    const durableDraft = sessionDraft ? null : readDurableCourseDraft<CourseDraft>(`coursed.${base.dbCourseId ?? base.id}.course`, editorOwner)
    const draft = sessionDraft ?? durableDraft
    const opened = openCourseRecovery(base, draft)
    // Для аналитики окна сверки: откуда взялась версия вкладки (то же правило
    // выбора, что в openCourseRecovery).
    const tabSource: ConflictTabSource = !opened.recoveredDraft ? 'live'
      : opened.fromMirror ? 'ce_session' : sessionDraft ? 'session_draft' : durableDraft ? 'durable_copy' : 'live'
    return { ...opened, tabSource }
  })
  const setCourse = useCallback<React.Dispatch<React.SetStateAction<CourseEdData>>>(edit => {
    const at = Date.now()
    setCourseState(previous => {
      const course = typeof edit === 'function' ? edit(previous.course) : edit
      return course === previous.course ? previous : { ...previous, course, editRevision: previous.editRevision + 1, editedAt: Math.max(at, (previous.editedAt ?? 0) + 1) }
    })
  }, [])
  // Server acknowledgements update editor data without counting as new teacher edits.
  const reconcileCourse = useCallback((apply: (course: CourseEdData) => CourseEdData) => {
    setCourseState(previous => {
      const course = apply(previous.course)
      return course === previous.course ? previous : { ...previous, course }
    })
  }, [])
  const publishedEditRevision = useRef<number | null>(null)

  // This source always comes from a matched pair of network reads or a confirmed
  // write. A legacy stale draft stays untrusted until its first reviewed ACK.
  const draftSource = useRef<CourseEdData | null>(null)
  const freshEditor = useRef<CourseEdData | null>(null)
  const recoveryBlocked = useRef(false)
  const recoveryReadRequired = useRef(false)
  const retryingRecovery = useRef<AbortController | null>(null)
  useEffect(() => () => retryingRecovery.current?.abort(), [])
  const recoveryStart = useRef<CourseEdData | null>(null)
  const recovering = useRef(!!course.dbCourseId && (recoveredDraft || !needsHeavyFill))
  const metadataRead = useRef<EditorMetadataRead | null>(null)
  const verifiedCopy = useRef<RecordingCopy | undefined>(undefined)
  const reviewedContentOverwrite = useRef(false)
  const confirmedContent = useRef<ConfirmedBaseline<CourseContentSnapshot> | null>(null)
  // «Убрать у учеников»: пары «short_id:materials», которые учитель разрешил очистить (lib/lessonHeldFiles).
  const approvedFileClearsRef = useRef<Set<string>>(new Set())
  const activeRead = useRef<ReadToken | null>(null)
  const readScope = useRef<Scope>({ authEpoch: 0, ownerId: editorOwner ?? '' })
  const [readEpoch, setReadEpoch] = useState(0)
  const readSequence = useRef(0)
  useEffect(() => {
    const changed = createAuthDataChangeGuard()
    let rights = ''
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user
      const nextRights = user ? JSON.stringify([user.id, user.role, user.app_metadata]) : ''
      const sameRights = nextRights === rights
      rights = nextRights
      if (!changed(event, session)) return
      // Profile metadata (e.g. the auto-saved timezone) does not change what this
      // editor may read; dropping the baseline here forced the legacy save path.
      if (event === 'USER_UPDATED' && sameRights && user?.id === readScope.current.ownerId) return
      const ownerId = session?.user.id ?? ''
      if (event === 'INITIAL_SESSION' && (!readScope.current.ownerId || readScope.current.ownerId === ownerId)) {
        readScope.current = { ...readScope.current, ownerId }
        return
      }
      readScope.current = { authEpoch: readScope.current.authEpoch + 1, ownerId }
      setReadEpoch(readScope.current.authEpoch)
      draftSource.current = null; freshEditor.current = null
      confirmedContent.current = null; metadataRead.current = null; activeRead.current = null; reviewedContentOverwrite.current = false
    })
    return () => data.subscription.unsubscribe()
  }, [course.dbCourseId, course.id])
  const [heavyErr, setHeavyErr] = useState(false)
  useEffect(() => {
    if (!course.metadataPending || !course.dbCourseId || courseEditorOwner() !== editorOwner) return
    const courseKey = course.dbCourseId
    const controller = new AbortController()
    void (async () => {
      const epoch = readScope.current.authEpoch
      // Provenance belongs to the actual signed-in actor. Admin view-as and
      // shared readers cannot certify another owner's write baseline.
      const ownerId = (await getSessionUser())?.id ?? null
      if (controller.signal.aborted || epoch !== readScope.current.authEpoch || ownerId !== editorOwner) return
      readScope.current = { authEpoch: epoch, ownerId: ownerId ?? '' }
      const token: ReadToken = { courseShortId: courseKey, scope: { ...readScope.current }, requestId: ++readSequence.current }
      activeRead.current = token
      const loaded = await loadCourseEditorMetadata(courseKey, controller.signal)
      const { metadata } = loaded
      const currentRead = () => !controller.signal.aborted && token === activeRead.current
        && token.scope.authEpoch === readScope.current.authEpoch && courseEditorOwner() === editorOwner
      if (!currentRead()) return
      metadataRead.current = editorMetadataRead(token, loaded)
      reconcileCourse(c => {
        if (!currentRead() || !c.metadataPending || c.dbCourseId !== courseKey) return c
        // Hydration is not an edit. Keep teacher changes made while this read
        // was pending; only the pristine read above may become a delta source.
        const merged = { ...c, metadataPending: false }
        if (recoveredDraft) return merged
        for (const key of Object.keys(metadata) as Array<keyof typeof metadata>) {
          if (JSON.stringify(c[key]) === JSON.stringify(course[key])) Object.assign(merged, { [key]: metadata[key] })
        }
        return merged
      })
    })().catch(() => {
      if (!controller.signal.aborted) setHeavyErr(true)
    })
    return () => controller.abort()
  }, [course.metadataPending, course.dbCourseId, recoveredDraft, reconcileCourse, readEpoch, editorOwner])

  // ── Тяжёлая половина уроков ───────────────────────────────────────────────
  //
  // Конструктор открывает курс лёгким: список уроков, модули и расписание. У
  // курса на 215 уроков конспекты и домашки — 2,5 МБ, и раньше редактор ждал их
  // ДО открытия: клик по карточке на 2–6 секунд не менял на экране ничего.
  // Теперь они приезжают сюда, вторым запросом, уже на открытом редакторе.
  //
  // Правки учителя во время загрузки не затираются: заполняем только те поля,
  // которых в состоянии ещё нет. Если он успел что-то написать в пустом
  // конспекте, останется написанное.
  useEffect(() => {
    if (course.metadataPending || !course.heavyPending || !course.dbCourseId || courseEditorOwner() !== editorOwner) return
    const courseKey = course.dbCourseId
    const token = activeRead.current
    const wantWitness = !!token
    let alive = true
    const currentRead = () => alive && readScope.current.authEpoch === readEpoch && courseEditorOwner() === editorOwner
    ;(async () => {
      const { data, error } = await supabase
        .from('courses')
        .select(wantWitness
          ? heavyCourseFields
          : 'lessons(short_id, content, homework, materials)')
        .eq('short_id', course.dbCourseId)
        .single()
      if (!currentRead()) return
      if (error || !data) { setHeavyErr(true); return }
      const rows = (data as any).lessons ?? []
      const pair = wantWitness && token ? matchedEditorRead(metadataRead.current, data, token, activeRead.current, readScope.current) : null
      confirmedContent.current = pair?.baseline ?? null
      const light = metadataRead.current?.light.course
      const fresh = pair?.fresh ?? null
      freshEditor.current = fresh
      // A complete local draft can contain deliberate deletions. Filling its
      // nullish values from the server would undo those edits.
      let restored: CourseEdData | null = null
      if (recoveredDraft) {
        const local = needsHeavyFill ? mergeCourseHeavy(course, rows) : { ...course, heavyPending: false }
        if (fresh && pair && recoveryIntent) {
          const merged = applyCourseDraftIntent(fresh, local, recoveryIntent)
          const bound = merged && await rebindDraftRecordings(local, merged, pair.baseline,
            (id, ref, from, to) => verifyRecordingCopy(id, ref, from, to, AbortSignal.timeout(10000))).catch(() => null)
          if (!currentRead()) return
          if (bound) {
            restored = bound.course
            verifiedCopy.current = bound.copy
          }
        } else if (fresh) restored = normalizeLegacyDraftFiles(local, confirmedContent.current?.serialized.rawLessons)
        else restored = local
        recoveryBlocked.current = !fresh || !restored
        if (recoveryBlocked.current && !recoveryStart.current) recoveryStart.current = local
        restored ??= local
        if (pair) {
          try {
            const serverRefs = pair.baseline.lessons.map(lesson => lesson.shortId)
            const localIds = lessonShortIdMap(courseKey, local.lessons)
            const restoredIds = lessonShortIdMap(courseKey, restored.lessons)
            const localRefs = local.lessons.map(lesson => localIds[lesson.id])
            const restoredRefs = restored.lessons.map(lesson => restoredIds[lesson.id])
            const serverToDraft = courseRosterChange(serverRefs, localRefs)
            const draftToEditor = courseRosterChange(localRefs, restoredRefs)
            if (serverToDraft || draftToEditor) trackEvent('course_roster_recovery', {
              course: courseKey, editor_tab: courseRosterTabId(), tab_source: tabSource,
              draft_stamp: stampKey(local.serverStamp), server_stamp: stampKey(pair.baseline.stamp),
              recovery: recoveryBlocked.current ? 'blocked' : recoveryIntent ? 'intent' : 'legacy',
              server_to_draft: serverToDraft, draft_to_editor: draftToEditor,
            })
          } catch { /* Diagnostics do not affect draft recovery. */ }
        }
      }
      if (fresh && !recoveryBlocked.current && (!recoveredDraft || recoveryIntent || stampKey(fresh.serverStamp) === stampKey(course.serverStamp))) draftSource.current = fresh
      reconcileCourse(c => {
        if (!currentRead() || !c.heavyPending || c.dbCourseId !== courseKey) return c
        if (restored) return restored
        if (fresh && light && c.lessons === light.lessons) return { ...c, lessons: fresh.lessons, heavyPending: false }
        return mergeCourseHeavy(c, rows)
      })
    })()
    return () => { alive = false }
    // Один заход на курс: дальше флаг снят, а по dbCourseId редактор не
    // переоткрывается — курс меняют через выход в конструктор.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.metadataPending, course.heavyPending, course.dbCourseId, readEpoch, editorOwner])

  // Complete an unsaved template locally. An existing course can import seed
  // content through the explicit comparison action.
  const theoryRestored = useRef(false)
  useEffect(() => {
    if (course.dbCourseId || recoveredDraft || course.metadataPending || course.heavyPending) return
    if (theoryRestored.current) return
    theoryRestored.current = true
    let alive = true
    ;(async () => {
      const fixed = await restoreSeedTheory(course)
      if (alive && fixed !== course) reconcileCourse(c => (c === course ? fixed : c))
    })()
    return () => { alive = false }
  }, [course, recoveredDraft, reconcileCourse])

  // ── Draft persistence ───────────────────────────────────────────────────────
  // Mirror every edit of the main course object into sessionStorage so no input
  // is lost on a reload/remount. Cleared ONLY after a successful save (see
  // handleSave/handlePublish/handleUnpublish/autosave) — never on unmount.
  // Oversized writes (base64 images can blow the ~5MB quota) are silently
  // skipped inside writeDraft; the ce-session mirror below still covers reloads.
  const draftNs = courseEditorDraftNamespace(editorOwner ?? 'local', course.dbCourseId ?? course.id)
  const durableKey = `coursed.${course.dbCourseId ?? course.id}.course`
  const draftKey = `${draftNs}course`
  // Monotonic edit counter: a save only clears the draft if no NEWER edit
  // happened while the (async) sync was in flight — otherwise clearing would
  // throw away input entered during the network round-trip.
  // Only teacher edits advance the sequence. Server acknowledgements update
  // course state too, but must neither invalidate an ack nor create a new draft.
  const draftSeq = useRef(editRevision)
  draftSeq.current = editRevision
  const persistedDraftRevision = useRef(editRevision)
  const cleanRevision = useRef(recoveredDraft ? -1 : editRevision)
  function persistedSnapshot(c: CourseEdData, pending: boolean): CourseDraft {
    const stamp = recovering.current && !draftSource.current ? c.serverStamp : baselineStamp.current ?? c.serverStamp
    const saved = { ...c, serverStamp: stamp }
    if (!pending) return saved
    const intent = draftSource.current && !c.metadataPending && !c.heavyPending
      ? courseDraftIntent(draftSource.current, c) : recoveryIntent
    return { ...saved, editorRecovery: { revision: draftSeq.current, editedAt, intent } }
  }
  useEffect(() => {
    if (persistedDraftRevision.current === editRevision) return
    if (publishedEditRevision.current === editRevision) {
      persistedDraftRevision.current = editRevision
      clearDrafts(draftNs)
      clearDurableCourseDraft(durableKey, editorOwner)
      return
    }
    if (!course.metadataPending) {
      writeDraft(draftKey, persistedSnapshot(course, true))
      persistedDraftRevision.current = editRevision
    }
  }, [course, draftKey, draftNs, editRevision])

  function clearCourseDraftAfterSync(seqAtSave: number, synced: boolean) {
    if (synced && draftSeq.current === seqAtSave) {
      cleanRevision.current = seqAtSave
      clearDrafts(draftNs)
      clearDurableCourseDraft(durableKey, editorOwner)
      try { writeCourseEditorSession(editorOwner, JSON.stringify(persistedSnapshot(latestCourse.current, false))) } catch { /* storage quota */ }
    }
  }

  const previousRoster = useRef<{ course: string; revision: number; lessons: CourseEdData['lessons'] } | null>(null)
  useEffect(() => {
    const shortId = course.dbCourseId
    if (!shortId || course.metadataPending || course.heavyPending) {
      previousRoster.current = null
      return
    }
    const previous = previousRoster.current
    previousRoster.current = { course: shortId, revision: editRevision, lessons: course.lessons }
    if (previous?.course !== shortId) return
    if (previous.lessons.length === course.lessons.length && previous.lessons.every((lesson, index) =>
      lesson.id === course.lessons[index].id && lesson.persistedShortId === course.lessons[index].persistedShortId,
    )) return
    const beforeIds = lessonShortIdMap(shortId, previous.lessons)
    const afterIds = lessonShortIdMap(shortId, course.lessons)
    const change = courseRosterChange(previous.lessons.map(lesson => beforeIds[lesson.id]),
      course.lessons.map(lesson => afterIds[lesson.id]))
    if (!change) return
    try {
      trackEvent('course_roster_editor', {
        course: shortId, editor_tab: courseRosterTabId(), tab_source: tabSource,
        source: editRevision === previous.revision ? 'reconcile' : 'edit',
        editor_revision: editRevision, editor_stamp: stampKey(course.serverStamp), ...change,
      })
    } catch { /* Diagnostics do not affect course edits. */ }
  }, [course.dbCourseId, course.metadataPending, course.heavyPending, course.lessons, course.serverStamp, editRevision, tabSource])

  // ── Сверка с сидом ─────────────────────────────────────────────────────────
  //
  // Считается на каждое изменение курса, потому что после применения список
  // обязан схлопнуться: кнопка с числом «12» над курсом, где уже всё подтянуто,
  // врала бы. Сборка сида не бесплатна, но и не горяча — курс меняется от
  // действий человека, а не в кадре анимации.
  // Асинхронно: сборка сида требует его чанка (см. courseSeeds.ts). До ответа
  // список изменений пуст — кнопка «Подтянуть из сида» просто не показывается,
  // а не мигает неверным числом.
  const [seedDiff, setSeedDiff] = useState<SeedDiff>({ seedKey: null, changes: [] })
  useEffect(() => {
    // Пока уроки без конспектов и домашек, расхождение с сидом — это весь курс
    // целиком: кнопка «Из сида · 215» врала бы и предлагала перезалить всё.
    if (course.metadataPending || course.heavyPending) return
    let alive = true
    diffAgainstSeed(course).then(d => {
      if (!alive) return
      setSeedDiff(d)
      // The comparison is read-only. Persist the stamp with the next real save
      // so this derived value cannot advance the server version by itself.
      const stamp = d.seedKey ? SEED_CARDS[d.seedKey]?.stamp : undefined
      if (stamp && d.changes.length === 0 && course.seedStamp !== stamp) {
        reconcileCourse(c => c === course ? { ...c, seedStamp: stamp } : c)
      }
    })
    return () => { alive = false }
  }, [course])
  const [seedSyncOpen, setSeedSyncOpen] = useState(false)

  // A draft must retain the version it actually read. Looking up a fresh stamp
  // on mount used to certify an OLD recovered draft as the newest server data.
  // Legacy drafts without provenance require the existing conflict review.
  useEffect(() => {
    if (course.metadataPending || course.heavyPending || !course.serverStamp) return
    if (baselineStamp.current === null) baselineStamp.current = course.serverStamp
  }, [course.metadataPending, course.heavyPending, course.serverStamp])

  // Remember which lesson + tab the teacher was on, so a page refresh lands them
  // back where they were (per-tab, keyed by course).
  const posKey = `ce-pos:${course.dbCourseId ?? course.id}`
  const savedPos = (() => {
    try {
      const raw = sessionStorage.getItem(posKey) ?? localStorage.getItem(posKey)
      return raw ? (JSON.parse(raw) as { lessonId?: string; mode?: LessonMode; hwTab?: string }) : null
    } catch { return null }
  })()

  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(
    savedPos?.lessonId ?? null
  )
  const [lessonMode, setLessonMode] = useState<LessonMode>(savedPos?.mode ?? 'lesson')
  const [focusLessonId, setFocusLessonId] = useState<string | null>(null)
  useEffect(() => { setFocusLessonId(null) }, [selectedLessonId, lessonMode])
  // Вкладка «Запись» в открытом виде делится на «Оригинал | Предпросмотр».
  const [recordingView, setRecordingView] = useState<'original' | 'preview'>('original')
  const [recordingLinesSlot, setRecordingLinesSlot] = useState<HTMLDivElement | null>(null)
  const [lessonStructureTarget, setLessonStructureTarget] = useState<HTMLDivElement | null>(null)
  // Открытая домашка урока (основная / доп., см. hwSlot) — lifted here so the left
  // meta rail and the center task list stay in sync. Живёт на уровне страницы,
  // поэтому переключение урока его не сбрасывает; в sessionStorage — чтобы
  // пережить и перезагрузку, как выбранный урок с вкладкой режима.
  const [hwTab, setHwTab] = useState<string>(savedPos?.hwTab ?? MAIN_HW)

  useEffect(() => {
    if (course.metadataPending) return
    if (selectedLessonId && !course.lessons.some(lesson => lesson.id === selectedLessonId)) {
      setSelectedLessonId(null)
      return
    }
    try {
      if (selectedLessonId) {
        const position = JSON.stringify({ lessonId: selectedLessonId, mode: lessonMode, hwTab })
        sessionStorage.setItem(posKey, position)
        localStorage.setItem(posKey, position)
      } else {
        sessionStorage.removeItem(posKey)
        localStorage.removeItem(posKey)
      }
    } catch { /* Storage unavailable — selection still works for this visit. */ }
  }, [selectedLessonId, lessonMode, hwTab, posKey, course.metadataPending, course.lessons])

  // Keep the editor session JSON in sync with live edits, so a refresh restores
  // the latest course state (not just the snapshot from when the editor opened).
  useEffect(() => {
    if (recovering.current && (course.metadataPending || course.heavyPending)) return
    try { writeCourseEditorSession(editorOwner, JSON.stringify(persistedSnapshot(course, cleanRevision.current !== editRevision))) } catch { /* non-fatal */ }
  }, [course])
  const [openingLesson, setOpeningLesson] = useState(false)
  // Lessons open to students, keyed by persisted short_id (not by `number` —
  // CELesson.number is 1-based append order, while the persisted lesson short_id
  // follows the 0-based module order, so number-matching mis-targets lessons).
  const [openLessonShortIds, setOpenLessonShortIds] = useState<Set<string>>(new Set())

  // Map each editor lesson → the short_id syncAccessToSupabase persists for it.
  // Uses lesson.number (1-based creation order) so short_id stays stable when
  // lessons are reordered — otherwise open-badge would follow position, not lesson.
  const lessonShortIdById = useMemo(
    () => lessonShortIdMap(course.dbCourseId ?? course.id, course.lessons),
    [course])
  const editorVisibility = useCourseVisibility(course.dbCourseId ?? course.id, !!course.dbCourseId)
  const activePublicationLessons = course.lessons.filter(lesson => !editorVisibility.archived.has(lessonShortIdById[lesson.id]))

  // Load which lessons are already open for students (any non-locked progress).
  useEffect(() => {
    if (!course.dbCourseId) return
    let cancelled = false
    ;(async () => {
      const { data: courseRow } = await supabase
        .from('courses')
        .select('lessons(short_id)')
        .eq('short_id', course.dbCourseId)
        .single()
      const lessons = (courseRow?.lessons ?? []) as Array<{ short_id: string }>
      if (lessons.length === 0) return
      const { data: progress } = await supabase
        .from('lesson_progress')
        .select('lesson_ref, status')
        .in('lesson_ref', lessons.map(l => l.short_id))
        .neq('status', 'locked')
      if (cancelled) return
      const open = new Set<string>()
      for (const row of (progress ?? []) as Array<{ lesson_ref: string; status: string }>) {
        open.add(row.lesson_ref)
      }
      setOpenLessonShortIds(open)
    })()
    return () => { cancelled = true }
  }, [course.dbCourseId])

  // Per-student access mode (course_enrollments), keyed by student_id.
  // 'full' → all lessons open · 'custom' → teacher unlocks by hand ·
  // 'by_date' → lessons open as their scheduled date passes. Absent → 'custom'.
  const [accessModes, setAccessModes] = useState<Record<string, 'full' | 'custom' | 'by_date'>>({})
  const editCourseAccess: React.Dispatch<React.SetStateAction<CourseEdData>> = edit => {
    setCourse(before => recordCourseAccessEdit(before, typeof edit === 'function' ? edit(before) : edit))
  }
  function editAccessModes(changes: Record<string, AccessMode>) {
    setAccessModes(before => ({ ...before, ...changes }))
    setCourse(before => ({ ...before, accessChanges: {
      ...before.accessChanges, modes: { ...before.accessChanges?.modes, ...changes },
    } }))
  }
  // Курс ищем по тому же ключу, которым его ПИШЕТ syncAccessToSupabase:
  // `dbCourseId ?? id`. Курс, открытый с карточки сида, приезжает без
  // dbCourseId (его ставит только загрузка из БД, см. dbCourseToLocal), а id у
  // него уже стабильный `seed-<ключ>-<владелец>` — и сохранение попадает в
  // существующую строку. Пока читали строго по dbCourseId, у такого курса
  // уровни доступа не загружались вовсе: карта оставалась пустой, каждый
  // ученик показывался «По датам», и выбранное «Всё открыто» откатывалось
  // назад при следующем открытии редактора, хотя в БД лежало верное значение.
  const accessCourseKey = course.dbCourseId ?? course.id
  // Refresh audience independently of a possibly stale ce-session draft.
  // Pending explicit actions are replayed over the current server audience.
  useEffect(() => {
    if (!accessCourseKey) return
    let cancelled = false
    ;(async () => {
      const { data: row, error: courseError } = await supabase.from('courses')
        .select('id, student_ids, group_ids').eq('short_id', accessCourseKey).maybeSingle()
      if (cancelled || courseError || !row) return
      const { data: enr, error } = await supabase.from('course_enrollments')
        .select('student_id, access_mode').eq('course_id', row.id)
      if (cancelled || error) return
      const map = Object.fromEntries((enr ?? []).map(r => [r.student_id, r.access_mode])) as Record<string, AccessMode>
      reconcileCourse(before => acknowledgeCourseAccess(before, {}, {
        student_ids: row.student_ids ?? [], group_ids: row.group_ids ?? [],
      }))
      setAccessModes({ ...map, ...latestCourse.current.accessChanges?.modes })
    })()
    return () => { cancelled = true }
  }, [accessCourseKey, reconcileCourse])

  // Строка статуса под названием (SaveStatusLine, docs/saving.md §4.5) вместо
  // мигающего «Сохранено!»: время последней подтверждённой записи и число
  // сбоев подряд (по нему — «Не сохранено» и автоповтор через 30 с).
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [saveFailures, setSaveFailures] = useState(0)
  const [scheduledDeletionBlocked, setScheduledDeletionBlocked] = useState(false)
  const courseKey = course.dbCourseId ?? course.id
  const reporter = useMemo(() => createCourseSaveReport(`iskra.courseSaveReport.${courseKey}`), [courseKey])
  const reportState = useSyncExternalStore(reporter.subscribe, reporter.getSnapshot, reporter.getSnapshot)
  const failureDetail = useRef<Pick<ReportContext, 'stage' | 'code' | 'kind'>>({ stage: 'unknown' })
  function courseSaveReason(stage: CourseSaveStage, error: CourseSaveError, id?: string) {
    failureDetail.current = { stage, code: error?.code, kind: classifyCourseSaveFailure(error) }
    return describeCourseSaveFailure(stage, error, id)
  }

  // publishErr, который положил сбой записи, показываем карточкой «Не сохранено»
  // с «Повторить», а не второй плашкой с тем же смыслом.
  const saveFailText = useRef<string | null>(null)
  const saveFailReason = useRef<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [autosaving, setAutosaving] = useState(0)
  const [publicationPending, setPublicationPending] = useState(false)
  const [publishErr, setPublishErr] = useState<string | null>(null)
  const saveIssue = useRef<string | null>(null)
  // Отпечаток серверной версии, с которой открыли курс. Сравнивается перед
  // каждой записью — см. syncAccessToSupabase.
  const baselineStamp = useRef<string | null>(!course.metadataPending && !course.heavyPending ? course.serverStamp ?? null : null)
  // Конфликт версий: не булев флаг, а что именно разошлось — окно показывает
  // список и даёт выбрать, чью версию оставить (см. ConflictDialog).
  type EditorConflict = CourseConflict & { pendingChapters?: { lessonId: string; value: ChapterVariants }; auto?: boolean }
  const [conflict, setConflictState] = useState<EditorConflict | null>(null)
  // Сверка без единого различия (версия в базе сдвинулась фоном — перенос
  // записи, импорт, служебная запись) — не вопрос к учителю: правки вкладки
  // применяем поверх свежей версии сами, тем же путём, что «Оставить моё»
  // (только намерение вкладки, остальное — из базы). Один раз на версию базы;
  // повтор или неудача — обычное окно / ошибка сохранения.
  const autoConflictStamps = useRef(new Set<string>())
  const setConflict = useCallback((next: EditorConflict | null) => {
    if (next && next.knownIntent && isQuietConflict(next) && !autoConflictStamps.current.has(next.stamp)) {
      autoConflictStamps.current.add(next.stamp)
      setConflictState({ ...next, auto: true })
      return
    }
    setConflictState(next)
  }, [])
  const liveConflict = useRef(conflict)
  liveConflict.current = conflict
  const reviewRead = useRef<AbortController | null>(null)
  const [applyingReview, setApplyingReview] = useState(false)
  useEffect(() => () => reviewRead.current?.abort(), [])
  // Аналитика окна сверки: показ (один раз на окно) и повтор после «Взять из
  // базы» — последний как operation_failed, чтобы попасть в монитор инцидентов.
  const conflictShownAt = useRef(0)
  const conflictCourseKey = course.dbCourseId ?? course.id
  useEffect(() => {
    if (!conflict?.auto) return
    trackEvent('course_conflict_auto', { course: conflictCourseKey, tab_source: tabSource, ...conflictSummary(conflict) })
    const review = conflict
    void applyReviewedConflict(review).finally(() => {
      // Не применилось и окно всё ещё наше — отдаём решение учителю.
      // Функциональная форма: видит уже поставленный null/новую сверку.
      setConflictState(current => current === review ? { ...review, auto: false } : current)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conflict])
  useEffect(() => {
    if (!conflict || conflict.auto) return
    conflictShownAt.current = Date.now()
    const summary = conflictSummary(conflict)
    const repeatAgo = conflictDiscardedAgo(conflictCourseKey)
    trackEvent('course_conflict_shown', { course: conflictCourseKey, tab_source: tabSource, ...summary,
      ...(repeatAgo != null ? { after_discard_ms: repeatAgo } : {}) })
    if (repeatAgo != null) {
      trackEvent('operation_failed', { operation: 'course_conflict_repeat', course: conflictCourseKey,
        tab_source: tabSource, after_discard_ms: repeatAgo, lessons_changed: summary.lessons_changed, fields: summary.fields })
      clearConflictDiscarded(conflictCourseKey)
    }
    // Один раз на появление окна; сам объект сверки меняется при пересборке.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!conflict && !conflict.auto])
  function conflictChoiceMeta(choice: 'database' | 'mine' | 'close') {
    return { course: conflictCourseKey, choice, tab_source: tabSource,
      open_ms: conflictShownAt.current ? Date.now() - conflictShownAt.current : null }
  }
  function trackConflictChoice(choice: 'mine' | 'close') {
    trackEvent('course_conflict_resolved', conflictChoiceMeta(choice))
  }
  function closeConflict() {
    reviewRead.current?.abort()
    reviewRead.current = null
    setApplyingReview(false)
    setConflict(null)
  }

  const reportAction = reportState.attempts < 2 ? undefined : {
    label: reportState.status === 'sent' ? t('Сообщение отправлено') : reportState.status === 'sending' ? t('Отправляем…')
      : reportState.status === 'error' ? t('Не удалось отправить. Повторить отправку') : t('Сообщить об ошибке'),
    onClick: reportState.status === 'sent' || reportState.status === 'sending' ? undefined : () => {
      void reporter.send({ courseId: courseKey, recoveredDraft, conflict: !!conflict,
        ...(conflict ? { stage: 'conflict' as const, code: conflict.code, kind: 'conflict' as const } : failureDetail.current) }, submitCourseSaveReport)
    },
  }

  // ── Autosave ──────────────────────────────────────────────────────────────
  // Persist edits ~900ms after the teacher stops changing things, so they never
  // have to press "Сохранить" after every action. Keeps whatever status the
  // course already has (a draft stays a draft, published stays published — we
  // never auto-publish). The first render (the initial load from JSON) is
  // skipped for saved courses.
  //
  // НОВЫЙ КУРС ТОЖЕ ПИШЕТСЯ САМ. Раньше автосейв ждал dbCourseId, а кнопку
  // «Сохранить» убрали в расчёте на автосейв: у нового курса не оставалось ни
  // одного способа попасть в базу, кроме публикации (а ей нужна аудитория).
  // Полчаса работы жили в sessionStorage и пропадали при выходе из вкладки.
  // Пишем черновиком, как только у курса есть название; первый рендер у такого
  // курса не пропускаем — курс, поднятый из черновика сессии, сохраняется сразу.
  // Explicit link saves use the same draft bookkeeping and serial write queue.
  const chapterProjection = useRef(new WeakSet<CourseEdData>())
  const linkSave = useRef<((ok: boolean) => void) | null>(null)
  const autosaveArmed = useRef(false)
  const autosaveEditRevision = useRef<number | null>(course.dbCourseId && !recoveredDraft ? editRevision : null)
  useEffect(() => {
    if (chapterProjection.current.has(course)) { chapterProjection.current.delete(course); autosaveEditRevision.current = editRevision; return }
    const finishLink = linkSave.current
    if (finishLink) {
      linkSave.current = null
      autosaveEditRevision.current = editRevision
      autosaveArmed.current = true
      unsaved.current = true
      setCourseEdited(JSON.stringify(course))
      runAutosave(course).then(finishLink, () => finishLink(false))
      return
    }
    // Курс ещё догружается — писать нечего: сохранение идёт целиком и затёрло
    // бы конспекты с домашками, которых пока нет в состоянии.
    if (course.metadataPending || course.heavyPending || publicationPending) return
    if (publishedEditRevision.current === editRevision) {
      autosaveEditRevision.current = editRevision
      unsaved.current = false
      return
    }
    if (!course.dbCourseId && !course.title.trim()) return
    if (!autosaveArmed.current) {
      autosaveArmed.current = true
      if (course.dbCourseId && editRevision === 0) { autosaveEditRevision.current = editRevision; return }
    }
    // Access acknowledgements reconcile course state without a teacher edit.
    // They previously scheduled another full save, which acknowledged again.
    if (autosaveEditRevision.current === editRevision) return
    unsaved.current = true
    const run = () => {
      clearTimeout(t)
      if (pendingAutosave.current === run) pendingAutosave.current = null
      autosaveEditRevision.current = editRevision
      setCourseEdited(JSON.stringify(course))
      runAutosave(course)
    }
    const t = setTimeout(run, 900)
    pendingAutosave.current = run
    return () => {
      clearTimeout(t)
      if (pendingAutosave.current === run) pendingAutosave.current = null
    }
  }, [course, editRevision, publicationPending])
  // iOS Safari and the app WebView skip beforeunload: a backgrounded editor may
  // be killed inside the 900 ms debounce. Send the pending save as it hides.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState !== 'hidden') return
      pendingAutosave.current?.()
      // The OS may evict a hidden app with its sessionStorage; keep a durable copy
      // of unsaved work until a save acknowledges it.
      if (unsaved.current && !latestCourse.current.metadataPending) {
        writeDurableCourseDraft(latestDraftKey.current, latestSnapshot.current(latestCourse.current, true), editorOwner)
      }
    }
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', flush)
    }
  }, [])

  // «Сохранено!» — только после ответа базы. Раньше подпись мигала сразу, до
  // записи, и при неудаче врала: учитель видел «Сохранено!», а в базе пусто.
  // Пока последняя правка не доехала, `unsaved` поднят: по нему закрытие вкладки
  // спрашивает подтверждение, а уход из редактора дописывает курс напоследок.
  const unsaved = useRef(recoveredDraft)
  const pendingAutosave = useRef<(() => void) | null>(null)
  const latestDraftKey = useRef(durableKey)
  latestDraftKey.current = durableKey
  const latestSnapshot = useRef(persistedSnapshot)
  latestSnapshot.current = persistedSnapshot
  const latestCourse = useRef(course)
  latestCourse.current = course
  // Свежая функция, а не из первого рендера: та видит пустую карту уровней
  // доступа и затёрла бы выставленные учителем.
  const latestSync = useRef(syncAccessToSupabase)
  latestSync.current = syncAccessToSupabase
  function runAutosave(c: CourseEdData) {
    setAutosaving(n => n + 1)
    const seq = draftSeq.current
    // Исключение (оборванный запрос, сбой до ответа базы) — тоже сбой записи с
    // причиной, а не тишина: без catch карточка «Не сохранено» не появлялась вовсе.
    return syncAccessToSupabase(c, true).catch((e: unknown) => {
      console.error('[syncAccessToSupabase] save threw', e)
      saveIssue.current = courseSaveReason('exception', e instanceof Error ? { message: e.message } : { message: String(e) }, c.dbCourseId ?? c.id)
      return false
    }).then(ok => {
      if (draftSeq.current !== seq) return ok
      clearCourseDraftAfterSync(seq, ok)
      if (ok && draftSeq.current === seq) unsaved.current = false
      if (ok) { setPublishErr(null); flash() }
      else noteSaveFailure(saveIssue.current ?? t('Не удалось сохранить курс — проверьте интернет и что вы вошли в аккаунт учителя. Не закрывайте вкладку.'))
      return ok
    }).finally(() => setAutosaving(n => n - 1))
  }
  // Сбой записи: строка статуса — «Не сохранено», карточка — с «Повторить».
  function noteSaveFailure(text: string) {
    saveFailText.current = text
    saveFailReason.current = saveIssue.current ?? courseSaveCause(null)
    setPublishErr(text)
    setSaveFailures(n => n + 1)
  }
  // Таймеры ниже срабатывают позже рендера — зовут свежую функцию, а не из
  // старого замыкания (см. latestSync выше: старая затирала уровни доступа).
  const latestRunAutosave = useRef(runAutosave)
  latestRunAutosave.current = runAutosave
  async function retrySave() {
    let c = latestCourse.current
    if (c.heavyPending || publicationPending) return
    if (!c.dbCourseId && !c.title.trim()) return
    if (recoveryReadRequired.current && c.dbCourseId) {
      if (retryingRecovery.current) return
      const recovered = await refreshBlockedDraft(c, c.dbCourseId)
      if (!recovered) {
        if (latestCourse.current === c && courseEditorOwner() === editorOwner && !liveConflict.current) {
          setSaveFailures(n => n + 1)
        }
        return
      }
      c = recovered
    }
    return latestRunAutosave.current(c)
  }
  const latestRetrySave = useRef(retrySave)
  latestRetrySave.current = retrySave
  // Сверка восстановленного черновика упала только потому, что вкладка потеряла
  // подтверждённую версию базы (смена входа, сохранение глав старым путём).
  // Перечитываем базу сразу, а не через 30 с с красной строкой: черновик не
  // теряется — перечитывание переносит правки поверх свежей версии или, если
  // это невозможно, оставляет всё как есть. Один раз до следующей удачи.
  const immediateRecoveryTried = useRef(false)
  function scheduledSaveRecovery(draft: CourseEdData) {
    const base = confirmedContent.current
    const server = freshEditor.current
    if (!base || !server || recoveryBlocked.current || !draft.dbCourseId || server.status !== draft.status
      || stampKey(server.serverStamp) !== stampKey(base.stamp)
      || !baselineCanDriveDelta(base, { courseShortId: draft.dbCourseId, baselineStamp: baselineStamp.current, scope: readScope.current })) return null
    const refs = new Set(base.lessons.map(lesson => lesson.shortId))
    if (refs.size !== server.lessons.length
      || server.lessons.some(lesson => !refs.delete(lesson.persistedShortId ?? lesson.id))) return null
    return keepOmittedCourseLessons(server, draft)
  }
  const scheduledRecovery = scheduledDeletionBlocked && !conflict ? scheduledSaveRecovery(course) : null
  function saveKeepingLessons() {
    if (!scheduledDeletionBlocked || liveConflict.current || publicationPending) return
    setCourse(draft => scheduledSaveRecovery(draft)?.course ?? draft)
  }
  // Сеть вернулась — недоехавший курс досылаем сами: это обещание строки
  // «Нет сети — сохраню, когда появится».
  const online = useSyncExternalStore(subscribeWriteActivity, () => getWriteActivity().online, () => true)
  const wasOnline = useRef(online)
  useEffect(() => {
    const back = online && !wasOnline.current
    wasOnline.current = online
    if (back && unsaved.current && !conflict && !scheduledDeletionBlocked) retrySave()
  }, [online]) // eslint-disable-line react-hooks/exhaustive-deps
  // Сбой — повторяем сами через 30 с, не больше трёх раз подряд; при конфликте
  // версий не повторяем: там решает человек (ConflictDialog).
  useEffect(() => {
    if (!shouldAutoRetry(saveFailures, online, !!conflict || scheduledDeletionBlocked) || publicationPending) return
    const timer = setTimeout(retrySave, SAVE_RETRY_MS)
    return () => clearTimeout(timer)
  }, [saveFailures, online, conflict, publicationPending, scheduledDeletionBlocked]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (unsaved.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      // Выход из редактора раньше, чем истекли 900 мс автосейва, гасил таймер —
      // и последняя правка терялась. Дописываем её при размонтировании.
      const c = latestCourse.current
      if (unsaved.current && (c.dbCourseId || c.title.trim())) {
        writeDurableCourseDraft(latestDraftKey.current, latestSnapshot.current(c, true), editorOwner)
        if (!c.heavyPending) void latestSync.current(c)
      }
    }
  }, [])

  async function openLessonForStudents(lessonId: string) {
    if (!course.dbCourseId) return
    const lessonShortId = lessonShortIdById[lessonId]
    if (!lessonShortId) return

    // Gate per-lesson publish the same way as the course: needs an audience and
    // a date+time. Otherwise only saving to draft is allowed.
    const lesson = course.lessons.find(l => l.id === lessonId)
    const hasAudience = course.groupIds.length > 0 || course.studentIds.length > 0
    if (!hasAudience) {
      setPublishErr(t('Выберите, кому виден курс (группа или ученик) — иначе урок нельзя открыть.'))
      return
    }
    if (lesson && !lessonScheduled(lesson)) {
      setPublishErr(`${t('Укажите дату и время для урока «')}${lesson.title || `${t('Урок')} ${lesson.number}`}${t('» — иначе его нельзя открыть.')}`)
      return
    }
    setPublishErr(null)
    setOpeningLesson(true)

    // Assigned students who should get this lesson opened (group members + direct).
    const targetStudentIds = [...new Set([
      ...allStudents.filter(s => course.groupIds.includes(s.groupId)).map(s => s.id),
      ...course.studentIds,
    ])]

    // A diverged lesson is two track nodes: the lesson (short_id) and the
    // recording (`${short_id}~rec`). Open BOTH so each is independently unlockable.
    const el = course.lessons.find(l => l.id === lessonId)
    const diverged = !!el?.lessonSchedManual && !!el?.recDate
      && (el.recDate !== el.scheduledDate || el.recTime !== el.scheduledTime)
    const refs = diverged ? [lessonShortId, `${lessonShortId}~rec`] : [lessonShortId]

    // Unlock + seed one node ref for all target students (never clobbering
    // existing progress like 'done'). Course assignment alone creates no
    // lesson_progress rows, so we seed 'current' for anyone without a row yet.
    async function openRef(ref: string) {
      const { error: unlockError } = await supabase
        .from('lesson_progress')
        .update({ status: 'current' })
        .eq('lesson_ref', ref)
        .eq('status', 'locked')
      if (unlockError) throw unlockError
      if (targetStudentIds.length === 0) return
      const { data: existing, error: readError } = await supabase
        .from('lesson_progress')
        .select('student_id')
        .eq('lesson_ref', ref)
        .in('student_id', targetStudentIds)
      if (readError) throw readError
      const have = new Set((existing ?? []).map((r: { student_id: string }) => r.student_id))
      const newRows = targetStudentIds
        .filter(id => !have.has(id))
        .map(id => ({ student_id: id, lesson_ref: ref, subject: course.dbCourseId, status: 'current' }))
      if (newRows.length > 0) {
        // A row created meanwhile (student opened it) is kept as is, never reset.
        const { error } = await supabase.from('lesson_progress')
          .upsert(newRows, { onConflict: 'student_id,lesson_ref', ignoreDuplicates: true })
        if (error) throw error
      }
    }

    try {
      for (const ref of refs) await openRef(ref)
      setOpenLessonShortIds(prev => new Set(prev).add(lessonShortId))
      // Урок «В записи»: ученикам в бот и в колокольчик — «Урок открыт». Шлёт только
      // это явное нажатие (триггер на lesson_progress разослал бы всё при публикации
      // курса). Сервер сам проверяет, чьи это ученики, и не повторяет уведомление.
      // Сбой не мешает открытию урока.
      if (el?.deliveryMode === 'recording' && targetStudentIds.length > 0) {
        void Promise.resolve(supabase.rpc('lesson_open_notify', { p_lesson_ref: lessonShortId, p_student_ids: targetStudentIds }))
          .then(({ error }) => { if (error) console.error('[lesson_open_notify] failed', error) }, () => {})
      }
    } catch (error) {
      console.error('[openLessonForStudents] failed', error)
      setPublishErr(t('Не удалось открыть урок ученикам — проверьте интернет и попробуйте ещё раз.'))
    } finally {
      setOpeningLesson(false)
    }
  }

  const selectedLesson = selectedLessonId && (!course.dbCourseId || editorVisibility.archiveKnown)
    && !editorVisibility.archived.has(lessonShortIdById[selectedLessonId])
    ? course.lessons.find(l => l.id === selectedLessonId) ?? null
    : null

  // Какую из трёх карточек показывает левая рельса. Отдельным значением — чтобы
  // служить React-ключом: рельса пересобирается только на смене состояния, а не
  // на каждый выбранный урок.
  const railVariant: 'meta' | 'lesson' | 'test' =
    !selectedLesson ? 'meta' : selectedLesson.kind === 'test' ? 'test' : 'lesson'

  // ── ПК в узком окне (lib/pcNarrow; Figma «Искра», стр. 52, вариант C) ──
  // Центр не делит окно с двумя колонками по 248 и 288: левая рельса всегда
  // уходит в шторку из капсулы справа, список уроков — колонкой с 760 px и
  // шторкой уже. Сами панели те же (их состояние и ref-слоты не пересоздаются),
  // меняется только то, где они лежат.
  const pcNarrow = usePcNarrow()
  const widthTier = useWidthTier()
  const listAsDrawer = pcNarrow && (widthTier === 'xs' || widthTier === 'sm')
  const listColW = !pcNarrow ? 288 : widthTier === 'lg' ? 280 : 228
  const [narrowPanel, setNarrowPanel] = useState<'left' | 'list' | null>(null)
  useEffect(() => { if (!pcNarrow) setNarrowPanel(null) }, [pcNarrow])
  useEffect(() => { if (!listAsDrawer) setNarrowPanel(p => (p === 'list' ? null : p)) }, [listAsDrawer])
  useEffect(() => {
    if (!narrowPanel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNarrowPanel(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [narrowPanel])
  const leftPanelLabel = railVariant === 'meta' ? 'О курсе'
    : railVariant === 'test' ? 'Задания теста'
    : lessonMode === 'lesson' ? 'Формат и дата'
    : lessonMode === 'homework' ? 'Задания ДЗ'
    : lessonMode === 'students' ? 'Кому открыт'
    : 'Главы записи'
  const lessonIndex = selectedLesson ? course.lessons.findIndex(l => l.id === selectedLesson.id) : -1
  const nextLesson = lessonIndex >= 0 ? course.lessons[lessonIndex + 1] ?? null : null
  useIpadScreenActions(pcNarrow ? [
    ...(listAsDrawer ? [{ id: 'lessons', icon: ListIcon, label: 'Уроки', pressed: narrowPanel === 'list',
      onClick: () => setNarrowPanel(p => (p === 'list' ? null : 'list')) }] : []),
    { id: 'left-panel', icon: SlidersHorizontal, label: leftPanelLabel, pressed: narrowPanel === 'left',
      onClick: () => setNarrowPanel(p => (p === 'left' ? null : 'left')) },
    ...(nextLesson ? [{ id: 'next-lesson', icon: NextIcon, label: 'Следующий урок',
      onClick: () => { setNarrowPanel(null); setSelectedLessonId(nextLesson.id) } }] : []),
  ] : null)

  // Файлы урока, убранные только в редакторе (lib/lessonHeldFiles).
  const [heldTick, setHeldTick] = useState(0)
  function heldFilesFor(lesson: CELesson) {
    const shortId = lessonShortIdMap(course.dbCourseId ?? course.id, course.lessons)[lesson.id]
    return heldLessonFiles(shortId, lesson.files, confirmedLessonFiles(confirmedContent.current?.serialized.lessons), approvedFileClearsRef.current)
  }
  const anyHeldFiles = (() => {
    const confirmed = confirmedLessonFiles(confirmedContent.current?.serialized.lessons)
    if (!confirmed.size) return false
    const ids = lessonShortIdMap(course.dbCourseId ?? course.id, course.lessons)
    return course.lessons.some(l => heldLessonFiles(ids[l.id], l.files, confirmed, approvedFileClearsRef.current))
  })()
  // Остальные удержанные поля (lib/lessonHeldFiles: HeldPart) — алерты над вкладками урока.
  const heldParts = useMemo(
    () => heldPartsByLesson(course, confirmedContent.current?.serialized.lessons, approvedFileClearsRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- снимок в ref, меняется вместе с сохранением
    [course, heldTick, lastSavedAt],
  )
  const anyHeld = anyHeldFiles || heldParts.size > 0
  function confirmedRowOf(lesson: CELesson) {
    const shortId = lessonShortIdMap(course.dbCourseId ?? course.id, course.lessons)[lesson.id]
    return { shortId, row: confirmedContent.current?.serialized.lessons.find(r => r.short_id === shortId) }
  }
  function restoreHeldPart(lesson: CELesson, part: HeldPart) {
    const { row } = confirmedRowOf(lesson)
    if (row) updateLesson(restoreLessonPart(lesson, part, row))
  }
  function clearHeldPart(lesson: CELesson, part: HeldPart) {
    const { shortId } = confirmedRowOf(lesson)
    if (!shortId) return
    approvedFileClearsRef.current.add(partClearPair(shortId, part))
    setHeldTick(n => n + 1)
    void Promise.resolve(retrySave()).finally(() => setHeldTick(n => n + 1))
  }
  function clearHeldFiles(lesson: CELesson) {
    const shortId = lessonShortIdMap(course.dbCourseId ?? course.id, course.lessons)[lesson.id]
    if (!shortId) return
    approvedFileClearsRef.current.add(filesClearPair(shortId))
    setHeldTick(n => n + 1)
    void Promise.resolve(retrySave()).finally(() => setHeldTick(n => n + 1))
  }
  function updateLesson(updated: CELesson) {
    setCourse(c => ({ ...c, lessons: c.lessons.map(l => l.id === updated.id ? updated : l) }))
  }

  const patchLesson: PatchLesson = (id, patch) => {
    setCourse(current => {
      const lesson = current.lessons.find(item => item.id === id)
      if (!lesson) return current
      const updated = patch(lesson)
      if (updated === lesson) return current
      return { ...current, lessons: current.lessons.map(item => item === lesson ? updated : item) }
    })
  }

  function updateTaskPhoto(lessonId: string, slotId: string | null, taskId: string, image: string | undefined) {
    setCourse(current => ({
      ...current,
      lessons: current.lessons.map(lesson => {
        if (lesson.id !== lessonId) return lesson
        const slot = slotId === null ? null : hwSlot(lesson, slotId)
        if (slot && slot.tab !== slotId) return lesson
        const tasks = slot?.tasks ?? lesson.testTasks ?? []
        if (!tasks.some(task => task.id === taskId && task.type !== 'testly')) return lesson
        const next = tasks.map(task => task.id === taskId
          ? { ...task, image, imageSize: image ? task.imageSize ?? DEFAULT_IMAGE_SIZE : undefined }
          : task)
        return slot ? patchHwSlot(lesson, slot.tab, { tasks: next }) : { ...lesson, testTasks: next }
      }),
    }))
  }

  // Вкладка (Урок / Запись / Домашки / Ученики) — «липкая»: переключаясь между
  // уроками, учитель остаётся в том же режиме, в котором работал. Сидел в
  // «Домашках» — следующий урок откроется сразу в домашках, сидел в «Уроке» —
  // в уроке. Сбрасываем только при выходе из урока (id === '').
  function handleSelectLesson(id: string) {
    setSelectedLessonId(id)
    // Шторка «Уроки» в узком окне закрывается выбором — урок сразу виден.
    if (id) setNarrowPanel(p => (p === 'list' ? null : p))
    if (!id) setLessonMode('lesson')
  }

  function handleBack() {
    if (!course.metadataPending) setCourseEdited(JSON.stringify(course))
    setActivePage('constructor')
  }

  // Запись подтверждена базой: время — в строку статуса, счётчик сбоев — в ноль.
  function flash() {
    immediateRecoveryTried.current = false
    setLastSavedAt(Date.now())
    setSaveFailures(0)
    setScheduledDeletionBlocked(false)
    reporter.reset()
  }

  // Returns true when the course row (title/description/status/access) made it
  // to the DB — the signal that the sessionStorage draft can be dropped.
  /**
   * Отпечаток серверной версии курса — когда его в последний раз меняли.
   *
   * Берётся максимум из `courses.updated_at` и времени последнего изменения его
   * уроков: сохранение переписывает и то и другое, а правка, пришедшая мимо
   * редактора, может тронуть только уроки.
   */
  async function readCourseStamp(shortId: string, signal?: AbortSignal, excludeLesson?: string): Promise<string | null> {
    const { data: row, error: courseStampError } = await supabase
      .from('courses').select('id, updated_at').eq('short_id', shortId).abortSignal(signal ?? AbortSignal.timeout(60000)).maybeSingle()
    if (courseStampError) throw courseStampError
    if (!row) return null
    let latest = supabase.from('lessons').select('updated_at').eq('course_id', (row as { id: string }).id)
    if (excludeLesson) latest = latest.neq('short_id', excludeLesson)
    const { data: last, error: stampError } = await latest.order('updated_at', { ascending: false }).limit(1).abortSignal(signal ?? AbortSignal.timeout(60000))
    if (stampError) throw stampError
    const lessonStamp = (last as Array<{ updated_at: string }> | null)?.[0]?.updated_at ?? ''
    const courseStamp = (row as { updated_at: string }).updated_at ?? ''
    return lessonStamp > courseStamp ? lessonStamp : courseStamp
  }

  async function buildConflict(shortId: string, c: CourseEdData, stamp: string, code?: string): Promise<CourseConflict> {
    const scope = { ...readScope.current }
    // The values shown and the version the teacher reviews belong to one read.
    const { data, error } = await supabase.from('courses')
      .select('updated_at, title, description, status, group_ids, student_ids, lessons(short_id, updated_at, title, lesson_number, description, timecodes, chapter_variants)')
      .eq('short_id', shortId).maybeSingle()
    if (error || !data || !Array.isArray(data.lessons)) {
      throw Object.assign(new Error(t('Не удалось загрузить версию курса из базы. Черновик сохранён. Повторите сравнение.')), { cause: error ?? undefined })
    }
    const current = courseSnapshotStamp(data.updated_at, data.lessons.map(l => l.updated_at))
    const currentKey = stampKey(current), conflictKey = stampKey(stamp)
    if (!currentKey || !conflictKey || currentKey < conflictKey) {
      throw new Error(t('Обновлённая версия курса ещё загружается. Черновик сохранён. Повторите сравнение.'))
    }
    if (scope.ownerId !== readScope.current.ownerId || scope.authEpoch !== readScope.current.authEpoch) {
      throw Object.assign(new Error(t('Не удалось проверить все уроки курса. Черновик сохранён. Повторите сравнение.')), { code: '42501' })
    }
    return { ...compareCourseVersions(shortId, c, data, current, t, draftSource.current ?? undefined), scope, code }
  }

  async function applyReviewedConflict(review: EditorConflict): Promise<boolean | undefined> {
    const courseKey = latestCourse.current.dbCourseId ?? latestCourse.current.id
    if (!courseKey || reviewRead.current) return
    if (!review.scope || review.scope.ownerId !== readScope.current.ownerId || review.scope.authEpoch !== readScope.current.authEpoch) {
      closeConflict()
      return
    }
    const controller = new AbortController()
    reviewRead.current = controller
    setApplyingReview(true)
    let guardMessage: string | undefined
    const guard = (message: string) => {
      guardMessage = message
      return Object.assign(new Error(message), { code: 'ISKRA_DATA_PRESERVATION' })
    }
    const scope = { ...readScope.current }
    const active = () => !controller.signal.aborted && liveConflict.current === review
      && (latestCourse.current.dbCourseId ?? latestCourse.current.id) === courseKey && readScope.current.authEpoch === scope.authEpoch
      && readScope.current.ownerId === scope.ownerId
    try {
      const token: ReadToken = { courseShortId: courseKey, scope, requestId: ++readSequence.current }
      const loaded = await loadCourseEditorMetadata(courseKey, controller.signal)
      if (!active()) return
      const { data, error } = await supabase.from('courses').select(heavyCourseFields)
        .eq('short_id', courseKey).abortSignal(controller.signal).single()
      if (!active()) return
      if (error) throw error
      const pair = matchedEditorRead(editorMetadataRead(token, loaded), data, token, token, readScope.current)
      if (!pair) throw guard(t('Не удалось проверить все уроки курса. Черновик сохранён. Повторите сравнение.'))
      // Drain previously dispatched writes before switching the live baseline.
      await saveChain.current.catch(() => undefined)
      if (!active()) return
      const current = latestCourse.current, { baseline, fresh } = pair
      // Chapter-only saves normally bypass the course state. Include the
      // reviewed edit only on explicit acceptance, never on dialog dismissal.
      const pending = review.pendingChapters
      const local = pending ? { ...current, lessons: rebaseChapterLessons(current.lessons,
        new Map([[pending.lessonId, pending.value]])) } : current
      if (pending && !local.lessons.some(l => l.id === pending.lessonId && l.chapterVariants === pending.value)) {
        throw guard(t('Не удалось безопасно сохранить главы. Черновик сохранён.'))
      }
      if (stampKey(baseline.stamp) !== stampKey(review.stamp)) {
        if (stampKey(baseline.stamp)! < stampKey(review.stamp)!) throw new Error(t('Обновлённая версия курса ещё загружается. Черновик сохранён. Повторите сравнение.'))
        const next = await buildConflict(courseKey, local, baseline.stamp)
        if (active()) setConflict({ ...next, pendingChapters: pending })
        return false
      }
      const origin = draftSource.current
      const recovered = origin
        ? applyCourseDraftIntent(fresh, local, courseDraftIntent(origin, local))
        : normalizeLegacyDraftFiles(local, baseline.serialized.rawLessons)
      if (!recovered || (!origin && (recoveryBlocked.current
        || isAmbiguousLegacyRecovery(baseline, local.serverStamp, courseContentSnapshot(recovered, baseline.lessons))))) {
        throw guard(t('Другие уроки изменились после создания старого черновика. Скопируйте свои правки, затем откройте версию из базы. Черновик сохранён на устройстве.'))
      }
      const bound = await rebindDraftRecordings(local, recovered, baseline,
        (id, ref, from, to) => verifyRecordingCopy(id, ref, from, to, controller.signal))
      if (!active()) return
      if (!bound || latestCourse.current !== current) {
        throw guard(t('Не удалось проверить все уроки курса. Черновик сохранён. Повторите сравнение.'))
      }
      if (bound.copy) verifiedCopy.current = bound.copy
      const next = { ...bound.course, dbCourseId: courseKey, serverStamp: baseline.stamp }
      confirmedContent.current = baseline
      freshEditor.current = fresh
      draftSource.current = fresh
      recovering.current = true
      recoveryBlocked.current = false
      reviewedContentOverwrite.current = false
      baselineStamp.current = baseline.stamp
      confirmedChapters.current.clear()
      latestCourse.current = next
      reconcileCourse(() => next)
      writeDraft(draftKey, persistedSnapshot(next, true))
      setConflict(null)
      return await runAutosave(next)
    } catch (error) {
      if (!active()) return
      const detail = ((error as { cause?: unknown } | null)?.cause ?? error) as CourseSaveError
      const kind = classifyCourseSaveFailure(detail)
      failureDetail.current = { stage: 'conflict', code: detail?.code, kind }
      setConflict(null)
      noteSaveFailure(guardMessage ?? courseSaveCause(detail))
      return false
    } finally {
      if (reviewRead.current === controller) {
        reviewRead.current = null
        if (!controller.signal.aborted) setApplyingReview(false)
      }
    }
  }

  // ── Записи курса идут строго по одной ─────────────────────────────────────
  //
  // Сохранение длится секунду-другую (курс, модули, уроки, календарь), а
  // автосейв срабатывает через 900 мс после правки. Учитель печатает дальше —
  // и вторая запись стартовала, пока первая ещё писала. Вторая видела отпечаток
  // первой (курс уже переписан, а baselineStamp сдвигается только в самом
  // конце) и принимала нашу же запись за чужую: «Курс изменили в другом месте»
  // плюс красное «Не удалось сохранить», хотя вкладка одна. Поэтому очередь:
  // следующая запись ждёт, пока предыдущая не сдвинет отпечаток.
  const saveChain = useRef<Promise<unknown>>(Promise.resolve())
  const enqueueCourseAutosave = useRef(createLatestSave<CourseEdData, boolean>(saveChain)).current
  const confirmedChapters = useRef(new Map<string, ChapterVariants>())
  function rebaseChapters(c: CourseEdData): CourseEdData {
    return {...c, lessons:rebaseChapterLessons(c.lessons, confirmedChapters.current)}
  }
  async function readVideoRefresh(shortId: string, stamp: string | undefined, scope: Scope, signal: AbortSignal) {
    const token: ReadToken = { courseShortId: shortId, scope, requestId: ++readSequence.current }
    const loaded = await loadCourseEditorMetadata(shortId, signal)
    const { data, error } = await supabase.from('courses').select(heavyCourseFields)
      .eq('short_id', shortId).abortSignal(signal).single()
    const pair = error ? null : matchedEditorRead(editorMetadataRead(token, loaded), data, token, token, readScope.current)
    const freshStamp = stampKey(pair?.baseline.stamp), expected = stampKey(stamp)
    return pair && freshStamp && (stamp == null || (expected && freshStamp >= expected)) ? pair : null
  }
  // Retrying a preservation stop needs two new reads. Resending the previous
  // draft to the save path would only hit the same guard again.
  async function refreshBlockedDraft(draft: CourseEdData, shortId: string) {
    if (retryingRecovery.current) return null
    const controller = new AbortController()
    retryingRecovery.current = controller
    const scope = { ...readScope.current }, revision = draftSeq.current
    const active = () => !controller.signal.aborted && latestCourse.current === draft && draftSeq.current === revision
      && readScope.current.authEpoch === scope.authEpoch && readScope.current.ownerId === scope.ownerId
      && courseEditorOwner() === editorOwner && !liveConflict.current
    try {
      await saveChain.current.catch(() => undefined)
      if (!active()) return null
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
      const pair = await readVideoRefresh(shortId, draft.serverStamp, scope, signal)
      if (!pair || !active()) return null
      const initial = recoveryStart.current ?? draft
      const origin = draftSource.current
      let local = origin
        ? applyCourseDraftIntent(pair.fresh, draft, courseDraftIntent(origin, draft))
        : recoveryIntent ? applyCourseDraftIntent(pair.fresh, initial, recoveryIntent)
          : normalizeLegacyDraftFiles(draft, pair.baseline.serialized.rawLessons)
      if (!origin && recoveryIntent && local && initial !== draft) {
        local = applyCourseDraftIntent(local, draft, courseDraftIntent(initial, draft))
      }
      if (!local || (!origin && !recoveryIntent
        && isAmbiguousLegacyRecovery(pair.baseline, draft.serverStamp, courseContentSnapshot(local, pair.baseline.lessons)))) return null
      const rebound = await rebindDraftRecordings(draft, local, pair.baseline,
        (id, ref, from, to) => verifyRecordingCopy(id, ref, from, to, signal))
      if (!rebound || !active()) return null
      recoveryBlocked.current = false
      recoveryReadRequired.current = false
      recoveryStart.current = null
      return adoptVideoRefresh(pair, rebound.course, draft, rebound.copy)
    } catch {
      // The editable state and durable draft stay in place on a failed reread.
      return null
    } finally {
      if (retryingRecovery.current === controller) retryingRecovery.current = null
    }
  }
  async function confirmedRecordingCopy(base: ConfirmedBaseline<CourseContentSnapshot> | null,
    after: ConfirmedBaseline<CourseContentSnapshot>, signal: AbortSignal) {
    if (!base || base !== confirmedContent.current || recoveryBlocked.current
      || !baselineCanDriveDelta(base, { courseShortId: after.courseShortId, baselineStamp: baselineStamp.current, scope: readScope.current })) return null
    const candidate = singleCopyCandidate(base, after)
    if (!candidate) return null
    const { id, shortId, from, to } = candidate
    const copy = await verifyRecordingCopy(id, shortId, from, to, signal)
    return base === confirmedContent.current ? copy : null
  }
  function adoptVideoRefresh(pair: NonNullable<Awaited<ReturnType<typeof readVideoRefresh>>>, local: CourseEdData, previous: CourseEdData, copy?: RecordingCopy | null) {
    if (copy) verifiedCopy.current = copy
    const next = { ...local, serverStamp: pair.baseline.stamp }
    confirmedContent.current = pair.baseline
    freshEditor.current = pair.fresh
    draftSource.current = pair.fresh
    baselineStamp.current = pair.baseline.stamp
    latestCourse.current = next
    reconcileCourse(current => current === previous ? next : current)
    if (unsaved.current) writeDraft(draftKey, persistedSnapshot(next, true))
    try { trackEvent('course_save_rebased', { course: pair.baseline.courseShortId, trigger: 'video_url_change' }) }
    catch { /* Telemetry does not affect the retry. */ }
    return next
  }

  async function saveChaptersOnly(lessonId: string, value: ChapterVariants): Promise<boolean> {
    const target = latestCourse.current.lessons.find(l => l.id === lessonId)
    if (!target || publicationPending || latestCourse.current.metadataPending || latestCourse.current.heavyPending) return false
    const shortId = target.persistedShortId ?? lessonShortIdById[lessonId]
    if (!shortId || !latestCourse.current.dbCourseId) throw new Error('Сначала дождитесь сохранения урока.')
    const epoch = readScope.current.authEpoch
    const sameEditorSession = () => editorOwner && courseEditorOwner() === editorOwner && readScope.current.authEpoch === epoch
    return enqueueChapterSave(saveChain, async () => {
      if (!sameEditorSession()) return false
      const base = confirmedContent.current
      if (base && baselineCanDriveDelta(base, { courseShortId: latestCourse.current.dbCourseId!, baselineStamp: baselineStamp.current, scope: readScope.current })) {
        const submit = async (snapshot: typeof base): Promise<boolean> => {
          const raw = snapshot.serialized.rawLessons?.[shortId]
          if (!raw) throw new Error('Не удалось проверить исходные главы. Черновик сохранён.')
          const request = buildWholeWitnessChapterArgs({ courseShortId: snapshot.courseShortId, baseline: snapshot.stamp,
            modules: snapshot.modules, lessonShortId: shortId, variants: value,
            expectedCodes: (raw.timecodes ?? []) as LessonTimecode[], expectedVariants: raw.chapter_variants as ChapterVariants | null })
          const dispatch = prepareConfirmedChapterDispatch(snapshot, request, readScope.current)
          if (!dispatch) throw new Error('Не удалось безопасно сохранить главы. Черновик сохранён.')
          const { data: saved, error } = await supabase.rpc('save_course_chapters_whole', request)
          if (!sameEditorSession()) return false
          if (error || !saved) {
            if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
              const stamp = error.message.slice('ISKRA_COURSE_CONFLICT:'.length)
              if (snapshot === base && (isDriveFileLink(value.source) || parseVideoSource(value.source)?.kind === 'file')) {
                // The import may have completed between the last poll and Save.
                // Retry this same chapter RPC once, still against a whole-course witness.
                const local = latestCourse.current
                const signal = AbortSignal.timeout(10000)
                const pair = await readVideoRefresh(base.courseShortId, stamp, { ...readScope.current }, signal)
                const copy = pair && await confirmedRecordingCopy(base, pair.baseline, signal)
                if (!sameEditorSession() || latestCourse.current !== local) return false
                if (pair && copy && copy.lesson === shortId && copy.from === value.source) {
                  const recovered = followCourseCopy(local, copy)
                  if (recovered) {
                    adoptVideoRefresh(pair, recovered, local, copy)
                    value = copiedSource(value, copy.from, copy.to)
                    return submit(pair.baseline)
                  }
                }
              }
              const current = latestCourse.current
              const preview = { ...current, lessons: rebaseChapterLessons(current.lessons, new Map([[lessonId, value]])) }
              if (!preview.lessons.some(l => l.id === lessonId && l.chapterVariants === value)) return false
              const review = await buildConflict(base.courseShortId, preview, stamp, error.code)
              if (!sameEditorSession() || latestCourse.current !== current) return false
              setConflict({ ...review, pendingChapters: { lessonId, value } })
            }
            throw new Error(courseSaveReason('course', error, base.courseShortId))
          }
          const next = advanceConfirmedChapter(dispatch, saved, readScope.current, confirmedContent.current)
          if (!next) throw new Error('Сервер не подтвердил состав курса. Черновик сохранён; откройте курс заново для проверки.')
          confirmedContent.current = next
          baselineStamp.current = next.stamp
          return true
        }
        if (!await submit(base)) return false
      } else {
        // Legacy/unverified reads keep their target-only CAS. Its ACK cannot
        // certify any other lesson or silently advance the whole-course source.
        const before = baselineStamp.current
        const written = await saveLessonChapters(shortId, value, target.timecodes ?? [], target.chapterVariants)
        if (!sameEditorSession()) return false
        confirmedContent.current = null
        // Своя запись глав сдвигает отпечаток курса. Без этого следующее
        // сохранение принимало её за чужую правку и показывало окно сверки.
        // Отпечаток принимаем, только если остальное в курсе не менялось с
        // известной нам версии — иначе сверка нужна по-настоящему.
        const courseRef = latestCourse.current.dbCourseId
        if (courseRef && before && written) {
          const { data: row } = await supabase.from('courses').select('updated_at, lessons(short_id, updated_at)')
            .eq('short_id', courseRef).maybeSingle()
          const others = row ? [row.updated_at as string, ...((row.lessons ?? []) as Array<{ short_id: string; updated_at: string }>)
            .filter(l => l.short_id !== shortId).map(l => l.updated_at)] : []
          const othersKey = stampKey(courseSnapshotStamp(others[0], others.slice(1)))
          if (sameEditorSession() && row && othersKey && othersKey <= stampKey(before)! && baselineStamp.current === before
            && stampKey(written)! > stampKey(before)!) baselineStamp.current = written
        }
      }
      confirmedChapters.current.set(lessonId, value)
      setCourse(c => {
        // Late responses belong to the original lesson and source, never the selected one.
        const next = rebaseChapters(c)
        if (!unsaved.current) chapterProjection.current.add(next)
        return next
      })
      return true
    })
  }
  function syncAccessToSupabase(c: CourseEdData, autosave = false): Promise<boolean> {
    const epoch = readScope.current.authEpoch
    const write = (snapshot: CourseEdData) => editorOwner && courseEditorOwner() === editorOwner && readScope.current.authEpoch === epoch
      ? syncCourseNow(rebaseChapters(snapshot), snapshot)
      : Promise.resolve(false)
    if (autosave) return enqueueCourseAutosave(JSON.stringify([editorOwner, c.dbCourseId ?? c.id]), c, write)
    // Explicit saves and publication are barriers; only autosaves may collapse.
    const run = saveChain.current.then(() => write(c), () => write(c))
    saveChain.current = run
    return run
  }

  async function syncCourseNow(edited: CourseEdData, rebaseSource?: CourseEdData): Promise<boolean> {
    const epoch = readScope.current.authEpoch
    const sameEditorSession = () => courseEditorOwner() === editorOwner && readScope.current.authEpoch === epoch
    if (!sameEditorSession()) return false
    const saveRevision = (rebaseSource ?? edited) === latestCourse.current ? draftSeq.current : undefined
    const source = freshEditor.current
    const sourceStamp = stampKey(source?.serverStamp)
    if (source?.dbCourseId && source.dbCourseId === edited.dbCourseId && sourceStamp && sourceStamp === stampKey(confirmedContent.current?.stamp)) {
      const archived = archivedCourseLessonRefs(source.dbCourseId)
      if (archived.size) edited = keepOmittedCourseLessons(source, edited, archived)?.course ?? edited
    }
    // Убранные только в редакторе файлы урока не стираем у учеников: пишем
    // прежние, подтверждённые сервером, пока учитель не нажмёт «Убрать у учеников».
    const confirmedFiles = confirmedLessonFiles(confirmedContent.current?.serialized.lessons)
    pruneApprovedFileClears(approvedFileClearsRef.current, confirmedFiles)
    // То же для глав записи, заданий теста, конспекта, «Проверь себя» и карточек.
    const confirmedRows = confirmedContent.current?.serialized.lessons
    pruneApprovedPartClears(approvedFileClearsRef.current, confirmedRows)
    let c = withHeldLessonParts(withHeldLessonFiles(edited, confirmedFiles, approvedFileClearsRef.current), confirmedRows, approvedFileClearsRef.current)
    saveIssue.current = null
    failureDetail.current = { stage: 'unknown' }
    // A client-side guard has no database error code. Keep its specific
    // stage/cause for an eventual report without inventing a SQLSTATE.
    const blocked = (stage: ReportContext['stage'], kind: 'conflict' | 'preservation', message: string) => {
      failureDetail.current = { stage, kind }
      saveIssue.current = message
      return false
    }
    const shortId = c.dbCourseId ?? c.id

    // Страховка на случай нового пути в сохранение: запись идёт курсом целиком,
    // а недогруженный курс — это курс без конспектов и домашек.
    if (c.metadataPending || c.heavyPending) return false

    async function resolveSaveConflict(stamp: string, code?: string) {
      const origin = draftSource.current
      const scope = { ...readScope.current }
      const revision = draftSeq.current
      const active = () => latestCourse.current === rebaseSource && draftSeq.current === revision
        && readScope.current.authEpoch === scope.authEpoch && readScope.current.ownerId === scope.ownerId
      if (origin?.dbCourseId === shortId && active()) {
        try {
          const signal = AbortSignal.timeout(10000)
          const base = confirmedContent.current
          const pair = await readVideoRefresh(shortId, stamp, scope, signal)
          if (!active()) return false
          if (pair) {
            let recovered = rebaseCourseAfterVideoUpdate(origin, edited, pair.fresh)
            let copy: RecordingCopy | null = null
            if (!recovered) {
              copy = await confirmedRecordingCopy(base, pair.baseline, signal)
              if (!active()) return false
              const moved = copy && followCourseCopy(edited, copy)
              if (moved) recovered = applyCourseDraftIntent(pair.fresh, moved, courseDraftIntent(origin, moved))
            }
            if (recovered && rebaseSource) {
              const next = adoptVideoRefresh(pair, recovered, rebaseSource, copy)
              return syncCourseNow(next)
            }
          }
        } catch { /* A failed refresh leaves the original draft and conflict flow intact. */ }
      }
      setConflict(await buildConflict(shortId, c, stamp, code))
      return false
    }

    let courseDbId: string | undefined
    let writeStamp: string | null = null
    let wrote = false
    const changes = accessChangesForSave(c)
    const writeFailed = async () => { if (wrote) baselineStamp.current = writeStamp ?? await readCourseStamp(shortId); return false }
    async function finishSave(contentOnly = false) {
      if (!sameEditorSession()) return false
      // Publication becomes visible only after lessons, access and schedule succeed.
      if (!contentOnly && c.status !== (confirmedContent.current?.serialized.course.status ?? latestCourse.current.status)) {
        const base = confirmedContent.current
        if (base) {
          if (!baselineCanDriveDelta(base, { courseShortId: shortId, baselineStamp: writeStamp, scope: readScope.current })) {
            return blocked('conflict', 'conflict', t('Не удалось проверить версию курса перед публикацией. Черновик сохранён.'))
          }
          const request = buildWholeWitnessPublicationArgs(base, c.status)
          const dispatch = prepareConfirmedPublicationDispatch(base, request, readScope.current)
          if (!dispatch) { return blocked('status', 'preservation', t('Не удалось проверить публикацию. Черновик сохранён.')) }
          const { data: saved, error } = await supabase.rpc('save_course_publication_whole', request)
          if (error || !saved) {
            if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
              setConflict(await buildConflict(shortId, c, error.message.slice('ISKRA_COURSE_CONFLICT:'.length), error.code))
            } else saveIssue.current = courseSaveReason('status', error, shortId)
            return false
          }
          const next = advanceConfirmedPublication(dispatch, saved, readScope.current, confirmedContent.current)
          if (!next) { return blocked('status', 'preservation', t('Сервер не подтвердил публикацию. Черновик сохранён.')) }
          confirmedContent.current = next
          writeStamp = next.stamp
        } else {
          // Old/new-course path has no complete matched witness to promote.
          const { data, error } = await supabase.from('courses').update({ status: c.status }).eq('id', courseDbId!).select('updated_at').single()
          if (error) { saveIssue.current = courseSaveReason('status', error, shortId); return await writeFailed() }
          writeStamp = data?.updated_at ?? writeStamp
        }
      }
      if (!sameEditorSession()) return false
      baselineStamp.current = writeStamp ?? await readCourseStamp(shortId)
      // Persist the acknowledgement without changing React course state (which
      // would arm another autosave). Keep newer unsaved edits in the snapshot.
      if (confirmedContent.current) {
        draftSource.current = c
        freshEditor.current = { ...c, serverStamp: confirmedContent.current.stamp }
        recovering.current = false
      }
      const acknowledged = persistedSnapshot(latestCourse.current, true)
      try { writeCourseEditorSession(editorOwner, JSON.stringify(acknowledged)) } catch { /* Keep the in-memory baseline. */ }
      if (readDraft(draftKey) !== null) writeDraft(draftKey, acknowledged)
      saveIssue.current = null
      window.dispatchEvent(new Event('iskra:journal-changed'))
      return true
    }
    async function scheduleIssue(
      error: { code?: string; details?: string; message?: string },
      attempted: Array<CourseSlot & { id?: string }> = [],
    ) {
      // Always collect the failure, including a readable schedule conflict.
      const reason = courseSaveReason('schedule', error, shortId)
      const slot = readGroupScheduleConflict(error)
      if (!slot) { saveIssue.current = reason; return writeFailed() }

      const candidates = attempted.filter(row => row.group_id === slot.groupId
        && row.date === slot.date && row.time_start === slot.time)
      // Failed batches are atomic. If the conflicting row was already on the
      // calendar, read it separately to include lessons outside this course.
      const { data: occupied } = candidates.length < 2 ? await supabase.from('schedule_lessons')
        .select('id,lesson_title,node_type')
        .eq('group_id', slot.groupId).eq('date', slot.date).eq('time_start', slot.time)
        .maybeSingle() : { data: null }
      const pair = candidates.slice(0, 2)
      const titles = pair.map(row => scheduleEventName(row))
      if (titles.length === 1 && occupied && occupied.id !== pair[0].id) {
        titles.push(scheduleEventName(occupied))
      }

      const day = slot.date.split('-').reverse().join('.')
      const group = groups.find(group => group.id === slot.groupId)?.name
      const location = [group, `${day}, ${slot.time.slice(0, 5)} ${t('МСК')}`].filter(Boolean).join(' · ')
      const detail = [location, ...titles].join(' · ')
      saveIssue.current = `${courseSaveStageText('schedule')} ${t('Совпало время начала занятий.')}\n${detail}\n${t('Измените время одного из занятий и повторите сохранение.')}`
      return writeFailed()
    }

    function scheduleEventName(row: Pick<CourseSlot, 'lesson_title' | 'node_type'>) {
      return row.node_type === 'rec' ? `«${row.lesson_title}» (${t('Запись')})` : `«${row.lesson_title}»`
    }
    async function completeContentSave(access: { updated_at: string; student_ids: string[]; group_ids: string[]; access_modes: Record<string, AccessMode> }, keepShortIds: string[], ordered: Array<{ lesson: CELesson; moduleLocalId: string }>, savedLessons?: Array<{ id: string; lesson_number: number; title: string }>) {
      if (!sameEditorSession()) return false
      if (access.updated_at > (writeStamp ?? '')) writeStamp = access.updated_at
      if ((latestCourse.current.dbCourseId ?? latestCourse.current.id) === shortId) {
        reconcileCourse(before => acknowledgeCourseAccess(before, changes, access))
        const pendingModes = acknowledgeCourseAccess(latestCourse.current, changes, access).accessChanges?.modes
        setAccessModes({ ...access.access_modes, ...pendingModes })
      }
      // Scheduling and full-access seeding must use the merged audience too.
      c = { ...c, studentIds: access.student_ids ?? [], groupIds: access.group_ids ?? [] }
      const groupMemberIds = allStudents.filter(s => s.groupId && c.groupIds.includes(s.groupId)).map(s => s.id)
      const audienceIds = [...new Set([...c.studentIds, ...groupMemberIds])]
      const effMode = (id: string): AccessMode => access.access_modes[id] ?? 'by_date'
      const archivedRefs = archivedCourseLessonRefs(shortId)

      // 'full' students get every lesson opened now (seed 'current', never clobber
      // 'done'). 'by_date' is computed at read time; 'custom' stays manual — so
      // neither seeds here.
      {
        const fullIds = audienceIds.filter(id => effMode(id) === 'full')
        const refs = keepShortIds.filter(ref => !archivedRefs.has(ref))
        if (fullIds.length > 0 && refs.length > 0) {
          await supabase
            .from('lesson_progress')
            .update({ status: 'current' })
            .in('lesson_ref', refs)
            .in('student_id', fullIds)
            .eq('status', 'locked')
          const { data: existing } = await supabase
            .from('lesson_progress')
            .select('student_id, lesson_ref')
            .in('lesson_ref', refs)
            .in('student_id', fullIds)
          const have = new Set((existing ?? []).map((r: { student_id: string; lesson_ref: string }) => `${r.student_id}|${r.lesson_ref}`))
          const newRows: object[] = []
          for (const id of fullIds) for (const ref of refs) {
            if (!have.has(`${id}|${ref}`)) newRows.push({ student_id: id, lesson_ref: ref, subject: shortId, status: 'current' })
          }
          if (newRows.length > 0) {
            const { error } = await supabase.from('lesson_progress').insert(newRows)
            if (error) console.error('full-access seed failed:', error)
          }
        }
      }

      // Map each editor lesson to its persisted global index for scheduling below.
      const lessonIndexById: Record<string, number> = {}
      ordered.forEach(({ lesson }, i) => { lessonIndexById[lesson.id] = i })

      // Sync scheduled lessons to calendar. A lesson contributes a calendar event
      // for its lesson schedule and/or its recording schedule.
      const shortIds = lessonShortIdMap(shortId, c.lessons)
      const archivedIndexes = new Set(c.lessons.filter(lesson => archivedRefs.has(shortIds[lesson.id]))
        .map(lesson => lessonIndexById[lesson.id]))
      const scheduledLessons = c.lessons.filter(l => !archivedRefs.has(shortIds[l.id]) &&
        ((l.scheduledDate && l.scheduledTime) || (l.recDate && l.recTime)))
      // An empty audience still needs a schedule plan to remove obsolete future events.
      // Fetch course row + lessons from DB to get UUIDs
      const { data: courseRow, error: courseRowErr } = savedLessons ? { data: { id: courseDbId!, lessons: savedLessons }, error: null } : await supabase
        .from('courses')
        .select('id, lessons(id, lesson_number, title)')
        .eq('short_id', shortId)
        .single()
      if (!courseRow) { saveIssue.current = courseSaveReason('schedule', courseRowErr, shortId); return await writeFailed() }

      const dbLessons = (courseRow.lessons ?? []) as Array<{ id: string; lesson_number: number; title: string }>

      // Helper: add minutes to HH:MM
      function addMinutes(time: string, mins: number) {
        const [h, m] = time.split(':').map(Number)
        const total = h * 60 + m + mins
        return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
      }

      const rows: CourseSlot[] = []
      for (const lesson of scheduledLessons) {
        const dbLesson = dbLessons.find(l => l.lesson_number === lessonIndexById[lesson.id])
        if (!dbLesson) continue

        // Emit one calendar event (group-scoped + student-scoped rows).
        function pushEvent(date: string, time: string, dur: number | undefined, nodeType: 'lesson' | 'rec') {
          const base = {
            lesson_id: dbLesson!.id,
            date: courseScheduleDate(date),
            time_start: time,
            // Запись не идёт, а открывается: «Запись доступна с». Конца у неё
            // нет — time_end = time_start (столбец NOT NULL), и нигде не
            // покажется «до HH:MM» и «идёт сейчас». Живой урок — начало +
            // выбранная длительность: по этому концу откроется ДЗ, если учитель
            // не нажал «Завершить урок».
            time_end: nodeType === 'rec' || lesson.deliveryMode === 'recording' ? time : addMinutes(time, dur ?? 90),
            lesson_title: lesson.title || dbLesson!.title,
            // Must match lessons.lesson_number (0-based) so resolveScheduleLesson's
            // byNumber lookup lands on the right lesson — NOT lessonIndex + 1.
            lesson_number: lessonIndexById[lesson.id],
            subject: c.subject,
            node_type: nodeType,
          }
          for (const groupId of c.groupIds) rows.push({ ...base, group_id: groupId, student_id: null })
          for (const studentId of c.studentIds) rows.push({ ...base, group_id: null, student_id: studentId })
        }

        const hasLesson = !!(lesson.scheduledDate && lesson.scheduledTime)
        const hasRec = !!(lesson.recDate && lesson.recTime)
        // Recording diverged from the lesson → two distinct calendar events.
        const diverged = hasRec && (lesson.recDate !== lesson.scheduledDate || lesson.recTime !== lesson.scheduledTime)

        if (hasLesson) pushEvent(lesson.scheduledDate!, lesson.scheduledTime!, lesson.scheduledDuration, 'lesson')
        if (diverged || (hasRec && !hasLesson)) {
          pushEvent(lesson.recDate!, lesson.recTime!, lesson.recDuration, 'rec')
        }
      }

      // Update matching slots in place: teacher_lesson_sessions belongs to the
      // schedule id and would be cascade-deleted by rebuilding the calendar.
      const allLessonIds = dbLessons.filter(l => !archivedIndexes.has(l.lesson_number)).map(l => l.id)
      let existingSlots: Array<CourseSlot & { id: string }> = []
      if (allLessonIds.length > 0) {
        const { data: oldRows, error: readErr } = await supabase
          .from('schedule_lessons').select('id,lesson_id,group_id,student_id,node_type,date,time_start,time_end,subject,lesson_title,lesson_number').in('lesson_id', allLessonIds)
        if (readErr) { console.error('schedule_lessons read failed:', readErr); return await scheduleIssue(readErr) }
        existingSlots = oldRows ?? []
      }
      const plan = planCourseSchedule(existingSlots, rows)
      // One transaction validates final dates, including chains and swaps. Stable
      // event IDs keep attendance and teacher notes attached to the same lesson.
      if (plan.update.length || plan.insert.length || plan.removeBeforeWrite.length || plan.remove.length) {
        if (!sameEditorSession()) return false
        const { error } = await supabase.rpc('save_course_schedule', {
          p_course_id: courseRow.id,
          p_update: plan.update,
          p_insert: plan.insert,
          p_remove: [...plan.removeBeforeWrite, ...plan.remove],
        })
        if (error) return await scheduleIssue(error, [...plan.update, ...plan.insert])
      }
      // Записали мы — значит теперь свежая версия наша. Штамп берём из ответов
      // записи (primary), а не отдельным SELECT, который может уехать на реплику
      // и вернуть устаревшее значение → ложный конфликт при следующем автосейве.
      return await finishSave()
    }

    // Ordinary content-only writes preserve CURRENT server access/calendar
    // state. Their ACK must not reconcile audience or process a later publish
    // click; publication, schedule and structural changes keep their own lane.
    const contentBase = confirmedContent.current
    const ordinaryScope = (recovering.current || !courseDeltaProbeEnabled(shortId)) && contentBase?.courseShortId === shortId
      && contentBase.ownerId === readScope.current.ownerId && contentBase.token.scope.authEpoch === readScope.current.authEpoch
    const ordinaryCanonical = ordinaryScope && contentBase ? courseContentSnapshot(c, contentBase.lessons) : null
    // Publication has its own queued whole-course CAS barrier after content.
    if (ordinaryCanonical && contentBase) ordinaryCanonical.course.status = contentBase.serialized.course.status
    let ordinaryPlan: OrdinaryContentPlan | null = null
    if (ordinaryCanonical && contentBase) {
      try {
        ordinaryPlan = ordinaryContentPlan(contentBase.serialized, ordinaryCanonical, [...contentBase.modules])
      } catch (error) {
        if (!(error instanceof WideContentPreservationError)) throw error
        // A structural/body edit may use the raw-preserving DISTINCT full lane.
        // No request has been dispatched yet; errors never trigger a retry.
        ordinaryPlan = null
      }
    }
    // Намеренная очистка описания / ссылки урока: только против подтверждённого
    // сервером снимка, открытого в редакторе, без черновика и восстановления.
    const explicitClear = ordinaryScope && contentBase && ordinaryCanonical && draftSource.current
      && !recovering.current && !recoveryBlocked.current && !reviewedContentOverwrite.current
      && baselineCanDriveDelta(contentBase, { courseShortId: shortId, baselineStamp: baselineStamp.current, scope: readScope.current })
      ? explicitClearHeader([
        ...lessonExplicitClears(contentBase.serialized.lessons, ordinaryCanonical.lessons),
        ...approvedFileClears(contentBase.serialized.lessons, ordinaryCanonical.lessons, approvedFileClearsRef.current),
        ...approvedPartClears(contentBase.serialized.lessons, ordinaryCanonical.lessons, approvedFileClearsRef.current),
      ])
      : null
    const withExplicitClear = <Q extends { setHeader(name: string, value: string): Q }>(query: Q): Q =>
      explicitClear ? query.setHeader(EXPLICIT_CLEAR_HEADER, explicitClear) : query
    if (recovering.current) {
      if (!ordinaryScope || !contentBase || !ordinaryCanonical || recoveryBlocked.current) {
        recoveryReadRequired.current = true
        if (!recoveryBlocked.current && !immediateRecoveryTried.current) {
          immediateRecoveryTried.current = true
          setTimeout(() => { void latestRetrySave.current() }, 0)
        }
        return blocked('lessons', 'preservation', t('Не удалось сверить восстановленный черновик с сервером. Правки сохранены на устройстве.'))
      }
      if (!baselineCanDriveDelta(contentBase, { courseShortId: shortId, baselineStamp: baselineStamp.current, scope: readScope.current })) {
        // A previously committed draft can survive a dropped ACK. An identical
        // version needs neither a new write nor a conflict dialog.
        const fresh = freshEditor.current
        const identical = fresh && c.status === fresh.status && noCourseAccessIntents(changes)
          && JSON.stringify(ordinaryCanonical.course) === JSON.stringify(contentBase.serialized.course)
          && JSON.stringify(ordinaryCanonical.modules) === JSON.stringify(contentBase.serialized.modules)
          && JSON.stringify(ordinaryCanonical.lessons) === JSON.stringify(contentBase.serialized.lessons)
        if (identical) {
          baselineStamp.current = contentBase.stamp
          draftSource.current = fresh
          recovering.current = false
          return true
        }
        return await resolveSaveConflict(contentBase.stamp)
      }
      if (!draftSource.current && isAmbiguousLegacyRecovery(contentBase, c.serverStamp, ordinaryCanonical)) {
        return blocked('lessons', 'preservation', t('Другие уроки изменились после создания старого черновика. Скопируйте свои правки, затем откройте версию из базы. Черновик сохранён на устройстве.'))
      }
    }
    const ordinaryEligible = ordinaryScope && contentBase && noCourseAccessIntents(changes)
      && !reviewedContentOverwrite.current
      && baselineCanDriveDelta(contentBase, { courseShortId: shortId, baselineStamp: baselineStamp.current, scope: readScope.current })
    if (ordinaryEligible && contentBase && ordinaryPlan && ordinaryCanonical) {
      const modules = eligibleCourseAtomicModules(c)
      if (!modules && ordinaryPlan.hasWide) {
        return blocked('lessons', 'preservation', t('Не удалось безопасно сохранить изменение содержимого. Черновик сохранён на устройстве.'))
      }
      if (modules) {
        const canonical = ordinaryCanonical, dispatched = ordinaryPlan
        const preserved = dispatched.hasWide
          ? prepareWideConfirmedSnapshot(contentBase.serialized, canonical, dispatched.delta, prepareConfirmedSnapshot)
          : prepareConfirmedSnapshot(contentBase.serialized, canonical)
        await flushCourseVisibility(shortId, Object.fromEntries(modules.map(module => [module.id, module.id])))
        if (!sameEditorSession()) return false
        const { data: saved, error } = await withExplicitClear(supabase.rpc('save_course_content_delta', {
          p_short_id: shortId, p_baseline: baselineStamp.current, ...dispatched.wire,
        }))
        if (error || !saved) {
          if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
            return await resolveSaveConflict(error.message.slice('ISKRA_COURSE_CONFLICT:'.length), error.code)
          } else saveIssue.current = courseSaveReason('course', error, shortId)
          return false
        }
        const expected = { modules: [...contentBase.modules], lessons: contentBase.lessons.map(({ id, shortId, moduleId }) => ({ id, shortId, moduleId })) }
        confirmedContent.current = dispatched.hasWide
          ? createWideContentAcknowledgement(advanceConfirmedContent)(contentBase, canonical, preserved, saved, readScope.current, expected, dispatched.delta)
          : advanceConfirmedContent(contentBase, canonical, preserved, saved, readScope.current, expected)
        if (!confirmedContent.current) {
          return blocked('lessons', 'preservation', t('Сервер не подтвердил полный состав курса. Черновик сохранён на устройстве; откройте курс заново для проверки.'))
        }
        courseDbId = saved.course_id; writeStamp = saved.stamp; wrote = true
        return finishSave(c.status === contentBase.serialized.course.status)
      }
    }

    // The ordinary FULL fallback must not depend on the controlled QA URL.
    const atomicModules = ordinaryScope ? eligibleCourseAtomicModules(c) : courseAtomicModules(c)
    if (atomicModules) {
      // UUID identities were read with this existing course. Validate them again
      // under the server lock, instead of paying for a separate modules read.
      const ids = Object.fromEntries(atomicModules.map(m => [m.id, m.id]))
      await flushCourseVisibility(shortId, ids)
      const payload = courseAtomicRows(c, '', atomicModules, ids)
      // Unsupported leaf/roster changes use the same immutable network source.
      // SQL writes only DISTINCT fields and applies explicit access intents in
      // the same transaction; never regenerate JSON from a lossy UI projection.
      if (ordinaryScope && contentBase && ordinaryCanonical && !reviewedContentOverwrite.current) {
        const editorRefs = c.lessons.map(lesson => payload.shortIdByLessonId[lesson.id])
        const serverToEditor = courseRosterChange(contentBase.lessons.map(lesson => lesson.shortId), editorRefs)
        const reportRosterSave = (result: 'blocked_version' | 'blocked_snapshot' | 'blocked_dispatch' | 'blocked_compaction'
          | 'rejected' | 'unverified_ack' | 'confirmed',
          sent?: readonly string[], echoed?: readonly string[], code?: string) => {
          try {
            const editorToRequest = sent ? courseRosterChange(editorRefs, sent) : null
            const requestToReply = sent && echoed ? courseRosterChange(sent, echoed) : null
            if (!serverToEditor && !editorToRequest && !requestToReply) return
            trackEvent(result === 'confirmed' ? 'course_roster_save' : 'operation_failed', {
              operation: 'course_roster_save', rpc: 'save_course_content_full', result, course: shortId, editor_tab: courseRosterTabId(),
              tab_source: tabSource, editor_revision: saveRevision, baseline_stamp: stampKey(contentBase.stamp),
              editor_stamp: stampKey(c.serverStamp), server_count: contentBase.lessons.length,
              editor_count: editorRefs.length, request_count: sent?.length, reply_count: echoed?.length,
              server_to_editor: serverToEditor, editor_to_request: editorToRequest, request_to_reply: requestToReply,
              sqlstate: code && /^[a-z0-9]{5}$/i.test(code) ? code : undefined,
            })
          } catch { /* Diagnostics do not affect course saves. */ }
        }
        if (!baselineCanDriveDelta(contentBase, { courseShortId: shortId, baselineStamp: baselineStamp.current, scope: readScope.current })) {
          reportRosterSave('blocked_version')
          return blocked('conflict', 'conflict', t('Версия курса изменилась. Черновик сохранён; проверьте изменения перед повторным сохранением.'))
        }
        const full = prepareFullPreservedSnapshot(contentBase, ordinaryCanonical, readScope.current)
        if (!full) {
          reportRosterSave('blocked_snapshot')
          return blocked('lessons', 'preservation', t('Не удалось безопасно сохранить изменение содержимого. Черновик сохранён на устройстве.'))
        }
        const fullDispatch = prepareFullContentDispatch(contentBase, ordinaryCanonical, readScope.current)
        if (!fullDispatch) {
          reportRosterSave('blocked_dispatch')
          return blocked('lessons', 'preservation', t('Не удалось проверить состав курса. Черновик сохранён.'))
        }
        const compactLessons = compactFullLessons(fullDispatch, readScope.current, confirmedContent.current)
        if (!compactLessons) {
          reportRosterSave('blocked_compaction')
          return blocked('lessons', 'preservation', t('Не удалось проверить исходные данные курса. Черновик сохранён.'))
        }
        const sentRefs = compactLessons.flatMap(row => typeof row.short_id === 'string' ? [row.short_id] : [])
        const fullRequest = {
          p_short_id: shortId, p_baseline: contentBase.stamp,
          p_course: full.snapshot.course, p_modules: full.snapshot.modules,
          p_lessons: compactLessons,
          p_changes: changes, p_expected_modules: contentBase.modules,
        }
        const fullStarted = performance.now()
        if (!sameEditorSession()) return false
        const { data: saved, error } = await withExplicitClear(supabase.rpc('save_course_content_full', fullRequest))
        try {
          trackEvent('course_save_full_transport', {
            ...courseSaveProbeMetrics(fullRequest, null, performance.now() - fullStarted),
            unchanged_row_refs: compactLessons.filter(row => Object.prototype.hasOwnProperty.call(row, 'unchanged_id')).length,
            full_lesson_rows: compactLessons.filter(row => !Object.prototype.hasOwnProperty.call(row, 'unchanged_id')).length,
            equivalent_full_body_utf8_bytes: new TextEncoder().encode(JSON.stringify({ ...fullRequest,
              p_lessons: fullDispatch.preserved.lessons.map(({ id: _id, ...row }) => row),
            })).length,
          })
        } catch { /* Numeric diagnostics cannot change a committed acknowledgement. */ }
        if (error || !saved) {
          reportRosterSave('rejected', sentRefs, undefined, error?.code)
          setScheduledDeletionBlocked(isScheduledDeletionBlocked(error))
          if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
            return await resolveSaveConflict(error.message.slice('ISKRA_COURSE_CONFLICT:'.length), error.code)
          } else saveIssue.current = courseSaveReason('course', error, shortId)
          return false
        }
        confirmedContent.current = advanceFullContentDispatch(fullDispatch, saved, readScope.current, confirmedContent.current)
        if (!confirmedContent.current) {
          const echoedRefs = Array.isArray(saved.lesson_witness) ? saved.lesson_witness.flatMap(
            (row: { short_id?: unknown } | null) => typeof row?.short_id === 'string' ? [row.short_id] : [],
          ) : undefined
          reportRosterSave('unverified_ack', sentRefs, echoedRefs)
          return blocked('lessons', 'preservation', t('Сервер не подтвердил полный состав курса. Черновик сохранён; откройте курс заново для проверки.'))
        }
        reportRosterSave('confirmed', sentRefs, confirmedContent.current.lessons.map(lesson => lesson.shortId))
        courseDbId = saved.course_id; writeStamp = saved.stamp; wrote = true
        const shortIds = payload.shortIdByLessonId
        if (c.lessons.some(l => shortIds[l.id] && shortIds[l.id] !== l.id)) {
          setSelectedLessonId(id => id ? shortIds[id] ?? id : id)
          reconcileCourse(prev => ({ ...prev,
            lessons: prev.lessons.map(l => shortIds[l.id] ? { ...l, id: shortIds[l.id], persistedShortId: shortIds[l.id] } : l),
            modules: prev.modules.map(m => ({ ...m, lessonIds: m.lessonIds.map(id => shortIds[id] ?? id) })),
          }))
        }
        return completeContentSave(saved.access, full.snapshot.lessons.map(row => row.short_id), payload.ordered, saved.lessons)
      }
      const typedBase = confirmedContent.current
      const typedEnabled = courseDeltaProbeEnabled(shortId)
      const reviewed = typedEnabled && reviewedContentOverwrite.current
      if (typedEnabled) reviewedContentOverwrite.current = false
      const canonicalSource = typedEnabled && typedBase
        ? structuredClone(courseContentSnapshot(c, typedBase.lessons)) : null
      const sameContentScope = typedBase?.ownerId === readScope.current.ownerId
        && typedBase?.token.scope.authEpoch === readScope.current.authEpoch
      // Preflight BEFORE either full or delta route. Preservation errors cannot
      // become null/fallback: the full serializer also replaces array leaves.
      let wideCandidate: WideContentDelta | null = null
      if (canonicalSource && typedBase && sameContentScope) {
        try {
          wideCandidate = createWideContentDelta(courseContentDelta)(typedBase.serialized, canonicalSource, [...typedBase.modules])
        } catch (error) {
          if (!(error instanceof WideContentPreservationError)) throw error
          return blocked('lessons', 'preservation', t('Изменение состава содержимого требует отдельной проверки. Черновик сохранён на устройстве; данные на сервере не изменены.'))
        }
      }
      const preservedSource = canonicalSource && typedBase && sameContentScope
        ? (wideCandidate ? prepareWideConfirmedSnapshot(typedBase.serialized, canonicalSource, wideCandidate, prepareConfirmedSnapshot) : prepareConfirmedSnapshot(typedBase.serialized, canonicalSource)) : null
      const typedReady = !reviewed && canonicalSource && canonicalSource.lessons.every(row => !!row.id)
        && baselineCanDriveDelta(typedBase, { courseShortId: shortId, baselineStamp: baselineStamp.current, scope: readScope.current })
      if (typedEnabled && typedReady && typedBase && canonicalSource && preservedSource) {
        // Freeze the dispatched version before awaiting HTTP. A later teacher
        // edit is queued separately and must never be certified by this ACK.
        const base = typedBase, canonical = canonicalSource
        const noAccessChanges = Object.values(changes).every(value => !value || Object.keys(value).length === 0)
        const delta = noAccessChanges ? wideCandidate : null
        const hasWide = !!delta?.p_lesson_patches.some(patch => patch.json_ops?.length
          || Object.prototype.hasOwnProperty.call(patch.set, 'test_tasks') || Object.prototype.hasOwnProperty.call(patch.set, 'youtube_url'))
        const preserved = delta ? prepareWideConfirmedSnapshot(base.serialized, canonical, delta, prepareConfirmedSnapshot) : preservedSource
        const fullArgs = {
          p_short_id: shortId, p_baseline: baselineStamp.current,
          p_course: preserved.course, p_modules: preserved.modules,
          p_lessons: preserved.lessons.map(({ id: _id, ...row }) => row), p_changes: changes,
          p_expected_modules: base.modules,
        }
        const request = delta ? { p_short_id: shortId, p_baseline: baselineStamp.current, ...delta } : fullArgs
        const expectedModules = delta ? base.modules.filter(m => !delta.p_module_ops.some(op => op.id === m.id && op.op === 'delete')).map(m => {
          const op = delta.p_module_ops.find(op => op.id === m.id && op.op === 'patch')
          return { ...m, ...(op?.set as object ?? {}) }
        }) : canonical.modules
        const expectedLessons = delta ? base.lessons.filter(l => !delta.p_lesson_deletes.some(op => op.id === l.id)).map(l => {
          const patch = delta.p_lesson_patches.find(op => op.id === l.id)
          return { id: l.id, shortId: l.shortId, moduleId: patch && Object.prototype.hasOwnProperty.call(patch.set, 'module_id') ? patch.set.module_id as string | null : l.moduleId }
        }) : canonical.lessons.map(l => ({ id: l.id, shortId: l.short_id, moduleId: l.module_id as string | null }))
        const started = performance.now()
        // Select the engine before dispatch; an attempted write is never
        // retried through another path after conflict or preservation failure.
        if (!sameEditorSession()) return false
        const { data: saved, error } = await withExplicitClear(supabase.rpc(delta ? (hasWide ? 'save_course_wide_delta_probe_20261122' : 'save_course_delta_probe_20261122')
          : 'save_course_full_witness_probe_20261122', request))
        try { trackEvent('course_save_probe_profile', courseSaveProbeMetrics(request, saved?._qa_profile, performance.now() - started)) } catch { /* Numeric diagnostics are non-fatal. */ }
        if (error || !saved) {
          if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
            setConflict(await buildConflict(shortId, c, error.message.slice('ISKRA_COURSE_CONFLICT:'.length), error.code))
          } else saveIssue.current = courseSaveReason('course', error, shortId)
          return false
        }
        confirmedContent.current = hasWide && delta
          ? createWideContentAcknowledgement(advanceConfirmedContent)(base, canonical, preserved, saved, readScope.current, { modules: expectedModules, lessons: expectedLessons }, delta)
          : advanceConfirmedContent(base, canonical, preserved, saved, readScope.current, { modules: expectedModules, lessons: expectedLessons })
        if (!confirmedContent.current) {
          return blocked('lessons', 'preservation', t('Сервер не подтвердил полный состав курса. Черновик сохранён на устройстве; откройте курс заново для проверки.'))
        }
        courseDbId = saved.course_id; writeStamp = saved.stamp; wrote = true
        // Both restricted entries checked authoritative empty audience before
        // writes; they cannot change access, seed progress or create schedules.
        return finishSave()
      }
      const probeArgs = {
        p_short_id: shortId, p_baseline: baselineStamp.current,
        p_course: preservedSource?.course ?? {
          title: c.title, subject: c.subject, level: c.level, description: c.description ?? '',
          status: c.status !== latestCourse.current.status ? latestCourse.current.status : c.status,
          color: c.color, bg: c.bg,
          ...(c.seedStamp ? { seed_stamp: c.seedStamp } : {}),
          ...(c.numberStart != null ? { number_start: c.numberStart } : {}),
        },
        p_modules: atomicModules.map((m, position) => ({ id: m.id, label: m.label, position })),
        p_lessons: preservedSource ? preservedSource.lessons.map(({ id: _id, ...row }) => row) : payload.lessonRows.map(({ course_id: _course, ...row }) => row),
        p_changes: changes,
      }
      const probeStart = performance.now()
      if (!sameEditorSession()) return false
      const { data: saved, error } = await withExplicitClear(supabase.rpc('save_course_content_probe_20261122', probeArgs))
      try {
        if (saved?._qa_profile) trackEvent('course_save_probe_profile', courseSaveProbeMetrics(probeArgs, saved._qa_profile, performance.now() - probeStart))
      } catch { /* Diagnostic delivery must never change a committed save acknowledgement. */ }
      // A failed transaction writes nothing. Never retry through the old path,
      // which could obscure a real version, permission or preservation error.
      if (error || !saved) {
        if ((error?.code === 'PT409' || error?.code === '40001') && error.message?.startsWith('ISKRA_COURSE_CONFLICT:')) {
          setConflict(await buildConflict(shortId, c, error.message.slice('ISKRA_COURSE_CONFLICT:'.length), error.code))
        } else saveIssue.current = courseSaveReason('course', error, shortId)
        return false
      }
      // A six-argument stable ACK cannot certify complete witnesses. Saving
      // remains available, but a fresh matched load is needed for later deltas.
      if (typedEnabled) confirmedContent.current = null
      courseDbId = saved.course_id
      writeStamp = saved.stamp
      wrote = true
      const shortIds = payload.shortIdByLessonId
      if (c.lessons.some(l => shortIds[l.id] && shortIds[l.id] !== l.id)) {
        setSelectedLessonId(id => id ? shortIds[id] ?? id : id)
        reconcileCourse(prev => ({ ...prev,
          lessons: prev.lessons.map(l => shortIds[l.id] ? { ...l, id: shortIds[l.id], persistedShortId: shortIds[l.id] } : l),
          modules: prev.modules.map(m => ({ ...m, lessonIds: m.lessonIds.map(id => shortIds[id] ?? id) })),
        }))
      }
      return completeContentSave(saved.access, payload.lessonRows.map(r => r.short_id), payload.ordered, saved.lessons)
    }

    // ── Защита от перезаписи устаревшей вкладкой ──────────────────────────────
    //
    // Existing data must fail closed when version verification fails. An old
    // draft without a source stamp is reviewed before the first write as well.
    // Even a supposedly new seed can collide with a saved stable short_id.
    // Check existence before upserting it; failed reads never mean "new".
    const { data: storedCourse, error: preflightError } = await supabase.from('courses')
      .select('updated_at, lessons(short_id, updated_at, timecodes, chapter_variants, description)')
      .eq('short_id', shortId).maybeSingle()
    if (preflightError) {
      saveIssue.current = courseSaveReason('course', preflightError, shortId)
      return false
    }
    const storedLessons = (storedCourse?.lessons ?? []) as StoredLessonMetadata[]
    const current = storedCourse ? courseSnapshotStamp(storedCourse.updated_at, storedLessons.map(row => row.updated_at)) : null
    if (current || c.dbCourseId || baselineStamp.current) {
      const provenance = courseSaveProvenance(baselineStamp.current, current)
      if (provenance === 'unverified') {
        saveIssue.current = courseSaveReason('course', {
          code: 'ISKRA_DATA_PRESERVATION', message: 'Could not verify the saved course version',
        }, shortId)
        return false
      }
      if (provenance === 'review') {
        setConflict(await buildConflict(shortId, c, current!))
        return false
      }
    }
    const omitted = omittedLegacyLessonRefs(shortId, c.lessons, storedLessons)
    if (omitted.length) {
      try {
        trackEvent('operation_failed', {
          operation: 'course_roster_save', result: 'blocked_legacy_roster', course: shortId,
          editor_tab: courseRosterTabId(), tab_source: tabSource, editor_revision: saveRevision,
          missing: courseRosterChange(omitted, []),
        })
      } catch { /* Diagnostics do not affect course saves. */ }
      return blocked('lessons', 'preservation', t('В черновике не хватает сохранённых уроков. Откройте курс заново, чтобы восстановить состав. Черновик сохранён на устройстве.'))
    }

    // ── Любая запись ниже двигает updated_at в базе (триггеры set_updated_at на
    // courses и lessons, миграция 0001). baselineStamp же раньше сдвигался ТОЛЬКО
    // в самом конце успешного сохранения — и оборванный на полпути сейв (ошибка
    // на уроках или расписании) оставлял базу впереди отпечатка. Следующий же
    // автосейв через 900 мс читал current > baseline и принимал СВОЙ недописанный
    // след за чужую правку: ложное «Курс изменили в другом месте» в одной вкладке.
    // Поэтому после любого выхода, где мы успели что-то записать, отпечаток
    // пересчитываем — даже если сохранение вернёт false. ──

    // created_by is REQUIRED: courses RLS `write_own_courses` gates every write
    // with `with_check (created_by = auth.uid())`. A new-course INSERT that omits
    // it lands created_by=NULL → RLS rejects the row → upsert returns null → the
    // course silently never persists (shows "Опубликован" locally, absent in DB).
    const ownerId = await getOwnerId()
    if (!editorOwner || ownerId !== editorOwner || !sameEditorSession()) return false

    const { data: courseUpsert, error: courseErr } = await supabase
      .from('courses')
      .upsert(
        {
          short_id: shortId,
          title: c.title, subject: c.subject, level: c.level,
          description: c.description ?? '',
          status: c.status !== latestCourse.current.status ? latestCourse.current.status : c.status, color: c.color, bg: c.bg,
          created_by: ownerId,
          // ОТПЕЧАТОК СИДА ПИШЕМ ОТСЮДА, иначе «Из сида» не закрывает вопрос:
          // применение ставит штамп только в состояние редактора, а плитка в
          // списке читает колонку — и точка «сид ушёл вперёд» горела бы вечно,
          // сколько ни сверяйся. Ключ добавляем только когда штамп есть:
          // `?? null` затирал бы колонку при сохранении курса, открытого из
          // старого черновика, где поля ещё нет.
          ...(c.seedStamp ? { seed_stamp: c.seedStamp } : {}),
          // Ключ только когда поле известно: курс из старого черновика без него
          // не должен сбросить «нумерацию с 63» обратно на 1.
          ...(c.numberStart != null ? { number_start: c.numberStart } : {}),
        },
        { onConflict: 'short_id' }
      )
      .select('id, updated_at')
      .single()

    if (courseErr) console.error('[syncAccessToSupabase] course upsert failed', courseErr)
    courseDbId = courseUpsert?.id
    writeStamp = (courseUpsert as { updated_at?: string } | null)?.updated_at ?? null
    if (!courseDbId) { saveIssue.current = courseSaveReason('course', courseErr, shortId); return false }
    // Курс записан — его updated_at уже ушёл вперёд: дальнейшие выходы обязаны
    // пересчитать отпечаток (см. writeFailed выше).
    wrote = true

    // КУРС ТЕПЕРЬ В БАЗЕ — ЗАПОМИНАЕМ ЭТО. Курс, открытый из плитки готового,
    // приходит без dbCourseId: в базе его ещё нет. После этой записи есть, но
    // состояние об этом не узнавало — и признак «не сохранён» жил до конца
    // вкладки, а через setCourseEdited уезжал в плитку конструктора. Дальше
    // ломалось всё, что стоит на dbCourseId: уроки не догружались (heavyPending
    // ставится по нему), автосейв молчал, сверка с сидом считалась по составу
    // без конспектов и домашек и давала ноль — кнопки «Из сида» не было даже
    // там, где расхождений сотня, — а отпечаток сида было некому записать, и
    // точка на плитке горела вечно.
    if (!c.dbCourseId) reconcileCourse(prev => {
      if ((prev.dbCourseId ?? prev.id) !== shortId || prev.dbCourseId) return prev
      // Keep initial grants as pending intents until the access RPC succeeds,
      // including retries after a partial content save or a metadata refresh.
      return { ...prev, dbCourseId: shortId, accessChanges: {
        students: { ...changes.students, ...prev.accessChanges?.students },
        groups: { ...changes.groups, ...prev.accessChanges?.groups },
        modes: { ...changes.modes, ...prev.accessChanges?.modes },
      } }
    })

    // ── Persist modules + lessons so the student track renders ──────────────
    // The student reader (fetchCourseStructure) reads lessons through
    // course_modules → lessons, so every lesson must live under a module.
    // Build the ordered lesson list: module order, then each module's lessonIds,
    // with any ungrouped lesson appended to the first module.
    // Пустой модуль «без названия» не пишем — иначе у ученика пустая вкладка.
    const keptModules = c.modules.filter(m => !isLooseModule(m) || m.lessonIds.length > 0)
    const editorModules = keptModules.length > 0
      ? keptModules
      : [{ id: 'm0', label: '', expanded: true, lessonIds: c.lessons.map(l => l.id) }]
    // Stable module identities keep visibility attached to the module, not
    // whichever row happens to occupy its former position.
    const { data: existingMods, error: modulesReadError } = await supabase
      .from('course_modules').select('id, label, position')
      .eq('course_id', courseDbId).order('position')
    if (modulesReadError) {
      saveIssue.current = courseSaveReason('lessons', modulesReadError, shortId)
      return await writeFailed()
    }
    const existing = (existingMods ?? []) as Array<{ id: string; label: string; position: number }>
    const moduleDbIdByLocalId = courseModuleIdentitiesFor(shortId, editorModules, existing)
    // New-course visibility is committed before any new content can be read.
    // This writes no course/content/access fields and respects the save barrier.
    await flushCourseVisibility(shortId, moduleDbIdByLocalId)
    // The authoritative read already includes label/position. Unchanged rows
    // need no PATCH, while inserts and actual edits retain the same UUID scope.
    for (const write of courseModuleWrites(editorModules, moduleDbIdByLocalId, existing)) {
      const { error } = write.kind === 'update'
        ? await supabase.from('course_modules').update(write.values).eq('id', write.id).eq('course_id', courseDbId)
        : await supabase.from('course_modules').insert({ id: write.id, course_id: courseDbId, ...write.values })
      if (error) {
        saveIssue.current = courseSaveReason('lessons', error, shortId)
        return await writeFailed()
      }
    }

    // 2. Order lessons and serialize the same content for both save paths.
    const { ordered, shortIdByLessonId, lessonRows } = courseAtomicRows(c, courseDbId, editorModules, moduleDbIdByLocalId)
    const lessonWrites = planLegacyLessonWrites(lessonRows, confirmedContent.current ? [] : storedLessons)
    if (lessonRows.length > 0) {
      const { data: lessonResult, error: lessonsErr } = lessonWrites.upserts.length
        ? await supabase.from('lessons').upsert(lessonWrites.upserts, { onConflict: 'short_id' }).select('updated_at')
        : { data: [], error: null }
      if (lessonsErr) {
        // Курс сохранён, а уроки — нет: на экране «Сохранено», в базе пустой
        // курс. Возвращаем неудачу, чтобы вызывающий показал ошибку и не гасил
        // черновик из sessionStorage: он единственная копия этой работы.
        console.error('[syncAccessToSupabase] lessons upsert failed', lessonsErr)
        saveIssue.current = courseSaveReason('lessons', lessonsErr, shortId)
        return await writeFailed()
      }
      for (const r of (lessonResult ?? []) as Array<{ updated_at: string }>) {
        if (r.updated_at > (writeStamp ?? '')) writeStamp = r.updated_at
      }
      for (const repair of lessonWrites.updates) {
        if (!sameEditorSession()) return false
        const { data: saved, error } = await supabase.from('lessons').update(repair.values)
          .eq('course_id', courseDbId).eq('short_id', repair.stored.short_id).eq('updated_at', repair.stored.updated_at)
          .select('updated_at').maybeSingle()
        if (error || !saved) {
          // Partial legacy writes must not certify a row that changed after the read.
          baselineStamp.current = null
          saveIssue.current = courseSaveReason('lessons', error ?? {
            code: 'ISKRA_DATA_PRESERVATION', message: 'Stored lesson changed during save',
          }, shortId)
          return false
        }
        if (saved.updated_at > (writeStamp ?? '')) writeStamp = saved.updated_at
      }
      if (lessonWrites.updates.length) {
        const repairs = new Map(lessonWrites.updates.map(repair => [repair.stored.short_id, repair]))
        const sent = new Map(c.lessons.map(lesson => [lesson.id, lesson]))
        reconcileCourse(prev => ({
          ...prev, lessons: prev.lessons.map(lesson => {
            const repair = repairs.get(shortIdByLessonId[lesson.id])
            const original = sent.get(lesson.id)
            if (!repair || !original) return lesson
            return {
              ...lesson,
              ...(repair.keepTimecodes && lesson.timecodes === original.timecodes ? { timecodes: repair.stored.timecodes } : {}),
              ...(repair.keepChapterVariants && lesson.chapterVariants === original.chapterVariants
                ? { chapterVariants: repair.stored.chapter_variants ?? undefined } : {}),
              ...(repair.keepDescription && lesson.description === original.description ? { description: repair.stored.description ?? undefined } : {}),
            }
          }),
        }))
      }
      // Adopt the persisted short_id as each lesson's editor id, so a freshly
      // created lesson (uuid id) doesn't get a NEW suffix allocated on the next
      // autosave — which would insert a duplicate lesson. Idempotent once ids
      // already match their short_id.
      const idChanged = c.lessons.some(l => shortIdByLessonId[l.id] && shortIdByLessonId[l.id] !== l.id)
      if (idChanged) {
        setSelectedLessonId(id => id ? shortIdByLessonId[id] ?? id : id)
        reconcileCourse(prev => ({
          ...prev,
          lessons: prev.lessons.map(l => shortIdByLessonId[l.id] ? { ...l, id: shortIdByLessonId[l.id], persistedShortId: shortIdByLessonId[l.id] } : l),
          modules: prev.modules.map(m => ({
            ...m,
            lessonIds: m.lessonIds.map(id => shortIdByLessonId[id] ?? id),
          })),
        }))
      }
    }
    // Acknowledgement, not an edit: do not arm another autosave or revision.
    if (editorModules.some(m => moduleDbIdByLocalId[m.id] !== m.id)) {
      reconcileCourse(prev => ({ ...prev, modules: prev.modules.map(m => ({
        ...m, id: moduleDbIdByLocalId[m.id] ?? m.id,
      })) }))
    }
    const retainedModules = new Set(Object.values(moduleDbIdByLocalId))
    // Move lessons first, then remove obsolete module rows. In particular a
    // dissolved module cannot null out a lesson's newly assigned module_id.
    for (const old of existing.filter(m => !retainedModules.has(m.id))) {
      if (!sameEditorSession()) return false
      const { error } = await supabase.from('course_modules').delete().eq('id', old.id).eq('course_id', courseDbId)
      if (error) {
        saveIssue.current = courseSaveReason('lessons', error, shortId)
        return await writeFailed()
      }
    }
    const keepShortIds = lessonRows.map(r => r.short_id)

    // Content saves carry no audience arrays. Apply only explicit UI actions,
    // under a database row lock, preserving concurrent assignments and modes.
    if (!sameEditorSession()) return false
    const { data: access, error: accessError } = await supabase.rpc('save_course_access_changes', {
      p_course: courseDbId, p_changes: changes,
    })
    if (accessError || !access) {
      console.error('[syncAccessToSupabase] course access save failed', accessError)
      saveIssue.current = courseSaveReason('access', accessError, shortId)
      return await writeFailed()
    }
    return completeContentSave(access, keepShortIds, ordered)
  }

  // ── «Выдать новой группе» — clone this course as a fresh, independent stream
  // for another group: new short_ids (zero shared progress), no old students,
  // and all dates slid so the first lesson lands on the chosen start date. ──
  const [handoutOpen, setHandoutOpen] = useState(false)
  const [handoutGroupId, setHandoutGroupId] = useState<string | null>(null)
  const [handoutTitle, setHandoutTitle] = useState('')
  const [handoutStart, setHandoutStart] = useState('') // YYYY-MM-DD
  const [handoutBusy, setHandoutBusy] = useState(false)
  const [handoutDone, setHandoutDone] = useState(false)

  const handoutRequests = useRef(new Map<string, string>())
  const handoutInFlight = useRef(false)
  const [handoutError, setHandoutError] = useState<string | null>(null)
  const courseHasDates = course.lessons.some(l => l.scheduledDate || l.recDate)
  const handoutGroups = groups.filter(g => !course.groupIds.includes(g.id))

  function openHandout() {
    setHandoutGroupId(null)
    setHandoutTitle(`${course.title} · ${t('поток 2')}`)
    setHandoutStart('')
    setHandoutError(null)
    setHandoutDone(false)
    setHandoutOpen(true)
  }

  async function runHandout() {
    if (!handoutGroupId || handoutInFlight.current || handoutDone) return
    const source = course.dbCourseId
    const stamp = baselineStamp.current
    if (!source || !stamp || course.metadataPending || course.heavyPending || publicationPending || saving
      || conflict || unsaved.current || autosaveEditRevision.current !== editRevision) {
      setHandoutError(t('Дождитесь сохранения исходного курса. Если показан конфликт, сначала выберите нужную версию.'))
      return
    }
    const title = handoutTitle.trim() || course.title
    const modules = confirmedContent.current?.modules ?? course.modules
      .map((m, position) => ({ id: m.id, label: m.label, position }))
      .filter(m => isUuid(m.id))
    handoutInFlight.current = true
    setHandoutBusy(true)
    setHandoutError(null)
    try {
      if (!await courseVisibilityReadyForCopy(source)) {
        setHandoutError(t('Дождитесь сохранения видимости модулей и уроков исходного курса.'))
        return
      }
      const attempt = handoutAttempt(readScope.current.ownerId, source, handoutGroupId, title, handoutStart, handoutRequests.current)
      const { data, error } = await supabase.rpc('hand_out_course_to_group', {
        p_request_id: attempt.requestId, p_source: source, p_group: handoutGroupId,
        p_title: title, p_start: handoutStart || null, p_stamp: stamp, p_modules: modules, p_lesson_refs: Object.values(lessonShortIdById),
      })
      if (error?.code === 'PT409') {
        setHandoutError(t('Исходный курс изменился. Откройте его заново и повторите выдачу.'))
        return
      }
      if (error?.code === '23505' && error.message?.includes('ISKRA_SCHEDULE_CONFLICT')) {
        setHandoutError(t('У группы уже есть занятие в это время. Выберите другую дату старта.'))
        return
      }
      if (error || !attempt.confirm(data)) throw Error('Unconfirmed handout')
      setHandoutDone(true)
      window.dispatchEvent(new Event('iskra:journal-changed'))
      setTimeout(() => setHandoutOpen(false), 1200)
    } catch {
      setHandoutError(t('Сервер не подтвердил создание копии. Повторите с теми же параметрами.'))
    } finally {
      handoutInFlight.current = false
      setHandoutBusy(false)
    }
  }

  function handleSave(overrideCourse?: CourseEdData) {
    const c = overrideCourse ?? course
    if (c.heavyPending) { setPublishErr(HEAVY_WAIT_MSG()); return }
    setCourseEdited(JSON.stringify(c))
    const seq = draftSeq.current
    setSaving(true)
    // Floor the "saving" state so the fill + spinner are perceptible even when
    // the write returns almost instantly.
    Promise.all([syncAccessToSupabase(c), new Promise(r => setTimeout(r, 550))]).then(([ok]) => {
      setSaving(false)
      clearCourseDraftAfterSync(seq, ok as boolean)
      if (ok) { setPublishErr(null); flash() }
      else noteSaveFailure(t('Не удалось сохранить курс — проверьте, что вы вошли в аккаунт учителя, и попробуйте снова.'))
    })
  }

  // A lesson counts as "scheduled" when it has both a date and a time on either
  // the Урок event or the Запись event. Test nodes don't need scheduling.
  function lessonScheduled(l: CELesson): boolean {
    if (l.kind === 'test') return true
    return !!((l.scheduledDate && l.scheduledTime) || (l.recDate && l.recTime))
  }

  // Returns an error string if the course can't be published yet, else null.
  // Publish requires an audience (кому/для кого) and a date+time for AT LEAST ONE
  // lesson — остальные уроки можно оставить без расписания.
  function publishBlocker(c: CourseEdData): string | null {
    if (c.dbCourseId && !editorVisibility.archiveKnown) return HEAVY_WAIT_MSG()
    const hasAudience = c.groupIds.length > 0 || c.studentIds.length > 0
    if (!hasAudience) return t('Выберите, кому виден курс (группа или ученик) — иначе можно только сохранить в черновик.')
    const realLessons = activePublicationLessons.filter(l => l.kind !== 'test')
    // Дата нужна только тем, кому уроки открываются «По датам». Если всем
    // открыто «Всё открыто» или «Настраиваемый», расписание ничего не решает
    // (курс в своём темпе, 25.11.2026). У группы без учеников режим ещё не
    // выбран — новые участники получают «По датам», так что дата нужна.
    const groupIds = new Set(c.groupIds)
    const members = allStudents.filter(s => s.groupId && groupIds.has(s.groupId)).map(s => s.id)
    const audience = [...new Set([...c.studentIds, ...members])]
    const emptyGroup = c.groupIds.some(id => !allStudents.some(s => s.groupId === id))
    const needsDates = emptyGroup || audience.length === 0 || audience.some(id => (accessModes[id] ?? 'by_date') === 'by_date')
    if (needsDates && realLessons.length > 0 && !realLessons.some(lessonScheduled)) {
      return t('Укажите дату и время хотя бы для одного урока — иначе можно только сохранить в черновик.')
    }
    return null
  }

  // «Урок 3 · ДЗ · задание 2» — где в курсе задания без ответа.
  function courseMissingAnswers(lessons: CELesson[]): string[] {
    const out: string[] = []
    for (const l of lessons) {
      const where = l.kind === 'test' ? `«${l.title}»` : `${t('Урок')} ${l.number}`
      const scan = (tasks: HWTask[] | undefined, part: string) => (tasks ?? []).forEach((task, i) => {
        if (isMissingAnswer(task as TaskPayload)) out.push(`${where}${part} · ${t('задание')} ${i + 1}`)
      })
      scan(l.testTasks, '')
      scan(l.hwTasks, ` · ${t('ДЗ')}`)
      const extras = l.extraHw ?? []
      extras.forEach((x, i) => scan(x.tasks, ` · ${extraHwLabel(i, extras.length, t)}`))
    }
    return out
  }

  function handlePublish() {
    if (saving) return
    if (course.heavyPending) { setPublishErr(HEAVY_WAIT_MSG()); return }
    const blocker = publishBlocker(course)
    if (blocker) {
      setPublishErr(blocker)
      return
    }
    if (activePublicationLessons.some(lesson => [
      ...(lesson.hwTasks ?? []), ...(lesson.recHwTasks ?? []), ...(lesson.testTasks ?? []),
      ...(lesson.extraHw ?? []).flatMap(extra => extra.tasks ?? []),
    ].some(needsExamCondition))) {
      setPublishErr(t('Допишите условия заданий из каталога ФИПИ перед публикацией.'))
      return
    }
    if (alertMissingAnswers(courseMissingAnswers(activePublicationLessons))) return
    setPublishErr(null)
    persistPublicationStatus('published')
  }

  function handleUnpublish() {
    if (saving || course.heavyPending) return
    setPublishErr(null)
    persistPublicationStatus('draft')
  }

  // Не меняем локальный статус до ответа сервера. Пока запись в очереди,
  // автосохранение приостановлено: оно не должно записать старый статус следом.
  // Правки, внесённые во время публикации, сохранятся после её завершения.
  function persistPublicationStatus(status: CourseEdData['status']) {
    const updated = { ...course, status }
    const revisionAtPublish = editRevision
    setPublicationPending(true)
    setSaving(true)
    Promise.all([syncAccessToSupabase(updated).catch(() => false), new Promise(r => setTimeout(r, 550))]).then(([ok]) => {
      if (ok) {
        publishedEditRevision.current = revisionAtPublish
        clearCourseDraftAfterSync(revisionAtPublish, true)
        reconcileCourse(c => ({ ...c, status }))
        setCourseEdited(JSON.stringify({ ...latestCourse.current, status }))
        flash()
      } else {
        setPublishErr(saveIssue.current ?? (status === 'published'
          ? t('Не удалось опубликовать курс — проверьте, что вы вошли в аккаунт учителя, и попробуйте снова.')
          : t('Не удалось сохранить курс — проверьте интернет и что вы вошли в аккаунт учителя. Не закрывайте вкладку.')))
      }
      setSaving(false)
      setPublicationPending(false)
    })
  }

  // Страница редактора не прокручивается целиком, поэтому «прилипшей» шапки
  // здесь нет — флаг только сбрасываем, чтобы он не остался от прошлой страницы.
  const setDocked = useTeacher(s => s.setHeaderDocked)
  useEffect(() => { setDocked(false); return () => setDocked(false) }, [])

  // Live publish gate — drives the disabled state of the Опубликовать button.
  const liveBlocker = course.status === 'published' ? null : publishBlocker(course)
  // Clear a shown error once the teacher fixes what was missing.
  useEffect(() => { if (!liveBlocker) setPublishErr(null) }, [liveBlocker])

  const courseTitle = tc(course.title) || t('Создать курс')

  // Заголовок шапки стоит абсолютом по центру СТРАНИЦЫ, а не по остатку строки:
  // иначе он ездил туда-сюда, когда менялась ширина групп кнопок («Курс» у урока
  // слева, «Сохраняю…»/«Из сида · N» справа). Чтобы центр при этом не заезжал
  // под кнопки, свободное поле обрезаем симметрично — по большей из двух групп.
  const headRef = useRef<HTMLDivElement>(null)
  const headLeftRef = useRef<HTMLDivElement>(null)
  const headRightRef = useRef<HTMLDivElement>(null)
  const headTitleRef = useRef<HTMLSpanElement>(null)
  const seedLabelRef = useRef<HTMLSpanElement>(null)
  const [headSideW, setHeadSideW] = useState(0)
  // Длинное название упиралось в таблетку «Из сида · N» и обрезалось многоточием.
  // Когда места не хватает, у таблетки прячется подпись — остаётся одна иконка,
  // и заголовок получает её ширину назад.
  const [seedCompact, setSeedCompact] = useState(false)
  // Ширину подписи запоминаем, пока она на экране: свёрнутая таблетка мерила бы
  // сама себя, места сразу «хватало» бы — и подпись мигала бы туда-сюда.
  const seedLabelW = useRef(0)
  useLayoutEffect(() => {
    const l = headLeftRef.current, r = headRightRef.current, h = headRef.current
    if (!l || !r || !h) return
    const measure = () => {
      const lw = l.offsetWidth, rw = r.offsetWidth
      setHeadSideW(Math.max(lw, rw))
      const lab = seedLabelRef.current
      if (lab && lab.offsetWidth) seedLabelW.current = lab.offsetWidth
      // Меряем по РАЗВЁРНУТОЙ правой группе — иначе решение зависело бы от себя.
      const fullRight = rw + (lab ? 0 : seedLabelW.current)
      const room = h.clientWidth - 2 * (Math.max(lw, fullRight) + 36)
      const titleW = headTitleRef.current?.firstElementChild?.scrollWidth ?? 0
      setSeedCompact(titleW + 16 > room)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(l); ro.observe(r); ro.observe(h)
    return () => ro.disconnect()
  }, [courseTitle, seedDiff.changes.length, course.metadataPending])

  const railFx = useRef(false)
  useEffect(() => { railFx.current = true }, [])

  // Страница сама НЕ скроллится: три колонки прокручиваются каждая своим
  // внутренним скроллом и не тянут за собой соседей. Раньше общим скроллером
  // была страница — правая колонка дотягивала прокрутку до неё (chaining) и
  // уезжала вся вёрстка вместе с центром, а центр, наоборот, не скроллился
  // совсем: он растягивал страницу, и его собственному скроллеру было нечего
  // прокручивать.
  // Course errors remain visible in every central view, including writing Focus.
  // ConflictDialog keeps its existing independent confirmation flow.
  const hasEditorAlerts = !conflict && (saveFailures > 0 || !!publishErr)
  const editorAlerts = (
    <CourseEditorAlerts
        inline={PLATFORM === 'pc'}
        items={[
          // Сбой записи — «Не сохранено: причина» с «Повторить» (концепт ПК, вариант A).
          saveFailures > 0 && !conflict && {
            id: 'save-err', tone: 'danger', title: `${t('Не сохранено')}:`,
            text: <>{`${saveFailReason.current ?? ''} ${shouldAutoRetry(saveFailures, online, scheduledDeletionBlocked)
              ? recoveryReadRequired.current ? t('Через 30 с повторно сверю уроки с сервером.') : t('Правки целы в этой вкладке — повторю сам через 30 с.')
              : t('Правки целы в этой вкладке.')}`}{scheduledRecovery && (
                <div style={{ marginTop: 6 }}>
                  {t('При сохранении вернутся уроки из базы')}{' · '}
                  {scheduledRecovery.missing.map(lesson => lesson.title || lesson.id).join(', ')}
                </div>
              )}{reportAction && (
                <span aria-live="polite" style={{ display: 'block', marginTop: 6 }}>
                  {reportAction.onClick ? <button type="button" onClick={reportAction.onClick}
                    style={{ color: 'var(--color-text)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}>
                    {reportAction.label}
                  </button> : reportAction.label}
                </span>
              )}</>,
            action: scheduledRecovery
              ? { label: t('Сохранить правки и оставить уроки'), onClick: saveKeepingLessons }
              : { label: t('Повторить'), onClick: () => { void reporter.retry(retrySave) } },
          },
          !!publishErr && !conflict && !(saveFailures > 0 && publishErr === saveFailText.current) && {
            id: 'publish-err', tone: 'danger', text: publishErr,
            onClose: () => setPublishErr(null),
          },
        ]}
      />
  )

  const writingFocus = PLATFORM === 'pc' && !!selectedLesson && selectedLesson.kind !== 'test' && lessonMode === 'lesson' && focusLessonId === selectedLesson.id
  // Keep Back usable while the network is slow. No editable fields or save
  // controls may see the shelf snapshot: it lacks audience and lesson metadata.
  if (course.metadataPending || (recoveredDraft && course.heavyPending)) return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '0 24px 14px' }}>
        <BackCircle onClick={handleBack} label="Назад" />
        <span style={{ fontWeight: 700 }}>{course.title}</span>
      </div>
      <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flex: 1, color: 'var(--color-muted)' }}>
        {heavyErr
          ? t('Не удалось догрузить уроки — перезагрузите страницу')
          : <><Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> {t('Догружаем уроки…')}</>}
      </div>
    </div>
  )

  return (
    <div className={`ce-course-editor${writingFocus ? ' ce-writing-focus' : ''}`}
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', marginTop: -100, paddingTop: 100, ...writingFocusLayout(writingFocus, PLATFORM) }}
    >
      {writingFocus && <div className="ce-focus-header"><span style={textFadeLines(2)}>{selectedLesson?.title || t('Конспект')}</span><SaveStatusLine
        saving={saving || autosaving > 0} lastSavedAt={lastSavedAt} failed={saveFailures > 0}
        pendingChanges={unsaved.current || (!chapterProjection.current.has(course) && autosaveEditRevision.current !== editRevision)}
        persisted={!!course.dbCourseId && !recoveredDraft} requireCurrentAck
        savedExcept={anyHeld ? (heldParts.size ? t('кроме убранного') : t('кроме файлов')) : undefined} /></div>}
      {/* ── Шапка. Всегда на месте: страница не скроллится, прятать её в
             «доке» больше нечем и незачем — «Назад» и «Опубликовать» под рукой. ── */}
      <motion.div className="ce-course-header"
        ref={headRef}
        // Та же строка 40 px на той же высоте, что вкладки Конструктора.
        // Верхний padding и высота по тексту кнопок сдвигали её при входе в курс.
        style={{ position: 'relative', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: pcNarrow ? '0 16px 12px' : '0 24px 14px', flexWrap: pcNarrow && widthTier === 'xs' ? 'wrap' : undefined, rowGap: 8 }}
      >
        <div ref={headLeftRef} style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <BackCircle onClick={handleBack} label="Назад" />
          <AnimatePresence>
            {selectedLesson && (
              <motion.button data-hover="layer"
                key="back-to-course"
                initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.15 }}
                whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}
                onClick={() => setSelectedLessonId(null)}
                style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, height: 40, boxSizing: 'border-box', padding: '0 16px 0 12px', borderRadius: 999, border: '1px solid var(--color-border-soft)', background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'none', color: 'var(--color-text-2)', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                <ChevronLeft size={16} strokeWidth={2} /> <OpticalText as="iskra-button-label">{t('Курс')}</OpticalText>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
        {/* Статус сохранения под названием не меняет ширину ряда действий. */}
        <div style={{ position: 'absolute', left: headSideW + 36, right: headSideW + 36, top: 0, height: 40, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <span ref={headTitleRef} style={{ minWidth: 0, maxWidth: '100%' }}>
            <FadeText style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)' }}>{courseTitle}</FadeText>
          </span>
          <SaveStatusLine
            style={{ position: 'absolute', top: 34, height: 16, flexShrink: 0 }}
            saving={saving || autosaving > 0}
            lastSavedAt={lastSavedAt}
            failed={saveFailures > 0}
            pendingChanges={unsaved.current || (!chapterProjection.current.has(course) && autosaveEditRevision.current !== editRevision)}
            persisted={!!course.dbCourseId && !recoveredDraft}
            requireCurrentAck
            savedExcept={anyHeld ? (heldParts.size ? t('кроме убранного') : t('кроме файлов')) : undefined}
          />
        </div>
        <div ref={headRightRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Сверка с готовым курсом. Кнопка есть только у курса, собранного из
              сида, и только когда расхождения реально нашлись: «Подтянуть»,
              которая каждый раз отвечает «всё совпадает», — это шум в шапке. */}
          {/* Тяжёлая половина едет — говорим об этом прямо: кнопки сохранения в
              это время не работают, и молчащая шапка выглядела бы поломкой. */}
          {/* Вне потока, слева от группы: плашка живёт секунду, и пока она была в
              ряду, её уход менял ширину группы — название по центру съезжало. */}
          {course.heavyPending && (
            <div style={{ position: 'absolute', right: 'calc(100% + 8px)', top: '50%', transform: 'translateY(-50%)', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, padding: '10px 16px', borderRadius: 999, border: '1px solid var(--color-border-soft)', background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'var(--shadow-2)', color: heavyErr ? 'var(--color-red-text)' : 'var(--color-muted)', fontSize: 13, fontWeight: 600 }}>
              {heavyErr
                ? <>{t('Не удалось догрузить уроки — перезагрузите страницу')}</>
                : <><Loader2 size={14} strokeWidth={2} style={{ animation: 'spin 1s linear infinite' }} /> {t('Догружаем уроки…')}</>}
            </div>
          )}
          {seedDiff.changes.length > 0 && (
            <motion.button data-hover="layer" whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} onClick={() => setSeedSyncOpen(true)}
              title={`${t('Из сида')} · ${seedDiff.changes.length} — ${t('Показать, что изменилось в готовом курсе с момента добавления')}`}
              style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, height: 40, boxSizing: 'border-box', padding: seedCompact ? '0 12px' : '0 16px', borderRadius: 999, border: '1px solid var(--color-accent)', background: 'var(--color-purple-soft)', boxShadow: 'var(--shadow-2)', color: 'var(--color-accent)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              <RefreshCw size={14} strokeWidth={2} />
              {!seedCompact && <span ref={seedLabelRef}>{t('Из сида')} · {seedDiff.changes.length}</span>}
            </motion.button>
          )}
          {course.dbCourseId && (
            <motion.button data-hover="layer" whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} onClick={openHandout}
              title={t('Скопировать курс для другой группы со своим стартом дат')}
              aria-label={t('Выдать группе')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, height: 40, boxSizing: 'border-box', padding: pcNarrow ? '0 13px' : '0 16px', borderRadius: 999, border: '1px solid var(--color-border-soft)', background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'var(--shadow-2)', color: 'var(--color-text-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
              <Copy size={14} strokeWidth={2} />{!pcNarrow && <> <OpticalText as="iskra-button-label">{t('Выдать группе')}</OpticalText></>}
            </motion.button>
          )}
          <DraftPublishToggle
            published={course.status === 'published'}
            onPublish={handlePublish}
            onDraft={handleUnpublish}
            saving={saving}
            // Ширина = карточка «Уроки» под ним (288): край в край с колонкой.
            // В узком окне список не под ним (слева или шторкой) — по тексту.
            style={pcNarrow ? undefined : { width: 288 }} />
        </div>
      </motion.div>

      {/* ── Сверка с готовым курсом ── */}
      {conflict && !conflict.auto && (
        <ConflictDialog
          info={conflict}
          report={reportAction}
          applying={applyingReview}
          onClose={() => { trackConflictChoice('close'); closeConflict() }}
          // «Взять из базы» — перезагрузка: несохранённые правки этой вкладки
          // пропадут, зато версия станет ровно серверной. Черновик гасим, иначе
          // F5-восстановление вернёт ту же устаревшую копию.
          onReload={() => {
            closeConflict()
            // F5 also restores ce-session, independently from the draft. Do not
            // let that snapshot resurrect the version the teacher discarded.
            const fresh: CourseEdData = {
              ...latestCourse.current, lessons: [], modules: [], accessChanges: undefined,
              metadataPending: true, heavyPending: true,
            }
            unsaved.current = false
            // Отложенное автосохранение и запасная копия в localStorage тоже
            // держат отброшенную версию: без этого F5 восстанавливал её снова,
            // и окно сверки возвращалось сразу после «Взять из базы».
            pendingAutosave.current = null
            reporter.reset()
            clearDrafts(draftNs)
            discardDurableCourseDraft(durableKey, editorOwner, editedAt)
            markConflictDiscarded(conflictCourseKey)
            useTeacher.getState().openCourseEditor(JSON.stringify(fresh))
            // Выбор отправляем до перезагрузки, но не дольше полутора секунд.
            void Promise.race([trackNow('course_conflict_resolved', conflictChoiceMeta('database')), new Promise(resolve => setTimeout(resolve, 1500))])
              .finally(() => window.location.reload())
          }}
          onOverwrite={() => { trackConflictChoice('mine'); void reporter.retry(() => applyReviewedConflict(conflict)) }}
        />
      )}

      {seedSyncOpen && (
        <SeedSyncDialog
          diff={seedDiff}
          onClose={() => setSeedSyncOpen(false)}
          onApply={async keys => {
            // Сид уже в памяти — его чанк подгрузился, когда считался diff, —
            // но применение всё равно ждёт промиса, а не собирает курс в
            // сеттере: setCourse обязан получить объект, а не обещание.
            const applied = await applySeedChanges(course, keys)
            // Применили сверку — значит курс встал на текущий отпечаток сида, и
            // плитка в списке перестаёт предлагать свериться. Штампуем ДАЖЕ при
            // частичном применении: учитель увидел весь список расхождений и
            // сам решил, что берёт, а что нет. Продолжать напоминать после
            // осознанного отказа — это не забота, а надоедание.
            setCourse({ ...applied, seedStamp: seedDiff.seedKey ? SEED_CARDS[seedDiff.seedKey]?.stamp : undefined })
            setSeedSyncOpen(false)
          }}
        />
      )}

      {/* ── «Выдать новой группе» modal ── */}
      {handoutOpen && createPortal(
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => !handoutBusy && setHandoutOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}>
          <motion.div
            initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }}
            onClick={e => e.stopPropagation()}
            style={{ width: 460, maxWidth: '92vw', maxHeight: '88vh', overflow: 'auto', background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)', borderRadius: 22, boxShadow: 'var(--shadow-5)', padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Copy size={18} strokeWidth={2} color="var(--color-green-text)" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)' }}>{t('Выдать новой группе')}</div>
                <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('Свежая копия курса — свой старт, ноль прогресса')}</div>
              </div>
              <ModalClose onClose={() => { if (!handoutBusy) setHandoutOpen(false) }} />
            </div>

            {/* Group picker */}
            <div style={{ marginTop: 16, fontSize: 13, fontWeight: 600, color: 'var(--color-text-2)', marginBottom: 8 }}>{t('Кому выдать')}</div>
            {handoutGroups.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--color-muted)', padding: '10px 12px', background: 'var(--color-bg-3)', borderRadius: 12 }}>
                {t('Все группы уже назначены на этот курс. Создайте новую группу в разделе «Группы».')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflow: 'auto' }}>
                {handoutGroups.map(g => {
                  const on = handoutGroupId === g.id
                  return (
                    <button data-hover="layer" key={g.id} onClick={() => setHandoutGroupId(g.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
                        border: on ? '1px solid var(--color-green-text)' : '1px solid var(--color-border-soft)',
                        background: on ? 'var(--color-green-soft)' : 'var(--color-bg-3)' }}>
                      <Users size={16} color={on ? 'var(--color-green-text)' : 'var(--color-muted)'} />
                      <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: on ? 'var(--color-green-text)' : 'var(--color-text)' }}>{g.name}</span>
                      {on && <Check size={16} color="var(--color-green-text)" />}
                    </button>
                  )
                })}
              </div>
            )}

            {/* New start date — only when the course actually has a calendar to shift */}
            {courseHasDates && (
              <>
                <div style={{ marginTop: 16, fontSize: 13, fontWeight: 600, color: 'var(--color-text-2)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={14} /> {t('Старт нового потока')}
                </div>
                <input type="date" value={handoutStart} onChange={e => setHandoutStart(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-3)', color: 'var(--color-text)', fontSize: 14, fontFamily: 'inherit' }} />
                <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 6 }}>
                  {handoutStart ? t('Все даты уроков и домашек сдвинутся так, чтобы первый урок был в этот день (интервалы сохранятся).') : t('Оставьте пустым — даты скопируются как есть.')}
                </div>
              </>
            )}

            {/* Title */}
            <div style={{ marginTop: 16, fontSize: 13, fontWeight: 600, color: 'var(--color-text-2)', marginBottom: 8 }}>{t('Название копии')}</div>
            <input value={handoutTitle} onChange={e => setHandoutTitle(e.target.value)}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-3)', color: 'var(--color-text)', fontSize: 14, fontFamily: 'inherit' }} />

            {handoutError && <p role="alert" style={{ color: 'var(--color-red-text)', fontSize: 13 }}>{handoutError}</p>}
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button data-hover="layer" onClick={() => !handoutBusy && setHandoutOpen(false)}
                style={btn('M', 'secondary')}>
                <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
              </button>
              <TeacherSaveButton
                label={t('Создать копию')}
                savedLabel={t('Готово!')}
                icon={<Copy size={14} />}
                accent={SAVE_ACCENTS.success}
                fullWidth
                saved={handoutDone}
                saving={handoutBusy}
                savingLabel={t('Создаю…')}
                disabled={!handoutGroupId}
                onClick={runHandout}
                style={{ flex: 1 }} />
            </div>
          </motion.div>
        </motion.div>,
        document.body
      )}

      {PLATFORM !== 'pc' && editorAlerts}

      {/* ── 3-column body — ровно по высоте окна (flex:1 + minHeight:0), чтобы
             колонки не могли вытянуть страницу и остались независимыми ── */}
      <div className="ce-course-body" style={{ display: 'flex', gap: 14, padding: pcNarrow ? '4px 16px 16px' : '4px 20px 24px', flex: 1, minHeight: 0, position: 'relative' }}>
        {pcNarrow && narrowPanel && <div aria-hidden className="ce-narrow-scrim" onClick={() => setNarrowPanel(null)} />}

        {/* LEFT rail — одна колонка постоянной ширины RAIL_BOX, внутри которой
            меняется карточка: мета курса, панели урока или панель теста.
            Никакого AnimatePresence: рельса присутствует ВСЕГДА и во всех трёх
            состояниях одинаково широка — схлопывать её на стыке и разворачивать
            обратно было нужно только ради «глайда». Ценой этого глайда шёл цикл
            exit→enter под mode="wait", а он умеет залипать (разбор — в центре
            ниже) и оставлять колонку пустой до F5.
            Теперь смена состояния — обычный ремоунт по key: старая карточка
            исчезает сразу, новая проявляется через initial→animate. Анимация
            входа не требует от AnimatePresence никакого учёта выходов, поэтому
            зависнуть тут больше нечему. */}
        <motion.div className="ce-course-left"
          key={railVariant}
          // Проявление — только при смене карточки рельсы, не на входе в курс:
          // иначе левая колонка мигала вместе с открытием страницы.
          initial={railFx.current ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          style={pcNarrow
            ? { ...railWrapSt, width: RAIL_BOX, display: narrowPanel === 'left' ? undefined : 'none' }
            : { ...railWrapSt, width: RAIL_BOX, display: railVariant === 'lesson' && lessonMode === 'recording' && recordingView === 'preview' ? 'none' : undefined }}
          data-narrow-drawer={pcNarrow || undefined}
          role={pcNarrow ? 'dialog' : undefined}
          aria-label={pcNarrow ? t(leftPanelLabel) : undefined}
        >
          {railVariant === 'meta' && (
            /* Hugs its content, same 248 width as the lesson rail. */
            <div style={{ ...railInnerSt, display: 'flex', flexDirection: 'column' }}>
              <GlassCard style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '100%' }}>
                <LeftCourseMeta course={course} setCourse={setCourse} />
              </GlassCard>
            </div>
          )}

          {railVariant === 'lesson' && selectedLesson && (
            /* Inner fixed-width so the rail content never reflows.
               Скроллер здесь же: карточки расписания и «Кому дать доступ»
               своего скролла не имеют, а в невысоком окне не помещаются. */
            <div className="no-scrollbar ce-lesson-rail" style={{ ...railInnerSt, overflowY: 'auto', overscrollBehavior: 'contain' }}>
              {/* Тот же приём, что и снаружи: ключ по вкладке даёт ремоунт с
                  проявлением, без цикла выхода. */}
              <motion.div
                key={lessonMode === 'homework' ? 'rail-hw' : lessonMode === 'students' ? 'rail-students' : lessonMode === 'recording' ? 'rail-rec' : 'rail-sched'}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
                style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}
              >
                {lessonMode === 'recording' && <div ref={setRecordingLinesSlot} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }} />}
                {lessonMode === 'lesson' && (<>
                  <div className="ce-format-host"><ScheduleCard
                    scope="lesson"
                    lesson={selectedLesson}
                    onUpdate={updateLesson}
                  /></div>
                  {PLATFORM === 'pc' && <div className="ce-structure-target" ref={setLessonStructureTarget} />}
                </>)}
                {lessonMode === 'homework' && (
                  <HomeworkLeftPanel
                    onPatchLesson={patchLesson}
                    lesson={selectedLesson}
                    onUpdate={updateLesson}
                    hwTab={hwTab}
                    setHwTab={setHwTab}
                    isLanguage={isLanguageSubject(course.subject)}
                    courseSubject={course.subject}
                    courseLessonIds={Object.values(lessonShortIdById)}
                  />
                )}
                {lessonMode === 'students' && (
                  <StudentsLeftPanel
                    lesson={selectedLesson}
                    onUpdate={updateLesson}
                    course={course}
                    groups={groups}
                    allStudents={allStudents}
                  />
                )}
              </motion.div>
            </div>
          )}

          {railVariant === 'test' && selectedLesson && (
            <div style={{ ...railInnerSt, display: 'flex', flexDirection: 'column' }}>
              <TestLeftPanel courseLessonIds={Object.values(lessonShortIdById)} courseSubject={course.subject} lesson={selectedLesson} onUpdate={updateLesson} isLanguage={isLanguageSubject(course.subject)} />
            </div>
          )}
        </motion.div>

        {/* CENTER — без `layout`-анимации: ширину колонке даёт flex, лишняя
            layout-анимация только дралась бы с ним. */}
        {/* В «Записи» колонка заходит в зазор до рельсы (gap 14) и возвращает
            его отступом: overflow колонки режет тень плеера, а так ей есть
            куда лечь слева. */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden',
          ...(selectedLesson && selectedLesson.kind !== 'test' && lessonMode === 'recording'
            ? { marginBottom: -RECORDING_BLEED, marginLeft: -RECORDING_SIDE_BLEED, paddingLeft: RECORDING_SIDE_BLEED }
            : {}) }}>
          {/* Ключ — только «карточка курса» или «урок», без id урока, и без
              AnimatePresence.
              Причина: под `mode="wait"` каждая смена ключа запускает цикл
              exit→enter, а AnimatePresence умеет молча потерять сигнал «выход
              завершён» — он отбрасывается, если ключ ещё не попал в его
              exitComplete (index.mjs, `else { return }`). В режиме wait
              рендерится ТОЛЬКО уходящий ребёнок, поэтому центр навсегда
              оставался с уже растворённым до opacity:0 уроком — пустой экран
              до F5. Теперь это обычный ремоунт по ключу: новое содержимое
              монтируется сразу и проявляется через initial→animate, ждать
              нечего и залипать негде.
              Панели полностью управляются пропсами, так что переключение урока
              — это просто новые пропсы; локальное состояние сбрасываем обычным
              React-ключом на самих панелях ниже. */}
          <motion.div
            key={selectedLesson ? 'lesson' : 'course-meta'}
            className="ce-content-column"
            style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            initial={railFx.current ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}
          >
            {PLATFORM === 'pc' && (!selectedLesson || selectedLesson.kind === 'test' || writingFocus) && (
              <div style={{ flexShrink: 0, padding: hasEditorAlerts ? '10px 16px 0' : 0 }}>{editorAlerts}</div>
            )}
            {!selectedLesson ? (
              /* ── Course meta view ── */
                <CenterCourseAccess
                  course={course} setCourse={editCourseAccess}
                  groups={groups} allStudents={allStudents}
                  addIndividualCard={addIndividualCard}
                  addIndividualStudent={addIndividualStudent}
                  accessModes={accessModes} onAccessModesChange={editAccessModes}
                />
            ) : (
              /* ── Lesson editor view ── */
              <>
                {selectedLesson.kind === 'test' ? (
                  <CenterTestView
                    lesson={selectedLesson}
                    onUpdate={updateLesson}
                    onTaskPhotoChange={updateTaskPhoto}
                    onBack={() => setSelectedLessonId(null)}
                  />
                ) : (
                <>
                {/* Lesson header: back + tabs */}
                <div className="ce-lesson-header" style={{ padding: '10px 16px 12px', borderBottom: '1px solid var(--color-border-soft)', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    {PLATFORM === 'pc' && hasEditorAlerts && !writingFocus ? (
                      <div style={{ flex: 1, minWidth: 0 }}>{editorAlerts}</div>
                    ) : (
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap', flex: 1 }}>
                      {tc(selectedLesson.title) || t('Урок без названия')}
                    </span>
                    )}
                    {course.dbCourseId && (() => {
                      const isOpened = openLessonShortIds.has(lessonShortIdById[selectedLesson.id])
                      return (
                        <motion.button data-hover="layer"
                          className={PLATFORM === 'pc' && hasEditorAlerts && !writingFocus ? 'ce-lesson-open-aligned' : undefined}
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => openLessonForStudents(selectedLesson.id)}
                          disabled={openingLesson}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 6,
                            padding: '6px 14px', borderRadius: 999, border: 'none',
                            background: isOpened
                              ? 'var(--grad-green-open)'
                              : 'var(--btn-green-bg)',
                            color: '#fff',
                            fontSize: 12, fontWeight: 700,
                            cursor: openingLesson ? 'wait' : 'pointer',
                            fontFamily: 'inherit', flexShrink: 0,
                            boxShadow: isOpened
                              ? 'var(--glow-green-open)'
                              : 'var(--btn-green-glow)',
                            transition: 'background 0.38s, box-shadow 0.38s',
                            opacity: openingLesson ? 0.7 : 1,
                          }}
                        >
                          {isOpened
                            ? <><Check size={14} /> {t('Открыт')}</>
                            : <><Unlock size={14} /> {t('Открыть урок')}</>
                          }
                        </motion.button>
                      )
                    })()}
                  </div>
                  <div style={{ display: 'flex', background: 'var(--color-bg-3)', borderRadius: 12, padding: 4, gap: 2 }}>
                    {LESSON_MODES.map(m => {
                      const active = lessonMode === m.id
                      return (
                        <button data-hover="layer" key={m.id} onClick={() => setLessonMode(m.id)} onMouseDown={e => e.preventDefault()} style={{
                          position: 'relative', flex: 1, minWidth: 0, padding: pcNarrow && widthTier === 'xs' ? '8px 6px' : '8px 10px', borderRadius: 9,
                          border: 'none', cursor: 'pointer', background: 'transparent',
                          color: active ? 'var(--color-green-text)' : 'var(--color-text)',
                          fontSize: 13, fontWeight: 600, fontFamily: 'inherit',
                          transition: 'color 0.22s', outline: 'none',
                        }}>
                          {active && (
                            <motion.span
                              layoutId="lessonModePill"
                              transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                              style={{
                                position: 'absolute', inset: 0, borderRadius: 9,
                                background: 'var(--color-green-soft)',
                                border: '1.5px solid var(--color-green-text)',
                              }}
                            />
                          )}
                          {m.id === 'recording' && active && selectedLesson.videoUrl
                            ? <RecordingViewSplit view={recordingView} hasMontage={!!montagePlan(selectedLesson)} onView={setRecordingView} label={t(m.label)} />
                            : <span style={{ position: 'relative', zIndex: 1, ...(pcNarrow ? { display: 'block', overflow: 'hidden', whiteSpace: 'nowrap', ...textFadeStyle } : {}) }}>{t(m.label)}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Убранное только в редакторе: у учеников ещё прежнее (lib/lessonHeldFiles). */}
                {(heldParts.get(selectedLesson.id)?.length ?? 0) > 0 && (
                  <div style={{ padding: '0 var(--ce-content-gutter, 36px) 12px' }}>
                    <AlertStack items={heldParts.get(selectedLesson.id)!.map(part => (part === 'content.transcript' && !transcriptMatchesVideo(confirmedRowOf(selectedLesson).row, selectedLesson.videoUrl) ? {
                      // Видео сменилось: прежняя расшифровка от другой записи, возвращать её некуда.
                      id: part, tone: 'info' as const,
                      title: t('Расшифровка осталась от прежней записи.'),
                      text: t('Ученикам она не видна: видео урока другое.'),
                      action: { label: t('Убрать у учеников'), onClick: () => clearHeldPart(selectedLesson, part) },
                    } : {
                      id: part, tone: 'info' as const,
                      title: t(HELD_PART_TITLE[part]),
                      text: <>
                        {t('Ученики пока видят прежнюю версию —')}{' '}
                        <button type="button" data-hover="layer" onClick={() => restoreHeldPart(selectedLesson, part)}
                          style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--color-purple-text)', textDecoration: 'underline', cursor: 'pointer' }}>
                          {t('верните её')}
                        </button>.
                      </>,
                      action: { label: t('Убрать у учеников'), onClick: () => clearHeldPart(selectedLesson, part) },
                    }))} />
                  </div>
                )}

                {/* Tab content — ремоунт по ключу вкладки, без AnimatePresence:
                    вкладки жмут чаще всего, и залипший цикл выхода тут выел бы
                    весь центр. */}
                <motion.div
                    key={lessonMode}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.15 }}
                    style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                  >
                    {/* key={id} — обычный React-ремоунт: сбрасывает локальное
                        UI-состояние панели (drag/«взведён на удаление») при
                        смене урока, но не запускает анимацию выхода. */}
                    {lessonMode === 'recording' && (
                      <CenterRecording
                        verifiedCopy={verifiedCopy.current}
                        confirmedRecording={baselineCanDriveDelta(confirmedContent.current, {
                          courseShortId: courseKey, baselineStamp: baselineStamp.current, scope: readScope.current,
                        }) ? confirmedContent.current?.serialized.lessons.find(row =>
                          row.short_id === (selectedLesson.persistedShortId ?? selectedLesson.id)) : undefined}
                        trend={course.lessons.map(l => ({ id: l.id, title: l.title, current: l.id === selectedLesson.id, stats: l.transcript?.montage?.stats }))}
                        linesSlot={recordingLinesSlot}
                        subject={course.subject}
                        preview={recordingView === 'preview'}
                        recapCourse={{
                          lang: getSubject(course.subject)?.langCode ?? '',
                          subject: getSubject(course.subject)?.id ?? course.subject,
                          studentIds: [...new Set([...course.studentIds, ...allStudents.filter(st => st.groupId && course.groupIds.includes(st.groupId)).map(st => st.id)])],
                        }}
                        courseKey={course.id} courseTitle={course.title} loading={!!(course.metadataPending || course.heavyPending)} published={course.status === 'published'}
                        key={lessonShortIdById[selectedLesson.id] ?? selectedLesson.id}
                        lesson={selectedLesson}
                        onUpdate={updateLesson}
                        saveUnavailable={course.metadataPending || course.heavyPending || publicationPending
                          ? t('Подождите немного') : !course.dbCourseId && !course.title.trim() ? t('Сначала укажите название курса.') : undefined}
                        onSaveChapters={value => saveChaptersOnly(selectedLesson.id, value)}
                        onSaveTranscript={updated => new Promise<boolean>(resolve => {
                          if (publicationPending || linkSave.current) { resolve(false); return }
                          linkSave.current = resolve
                          updateLesson(updated)
                        })}
                        onSaveLink={url => new Promise<boolean>(resolve => {
                          linkSave.current = resolve
                          setCourse(c => ({ ...c, lessons: c.lessons.map(l => l.id === selectedLesson.id ? { ...l, videoUrl: url } : l) }))
                        })}
                      />
                    )}
                    {lessonMode === 'lesson' && (
                      <CenterLesson key={selectedLesson.id} lesson={selectedLesson} onPatchLesson={patchLesson} onUpdate={updateLesson} subject={course.subject}
                        structureTarget={PLATFORM === 'pc' ? lessonStructureTarget : undefined}
                        writingFocus={writingFocus} onWritingFocusChange={on => setFocusLessonId(on ? selectedLesson.id : null)}
                        heldFiles={heldFilesFor(selectedLesson)} onClearHeldFiles={() => clearHeldFiles(selectedLesson)} />
                    )}
                    {lessonMode === 'homework' && (
                      <CenterHomework key={selectedLesson.id} lesson={selectedLesson} onUpdate={updateLesson} onTaskPhotoChange={updateTaskPhoto} hwTab={hwTab} />
                    )}
                    {lessonMode === 'students' && (
                      <CenterLessonStudents
                        key={selectedLesson.id}
                        lesson={selectedLesson} onUpdate={updateLesson}
                        course={course} groups={groups} allStudents={allStudents}
                        accessModes={accessModes} onAccessModesChange={editAccessModes}
                      />
                    )}
                  </motion.div>
                </>
                )}
              </>
            )}
          </motion.div>
        </div>

        {/* RIGHT: always lesson list — во всю высоту тела, как рельса слева:
            низ всех колонок на одной линии, а не там, где кончился список. */}
        <GlassCard className="ce-course-right" data-narrow-drawer={listAsDrawer || undefined}
          style={{ width: listAsDrawer ? 300 : listColW, flexShrink: 0, maxHeight: '100%', display: listAsDrawer && narrowPanel !== 'list' ? 'none' : 'flex', flexDirection: 'column', overflow: 'hidden', order: pcNarrow && !listAsDrawer ? -1 : undefined }}>
          <RightPanelLessons
            key={course.id}
            course={course} setCourse={setCourse}
            selectedLessonId={selectedLessonId} onSelectLesson={handleSelectLesson}
            openLessonShortIds={openLessonShortIds} lessonShortIdById={lessonShortIdById}
          />
        </GlassCard>

      </div>
    </div>
  )
}
