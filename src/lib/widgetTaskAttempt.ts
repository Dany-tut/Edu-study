import type { QuizQuestion } from '../data/mockData'
import type { TaskAnswer } from '../data/taskTypes'
import { buildFinalTestSubmission } from './finalTestSubmission'
import { upsertLessonProgress } from './db'

/** A separate reference keeps a widget answer from overwriting the lesson's homework. */
export async function saveWidgetTaskAttempt(studentId: string, question: QuizQuestion, answer: TaskAnswer, attemptId: string, write = upsertLessonProgress) {
  if (!question.task) throw new Error('Missing authored widget task')
  const result = buildFinalTestSubmission([question.task], { [question.task.id]: answer })
  await write(studentId, `widget:${question.id}:${attemptId}`, question.subject, {
    status: 'submitted', score: result.attachments.reviewRequired ? null : result.score,
    attachments: { ...result.attachments, attemptId },
  })
  return result
}
