// Canonical course grading for public tests. Keys never leave this function.
// @ts-ignore generated from the frontend registry; checked by generateTaskGrader --check
import { gradeTask, projectPublicTask, restorePublicTaskAnswer } from '../_shared/taskGrader.generated.mjs'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
async function sequenceIds(task: { id: string; sequenceItems?: string[] }, secret: string) {
  if (!task.sequenceItems) return []
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return await Promise.all(task.sequenceItems.map(async (_, index) => {
    const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(JSON.stringify([task.id, task.sequenceItems, index])))
    return Array.from(new Uint8Array(signed), value => value.toString(16).padStart(2, '0')).join('')
  }))
}
async function taskRevision(task: { id: string }, secret: string) {
  return (await sequenceIds({ id: task.id, sequenceItems: [JSON.stringify(task)] }, secret))[0]
}
export async function handleDiagnosticTasks(request: Request, environment: { url: string; secret: string }, requestData: typeof fetch = fetch) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (request.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    const text = await request.text()
    if (text.length > 1_000_000) return json({ error: 'size' }, 413)
    const input = JSON.parse(text)
    if (typeof input.subject !== 'string' || input.subject.length > 200 || !['questions', 'grade'].includes(input.action)) return json({ error: 'request' }, 400)
    const base = environment.url
    const secret = environment.secret
    if (!base || !secret) throw new Error('Server configuration')
    const headers = { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }
    const response = await requestData(`${base}/rest/v1/diag_questions?subject=eq.${encodeURIComponent(input.subject)}&select=id,section,text,options,correct,payload&order=position`, { headers })
    if (!response.ok) throw new Error('Question read')
    const questions = await response.json()
    if (!Array.isArray(questions)) throw new Error('Question response')
    if (input.action === 'questions') {
      const projected = await Promise.all(questions.map(async question => {
        const { accepts: _accepts, task, ...payload } = question.payload ?? {}
        return { id: question.id, section: question.section, text: question.text, options: question.options,
          payload: { ...payload, ...(task ? { task: projectPublicTask(task, await sequenceIds(task, secret), await taskRevision(task, secret)) } : {}) } }
      }))
      return json({ questions: projected })
    }
    if (!input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) return json({ error: 'answers' }, 400)
    const checkedAnswers = { ...input.answers }
    const checks = []
    for (const question of questions) {
      const task = question.payload?.task
      const answer = input.answers[question.id]
      if (!task || answer === undefined) continue
      let raw = answer
      let envelope: Record<string, unknown> | null = null
      if (typeof raw === 'string') {
        try { envelope = JSON.parse(raw); if (envelope?.v === 'task-1') {
          if (envelope.revision !== await taskRevision(task, secret)) return json({ error: 'Задание изменилось. Откройте тест заново.' }, 409)
          raw = envelope.value
        } else return json({ error: 'answer format' }, 400) } catch { /* legacy scalar */ }
      }
      const restored = restorePublicTaskAnswer(task, raw, await sequenceIds(task, secret))
      const result = gradeTask(task, restored)
      if (!envelope) return json({ error: 'answer format' }, 400)
      delete envelope._server
      const display = typeof restored === 'number' ? (task.choices?.[restored] ?? String(restored))
        : Array.isArray(restored) ? restored.map(value => typeof value === 'number' ? (task.sequenceItems?.[value] ?? task.choices?.[value] ?? String(value)) : value).join(' · ')
        : restored && typeof restored === 'object' ? Object.entries(restored).map(([key,value]) => `${key}: ${value}`).join('; ')
        : String(restored ?? '')
      const checkedAnswer = JSON.stringify({ ...envelope, display })
      checkedAnswers[question.id] = checkedAnswer
      checks.push({ id: question.id, task, answer: checkedAnswer, auto: !!result.auto, correct: !!result.correct })
    }
    if (checks.length) {
      const saved = await requestData(`${base}/rest/v1/rpc/record_diag_task_checks`, { method: 'POST', headers,
        body: JSON.stringify({ p_subject: input.subject, p_checks: checks }) })
      if (!saved.ok) throw new Error('Check write')
    }
    // Grading is consumed only by the existing owner-token RPC; this endpoint
    // does not disclose correctness or bypass assignment feedback settings.
    return json({ ready: true, answers: checkedAnswers })
  } catch (error) {
    console.error('[diagnostic-tasks]', error instanceof Error ? error.message : 'request failed')
    return json({ error: 'Не удалось подготовить задание. Попробуйте ещё раз.' }, 503)
  }
}
