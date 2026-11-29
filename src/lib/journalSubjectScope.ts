import { studentPeople, personRosterRows } from './studentPersonRoster'
import type { CourseJournalData } from './courseJournal'
import type { WorkSlot } from '../components/teacher/journalStand/studentWorks'

/** Filter the data as well as the label: unrelated subject cells must not remain. */
export function journalSubjectSlots(data: CourseJournalData, slots: WorkSlot[], subject: string): WorkSlot[] {
  if (!subject) return slots
  const courses = new Map(data.courses.map(course => [course.id, course.subject]))
  const groups = new Map(data.groups.map(group => [group.id, group.subject]))
  return slots.flatMap(slot => {
    if (courses.has(slot.course)) return courses.get(slot.course) === subject ? [slot] : []
    if (slot.lesson?.events.length) {
      const events = slot.lesson.events.filter(event => (event.subject || groups.get(event.group_id ?? '')) === subject)
      return events.length ? [{ ...slot, lesson: { ...slot.lesson, events } }] : []
    }
    return slot.group && groups.get(slot.group) === subject ? [slot] : []
  })
}

/** Keep person deduplication inside the selected group, before choosing a row. */
export function journalPersonRows<T extends { student: import('../data/teacherMockData').Student }>(roster: readonly T[], groups: CourseJournalData['groups'], groupId: string | null, subject: string) {
  const scoped = groupId === null ? roster : roster.filter(entry => entry.student.groupId === groupId)
  const people = studentPeople(scoped.map(entry => entry.student), groups)
  const rows = new Set(personRosterRows(people, subject).map(student => student.id))
  return { entries: scoped.filter(entry => rows.has(entry.student.id)), personByRow: new Map(people.flatMap(person => person.cards.map(card => [card.id, person] as const))) }
}
