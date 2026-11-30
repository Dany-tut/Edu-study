import { SubjectMark } from '../icons/SubjectMark'
import { useT } from '../../lib/i18n'
import TeacherSelect from './TeacherSelect'
import './studentSubjectFilter.css'

const ALL_SUBJECTS = '__all_student_subjects__'
/** Same dropdown as course/module; this view never rewrites enrolment IDs. */
export default function StudentSubjectFilter({ subjects, value, onChange }: {
  subjects: readonly string[]; value: string; onChange: (subject: string) => void
}) {
  const t = useT()
  if (!subjects.length) return null
  return <label className="student-subject-picker js-scope-subject" data-dropdown-anchor="">
    <TeacherSelect value={value || ALL_SUBJECTS} clearable={false} search={false}
      placeholder={t('Все предметы')}
      options={[
        { value: ALL_SUBJECTS, label: t('Все предметы') },
        ...subjects.map(subject => ({ value: subject, label: t(subject), icon: <SubjectMark subject={subject} size={15} /> })),
      ]}
      onChange={next => onChange(next === ALL_SUBJECTS ? '' : next)}
      triggerStyle={{ background: 'transparent', padding: 0, border: 0, borderRadius: 6, minHeight: 30, fontSize: 'inherit' }}
    />
  </label>
}
