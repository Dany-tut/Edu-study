import type { Subject } from '../data/mockData'
import { splitHwRef } from './extraHomework'
import type { StudentDiaryEntry } from './studentDiary'
import { isCourseModuleLocked } from './moduleAccess'

type Navigation = {
  setActiveSubject: (id: string) => void
  setActiveModule: (id: number) => void
  openLesson: (id: string) => void
  openHomeworkForLesson: (id: string, target?: 'basic' | 'hard') => void
}

/** The home widgets and Telegram use the same course, module and assignment. */
export function openStudentWork(entry: Pick<StudentDiaryEntry, 'id' | 'course' | 'moduleOrder' | 'lesson' | 'extraId'>, navigation: Navigation, view: 'lesson' | 'work' = 'work') {
  navigation.setActiveSubject(entry.course.id)
  const module = entry.course.modules[entry.moduleOrder]
  if (module) navigation.setActiveModule(module.id)
  if (view === 'lesson' || (entry.lesson.kind === 'test' && !entry.extraId)) navigation.openLesson(entry.lesson.id)
  else {
    const hard = entry.id.endsWith('-hard')
    navigation.openHomeworkForLesson(hard ? entry.id.slice(0, -5) : entry.id, hard ? 'hard' : undefined)
  }
}

/** Resolve only inside the current student's loaded courses, never the global lesson cache. */
export function studentWorkFromLink(subjects: Subject[], ref: string, studentId?: string | null) {
  const clean = ref.endsWith('-hard') ? ref.slice(0, -5) : ref
  const { lessonId, extraId } = splitHwRef(clean)
  for (const course of subjects) {
    if (studentId && course.ownerStudentId && course.ownerStudentId !== studentId
      && !course.attendanceStudentIds?.includes(studentId)) continue
    for (const [moduleOrder, module] of course.modules.entries()) {
      if (isCourseModuleLocked(course, moduleOrder)) continue
      const lesson = module.lessons.find(item => item.id === lessonId)
      if (!lesson || lesson.status === 'locked') continue
      return { id: ref, course, moduleOrder, lesson, extraId: extraId ?? undefined }
    }
  }
  return null
}
