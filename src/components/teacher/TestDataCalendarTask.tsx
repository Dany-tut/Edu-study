import { useEffect } from 'react'
import { useTeacher } from '../../store/teacherStore'
import { TEST_DATA_TASK_TYPE } from '../../lib/adminTestData'
import { openJournalTask } from '../../lib/journalTasks'
import { useT } from '../../lib/i18n'
import { RefreshCw } from '../icons/appIcons'
import OpticalText from '../OpticalText'

/** The persisted weekly task stays separate from lesson slots and attendance. */
export default function TestDataCalendarTask({ start, end = start }: { start: string; end?: string }) {
  const t = useT()
  const tasks = useTeacher(s => s.tasks)
  const loaded = useTeacher(s => s.tasksLoaded)
  useEffect(() => { if (!loaded) void useTeacher.getState().loadTasks() }, [loaded])
  const task = tasks.find(item => item.typeId === TEST_DATA_TASK_TYPE && !item.done && item.date <= end)
  if (!task) return null
  return <button type="button" data-hover="layer" onClick={() => openJournalTask(task)}
    style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 48, margin: '8px 0', padding: '12px 16px', borderRadius: 20, border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-2)', color: 'var(--color-text)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
    <RefreshCw size={20} style={{ flexShrink: 0, color: 'var(--color-purple)' }} aria-hidden="true" />
    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><OpticalText as="iskra-button-label">{t('Обновить тестовый календарь')}</OpticalText><span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-3)', marginTop: 4 }}>{task.date < start ? t('Пора обновить') : task.date} · {t('Тестовые данные')}</span></span>
  </button>
}
