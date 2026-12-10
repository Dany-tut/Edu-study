import TeacherLessonReadiness from './TeacherLessonReadiness'

export default function WidgetLessonReadiness({ compactPreparation }: { compactPreparation?: boolean }) {
  return <TeacherLessonReadiness standalone compact={compactPreparation} />
}
