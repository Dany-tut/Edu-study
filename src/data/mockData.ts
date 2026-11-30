export type LessonStatus = 'completed' | 'returned' | 'unviewed' | 'submitted' | 'current' | 'locked'
export type LessonShape = 'circle' | 'square' | 'diamond'

import type { StoredTaskType, TaskPayload } from './taskTypes'

/** @deprecated Используй StoredTaskType из ./taskTypes — там единственный union. */
export type TestTaskType = StoredTaskType

/** A single quiz task on a course test node. Mirrors the teacher editor's HWTask.
 *  Поля описаны в TaskPayload (src/data/taskTypes.ts) — единый источник правды. */
export type TestTask = TaskPayload

export interface Lesson {
  /** Stable UUID of the backing lessons row, shared by split nodes. */
  dbId?: string
  id: string
  title: string
  /** Позиция в курсе с нуля. На экран — через lessonNo(), там же сдвиг курса. */
  number: number
  /** courses.number_start − 1: курс с середины года показывает «#63», «#64»… */
  numberShift?: number
  status: LessonStatus
  shape: LessonShape
  points?: number
  result?: import('../lib/homeworkResult').HomeworkResult
  watch?: import('../lib/videoProgress').VideoWatch
  deliveryMode?: 'live' | 'recording'
  /** Current journal mark; independent of homework and actual video coverage. */
  attended?: boolean
  /** «Н» в журнале и ни одного «Был» — трек ставит на кружок бейдж «Н». */
  missed?: boolean
  comment?: string
  subject: string
  /** Node kind: a normal lesson or a final test that opens a quiz. */
  kind?: 'lesson' | 'test'
  /**
   * Track node type. When a lesson's recording date diverges from its lesson
   * date it splits into two track nodes: 'rec' (live session) and 'lesson'.
   * Undefined = a single combined node (default).
   */
  nodeType?: 'rec' | 'lesson'
  /** Quiz tasks for a test node (kind === 'test'). */
  testTasks?: TestTask[]
  /** DB-authored konspekt + homework override (from lessons.content). */
  transcript?: import('../lib/localTranscription').LessonTranscript
  /** Монтаж записи: склейка файлов, подрезка, вырезки (lessons.content.edit). */
  edit?: import('../lib/lessonEdit').LessonEdit
  content?: import('./lessonContent').LessonContentData
  /** Teacher-authored homework from the course editor's «Домашки» tab
   *  (lessons.homework JSONB). When set with tasks, the student homework page
   *  renders these instead of the generic placeholder homework. */
  homework?: import('./lessonContent').AuthoredHomework
  /** Short lesson description from the teacher editor (lessons.description).
   *  Приезжает ТЯЖЁЛОЙ половиной, вместе с конспектом: на треке его никто не
   *  показывает (читается только в getLessonDetail), а в скелете курса оно
   *  весило 277 КБ из 462 КБ — больше, чем всё остальное вместе. */
  description?: string
  /** "Запись" tab — raw recording URL as pasted by the teacher: RuTube,
   *  YouTube, or the school's own link (teachstream /watch/<id>, direct
   *  .webm/.mp4, …). Parsed into a playable source at render time. */
  videoUrl?: string
  /** "Запись" tab — video chapter timecodes. */
  timecodes?: import('./lessonContent').LessonTimecode[]
  /** Прикреплённые файлы урока (lessons.materials): рабочая тетрадь, конспект-PDF,
   *  справочные материалы. Пусто, пока учитель ничего не загрузил. */
  files?: import('../lib/lessonFiles').LessonFiles
  /** Scheduled calendar date (ISO "YYYY-MM-DD") — shown on the track to match the schedule. */
  scheduledDate?: string
  scheduledTime?: string
  /**
   * Конспект и домашка ещё не приехали.
   *
   * Курс грузится в два захода: сначала лёгкий скелет для трека, потом
   * `content` и `homework` (см. fetchLessonsHeavy в lib/db.ts) — они весят в
   * восемь раз больше всего остального и приезжают только к тем урокам,
   * которые ученик открывает. Пока флаг стоит, отсутствие домашки НИЧЕГО не
   * значит: её просто ещё не спросили. Экраны, которым это важно, обязаны
   * различать «нет» и «не знаю» — иначе урок откроется пустым.
   *
   * У большинства уроков флаг не снимется никогда — до них не дойдут. Это не
   * «недогруженное состояние», а норма.
   */
  heavyPending?: boolean
  /**
   * Есть ли у урока сложный уровень — из колонки `lessons.has_hard`
   * (миграция 0067), плюс назначенное из банка.
   *
   * Живёт отдельно от домашки именно потому, что домашка к треку не едет:
   * спутник-звезда должна знать про хард на уроке, который ученик ещё не
   * открывал. См. lessonHasHardLevel.
   */
  hasHard?: boolean
  /**
   * Сложные задания, назначенные группе на этот урок через «Создать домашку».
   * Приезжают со скелетом (запрос лёгкий) и вливаются в `homework`, когда
   * доедет тяжёлая половина, — см. withBankHard в lib/db.ts.
   */
  bankHard?: import('../lib/useHomework').HardTaskDef[]
}

export interface Module {
  id: number
  label: string
  /** Уроки без модуля (в базе — модуль с пустым названием): своей вкладки-заголовка нет. */
  loose?: boolean
  lessons: Lesson[]
}

export interface Subject {
  id: string
  name: string
  /**
   * Предмет курса — русское название из реестра (lib/subjects.ts): «Корейский»,
   * «Химия». Это НЕ `name`: там заголовок курса («ВРЕМЕННЫЙ ТЕСТ — Корейский»),
   * и `id` тоже не годится — это short_id курса.
   *
   * Нужен, чтобы экран знал, какой предмет открыт, а не только какой курс. Без
   * него тренажёр резолвил предмет по short_id курса, никогда не попадал в
   * реестр и ученику-языковику показывал банк заданий ЕГЭ.
   */
  subject?: string
  progress: number
  modules: Module[]
  activeModuleId: number
  // How lessons open for the viewing student (from course_enrollments):
  //   'custom'  — only teacher-unlocked lessons open (default)
  //   'full'    — every lesson open
  //   'by_date' — lessons open once their scheduled date has passed
  accessMode?: 'full' | 'custom' | 'by_date'
  // Which of the viewing person's student rows owns THIS course's enrollment —
  // the row the teacher grades against (matched via student_ids, else the row in
  // the course's group). Progress writes for this course must use this id, not
  // the active session row, so a multi-subject/multi-group person's submissions
  // land under the row the teacher actually reads. Undefined → use session.id.
  ownerStudentId?: string
  // Все карточки этого человека с доступом к курсу (лично и через группу).
  // Журнал может отмечать «Был» на любой из них — трекер собирает отметки со всех.
  attendanceStudentIds?: string[]
  /**
   * uuid курса в БД. `id` — это short_id, которым курс зовётся на клиенте.
   *
   * Заводился под догрузку тяжёлой половины курсами (`lessons.course_id`);
   * сейчас она идёт поурочно, по short_id, и читателей у поля не осталось.
   * Оставлен как честный идентификатор курса — но если так и не понадобится,
   * его стоит убрать, а не тащить.
   */
  dbId?: string
}

export type ScheduleLesson = {
  /** Stable UUID of the backing lessons row. */
  lessonId?: string
  /** Only a teacher's explicit mark; homework progress is independent. */
  attendance?: boolean | null
  id: string
  subject: string
  lessonTitle: string
  lessonNumber: number
  time: string
  endTime?: string
  endDate?: string
  startsAt?: string
  endsAt?: string
  status?: import('../lib/scheduleState').ScheduleEventStatus
  /** 'rec' = live session / recording, 'lesson' = lesson opening. */
  kind?: 'rec' | 'lesson'
  upcoming?: boolean
  minutesUntil?: number
  passed?: boolean
}

export type ScheduleDay = {
  date: string
  label: string
  isToday: boolean
  lessons: ScheduleLesson[]
}

export interface ScienceFact {
  id: string
  subject: 'Химия' | 'Биология'
  emoji: string
  text: string
  gradient: string
  image: string
}

export const scienceFactInterval = 20

export interface ScienceMeme {
  id: string
  subject: 'Химия' | 'Биология'
  emoji: string
  setup: string
  punchline: string
  gradient: string
}

export const scienceMemeInterval = 16

export interface CourseReaction {
  id: string
  equation: string
  name: string
  lesson: string
  module?: string
  emoji: string
  gradient: string
  paragraph: string
}

export const courseReactionInterval = 14

export const quizTimeLimit = 20

export type QuizAnswer = { id: string; text: string; correct?: boolean }
export type QuizQuestion = { id: string; title: string; subject: string; answers: QuizAnswer[]; task?: TaskPayload; widgetKind?: 'quiz' | 'qod' }
