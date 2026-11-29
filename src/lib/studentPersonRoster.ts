import type { Group, Student } from '../data/teacherMockData'
import { normalizeStudentSubject, normalizeStudentSubjects } from './studentSubject'

/** Display identity only: namesakes without a shared identity stay separate. */
export function rosterPersonKey(student: Pick<Student, 'id' | 'personId' | 'authUserId'>): string {
  return student.personId ? `person:${student.personId}` : student.authUserId ? `auth:${student.authUserId}` : `row:${student.id}`
}

export type StudentDirection = {
  subject: string
  level: string
  student: Student
  group?: Group
  desiredScore: number | null
}
export type StudentPerson = { key: string; student: Student; cards: Student[]; directions: StudentDirection[] }

/** Never change stored enrolments. Keep their IDs for attendance and mutations. */
export function studentPeople(students: readonly Student[], groups: readonly Group[]): StudentPerson[] {
  const groupById = new Map(groups.map(group => [group.id, group]))
  const byPerson = new Map<string, StudentPerson>()
  for (const student of students) {
    const key = rosterPersonKey(student)
    let person = byPerson.get(key)
    if (!person) { person = { key, student, cards: [], directions: [] }; byPerson.set(key, person) }
    person.cards.push(student)
    const group = groupById.get(student.groupId)
    const subjects = normalizeStudentSubjects([group?.subject, ...(group?.tracks ?? []).map(track => track.subject), ...(student.subjects ?? []), student.subject])
    for (const subject of subjects) {
      const ownsSubject = normalizeStudentSubject(group?.subject) === subject
      const legacyTrack = group?.tracks?.find(track => normalizeStudentSubject(track.subject) === subject)
      const existing = person.directions.findIndex(direction => direction.subject === subject)
      const direction: StudentDirection = {
        subject,
        level: ownsSubject ? group?.level ?? '' : legacyTrack?.level ?? '',
        student,
        group: ownsSubject || legacyTrack ? group : undefined,
        // A single legacy scalar is not a goal for every subject in a profile.
        desiredScore: (ownsSubject || (!group && subjects.length === 1)) && student.desiredScore > 0 ? student.desiredScore : null,
      }
      if (existing < 0) person.directions.push(direction)
      else if (person.directions[existing].group?.subject !== subject && ownsSubject) person.directions[existing] = direction
    }
  }
  return [...byPerson.values()]
}

export function personRosterRows(people: readonly StudentPerson[], subject = ''): Student[] {
  return people.flatMap(person => {
    if (!subject) return [person.student]
    const direction = person.directions.find(item => item.subject === subject)
    return direction ? [direction.student] : []
  })
}

/** One target score must never label an unknown level as ЕГЭ. */
export function studentGoalLabel(level: string): string {
  if (/(^|\s)ОГЭ($|\s)/iu.test(level)) return 'Желаемый балл ОГЭ'
  if (/(^|\s)ЕГЭ($|\s)/iu.test(level)) return 'Желаемый балл ЕГЭ'
  return 'Желаемый балл'
}
