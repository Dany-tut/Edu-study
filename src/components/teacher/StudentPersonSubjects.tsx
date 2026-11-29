import { useState, type ReactElement } from 'react'
import Tooltip from '../Tooltip'
import { SubjectMark } from '../icons/SubjectMark'
import { useT } from '../../lib/i18n'
import { studentGoalLabel, type StudentPerson } from '../../lib/studentPersonRoster'
import { directionUpcoming, useStudentUpcoming } from '../../lib/useStudentUpcoming'
import './studentSubjectFilter.css'

function lessonLabel(item: { date: string; time_start: string | null; lesson_title: string | null }) {
  return `${item.date.split('-').reverse().slice(0, 2).join('.')} · ${item.time_start?.slice(0, 5) ?? ''} · ${item.lesson_title ?? ''}`
}

export function StudentPersonHint({ person, enabled, children }: { person: StudentPerson; enabled: boolean; children: ReactElement<Record<string, unknown>> }) {
  const [inspected, setInspected] = useState(false)
  const upcoming = useStudentUpcoming(enabled && inspected ? person : null)
  const t = useT()
  if (!enabled) return children
  const lines = person.directions.map(direction => {
    const lessons = directionUpcoming(person, direction.subject, upcoming.items)
    return [direction.subject + (direction.level ? ` · ${direction.level}` : ''), !upcoming.loading && !upcoming.error ? `${t('Ближайшие занятия')}: ${lessons.length}` : '', ...lessons.map(lessonLabel)].filter(Boolean).join('\n')
  })
  return <span style={{ display: 'block', minWidth: 0 }} onPointerEnter={() => setInspected(true)} onFocus={() => setInspected(true)}>
    <Tooltip label={[person.student.name, ...lines, upcoming.error ? t('Не удалось загрузить занятия') : ''].filter(Boolean).join('\n\n')}>{children}</Tooltip>
  </span>
}

export default function StudentPersonSubjects({ person, subject }: { person: StudentPerson; subject: string }) {
  const t = useT()
  const upcoming = useStudentUpcoming(person)
  return <section className="student-person-directions" aria-label={t('Предметы')}>
    {person.directions.filter(direction => !subject || direction.subject === subject).map(direction => <div key={direction.subject} className="student-person-direction">
      <div className="student-person-direction-heading"><SubjectMark subject={direction.subject} size={16} /><span>{t(direction.subject)}</span><small>{direction.level ? t(direction.level) : t('Уровень не указан')}</small></div>
      <div className="student-person-goal"><span>{t(studentGoalLabel(direction.level))}</span><strong>{direction.desiredScore ?? '—'}</strong></div>
      {directionUpcoming(person, direction.subject, upcoming.items).map(item => <div className="student-person-next" key={item.id}>{lessonLabel(item)}</div>)}
    </div>)}
    {upcoming.error && <span className="student-person-next" role="status">{t('Не удалось загрузить занятия')}</span>}
  </section>
}
