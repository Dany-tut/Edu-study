import { clearCourseEditorSession, courseEditorOwner, readCourseEditorSession, writeCourseEditorSession } from '../lib/courseEditorStorage'
import { invalidateCourseNavigation } from '../lib/courseNavigationIntent'
import { studentIdFromTeacherHash } from '../lib/teacherStudentRoute'
import { useDeskStore } from './deskStore'
import { create } from 'zustand'
import { alertDialog, confirmDialog } from '../components/ConfirmHost'
import { t } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { LOAD_FIXTURE, fixtureTasks } from '../lib/loadFixture'

export type TeacherPage = 'home' | 'groups' | 'homework' | 'homework-create' | 'homework-review' | 'hard-review' | 'lesson-editor' | 'gradebook' | 'constructor' | 'student' | 'course-editor' | 'cards-editor' | 'storage' | 'admin' | 'profile-settings' | 'payment' | 'finances' | 'parent-reports' | 'storefront'

export type StudentTrainerStats = {
  doneCount: number
  wrongCount: number
  totalCount: number
  favCount: number
  todayCorrect: number
  todayWrong: number
  subject: string
  savedAt: number
}

export type TeacherTask = {
  id: string
  typeId: string | null
  typeLabel: string | null
  typeBg: string | null
  typeColor: string | null
  title: string
  date: string
  time: string
  comment: string
  done: boolean
  /** Карточка ученика, о которой задача (students.id). Клик по задаче ведёт в неё. */
  studentId?: string | null
  /** Её группа — нужна, чтобы открыть карточку (openStudentDashboard). */
  groupId?: string | null
}

// ── teacher_tasks row ⇄ TeacherTask mapping ──────────────────────────────────
// The DB uses snake_case columns (and quotes "time"/"date" as they are reserved
// words); the store keeps the camelCase shape the widgets already consume.
type TaskRow = {
  id: string
  type_id: string | null
  type_label: string | null
  type_bg: string | null
  type_color: string | null
  title: string | null
  date: string | null
  time: string | null
  comment: string | null
  done: boolean | null
  student_id?: string | null
  group_id?: string | null
}
function rowToTask(r: TaskRow): TeacherTask {
  return {
    id: r.id,
    typeId: r.type_id,
    typeLabel: r.type_label,
    typeBg: r.type_bg,
    typeColor: r.type_color,
    title: r.title ?? '',
    date: r.date ?? '',
    time: r.time ?? '',
    comment: r.comment ?? '',
    done: r.done ?? false,
    studentId: r.student_id ?? null,
    groupId: r.group_id ?? null,
  }
}
function taskToRow(t: Partial<TeacherTask>): Record<string, unknown> {
  const row: Record<string, unknown> = {}
  if ('typeId' in t)    row.type_id    = t.typeId
  if ('typeLabel' in t) row.type_label = t.typeLabel
  if ('typeBg' in t)    row.type_bg    = t.typeBg
  if ('typeColor' in t) row.type_color = t.typeColor
  if ('title' in t)     row.title      = t.title
  if ('date' in t)      row.date       = t.date
  if ('time' in t)      row.time       = t.time
  if ('comment' in t)   row.comment    = t.comment
  if ('done' in t)      row.done       = t.done
  // Ссылку на карточку пишем ТОЛЬКО когда она есть: у обычной задачи ключей нет
  // вовсе, и строка уходит в базу без этих колонок.
  if ('studentId' in t) row.student_id = t.studentId
  if ('groupId' in t)   row.group_id   = t.groupId
  return row
}

type TeacherStore = {
  activePage: TeacherPage
  pendingGroupForm: 'group' | 'student' | null
  openGroupForm: (form: 'group' | 'student') => void
  clearPendingGroupForm: () => void
  setActivePage: (page: TeacherPage) => void
  // One-shot: when navigating to gradebook from a reminder, pre-open a specific lesson.
  pendingGradebookLessonId: string | null
  openGradebook: (scheduleId?: string) => void
  clearPendingGradebookLesson: () => void
  // Course editor — JSON-serialized course data passed between constructor and editor pages
  courseEditorEntry: number
  editingCourseJson: string | null
  editingCourseOwner: string | null
  openDeskEditor: () => void
  openCourseEditor: (courseJson: string) => void
  courseEditedJson: string | null
  setCourseEdited: (json: string | null) => void
  // Редактор набора карточек — своя страница, как у курса. Между витриной
  // «Материалов» и ею едет JSON {group, focus}: та же дорога, что у курса.
  editingCardsJson: string | null
  openCardsEditor: (payloadJson: string) => void
  setCardsEdited: (json: string | null) => void
  // True while a page's fixed "docked twin" header occupies the topbar line —
  // the top-right widget slot hides so the docked controls aren't covered.
  headerDocked: boolean
  setHeaderDocked: (docked: boolean) => void
  editingScheduleId: string | null
  openLessonEditor: (scheduleId: string | null) => void
  // One-shot signal: open the Constructor straight into a creator view.
  // The Constructor page consumes it on mount, then calls clearConstructorIntent.
  constructorIntent: 'course' | 'trainer' | 'widget' | null
  openConstructor: (mode: 'course' | 'trainer' | 'widget') => void
  clearConstructorIntent: () => void
  // Incremented when the user clicks "Конструктор" nav while already on the constructor page.
  // The constructor page listens to this to auto-save draft and return to the list.
  constructorBackTick: number
  triggerConstructorBack: () => void
  editTaskIntent: number | null
  openConstructorEditTask: (taskId: number) => void
  clearEditTaskIntent: () => void
  reviewingHwId: string | null
  reviewingStudentId: string | null
  reviewReturnPage: TeacherPage
  openHomeworkReview: (hwId: string, studentId?: string, returnPage?: TeacherPage) => void
  // Homework composer: null id = create new, set id = edit existing.
  editingHomeworkId: string | null
  // Optional student to pre-scope a fresh "ДЗ допом" to (consumed by the composer on mount).
  hwPresetStudentId: string | null
  openHomeworkCreate: (presetStudentId?: string) => void
  clearHwPreset: () => void
  openHomeworkEdit: (hwId: string) => void
  // Full-screen hard-submission review (lesson_progress id).
  reviewingHardId: string | null
  openHardReview: (hardId: string) => void
  reviewIdx: number
  setReviewIdx: (idx: number) => void
  selectedGroupId: string | null
  setSelectedGroupId: (id: string | null) => void
  selectedStudentId: string | null
  setSelectedStudentId: (id: string | null) => void
  openStudentDashboard: (studentId: string, groupId: string | null) => void
  tasks: TeacherTask[]
  tasksLoaded: boolean
  loadTasks: () => Promise<void>
  addTask: (task: Omit<TeacherTask, 'id' | 'done'>) => Promise<{ error: string | null }>
  updateTask: (id: string, task: Omit<TeacherTask, 'id' | 'done'>) => Promise<{ error: string | null }>
  toggleTask: (id: string) => void
  removeTask: (id: string) => void
  studentTrainerStats: StudentTrainerStats | null
  saveStudentTrainerStats: (stats: Omit<StudentTrainerStats, 'savedAt'>) => void
}

// Standalone pages that can be restored purely from their URL hash (no extra
// context needed). Every entry here round-trips through PAGE_TO_HASH so a refresh
// lands the teacher back on the same section — including admin/finances/storage.
export const HASH_TO_PAGE: Record<string, TeacherPage> = {
  '#/teacher':             'home',
  '#/teacher/groups':      'groups',
  '#/teacher/homework':    'gradebook',
  '#/teacher/gradebook':   'gradebook',
  '#/teacher/constructor': 'constructor',
  '#/teacher/finances':    'finances',
  '#/teacher/storage':     'storage',
  '#/teacher/admin':       'admin',
  '#/teacher/profile':     'profile-settings',
  '#/teacher/payment':     'payment',
  '#/teacher/reports':     'parent-reports',
  '#/teacher/storefront':  'storefront',
}
export const PAGE_TO_HASH: Record<string, string> = Object.fromEntries(
  Object.entries(HASH_TO_PAGE).map(([hash, page]) => [page, hash])
)

// The course editor is a sub-page with no URL hash of its own. To survive a page
// refresh (so the teacher lands back in the course/lesson they were editing) we
// stash the live course JSON in sessionStorage while the editor is open.
function readEditorSession(): string | null {
  return readCourseEditorSession(courseEditorOwner())
}
function clearEditorSession() {
  clearCourseEditorSession(courseEditorOwner())
}

// То же самое для редактора набора карточек: пока он открыт, его черновик
// лежит в sessionStorage, и F5 возвращает учителя в тот же набор, а не на
// витрину с потерянной правкой.
const CARDS_SESSION_KEY = 'cards-session'
function readCardsSession(): string | null {
  try { return sessionStorage.getItem(CARDS_SESSION_KEY) } catch { return null }
}
function clearCardsSession() {
  try { sessionStorage.removeItem(CARDS_SESSION_KEY) } catch { /* unavailable — non-fatal */ }
}

// Per-tab navigation snapshot. Context-heavy sub-pages (HW
// review, HW composer, hard review, lesson editor) have no URL hash of their own,
// so on refresh we restore both the page AND the ids those pages need to re-fetch.
// sessionStorage is per-tab, so a fresh tab / deep-link starts clean and honours
// the URL hash instead.
const NAV_SESSION_KEY = import.meta.env.DEV && typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/journal-stand'
  ? 'teacher-nav-journal-stand' : 'teacher-nav'
type NavSnapshot = {
  page: TeacherPage
  selectedGroupId: string | null
  selectedStudentId: string | null
  reviewingHwId: string | null
  reviewingStudentId?: string | null
  reviewReturnPage?: TeacherPage
  reviewingHardId: string | null
  editingHomeworkId: string | null
  hwPresetStudentId: string | null
  editingScheduleId: string | null
}
function readNav(): NavSnapshot | null {
  try { const raw = sessionStorage.getItem(NAV_SESSION_KEY); return raw ? JSON.parse(raw) as NavSnapshot : null } catch { return null }
}
function writeNav(s: TeacherStore) {
  try {
    sessionStorage.setItem(NAV_SESSION_KEY, JSON.stringify({
      page: s.activePage,
      selectedGroupId: s.selectedGroupId,
      selectedStudentId: s.selectedStudentId,
      reviewingHwId: s.reviewingHwId,
      reviewingStudentId: s.reviewingStudentId,
      reviewReturnPage: s.reviewReturnPage,
      reviewingHardId: s.reviewingHardId,
      editingHomeworkId: s.editingHomeworkId,
      hwPresetStudentId: s.hwPresetStudentId,
      editingScheduleId: s.editingScheduleId,
    } satisfies NavSnapshot))
  } catch { /* unavailable — non-fatal */ }
}

const _nav = readNav()
const linkedStudent = studentIdFromTeacherHash(window.location.hash)

function initialPage(): TeacherPage {
  if (linkedStudent) return 'student'
  if (readEditorSession()) return 'course-editor'
  if (readCardsSession()) return 'cards-editor'
  // The per-tab snapshot is the freshest record of where this tab was.
  // (course-editor is owned by the editor session above, so ignore it here.)
  if (_nav?.page && _nav.page !== 'course-editor' && _nav.page !== 'cards-editor') return _nav.page === 'homework' ? 'gradebook' : _nav.page
  return HASH_TO_PAGE[window.location.hash] ?? 'home'
}

// ── Сторож ухода ────────────────────────────────────────────────────────────
// Переход по меню идёт через setActivePage и молча гасит черновик редактора;
// beforeunload его не видит — вкладка-то не закрывается. Редактор с
// несохранённой работой ставит сюда проверку, и уход спрашивает подтверждение.
// Возвращает true, если терять есть что.
let leaveGuard: (() => boolean) | null = null
export function setLeaveGuard(fn: (() => boolean) | null) { leaveGuard = fn }
/** Уйти, если терять нечего; иначе спросить окном приложения (не системным
 *  confirm — тот рисует ОС чужим шрифтом поверх тёмной темы). */
export function whenMayLeave(go: () => void) {
  if (!leaveGuard || !leaveGuard()) { go(); return }
  void confirmDialog({
    title: t('Уйти без сохранения?'),
    message: t('Несохранённые изменения пропадут.'),
    confirmLabel: t('Уйти'), tone: 'danger',
  }).then(ok => { if (ok) { leaveGuard = null; go() } })
}

export const useTeacher = create<TeacherStore>(set => ({
  activePage: initialPage(),
  pendingGroupForm: null,
  openGroupForm: form => whenMayLeave(() => {
    clearEditorSession(); clearCardsSession()
    set({ activePage: 'groups', pendingGroupForm: form, headerDocked: false })
  }),
  clearPendingGroupForm: () => set({ pendingGroupForm: null }),
  setActivePage: page => whenMayLeave(() => {
    clearEditorSession(); clearCardsSession()
    set({
      activePage: page === 'homework' ? 'gradebook' : page, headerDocked: false, pendingGroupForm: null,
      ...(page === 'lesson-editor' ? { editingScheduleId: null } : {}),
      ...(page === 'homework-create' ? { editingHomeworkId: null, hwPresetStudentId: null } : {}),
    })
  }),
  pendingGradebookLessonId: null,
  openGradebook: scheduleId => whenMayLeave(() => { clearEditorSession(); clearCardsSession(); set({ activePage: 'gradebook', headerDocked: false, pendingGradebookLessonId: scheduleId ?? null }) }),
  clearPendingGradebookLesson: () => set({ pendingGradebookLessonId: null }),
  courseEditorEntry: 0,
  editingCourseJson: readEditorSession(),
  editingCourseOwner: courseEditorOwner(),
  openDeskEditor: () => whenMayLeave(() => {
    clearEditorSession(); clearCardsSession()
    set({ activePage: 'home', headerDocked: false, pendingGroupForm: null })
    useDeskStore.getState().setEditMode(true)
  }),
  openCourseEditor: courseJson => {
    const owner = courseEditorOwner()
    whenMayLeave(() => {
      if (courseEditorOwner() !== owner) return
      clearCardsSession()
      writeCourseEditorSession(owner, courseJson)
      set(state => ({ courseEditorEntry: state.courseEditorEntry + 1, editingCourseJson: courseJson, editingCourseOwner: owner, activePage: 'course-editor', headerDocked: false }))
    })
  },
  editingCardsJson: readCardsSession(),
  openCardsEditor: payloadJson => {
    clearEditorSession()
    try { sessionStorage.setItem(CARDS_SESSION_KEY, payloadJson) } catch { /* non-fatal */ }
    set({ editingCardsJson: payloadJson, activePage: 'cards-editor', headerDocked: false })
  },
  setCardsEdited: json => {
    // Черновик живёт в сессии, пока редактор открыт: F5 не должен стирать
    // набранные карточки. `null` — выход из редактора.
    if (json === null) clearCardsSession()
    else { try { sessionStorage.setItem(CARDS_SESSION_KEY, json) } catch { /* non-fatal */ } }
    set({ editingCardsJson: json })
  },
  courseEditedJson: null,
  setCourseEdited: json => set({ courseEditedJson: json }),
  headerDocked: false,
  setHeaderDocked: docked => set({ headerDocked: docked }),
  editingScheduleId: _nav?.editingScheduleId ?? null,
  openLessonEditor: scheduleId => whenMayLeave(() => { clearEditorSession(); clearCardsSession(); set({ editingScheduleId: scheduleId, activePage: 'lesson-editor', headerDocked: false }) }),
  constructorIntent: null,
  openConstructor: mode => whenMayLeave(() => { clearEditorSession(); clearCardsSession(); set({ activePage: 'constructor', constructorIntent: mode, headerDocked: false }) }),
  clearConstructorIntent: () => set({ constructorIntent: null }),
  constructorBackTick: 0,
  triggerConstructorBack: () => set(s => ({ constructorBackTick: s.constructorBackTick + 1 })),
  editTaskIntent: null,
  openConstructorEditTask: taskId => set({ activePage: 'constructor', editTaskIntent: taskId, constructorIntent: 'trainer', headerDocked: false }),
  clearEditTaskIntent: () => set({ editTaskIntent: null }),
  reviewingHwId: _nav?.reviewingHwId ?? null,
  reviewingStudentId: _nav?.reviewingStudentId ?? null,
  reviewReturnPage: (_nav?.reviewReturnPage === 'homework' ? 'gradebook' : _nav?.reviewReturnPage) ?? 'gradebook',
  openHomeworkReview: (hwId, studentId, returnPage = 'gradebook') => set({ reviewingHwId: hwId, reviewingStudentId: studentId ?? null, reviewReturnPage:returnPage, activePage: 'homework-review', reviewIdx: 0, headerDocked: false }),
  editingHomeworkId: _nav?.editingHomeworkId ?? null,
  hwPresetStudentId: _nav?.hwPresetStudentId ?? null,
  openHomeworkCreate: presetStudentId => whenMayLeave(() => { clearEditorSession(); clearCardsSession(); set({ activePage: 'homework-create', editingHomeworkId: null, hwPresetStudentId: presetStudentId ?? null, headerDocked: false }) }),
  clearHwPreset: () => set({ hwPresetStudentId: null }),
  openHomeworkEdit: hwId => set({ activePage: 'homework-create', editingHomeworkId: hwId, hwPresetStudentId: null, headerDocked: false }),
  reviewingHardId: _nav?.reviewingHardId ?? null,
  openHardReview: hardId => set({ reviewingHardId: hardId, activePage: 'hard-review', headerDocked: false }),
  reviewIdx: 0,
  setReviewIdx: idx => set({ reviewIdx: idx }),
  selectedGroupId: linkedStudent ? null : _nav?.selectedGroupId ?? null,
  setSelectedGroupId: id => set({ selectedGroupId: id }),
  selectedStudentId: linkedStudent ?? _nav?.selectedStudentId ?? null,
  setSelectedStudentId: id => set({ selectedStudentId: id }),
  openStudentDashboard: (studentId, groupId) => set({ activePage: 'student', selectedStudentId: studentId, selectedGroupId: groupId, headerDocked: false }),
  // Tasks are per-teacher and persisted in the `teacher_tasks` table, scoped by
  // owner (created_by = auth.uid()) via RLS. loadTasks() hydrates them once the
  // teacher cabinet mounts; the mutators write through to the DB optimistically.
  tasks: [],
  tasksLoaded: false,
  loadTasks: async () => {
    if (LOAD_FIXTURE) { set({ tasks: fixtureTasks(LOAD_FIXTURE), tasksLoaded: true }); return }
    const { data, error } = await supabase
      .from('teacher_tasks')
      .select('id, type_id, type_label, type_bg, type_color, title, date, time, comment, done, student_id, group_id')
      .order('created_at', { ascending: true })
    // Сбой сети не равен «задач нет»: уже показанный список не затираем.
    if (error) { console.warn('loadTasks failed', error.message); set({ tasksLoaded: true }); return }
    set({ tasks: (data ?? []).map(rowToTask), tasksLoaded: true })
  },
  addTask: async task => {
    const id = crypto.randomUUID()
    try {
      const { data, error } = await supabase.from('teacher_tasks')
        .insert({ id, ...taskToRow({ ...task, id, done: false }) }).select('*').single()
      if (error) return { error: error.message }
      set(s => ({ tasks: [...s.tasks.filter(t => t.id !== id), rowToTask(data)] }))
      return { error: null }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  },
  updateTask: async (id, task) => {
    try {
      const { data, error } = await supabase.from('teacher_tasks')
        .update(taskToRow(task)).eq('id', id).select('*').single()
      if (error) return { error: error.message }
      set(s => ({ tasks: s.tasks.map(t => t.id === id ? rowToTask(data) : t) }))
      return { error: null }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  },
  // Оптимистично: экран меняется сразу. Если запись не прошла — возвращаем
  // как было и говорим об этом, иначе после перезагрузки задача «оживала».
  toggleTask: id => {
    const next = !useTeacher.getState().tasks.find(t => t.id === id)?.done
    set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, done: next } : t) }))
    const fail = (message: string) => {
      console.warn('toggleTask persist failed', message)
      set(s => ({ tasks: s.tasks.map(t => t.id === id ? { ...t, done: !next } : t) }))
      void alertDialog({ title: t('Не удалось сохранить задачу'), message: t('Проверьте интернет и повторите попытку.') })
    }
    supabase.from('teacher_tasks').update({ done: next }).eq('id', id)
      .then(({ error }) => { if (error) fail(error.message) }, (error: unknown) => fail(String(error)))
  },
  removeTask: id => {
    const before = useTeacher.getState().tasks
    const removed = before.find(t => t.id === id)
    const index = before.findIndex(t => t.id === id)
    set(s => ({ tasks: s.tasks.filter(t => t.id !== id) }))
    const fail = (message: string) => {
      console.warn('removeTask persist failed', message)
      if (removed) set(s => s.tasks.some(t => t.id === id) ? s : { tasks: [...s.tasks.slice(0, index), removed, ...s.tasks.slice(index)] })
      void alertDialog({ title: t('Не удалось сохранить задачу'), message: t('Проверьте интернет и повторите попытку.') })
    }
    supabase.from('teacher_tasks').delete().eq('id', id)
      .then(({ error }) => { if (error) fail(error.message) }, (error: unknown) => fail(String(error)))
  },
  studentTrainerStats: null,
  saveStudentTrainerStats: stats => set({ studentTrainerStats: { ...stats, savedAt: Date.now() } }),
}))

// Persist the navigation snapshot on every state change so a refresh restores the
// exact section the teacher was on (admin, finances, a student dashboard, …).
useTeacher.subscribe((state, previous) => {
  if (state.activePage !== previous.activePage || state.courseEditorEntry !== previous.courseEditorEntry ||
      state.editingScheduleId !== previous.editingScheduleId) invalidateCourseNavigation()
  writeNav(state)
})
