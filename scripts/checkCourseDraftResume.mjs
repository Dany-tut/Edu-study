import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { courseRosterChange } from '../src/lib/courseRosterDiagnostics.ts'
import { applyCourseDraftIntent, courseDraftIntent, openCourseRecovery, rebaseCourseAfterVideoUpdate } from '../src/lib/courseDraftRecovery.ts'
import * as tabA from '../src/lib/courseDurableDraft.ts?tab-a'
import * as tabB from '../src/lib/courseDurableDraft.ts?tab-b'


const serverRefs = ['lesson-a', 'lesson-b', 'lesson-c', 'lesson-d']
const draftRefs = ['lesson-a', 'lesson-c', 'lesson-d']
const wireRefs = ['lesson-a', 'lesson-d']
assert.deepEqual(courseRosterChange(serverRefs, draftRefs).removed_refs, ['lesson-b'])
assert.deepEqual(courseRosterChange(draftRefs, wireRefs).removed_refs, ['lesson-c'])
assert.equal(courseRosterChange(wireRefs, [...wireRefs].reverse()), null)
assert.equal(courseRosterChange(wireRefs, [...wireRefs, 'lesson-a']).duplicate_count, 1)
const bulkDiff = courseRosterChange(['private@example.com', ...Array.from({ length: 40 }, (_, i) => `lesson-${i}`)], [])
assert.equal(bulkDiff.removed_count, 41)
assert.equal(bulkDiff.removed_refs.length, 30)
assert.equal(bulkDiff.removed_refs.includes('private@example.com'), false)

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
tabA.discardDurableCourseDraft(draftKey)
assert.equal(tabB.readDurableCourseDraft(draftKey).title, b.title)
tabA.writeDurableCourseDraft(draftKey, a)
tabA.clearDurableCourseDraft(draftKey)
assert.equal(tabB.readDurableCourseDraft(draftKey).title, b.title)
assert.equal(openCourseRecovery(a, b).course.title, b.title)
assert.equal(openCourseRecovery(b, a).course.title, b.title)
tabA.writeDurableCourseDraft(draftKey, makeDraft('Stale source', 300, 99, '2026-12-10T00:00:00Z'))
assert.equal(tabB.readDurableCourseDraft(draftKey).title, b.title)
tabB.clearDurableCourseDraft(draftKey)
assert.equal(tabA.readDurableCourseDraft(draftKey), null)

const beforeDiscard = Date.now() - 10
tabA.writeDurableCourseDraft(draftKey, makeDraft('Discarded', beforeDiscard, 1))
assert.equal(tabB.readDurableCourseDraft(draftKey).title, 'Discarded')
tabB.discardDurableCourseDraft(draftKey)
const discardedAt = Number(kv.get('iskra:course-draft-discarded:owner:' + draftKey))
tabA.writeDurableCourseDraft(draftKey, makeDraft('Old tab replays discarded edit', beforeDiscard, 1))
assert.equal(tabB.readDurableCourseDraft(draftKey), null)
const now = Date.now
try {
  Date.now = () => discardedAt + 1
  tabA.writeDurableCourseDraft(draftKey, makeDraft('Fresh edit in an already open tab', discardedAt + 1, 2))
  assert.equal(tabB.readDurableCourseDraft(draftKey).title, 'Fresh edit in an already open tab')
} finally {
  Date.now = now
}

// A tab opened from its session draft never read the durable copy. «Взять из
// базы» still drops that copy when it is not newer than the tab's own edit, so a
// reload does not raise the same conflict again; a newer copy of another tab stays.
{
  const realNow = Date.now
  try {
    Date.now = () => discardedAt + 100
    tabA.writeDurableCourseDraft(draftKey, makeDraft('Same work, unseen by the discarding tab', discardedAt + 100, 3))
    tabB.discardDurableCourseDraft(draftKey, 'owner', discardedAt + 50)
    assert.equal(tabA.readDurableCourseDraft(draftKey)?.title, 'Same work, unseen by the discarding tab')
    Date.now = () => discardedAt + 200
    tabB.discardDurableCourseDraft(draftKey, 'owner', discardedAt + 150)
    assert.equal(kv.has('iskra:course-draft:owner:' + draftKey), false)
  } finally {
    Date.now = realNow
  }
}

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
assert.match(readFileSync('src/pages/teacher/TeacherCourseEditorPage.tsx', 'utf8'), /void removeLessons\(selectedIds, 'bulk'\)/)
console.log('PASS course resume: protected calendar rows, newer draft survives old ACK, independent edits and bounded roster diagnostics')
