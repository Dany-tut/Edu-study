import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { correctAnswers, fixtures } from './fixtures'
import { publicTaskAnswer } from '../../src/lib/publicTask'

const config = JSON.parse(readFileSync('/tmp/iskra-task-types/status.json', 'utf8'))
const url = config.API_URL
assert.equal(url, 'http://127.0.0.1:55321', 'Use the isolated GitHub runner only')
const client = (key = config.ANON_KEY) => createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
})
const admin = client(config.SERVICE_ROLE_KEY)
const anonymous = client()
async function result(request: PromiseLike<{ data: any, error: any }>) {
  const { data, error } = await request
  if (error) throw Error(error.message)
  return data
}
async function login(role: 'admin' | 'teacher' | 'student') {
  const email = `qa-${role}-${randomUUID()}@example.com`
  const password = randomUUID()
  await result(admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: role === 'admin' ? 'admin' : 'student' } }))
  const account = client()
  const user = await result(account.auth.signInWithPassword({ email, password }))
  assert.ok(user.session)
  return { account, id: user.user.id, email, password }
}
function totp(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secret].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(value => parseInt(value, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const hash = createHmac('sha1', key).update(counter).digest()
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}
const teacher = await login('teacher')
const student = await login('student')
const operator = await login('admin')
const invite = await result(operator.account.rpc('admin_create_teacher_invite', {
  p_email: teacher.email, p_hidden_tabs: [], p_hidden_widgets: [],
  p_course_assignments: [], p_group_ids: [], p_subjects: ['chemistry'],
}))
await result(teacher.account.rpc('apply_teacher_invite', { p_token: invite }))
const profile = await result(teacher.account.from('profiles').select('role').eq('id', teacher.id).single())
assert.equal(profile.role, 'teacher')
assert.equal(await result(teacher.account.rpc('is_staff')), true, 'Invited teacher role reaches PostgREST')
const enrollment = await result(teacher.account.auth.mfa.enroll({ factorType: 'totp' }))
await result(teacher.account.auth.mfa.challengeAndVerify({ factorId: enrollment.id, code: totp(enrollment.totp.secret) }))
assert.equal((await result(teacher.account.auth.mfa.getAuthenticatorAssuranceLevel())).currentLevel, 'aal2')
assert.equal(await result(teacher.account.rpc('mfa_ok')), true, 'AAL2 reaches PostgREST')
assert.equal(await result(teacher.account.rpc('is_staff')), true, 'MFA retains staff role')
const lowAssuranceTeacher = client()
await result(lowAssuranceTeacher.auth.signInWithPassword({ email: teacher.email, password: teacher.password }))

const subject = 'qa-types-' + randomUUID()
const rows = fixtures.map(task => ({ id: task.id, section: 'QA', text: task.question, options: [], correct: 0, task }))
const legacy = { id: 'qa-legacy', section: 'QA', text: 'Legacy item', options: ['Incorrect', 'Correct'], correct: 1 }
const load = () => result(teacher.account.rpc('load_diag_authoring', { p_subject: subject }))
for (const actor of [anonymous, student.account, lowAssuranceTeacher]) {
  assert.ok((await actor.rpc('load_diag_authoring', { p_subject: subject })).error)
  assert.ok((await actor.rpc('save_diag_authoring', { p_subject: subject, p_questions: rows })).error)
}
const empty = await load()
assert.equal(empty.questions.length, 0)
const write = (questions: unknown, version: string) => teacher.account.rpc('save_diag_authoring', {
  p_subject: subject, p_questions: questions, p_version: version,
})
const saved = await result(write([...rows, legacy], empty.version))
const reopened = await load()
assert.equal(reopened.version, saved.version)
assert.deepEqual(reopened.questions.slice(0, 35).map((row: any) => row.payload.task), JSON.parse(JSON.stringify(fixtures)))
assert.ok((await write([], empty.version)).error, 'stale editor cannot clear saved work')
assert.ok((await write(null, saved.version)).error, 'missing question list cannot clear saved work')
assert.equal((await load()).version, saved.version)

const edge = (body: Record<string, unknown>) => student.account.functions.invoke('diagnostic-tasks', { body })
const legacyProjection = await result(anonymous.rpc('get_diag_questions', { p_subject: subject }))
assert.equal(legacyProjection.length, 36)
assert.deepEqual(legacyProjection.find((row: any) => row.id === 'fixture-numeric').payload.task, { publicView: true })
const projected = await result(anonymous.functions.invoke('diagnostic-tasks', { body: { action: 'questions', subject } }))
assert.equal(projected.questions.length, 36)
const byType = new Map(projected.questions.map((row: any) => [row.payload.task?.type, row] as const))
const manual = new Set(['whiteboard', 'speaking', 'imageDescribe', 'imageCompare'])
const actual = new Set<string>()
const envelopes: Record<string, number | string> = { [legacy.id]: 1 }
for (const task of fixtures) {
  const row: any = byType.get(task.type)
  const view = row.payload.task
  assert.equal(view.publicView, true)
  assert.match(view.publicRevision, /^[a-f0-9]{64}$/)
  assert.equal(view.correctChoices, undefined)
  assert.equal(view.afterNote, undefined)
  if (['unscramble', 'charBank', 'jamoType'].includes(task.type)) {
    assert.deepEqual([...view.answer].sort(), [...task.answer!.replace(/\s+/g, '').normalize('NFC')].sort(), task.type)
  } else if (task.type === 'dialogGap') {
    assert.deepEqual([view.answer, ...view.distractors].sort(), [task.answer, ...task.distractors!].sort(), task.type)
  } else {
    assert.equal(view.answer, undefined, task.type)
  }
  assert.equal(row.correct, undefined)
  let answer = correctAnswers[task.type]
  assert.notEqual(answer, undefined, task.type)
  if (task.type === 'sequence' || task.type === 'blockOrder') {
    answer = task.sequenceItems!.map(item => view.sequenceItems.indexOf(item))
  }
  envelopes[task.id] = JSON.stringify({ v: 'task-1', revision: view.publicRevision, value: publicTaskAnswer(view, answer) })
}
const submit = (answers: Record<string, unknown>, token: string) => student.account.rpc('save_diag_progress', {
  p_token: token, p_name: 'Synthetic learner', p_subject: subject, p_results: null, p_answers: answers,
  p_student_id: null, p_assignment_id: null, p_score_pct: 100, p_answered: 36, p_total: 36, p_completed: true,
})
const failed = await submit(envelopes, randomUUID())
assert.match(failed.error?.message ?? '', /Answer has not been checked/)
const stale = await edge({
  action: 'grade', subject, answers: { 'fixture-numeric': JSON.stringify({ v: 'task-1', revision: 'outdated', value: '70.0 г' }) },
})
assert.equal(stale.error?.context?.status, 409)
const attest = await result(edge({ action: 'grade', subject, answers: envelopes }))
assert.equal(attest.ready, true)
const token = randomUUID()
const clientExtra = JSON.stringify({ v: 'task-1', value: 'ungraded', _server: { automatic: false } })
const submitted = await result(submit({ ...attest.answers, clientExtra }, token))
assert.equal(submitted.completed, true)
assert.equal(submitted.review_required, true)
const staffRow = () => result(teacher.account.from('diag_results').select('id,answers,results,score_pct')
  .eq('subject', subject).single())
const attempt = await staffRow()
assert.deepEqual(JSON.parse(attempt.answers.clientExtra), { v: 'task-1', value: 'ungraded' })
for (const task of fixtures) {
  const checked = JSON.parse(attempt.answers[task.id])._server
  assert.ok(checked, task.type)
  if (checked.automatic) {
    assert.equal(checked.correct, true, task.type)
  } else {
    actual.add(task.type)
    assert.ok(manual.has(task.type), task.type)
  }
}
assert.deepEqual(actual, manual)
assert.ok((await student.account.rpc('review_diag_task_answer', {
  p_result: attempt.id, p_question: 'fixture-whiteboard', p_correct: true,
})).error)
for (const type of actual) {
  await result(teacher.account.rpc('review_diag_task_answer', {
    p_result: attempt.id, p_question: 'fixture-' + type, p_correct: true,
  }))
}
const reviewed = await staffRow()
assert.equal(reviewed.score_pct, 100)
assert.equal(reviewed.results.QA.total, 36)
assert.equal(reviewed.results.QA.correct, 36)
assert.equal(JSON.parse(reviewed.answers['fixture-whiteboard'])._server.reviewed_by, teacher.id)
assert.equal((await result(submit({ ...attest.answers, [legacy.id]: 0 }, token))).score_pct, 100)
console.log('PASS: real Auth + MFA/permissions, author/save/reopen, public projection, Edge grade, 35 current types + legacy, manual review and immutable retry')
