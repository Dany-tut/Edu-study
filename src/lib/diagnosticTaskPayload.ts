import type { DiagQuestion } from '../data/diagnosticData'
import { makeTask } from '../data/taskTypes'

/** Keep extension fields intact; absence of kind/image must not erase the payload. */
export function diagQuestionPayload(question: DiagQuestion): Record<string, unknown> {
  const { id: _id, section: _section, text: _text, options: _options, correct: _correct, ...payload } = question
  return structuredClone(payload)
}
export function diagnosticTask(question: DiagQuestion) {
  if (question.task) return structuredClone(question.task)
  if (question.kind === 'term') return { ...makeTask('fill', false, question.id), question: question.text, answer: question.accepts?.[0] ?? '', altAnswers: question.accepts?.slice(1), image: question.image, table: question.table }
  return { ...makeTask('single', false, question.id), question: question.text, choices: [...question.options], correctChoices: [question.correct], image: question.image, table: question.table }
}
