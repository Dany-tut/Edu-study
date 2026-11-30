import { handleDiagnosticTasks } from './handler.ts'
const assert = (value: unknown, message: string) => { if (!value) throw new Error(message) }
const environment = { url: 'https://database.invalid', secret: 'isolated-test-service-role' }
const task = { id: 'n1', type: 'numeric', isHard: false, label: 'Число', question: 'Mass?', answer: '69.94', numTolerance: .1, afterNote: 'secret explanation' }
const questions = [{ id: 'n1', section: 'A', text: 'Mass?', options: [], correct: 0, payload: { task } }]
function request(body: unknown) { return new Request('https://fixture.invalid', { method: 'POST', body: JSON.stringify(body) }) }
Deno.test('public projection, server-only grade and immutable task revision', async () => {
  const writes: unknown[] = []
  const mock = (async (url, init) => {
    if (String(url).includes('/diag_questions?')) return Response.json(questions)
    writes.push(JSON.parse(String(init?.body)))
    return new Response(null, { status: 204 })
  }) as typeof fetch
  const shown = await (await handleDiagnosticTasks(request({ action: 'questions', subject: 'test' }), environment, mock)).json()
  const presented = shown.questions[0].payload.task
  assert(presented.publicView && presented.publicRevision, 'revision missing')
  assert(presented.answer === undefined && presented.afterNote === undefined, 'marking key leaked')
  const answer = JSON.stringify({ v: 'task-1', revision: presented.publicRevision, value: '70.0 г' })
  const response = await handleDiagnosticTasks(request({ action: 'grade', subject: 'test', answers: { n1: answer }, task: { answer: 'forged' } }), environment, mock)
  assert(response.status === 200, 'grade did not prepare')
  const body = await response.json()
  assert(body.ready === true && body.correct === undefined, 'grade leaked feedback')
  const recorded = writes[0] as { p_checks: { correct: boolean; task: { answer: string } }[] }
  assert(recorded.p_checks[0].correct === true && recorded.p_checks[0].task.answer === '69.94', 'client task used instead of stored key')
  const stale = await handleDiagnosticTasks(request({ action: 'grade', subject: 'test', answers: { n1: JSON.stringify({ v: 'task-1', revision: 'stale', value: '69.94' }) } }), environment, mock)
  assert(stale.status === 409 && writes.length === 1, 'stale task written')
})
Deno.test('request failures cannot attest an answer', async () => {
  let writes = 0
  const mock = (async (url) => {
    if (String(url).includes('/diag_questions?')) return Response.json(questions)
    writes++; return new Response('rejected', { status: 500 })
  }) as typeof fetch
  const bad = await handleDiagnosticTasks(request({ action: 'unexpected', subject: 'test' }), environment, mock)
  assert(bad.status === 400 && writes === 0, 'invalid request made a write')
  const shown = await (await handleDiagnosticTasks(request({ action: 'questions', subject: 'test' }), environment, mock)).json()
  const failed = await handleDiagnosticTasks(request({ action: 'grade', subject: 'test', answers: { n1: JSON.stringify({v:'task-1',revision:shown.questions[0].payload.task.publicRevision,value:'70.0'}) } }), environment, mock)
  assert(failed.status === 503, 'failed attestation reported as success')
})
