import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkCourseLessonRemoval } from '../src/lib/courseLessonRemoval.ts'
import { applyCourseDraftIntent, courseDraftIntent, openCourseRecovery, rebaseCourseAfterVideoUpdate } from '../src/lib/courseDraftRecovery.ts'
import * as tabA from '../src/lib/courseDurableDraft.ts?tab-a'
import * as tabB from '../src/lib/courseDurableDraft.ts?tab-b'

const request = [
  { id: 'local', shortId: 'new-lesson', persisted: false },
  { id: 'scheduled', shortId: 'lesson-a', persisted: true },
]
const scheduled = { short_id: 'lesson-a', schedule_lessons: [{ id: 'calendar-row' }] }
assert.deepEqual(checkCourseLessonRemoval(request, [scheduled]), { status: 'scheduled', ids: ['scheduled'] })
assert.deepEqual(checkCourseLessonRemoval(request, []), { status: 'unverified' })
assert.deepEqual(checkCourseLessonRemoval(request, [{ ...scheduled, schedule_lessons: [] }]), { status: 'ready' })
assert.deepEqual(checkCourseLessonRemoval([request[0]], []), { status: 'ready' })

const kv = new Map([['sb-test-auth-token', JSON.stringify({ user: { id: 'owner' } })]])
globalThis.localStorage = {
  get length() { return kv.size },
  key: index => [...kv.keys()][index] ?? null,
  getItem: key => kv.get(key) ?? null,
  setItem: (key, value) => kv.set(key, value),
  removeItem: key => kv.delete(key),
}

const stamp = '2026-12-11T00:00:00Z'
const course = { dbCourseId: 'c', serverStamp: stamp, lessons: [{ id: 'A1' }, { id: 'A2' }, { id: 'A3' }, { id: 'A4' }], modules: [] }
const makeDraft = (name, editedAt, revision, serverStamp = stamp) => ({
  ...course, title: name, serverStamp, editorRecovery: { revision, editedAt },
})
const a = makeDraft('Before pause', 100, 50)
const b = makeDraft('Edited in the other tab', 200, 2)
const draftKey = 'coursed.c.course'
tabA.writeDurableCourseDraft(draftKey, a)
tabB.writeDurableCourseDraft(draftKey, b)
tabA.writeDurableCourseDraft(draftKey, a)
tabA.clearDurableCourseDraft(draftKey)
assert.equal(tabB.readDurableCourseDraft(draftKey).title, b.title)
assert.equal(openCourseRecovery(a, b).course.title, b.title)
assert.equal(openCourseRecovery(b, a).course.title, b.title)
tabA.writeDurableCourseDraft(draftKey, makeDraft('Stale source', 300, 99, '2026-12-10T00:00:00Z'))
assert.equal(tabB.readDurableCourseDraft(draftKey).title, b.title)
tabB.clearDurableCourseDraft(draftKey)
assert.equal(tabA.readDurableCourseDraft(draftKey), null)

const local = { ...course, lessons: course.lessons.map(lesson => lesson.id === 'A2' ? { ...lesson, title: 'Edited after pause' } : lesson) }
const current = { ...course, lessons: [...course.lessons, { id: 'A5', title: 'Added elsewhere' }] }
const replay = applyCourseDraftIntent(current, local, courseDraftIntent(course, local))
assert.deepEqual(replay.lessons.map(lesson => lesson.id), ['A1', 'A2', 'A3', 'A4', 'A5'])
assert.equal(replay.lessons[1].title, 'Edited after pause')
const driveSource = { ...course, lessons: course.lessons.map(lesson => lesson.id === 'A2'
  ? { ...lesson, videoUrl: 'https://drive.google.com/file/d/video' } : lesson) }
const r2Fresh = { ...driveSource, serverStamp: '2026-12-11T00:01:00Z', lessons: driveSource.lessons.map(lesson => lesson.id === 'A2'
  ? { ...lesson, videoUrl: 'https://media.example.invalid/video.mp4' } : lesson) }
const homeworkDraft = { ...driveSource, lessons: driveSource.lessons.map(lesson => lesson.id === 'A2'
  ? { ...lesson, hwTitle: 'Edited homework' } : lesson) }
const rebased = rebaseCourseAfterVideoUpdate(driveSource, homeworkDraft, r2Fresh)
assert.equal(rebased.lessons[1].hwTitle, 'Edited homework')
assert.equal(rebased.lessons[1].videoUrl, r2Fresh.lessons[1].videoUrl)
assert.equal(rebased.serverStamp, driveSource.serverStamp, 'only the matched-read coordinator may advance CAS')
for (const sameField of [{ videoUrl: 'different' }, { chapterVariants: {} }, { timecodes: [] }, { transcript: {} }]) {
  const draft = { ...homeworkDraft, lessons: homeworkDraft.lessons.map(lesson => lesson.id === 'A2' ? { ...lesson, ...sameField } : lesson) }
  assert.equal(rebaseCourseAfterVideoUpdate(driveSource, draft, r2Fresh), null)
}
assert.equal(rebaseCourseAfterVideoUpdate(driveSource, { ...homeworkDraft, lessons: homeworkDraft.lessons.slice(1) }, r2Fresh), null)
assert.equal(rebaseCourseAfterVideoUpdate(driveSource, homeworkDraft, { ...r2Fresh, title: 'Other write' }), null)
assert.match(readFileSync('src/pages/teacher/TeacherCourseEditorPage.tsx', 'utf8'), /void removeLessons\(selectedIds\)/)
console.log('PASS course resume: protected calendar rows, newer draft survives old ACK, original A4 plus remote A5 and local edits')
