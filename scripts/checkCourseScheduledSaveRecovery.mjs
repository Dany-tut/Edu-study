import assert from 'node:assert/strict'
import { courseAtomicRows } from '../src/lib/courseAtomicRows.ts'
import { isScheduledDeletionBlocked, keepOmittedCourseLessons } from '../src/lib/courseScheduledSaveRecovery.ts'

const affected = { id: 'a', persistedShortId: 'a', title: 'Урок с проведённым занятием', scheduledDate: '2026-12-06', theory: 'Серверный конспект' }
const edited = { id: 'b', title: 'Соседний урок', theory: 'Исходный текст' }
const existing = { id: 'c', persistedShortId: 'c', title: 'Второй сохранённый модуль' }
const server = {
  id: 'course', dbCourseId: 'course',
  lessons: [affected, edited, existing],
  modules: [
    { id: 'm1', label: 'Исходный модуль', expanded: false, lessonIds: ['a', 'b'] },
    { id: 'm2', label: 'Второй модуль', expanded: true, lessonIds: ['c'] },
  ],
}
const draft = {
  ...server, title: 'Изменённое название курса',
  lessons: [{ ...edited, id: 'local-b', persistedShortId: 'b', theory: 'Несохранённые правки' }],
  modules: [{ ...server.modules[0], label: 'Новое название модуля', lessonIds: ['local-b'] }],
}
const restored = keepOmittedCourseLessons(server, draft)
assert.deepEqual(restored.missing.map(row => row.id), ['a', 'c'])
assert.deepEqual(restored.course.lessons, [affected, draft.lessons[0], existing])
assert.deepEqual(restored.course.modules, [
  { ...draft.modules[0], lessonIds: ['a', 'local-b'] },
  server.modules[1],
])
const wire = courseAtomicRows(restored.course, 'db-course', restored.course.modules, { m1: 'db-m1', m2: 'db-m2' }).lessonRows
assert.deepEqual(wire.map(row => row.short_id), ['a', 'b', 'c'])
assert.equal(wire[0].scheduled_date, affected.scheduledDate)
assert.equal(wire[2].module_id, 'db-m2')
assert.match(JSON.stringify(wire[1].content), /Несохранённые правки/)
assert.equal(restored.course.title, draft.title)
assert.deepEqual(draft.modules[0].lessonIds, ['local-b'])
assert.equal(keepOmittedCourseLessons(server, restored.course), null)
const archivedOnly = keepOmittedCourseLessons(server, draft, new Set(['a']))
assert.deepEqual(archivedOnly.missing.map(row => row.id), ['a'])
assert.deepEqual(archivedOnly.course.lessons, [affected, draft.lessons[0]])
assert.equal(keepOmittedCourseLessons(server, { ...draft, dbCourseId: 'different' }), null)
assert.equal(keepOmittedCourseLessons({ ...server, heavyPending: true }, draft), null)
assert.equal(keepOmittedCourseLessons({ ...server, modules: [] }, draft), null)
assert.equal(keepOmittedCourseLessons(server, {
  ...draft, lessons: [{ ...draft.lessons[0], id: 'a' }],
}), null)
const message = 'Scheduled lesson deletion requires schedule-aware coordinator'
assert.equal(isScheduledDeletionBlocked({ code: '22023', message }), true)
assert.equal(isScheduledDeletionBlocked({ code: '22023', message: 'Invalid request' }), false)
assert.equal(isScheduledDeletionBlocked({ code: '23514', message }), false)
console.log('Schedule-blocked save: server lessons and modules restored, local edits retained')
