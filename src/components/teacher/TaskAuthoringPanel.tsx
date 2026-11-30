import { useEffect, useRef, useState } from 'react'
import { taskTypesFor, makeTask, normalizeTaskType, taskTypeDef, type TaskPayload, type TaskTypeId } from '../../data/taskTypes'
import { useT } from '../../lib/i18n'
import { CourseTaskEditor } from '../../pages/teacher/TeacherCourseEditorPage'
import { TaskTypeRow } from './TaskTypeRow'
import ScrollFade from '../ScrollFade'

/** The course editor is the implementation, rather than a second copy of its fields. */
export default function TaskAuthoringPanel({ task, onChange, onPhotoForTask, language = true }: {
  task: TaskPayload; onChange: (task: TaskPayload) => void; onPhotoForTask?: (source: TaskPayload, image: string | undefined) => void; language?: boolean
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const current = useRef(task)
  current.current = task
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const drafts = useRef<Record<string, TaskPayload>>({})
  const scope = useRef(task.id)
  if (scope.current !== task.id) { scope.current = task.id; drafts.current = {} }
  function select(type: TaskTypeId) {
    drafts.current[normalizeTaskType(task.type)] = task
    onChange(drafts.current[type] ?? { ...makeTask(type, task.isHard, task.id), question: task.question, image: task.image })
    setOpen(false)
  }
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
    <div style={{ padding: '0 16px' }}>
      <button data-hover="layer" aria-expanded={open} aria-label={t('Тип задания')} onClick={() => setOpen(previous => !previous)}
        style={{ width: '100%', minHeight: 44, fontSize: 16, textAlign: 'left', padding: '10px 14px', borderRadius: 14, border: '1px solid var(--color-border)', background: 'var(--color-bg-input)', color: 'var(--color-text)' }}>
        {t(taskTypeDef(task.type).label)}
      </button>
      {open && <ScrollFade maxHeight={280} bg="var(--color-bg-2)">
        {taskTypesFor({ language, hardOnly: task.isHard }).map(definition => <TaskTypeRow key={definition.id} type={definition.id} active={normalizeTaskType(task.type) === definition.id} onClick={() => select(definition.id)}/>)}
      </ScrollFade>}
    </div>
    <CourseTaskEditor key={task.type} task={{ ...task, type: normalizeTaskType(task.type) }} onUpdate={next=>{
      if (!mounted.current || current.current.id !== task.id) return
      drafts.current[normalizeTaskType(next.type)] = next
      if(normalizeTaskType(current.current.type)===normalizeTaskType(task.type))onChange(next)
    }} onPhotoChange={image=>{
      const type=normalizeTaskType(task.type)
      const sameScope=mounted.current && current.current.id===task.id
      if(sameScope){
        const next={...(normalizeTaskType(current.current.type)===type?current.current:drafts.current[type]??task),image}
        drafts.current[type]=next
        if(normalizeTaskType(current.current.type)===type)onChange(next)
      }
      onPhotoForTask?.(task,image)
    }}/>
  </div>
}
