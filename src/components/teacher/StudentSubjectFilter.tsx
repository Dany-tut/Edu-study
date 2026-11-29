import OpticalText from '../OpticalText'
import { useRef } from 'react'
import { useScrollFades } from '../../lib/useScrollFades'
import { SubjectMark } from '../icons/SubjectMark'
import { useT } from '../../lib/i18n'
import './studentSubjectFilter.css'

export default function StudentSubjectFilter({ subjects, value, onChange }: {
  subjects: readonly string[]; value: string; onChange: (subject: string) => void
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useScrollFades(ref, true, ':scope > div')
  if (!subjects.length) return null
  return <div ref={ref} className="no-scrollbar" style={{ flex: '0 1 auto', minWidth: 0, overflowX: 'auto' }}>
    <div className="cj-tabs roster-filter-tabs student-subject-filter" role="group" aria-label={t('Предметы')}>
      {['', ...subjects].map(subject => <button type="button" data-hover="layer" key={subject} aria-pressed={value === subject} onClick={() => onChange(subject)}>
        {subject && <SubjectMark subject={subject} size={15} />}<OpticalText as="iskra-button-label">{subject ? t(subject) : t('Все')}</OpticalText>
      </button>)}
    </div>
  </div>
}
