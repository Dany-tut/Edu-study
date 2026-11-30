import { makeTask, type TaskPayload } from '../data/taskTypes'

export interface TaskWidgetItem {
  id: string; question?: string; options?: string[]; correct?: number; task?: TaskPayload
}
export function widgetTask(item: TaskWidgetItem): TaskPayload {
  return item.task ? structuredClone(item.task) : {
    ...makeTask('single', false, item.id), question: item.question ?? '',
    choices: [...(item.options ?? [])], correctChoices: [item.correct ?? 0],
  }
}
export function taskWidgetItem(task: TaskPayload, id = task.id): TaskWidgetItem {
  return { id, task: structuredClone(task), question: task.question ?? task.label,
    options: task.choices, correct: task.correctChoices?.[0] }
}

export async function quizQuestionsFromWidgets(widgets: Array<{ id: string; title: string; type: string; items: TaskWidgetItem[] }>) {
  const stable = (value: unknown): string => Array.isArray(value) ? '['+value.map(stable).join(',')+']' : value && typeof value === 'object' ? '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>JSON.stringify(key)+':'+stable(v)).join(',')+'}' : JSON.stringify(value)
  return await Promise.all(widgets.flatMap(widget => widget.items.map(async item => {
    const task = widgetTask(item)
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(task)))
    const revision = Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('')
    return ({
    id: `${widget.id}:${item.id}:${revision}`, title: item.question ?? item.task?.question ?? widget.title,
    subject: widget.title, widgetKind: widget.type as 'quiz' | 'qod', task,
    answers: (item.options ?? item.task?.choices ?? []).map((text, index) => ({ id: String(index), text, correct: (item.task?.correctChoices ?? [item.correct ?? 0]).includes(index) })),
  }) })))
}

/** A late acknowledgement may update the saved list, but cannot close another editor. */
export async function saveWidgetEditor<T>(scope: { current: number }, save: () => Promise<T>, onSaved: (value: T) => void, close: () => void): Promise<T> {
  const owner = scope.current
  const saved = await save()
  onSaved(saved)
  if (scope.current === owner) close()
  return saved
}
