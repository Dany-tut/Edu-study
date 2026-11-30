import type { Task } from '../data/taskBankData'
import { makeTask, normalizeTaskType, TASK_TYPES, type TaskPayload, type TaskTypeId } from '../data/taskTypes'

/** Old banks keep a mapping as «А2 Б1». Never replace it with index pairs. */
export function bankMatchingPairs(task: Pick<Task, 'matchLeft' | 'matchRight' | 'answer'>) {
  const letters = 'АБВГДЕЖЗИКЛМНОП'
  const map = new Map<number, number>()
  for (const match of task.answer.toUpperCase().matchAll(/([А-ЯA-Z])\s*(\d+)/g)) {
    const index = letters.indexOf(match[1])
    const latin = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(match[1])
    map.set(index >= 0 ? index : latin, Number(match[2]) - 1)
  }
  return task.matchLeft?.map((left, index) => ({ left, right: task.matchRight?.[map.get(index) ?? index] ?? '' }))
}

export function importBankTask(task: Task, id: string, isHard?: boolean): TaskPayload & { type: TaskTypeId } {
  const canonical = task.payload?.task as Partial<TaskPayload> | undefined
  const hard = isHard ?? canonical?.isHard ?? false
  if (canonical?.type) {
    const type = normalizeTaskType(canonical.type)
    return { ...makeTask(type, hard, id),
      ...(canonical.question === undefined && task.question ? { question: task.question } : {}),
      ...(canonical.image === undefined && task.questionImage ? { image: task.questionImage } : {}),
      ...(canonical.imageSize === undefined && task.questionImageSize != null ? { imageSize: task.questionImageSize } : {}),
      ...(canonical.table === undefined && task.questionTable ? { table: structuredClone(task.questionTable) } : {}),
      ...((type === 'single' || type === 'multi') && canonical.choices === undefined && task.choices?.length ? { choices: task.choices.map(choice=>choice.text),correctChoices:task.choices.flatMap((choice,index)=>choice.correct?[index]:[]) } : {}),
      ...structuredClone(canonical), id, type, isHard: hard, bankId: task.id }
  }
  const rawType = canonical?.type ?? task.answerType
  const choices = task.choices?.map(option => option.text)
  const correctChoices = task.choices?.flatMap((option, index) => option.correct ? [index] : [])
  const type: TaskTypeId = rawType ? normalizeTaskType(rawType)
    : task.questionTable ? 'tableFill'
    : task.matchLeft?.length ? 'matching'
    : task.sequenceItems?.length ? 'sequence'
    : choices?.length || task.questionType === 'choice' ? ((correctChoices?.length ?? 0) > 1 ? 'multi' : 'single')
    : task.part === 2 ? 'extended' : 'fill'
  return {
    ...makeTask(type, hard, id),
    ...structuredClone(task.payload),
    label: TASK_TYPES[type].label,
    bankId: task.id,
    question: task.question,
    answer: task.answer,
    image: task.questionImage,
    imageSize: task.questionImageSize,
    afterNote: task.solution || undefined,
    ...(type === 'single' || type === 'multi' ? { choices: choices ?? [], correctChoices: correctChoices ?? [] } : {}),
    ...(task.questionTable ? { table: structuredClone(task.questionTable) } : {}),
    ...(task.matchLeft ? { pairs: bankMatchingPairs(task) } : {}),
    ...(task.sequenceItems ? { sequenceItems: [...task.sequenceItems] } : {}),
    // Canonical data wins over the old flat columns. Do not drop language fields,
    // alternative answers, tolerances, images or metadata on a round trip.
    ...structuredClone(canonical),
    id, type, isHard: hard,
  }
}

/** Preserve unrelated bank metadata, while keeping old readers compatible. */
export function exportBankTask(task: TaskPayload, original: Partial<Pick<Task, 'payload' | 'choices'>> = {}): Partial<Task> {
  const type = normalizeTaskType(task.type)
  const letters = 'АБВГДЕЖЗИКЛМНОП'
  const answer = type === 'single' || type === 'multi'
    ? (task.correctChoices ?? []).map(index => letters[index]).join('')
    : type === 'matching' ? (task.pairs ?? []).map((_, index) => `${letters[index]}${index + 1}`).join(' ')
    : type === 'sequence' ? (task.sequenceItems ?? []).map((_, index) => index + 1).join('')
    : task.answer ?? ''
  return {
    answerType: type, question: task.question ?? '', answer,
    questionType: type === 'single' || type === 'multi' ? 'choice' : 'free',
    questionImage: task.image, questionImageSize: task.imageSize,
    questionTable: task.table,
    choices: task.choices?.map((text, index) => {
      const previous = original.choices?.find(choice => choice.text === text) ?? original.choices?.[index]
      return { ...previous, id: previous?.id ?? String(index), text, correct: (task.correctChoices ?? []).includes(index) }
    }),
    matchLeft: task.pairs?.map(pair => pair.left), matchRight: task.pairs?.map(pair => pair.right),
    sequenceItems: task.sequenceItems,
    payload: { ...structuredClone(original.payload ?? {}), task: structuredClone(task) },
  }
}

/** One-way upgrade of pre-unification session drafts; absent fields never erase loaded data. */
export function restoreBankTaskDraft(original: TaskPayload, type: TaskTypeId, read: (key: string) => unknown): TaskPayload {
  const task = { ...makeTask(type, original.isHard, original.id), ...structuredClone(original), type }
  const fields: Record<string, keyof TaskPayload> = {question:'question',imageSize:'imageSize',choices:'choices',correct:'correctChoices',seq:'sequenceItems',numAnswer:'answer',numTol:'numTolerance',numUnit:'unit',numDecimals:'decimals',numDecimal:'decimal',numpad:'numpad',hotspot:'hotspot'}
  for (const [key, target] of Object.entries(fields)) {
    if (key==='numAnswer' && type!=='numeric') continue
    const value = read(key)
    if (value != null) Object.assign(task, { [target]: value })
  }
  if (type!=='numeric') { const answer=read('shortAnswer'); if(answer!=null) task.answer=String(answer) }
  if (read('hasTable')===true) {
    const old=task.table
    task.table={...old,headers:(read('tableHeaders') ?? old?.headers ?? []) as string[],rows:(read('tableRows') ?? old?.rows ?? []) as string[][],
      emptyCells:(read('emptyCells') ?? old?.emptyCells) as Record<string,boolean>,blankCells:(read('blankCells') ?? old?.blankCells) as Record<string,boolean>,
      cellImages:old?.cellImages,cellImageSizes:(read('tableCellImageSizes') ?? old?.cellImageSizes) as Record<string,number>}
  } else if (read('hasTable')===false) delete task.table
  if (type==='matching') {
    const left=read('matchLeft') as string[]|null; const right=read('matchRight') as string[]|null; const map=read('matchMap') as number[]|null
    if(left && right) task.pairs=left.map((value,index)=>({left:value,right:right[map?.[index] ?? index] ?? ''}))
  }
  return task
}
