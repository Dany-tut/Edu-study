import type { TaskPayload, TaskAnswer } from '../data/taskTypes'
import { buildCrossword } from './crossword'

function shuffled<T>(values: T[]): T[] {
  const result = [...values]
  for (let index = result.length - 1; index > 0; index--) {
    const random = new Uint32Array(1); crypto.getRandomValues(random)
    const next = random[0] % (index + 1)
    ;[result[index], result[next]] = [result[next], result[index]]
  }
  return result
}

/** Produce the exercise materials, not its marking key. Never mutate the stored task. */
export function projectPublicTask(source: TaskPayload, itemIds: string[] = [], revision?: string): TaskPayload {
  const task = structuredClone(source)
  const originalAnswer = source.answer ?? ''
  if (!task.audioUrl && !task.ttsText) {
    if (source.type === 'minimalPair') task.ttsText = source.correctPair === 'B' ? source.pairB : source.pairA
    if (source.type === 'listenType') task.ttsText = originalAnswer
    if (source.type === 'listenBank') task.ttsText = source.sentence
  }
  task.publicView = true
  task.publicRevision = revision
  delete task.correctChoices; delete task.answer; delete task.altAnswers
  delete task.correctPair;
  delete task.back; delete task.referenceAnswer; delete task.afterNote
  delete task.facts; delete task.distractorFacts; delete task.expectedStructures
  delete task.passageTranslation
  if (task.pairs) {
    const right = shuffled(task.pairs.map(pair => ({ right: pair.right, rightImage: pair.rightImage })))
    task.pairs = task.pairs.map((pair, index) => ({ left: pair.left, leftImage: pair.leftImage, ...right[index] }))
  }
  if (task.sequenceItems) {
    const order = shuffled(task.sequenceItems.map((_, index) => index))
    task.sequenceItems = order.map(index => source.sequenceItems![index])
    task.publicItemIds = order.map(index => itemIds[index])
  }
  if (task.table) for (const key of Object.keys(task.table.emptyCells ?? {})) {
    if (!task.table.emptyCells?.[key]) continue
    const [row, col] = key.split(',').map(Number)
    if (task.table.rows[row]) task.table.rows[row][col] = ''
  }
  if (task.sentence) task.sentence = shuffled(task.sentence.trim().split(/\s+/)).join(' ')
  if (task.patternItems) task.patternItems = task.patternItems.filter(row => row.answer?.trim()).map(row => ({ cue: row.cue, answer: '…' }))
  if (task.statements) task.statements = task.statements.map(row => ({ text: row.text, verdict: 'T' }))
  if (task.gapChoices) task.gapChoices = task.gapChoices.map(row => ({ options: row.options, correct: 0 }))
  if (task.sortItems) task.sortItems = task.sortItems.map(row => ({ text: row.text, column: 0 }))
  if (task.gaps) {
    const answers = shuffled(task.gaps.filter(row => row.answer?.trim()).map(row => row.answer))
    task.gaps = task.gaps.filter(row => row.answer?.trim()).map((row, index) => ({ text: row.text, answer: answers[index] }))
  }
  if (source.type === 'unscramble' || source.type === 'charBank' || source.type === 'jamoType') {
    task.answer = shuffled(Array.from(originalAnswer.replace(/\s+/g, '').normalize('NFC'))).join('')
  }
  if (source.type === 'dialogGap') {
    const choices = shuffled([originalAnswer, ...(source.distractors ?? [])].filter(Boolean))
    task.answer = choices[0] ?? ''; task.distractors = choices.slice(1)
  }
  if (source.clues?.length) {
    const grid = buildCrossword(source.clues)
    task.publicSymbols = shuffled([...new Set(source.clues.flatMap(clue => Array.from(clue.answer)))])
    task.publicCrossword = { ...grid, cells: Object.fromEntries(Object.keys(grid.cells).map(key => [key, '·'])),
      words: grid.words.map(word => ({ ...word, answer: '·'.repeat(Array.from(word.answer).length) })), dropped: [] }
    task.clues = source.clues.map(clue => ({ clue: clue.clue, answer: '·'.repeat(Array.from(clue.answer).length) }))
  }
  if (task.hotspot) { task.hotspot.targets = []; task.hotspot.traps = []; delete task.hotspot.hint }
  if (task.trainer?.fix) {
    delete task.trainer.fix.mistake; delete task.trainer.fix.hints
    task.trainer.fix.answer = ''; task.trainer.fix.datasets = []
  }
  // Default-deny future metadata: new marking fields must never silently become public.
  const visible = new Set(['id','type','isHard','label','question','image','imageSize','images','choices','table','pairs','sequenceItems',
    'cells','answerSkeleton','voiceInput','voiceKeep','audioUrl','ttsText','ttsVoice','allowSlow','lang','numTolerance','unit','decimals','decimal','numpad',
    'sentence','distractors','pairA','pairB','targetText','responseMode','responseSeconds','prepSeconds','front','reading','related',
    'passage','passageTitle','pattern','patternGloss','patternItems','chamo','syllable','dialog','gaps','clues','answer',
    'videoUrl','videoCredit','videoStart','videoWatchSeconds','statements','gapText','gapChoices','columns','sortItems','embedUrl',
    'hotspot','trainer','testly','publicView','publicRevision','publicSymbols','publicCrossword','publicItemIds'])
  return Object.fromEntries(Object.entries(task).filter(([key]) => visible.has(key))) as unknown as TaskPayload
}

/** Order answers carry opaque item IDs instead of revealing the original positions. */
export function publicTaskAnswer(task: TaskPayload, answer: TaskAnswer): TaskAnswer {
  if (!task.publicItemIds || (task.type !== 'sequence' && task.type !== 'blockOrder')) return answer
  const order = Array.isArray(answer) ? answer : typeof answer === 'string' ? answer.split(',').map(Number) : []
  return JSON.stringify({ order: order.map(index => task.publicItemIds![Number(index)]) })
}

export function restorePublicTaskAnswer(task: TaskPayload, answer: TaskAnswer, itemIds: string[]): TaskAnswer {
  if (task.type !== 'sequence' && task.type !== 'blockOrder') return answer
  let raw: unknown = answer
  if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { return null } }
  if (!raw || typeof raw !== 'object' || !('order' in raw) || !Array.isArray(raw.order)) return null
  const order = raw.order.map((token: unknown) => typeof token === 'string' ? itemIds.indexOf(token) : -1)
  if (order.some(index => index < 0) || new Set(order).size !== itemIds.length || order.length !== itemIds.length) return null
  return order
}
