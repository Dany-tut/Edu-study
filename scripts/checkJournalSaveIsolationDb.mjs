import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const owner = id(1), other = id(2), student = id(3), group = id(4), a = id(5), b = id(6)
const callTransfer = (done, expected = null, ref = 'lesson-a') => db.query(
  'select public.save_journal_homework_transfer($1,$2,$3,$4,$5,$6,$7)',
  [student, ref, 'chemistry', done, done ? 100 : null, done ? 5 : null, expected],
)
const mark = (event, present, grade) => db.query('select public.teacher_journal_save_fast($1,$2::jsonb)',
  [event, JSON.stringify([{ studentId: student, present, grade }])])
const attendance = async () => (await db.query('select present,grade,schedule_lesson_id from lesson_attendance')).rows

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select false$$;
    create table groups(id uuid primary key, created_by uuid);
    create table students(id uuid primary key, group_id uuid, created_by uuid, attendance integer);
    create table lesson_progress(id uuid primary key default gen_random_uuid(), student_id uuid, lesson_ref text,
      subject text, status text, score integer, comment text, attachments jsonb, updated_at timestamptz,
      unique(student_id,lesson_ref));
    create table lessons(id uuid primary key, delivery_mode text);
    create table schedule_lessons(id uuid primary key, group_id uuid, student_id uuid, lesson_id uuid, status text,
      date date, time_start text, lesson_title text, node_type text);
    create table teacher_lesson_sessions(schedule_id uuid primary key, owner_id uuid, homework_id uuid, private_note text,
      attendance jsonb, homework_draft jsonb, started_at timestamptz, completed_at timestamptz, updated_at timestamptz);
    create table homework(id uuid primary key, lesson_id uuid, group_id uuid, created_by uuid, status text, created_at timestamptz);
    create table lesson_attendance(id uuid primary key default gen_random_uuid(), student_id uuid, group_id uuid, lesson_date date,
      present boolean, lesson_title text, source text, schedule_lesson_id uuid, grade integer, unique(student_id,lesson_date));
    grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into groups values('${group}','${owner}');
    insert into students values('${student}','${group}','${owner}',null);
    insert into schedule_lessons values
      ('${a}','${group}',null,null,'completed','2026-12-12','09:00','Практика','lesson'),
      ('${b}','${group}',null,null,'completed','2026-12-12','10:00','Практика','lesson');
  `)
  for (const migration of [
    '20261212042155_guard_journal_homework_transfer.sql',
    '20261212042156_isolate_journal_attendance_events.sql',
    '20261122052620_journal_attendance_fast_save_release.sql',
  ]) await db.exec(readFileSync(new URL(`../supabase/migrations/${migration}`, import.meta.url), 'utf8'))
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner])
  await db.exec('set role authenticated')
  await callTransfer(true)
  const inserted = (await db.query("select id from lesson_progress where lesson_ref='lesson-a'")).rows[0].id
  await callTransfer(true)
  assert.equal((await db.query('select count(*)::int as n from lesson_progress')).rows[0].n, 1)
  await callTransfer(false, inserted)
  assert.equal((await db.query('select count(*)::int as n from lesson_progress')).rows[0].n, 0)
  await callTransfer(true)
  const result = await db.query(`update lesson_progress set status='submitted',
    attachments='{"v":"basic-1","answers":{"a":"actual"}}',comment='actual' where lesson_ref='lesson-a' returning *`)
  const submitted = result.rows[0]
  await assert.rejects(callTransfer(true), error => error.code === 'PT409')
  await assert.rejects(callTransfer(false, submitted.id), error => error.code === 'PT409')
  await assert.rejects(db.query("update lesson_progress set attachments='{\"transfer\":{\"grade\":5}}' where id=$1",[submitted.id]),
    error => error.code === 'PT409')
  assert.deepEqual((await db.query('select * from lesson_progress where id=$1',[submitted.id])).rows[0], submitted)

  await mark(a, true, 5)
  const first = [{ present: true, grade: 5, schedule_lesson_id: a }]
  assert.deepEqual(await attendance(), first)
  await mark(b, false, null)
  assert.deepEqual(await attendance(), first)
  const second = async () => (await db.query('select attendance from teacher_lesson_sessions where schedule_id=$1',[b])).rows[0].attendance[student]
  assert.equal(await second(), false)
  await mark(b, null, null)
  assert.deepEqual(await attendance(), first)
  assert.equal(await second(), null)
  await assert.rejects(mark(b, true, 4), /другого занятия/)
  assert.deepEqual(await attendance(), first)
  assert.equal(await second(), null)
  await mark(a, false, null)
  assert.deepEqual(await attendance(), [{ present: false, grade: null, schedule_lesson_id: a }])
  await mark(a, null, null)
  assert.deepEqual(await attendance(), [])

  await db.query("insert into lesson_attendance(student_id,lesson_date,present,lesson_title,grade) values($1,'2026-12-12',true,'Практика',4)",[student])
  await mark(b, null, null)
  assert.deepEqual(await attendance(), [{ present: true, grade: 4, schedule_lesson_id: null }])
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other])
  await assert.rejects(callTransfer(true), error => error.code === '42501')
  console.log('PASS: stale homework transfer and legacy upsert preserve real attempts, same-title journal events remain isolated')
} finally { await db.close() }
