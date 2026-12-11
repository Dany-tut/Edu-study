type RequestedLesson = { id: string; shortId: string; persisted: boolean }
type SavedLesson = { short_id: string; schedule_lessons: { id: string }[] }

export function checkCourseLessonRemoval(requested: readonly RequestedLesson[], saved: readonly SavedLesson[]) {
  const byRef = new Map(saved.map(lesson => [lesson.short_id, lesson.schedule_lessons]))
  if (requested.some(lesson => lesson.persisted && !byRef.has(lesson.shortId))) {
    return { status: 'unverified' } as const
  }
  const scheduledIds = requested.filter(lesson => (byRef.get(lesson.shortId)?.length ?? 0) > 0)
    .map(lesson => lesson.id)
  if (scheduledIds.length) return { status: 'scheduled', ids: scheduledIds } as const
  return { status: 'ready' } as const
}
