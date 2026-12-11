import type { CourseEdData } from '../pages/teacher/TeacherCourseEditorPage'

export function isScheduledDeletionBlocked(error: { code?: string; message?: string } | null) {
  return error?.code === '22023' && error.message === 'Scheduled lesson deletion requires schedule-aware coordinator'
}

const lessonRef = (lesson: CourseEdData['lessons'][number]) => lesson.persistedShortId ?? lesson.id

/** Insert a missing server item relative to an existing neighbor while keeping the draft order. */
function insertFromSource<T>(items: T[], source: readonly string[], value: T, key: (item: T) => string) {
  const position = source.indexOf(key(value))
  const after = new Set(source.slice(position + 1))
  const next = items.findIndex(item => after.has(key(item)))
  items.splice(next < 0 ? items.length : next, 0, value)
}

/** Keep every omitted server lesson after the teacher explicitly selects recovery. */
export function keepOmittedCourseLessons(server: CourseEdData, draft: CourseEdData, onlyRefs?: ReadonlySet<string>) {
  if (!draft.dbCourseId || server.dbCourseId !== draft.dbCourseId
    || server.heavyPending || server.metadataPending || draft.heavyPending || draft.metadataPending) return null

  const localIdByRef = new Map(draft.lessons.map(lesson => [lessonRef(lesson), lesson.id]))
  const localRefs = new Set(localIdByRef.keys())
  const localIds = new Set(draft.lessons.map(lesson => lesson.id))
  if (localRefs.size !== draft.lessons.length || localIds.size !== draft.lessons.length) return null
  const missing = server.lessons.filter(lesson => !localRefs.has(lessonRef(lesson)) && (!onlyRefs || onlyRefs.has(lessonRef(lesson))))
  if (!missing.length || missing.some(lesson => localIds.has(lesson.id))) return null

  const missingIds = new Set(missing.map(lesson => lesson.id))
  const modules = draft.modules.map(module => ({ ...module, lessonIds: [...module.lessonIds] }))
  const moduleOrder = server.modules.map(module => module.id)
  const restored = new Set<string>()
  for (const original of server.modules) {
    const ids = original.lessonIds.filter(id => missingIds.has(id))
    if (!ids.length) continue
    if (ids.some(id => restored.has(id))) return null
    ids.forEach(id => restored.add(id))
    const current = modules.find(module => module.id === original.id)
    if (!current) {
      insertFromSource(modules, moduleOrder, { ...original, lessonIds: ids }, module => module.id)
      continue
    }
    const anchors = original.lessonIds.map(id => localIdByRef.get(id) ?? id)
    for (const id of ids) insertFromSource(current.lessonIds, anchors, id, lessonId => lessonId)
  }
  if (restored.size !== missing.length) return null

  const lessons = [...draft.lessons]
  const lessonOrder = server.lessons.map(lessonRef)
  for (const lesson of missing) insertFromSource(lessons, lessonOrder, lesson, lessonRef)
  return { course: { ...draft, lessons, modules }, missing }
}
