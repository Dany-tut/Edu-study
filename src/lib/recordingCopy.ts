import type { CourseEdData } from '../pages/teacher/TeacherCourseEditorPage'
import type { CourseContentSnapshot } from './courseContentDelta'
import { stampKey, type ConfirmedBaseline } from './courseConfirmedBaseline'
import { sameValue } from './courseContentPreservation'
import type { RecordingItem } from './recordingImports'
import { isDriveFileLink, r2CachedUrl } from './videoSource'

export type RecordingCopy = { lesson: string; from: string; to: string }
type CopyRow = Pick<RecordingItem, 'kind' | 'status' | 'lesson_short_id' | 'expected_old_url' | 'media_url'>

/** Only a completed single-file import proves that the two URLs are one recording.
 * A folder import can replace the recording with an entirely different file. */
export function recordingCopy(row: CopyRow | null, lesson: string | undefined, url: string | undefined): RecordingCopy | null {
  const from = row?.expected_old_url?.trim(), to = row?.media_url?.trim()
  if (!lesson || row?.lesson_short_id !== lesson || row.kind !== 'single' || row.status !== 'applied'
    || !from || !isDriveFileLink(from) || !to || !r2CachedUrl(to) || (url?.trim() !== from && url?.trim() !== to)) return null
  return { lesson, from, to }
}

export function copiedSource<T extends { source: string }>(value: T, from: string | undefined, to: string): T {
  return from && value?.source === from ? { ...value, source: to } : value
}

/** Keep the local changes, including unsaved fixes to slide titles. The caller
 * has already verified the server snapshot and both import endpoints. */
export function followRecordingCopy<T extends {
  videoUrl?: string; transcript?: { source: string }; chapterVariants?: { source: string }
}>(lesson: T, copy: RecordingCopy): T {
  return {
    ...lesson,
    videoUrl: copy.to,
    ...(lesson.transcript ? { transcript: copiedSource(lesson.transcript, copy.from, copy.to) } : {}),
    ...(lesson.chapterVariants ? { chapterVariants: copiedSource(lesson.chapterVariants, copy.from, copy.to) } : {}),
  }
}

type Baseline = ConfirmedBaseline<CourseContentSnapshot>

/** A 409 may also reflect an edit by another person. Check the complete roster,
 * versions and projected content before looking up the import receipt. */
export function singleCopyCandidate(before: Baseline, after: Baseline) {
  if (before.courseId !== after.courseId || before.ownerId !== after.ownerId
    || before.courseShortId !== after.courseShortId || before.token.scope.authEpoch !== after.token.scope.authEpoch
    || !sameValue(before.serialized.course, after.serialized.course)
    || !sameValue(before.serialized.modules, after.serialized.modules)
    || before.lessons.length !== after.lessons.length) return null
  const previous = new Map(before.lessons.map(l => [l.id, l]))
  const changed = after.lessons.filter(l => stampKey(previous.get(l.id)?.updatedAt) !== stampKey(l.updatedAt))
  if (changed.length !== 1) return null
  const { id, shortId } = changed[0]
  const old = before.serialized.lessons.find(l => l.id === id)
  const next = after.serialized.lessons.find(l => l.id === id)
  const from = old?.youtube_url, to = next?.youtube_url
  if (!old || !next || old.short_id !== shortId || next.short_id !== shortId
    || typeof from !== 'string' || typeof to !== 'string' || !isDriveFileLink(from) || !r2CachedUrl(to)) return null
  const normalized = before.serialized.lessons.map(row => row.id !== id ? row : {
    ...row, youtube_url: to, ...(row.chapter_variants ? {
      chapter_variants: copiedSource(row.chapter_variants as { source: string }, from, to),
    } : {}),
  })
  if (!sameValue(normalized, after.serialized.lessons)) return null
  return { id, shortId, from, to }
}

export function followCourseCopy(course: CourseEdData, copy: RecordingCopy): CourseEdData | null {
  const target = course.lessons.find(l => (l.persistedShortId ?? l.id) === copy.lesson)
  if (!target || (target.videoUrl !== copy.from && target.videoUrl !== copy.to)
    || (target.transcript && ![copy.from, copy.to].includes(target.transcript.source))
    || (target.chapterVariants && ![copy.from, copy.to].includes(target.chapterVariants.source))) return null
  return { ...course, lessons: course.lessons.map(l => l === target ? followRecordingCopy(l, copy) : l) }
}

/** Both an explicit conflict choice and a draft restored after reload overlay
 * local fields onto fresh data. Do not silently omit a previously attached
 * transcript when the URL alone came from the fresh lesson. */
export async function rebindDraftRecordings(
  local: CourseEdData, merged: CourseEdData, baseline: Baseline,
  verify: (id: string, ref: string, from: string, to: string) => Promise<RecordingCopy | null>,
) {
  let course = merged
  let copy: RecordingCopy | undefined
  for (const item of local.lessons) {
    const from = item.videoUrl
    if (!from || (item.transcript?.source !== from && item.chapterVariants?.source !== from)) continue
    const ref = item.persistedShortId ?? item.id
    const target = course.lessons.find(l => (l.persistedShortId ?? l.id) === ref)
    if (!target || target.videoUrl === from || (target.transcript?.source !== from && target.chapterVariants?.source !== from)) continue
    const id = baseline.lessons.find(l => l.shortId === ref)?.id
    if (!id || !target.videoUrl || !isDriveFileLink(from) || !r2CachedUrl(target.videoUrl)) return null
    const proof = await verify(id, ref, from, target.videoUrl)
    if (!proof || proof.lesson !== ref || proof.from !== from || proof.to !== target.videoUrl) return null
    const moved = followCourseCopy(course, proof)
    if (!moved) return null
    copy = proof
    course = moved
  }
  return { course, copy }
}
