import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { applyTestlyResult, testlySnapshotFor } from '../supabase/functions/_shared/testlyProgress.ts'

const migration = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8')
const db = new PGlite()
const student = '00000000-0000-0000-0000-000000000001'
const tasks = [{ type: 'testly', testly: { id: 'test' } }]
const grade = (got, minute = 0, extra = {}) => ({
  state: 'submitted', got, max: 100, requiresManual: false, pending: false,
  submittedAt: `2026-12-10T12:${String(minute).padStart(2, '0')}:00Z`, ...extra,
})

async function insert(ref, result, assigned = tasks) {
  const { status, score, attachments } = testlySnapshotFor(assigned, 'test', result)
  const { rows } = await db.query(
    'insert into lesson_progress(student_id, lesson_ref, status, score, attachments) values($1,$2,$3,$4,$5) returning *',
    [student, ref, status, score, JSON.stringify(attachments)],
  )
  return rows[0]
}

async function resync(row, result) {
  const patch = applyTestlyResult(row.attachments, 'test', result, row.status)
  if (!patch) return row
  const { rows } = await db.query(
    'update lesson_progress set status=$1,score=$2,attachments=$3 where id=$4 returning *',
    [patch.status ?? row.status, patch.score, JSON.stringify(patch.attachments), row.id],
  )
  return rows[0]
}

try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create function auth.role() returns text language sql as $$select current_setting('request.jwt.claim.role',true)$$;
    create function public.is_admin() returns boolean language sql as 'select false';
    create table students(id uuid primary key,auth_user_id uuid,created_by uuid,group_id uuid,name text);
    create table groups(id uuid primary key,created_by uuid);
    create table lessons(short_id text,title text);
    create table homework(id uuid,title text);
    create table notifications(recipient_id uuid,recipient_role text,type text,title text,body text,link jsonb);
    create table lesson_progress(
      id uuid primary key default gen_random_uuid(), student_id uuid, lesson_ref text, subject text,
      status text, score int, attachments jsonb, comment text, review_comment text, review_attachments jsonb,
      updated_at timestamptz default now()
    );
    insert into students(id) values ('${student}');
  `)
  for (const name of [
    '20261101025458_homework_attempt_history.sql',
    '20261101035125_lesson_self_assessment.sql',
    '20261101101728_preserve_returned_homework_attempt_answers.sql',
    '20261129060710_testly_rework_same_attempt.sql',
    '20261210200002_testly_automatic_rework.sql',
  ]) await db.exec(migration(name))
  await db.exec(`create trigger trg_notify_lesson_progress after insert or update on lesson_progress
    for each row execute function public.notify_on_lesson_progress();
    select set_config('request.jwt.claim.role','service_role',false);`)

  const first = await insert('course-test', grade(65))
  assert.equal(first.status, 'returned')
  assert.equal(first.score, 65)
  assert.equal(first.attachments.rows[0].testly.autoRework, true)
  assert.deepEqual(await resync(first, grade(65)), first)
  assert.deepEqual(await resync(first, { state: 'started', updatedAt: '2026-12-10T12:01:00Z' }), first)

  const second = await resync(first, grade(79, 2))
  assert.equal(second.status, 'returned')
  assert.notEqual(second.attachments.attemptId, first.attachments.attemptId)
  assert.deepEqual(await resync(second, grade(65)), second)
  const pass = await resync(second, grade(80, 3))
  assert.equal(pass.status, 'completed')
  assert.equal(pass.attachments.rows[0].testly.autoRework, undefined)
  assert.notEqual(pass.attachments.attemptId, second.attachments.attemptId)
  assert.deepEqual(await resync(pass, grade(80, 3)), pass)
  assert.deepEqual(await resync(pass, grade(79, 2)), pass)
  assert.deepEqual(await resync(pass, { state: 'started', updatedAt: '2026-12-10T12:01:00Z' }), pass)

  const { rows: history } = await db.query(
    "select id,status,score,answers from homework_attempts where lesson_ref='course-test' order by number",
  )
  assert.deepEqual(history.map(row => [row.status, row.score]), [['returned', 65], ['returned', 79], ['completed', 80]])
  assert.deepEqual(history[0].answers, first.attachments)
  assert.equal(history[0].id, first.attachments.attemptId)
  const { rows: notices } = await db.query("select type,title from notifications where link->>'lessonRef'='course-test'")
  assert.deepEqual(notices, [
    { type: 'hw_returned', title: 'Домашка на доработку' },
    { type: 'hw_returned', title: 'Домашка на доработку' },
  ])

  assert.equal((await insert('borderline', grade(79.6))).score, 79)
  assert.equal((await insert('standalone', grade(0))).status, 'returned')
  assert.equal((await insert('manual-pending', grade(65, 0, { requiresManual: true, pending: true }))).status, 'submitted')
  assert.equal((await insert('manual-checked', grade(65, 0, { requiresManual: true }))).status, 'completed')
  assert.equal((await insert('unknown-grading', grade(65, 0, { requiresManual: undefined }))).status, 'completed')
  assert.equal((await insert('unfinished', grade(65), [...tasks, { type: 'testly', testly: { id: 'other' } }])).status, 'current')
  await db.exec("select set_config('request.jwt.claim.role','authenticated',false)")
  const prior = await insert('before-release', grade(65, 0, { requiresManual: undefined }))
  assert.equal(prior.status, 'completed')
  await db.exec("select set_config('request.jwt.claim.role','service_role',false)")
  assert.equal((await resync(prior, grade(65, 0, {
    submittedAt: '2026-12-10T12:00:00+00:00',
  }))).status, 'completed')

  console.log('PASS: Testly result to progress, immutable history, exact threshold, stale deliveries, notifications, and manual grading')
} finally {
  await db.close()
}
