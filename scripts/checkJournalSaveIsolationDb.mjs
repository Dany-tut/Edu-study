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
const attendance = async () => (await db.query('select present,grade,schedule_lesson_id from lesson_attendance order by schedule_lesson_id nulls last')).rows

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema iskra_private; grant usage on schema auth,iskra_private to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select false$$;
    create table groups(id uuid primary key, created_by uuid, name text);
    create table students(id uuid primary key, group_id uuid, created_by uuid, attendance integer, auth_user_id uuid, name text);
    create table lesson_progress(id uuid primary key default gen_random_uuid(), student_id uuid, lesson_ref text,
      subject text, status text, score integer, comment text, attachments jsonb, updated_at timestamptz,
      unique(student_id,lesson_ref));
    create table lessons(id uuid primary key, delivery_mode text, kind text);
    create table schedule_lessons(id uuid primary key, group_id uuid, student_id uuid, lesson_id uuid, status text,
      date date, time_start text, lesson_title text, node_type text, subject text, lesson_number integer);
    create table teacher_lesson_sessions(schedule_id uuid primary key, owner_id uuid, homework_id uuid, private_note text,
      attendance jsonb, homework_draft jsonb, started_at timestamptz, completed_at timestamptz, updated_at timestamptz);
    create table homework(id uuid primary key, lesson_id uuid, group_id uuid, created_by uuid, status text, created_at timestamptz);
    create table lesson_attendance(id uuid primary key default gen_random_uuid(), student_id uuid, group_id uuid, lesson_date date,
      present boolean, lesson_title text, source text, schedule_lesson_id uuid references schedule_lessons(id) on delete set null, grade integer, unique(student_id,lesson_date));
    create function public.teacher_journal_snapshot_v3(uuid,boolean) returns json language plpgsql as $$
    begin return (
      with student_scope as (select id from students where created_by=$1)
      select json_build_object(
      'attempts',(select json_build_object('rows','[]'::json)))
    ); end $$;
    create function iskra_private.refresh_admin_test_data_for_owner(uuid,boolean) returns jsonb language plpgsql as $$
    begin
      insert into public.lesson_attendance(student_id,lesson_date,present,schedule_lesson_id)
      values ('${student}','2026-12-12',true,'${a}')
      on conflict(student_id,lesson_date) do nothing;
      return '{}'::jsonb;
    end $$;
    grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into groups(id,created_by) values('${group}','${owner}');
    insert into students(id,group_id,created_by,attendance) values('${student}','${group}','${owner}',null);
    insert into schedule_lessons(id,group_id,student_id,lesson_id,status,date,time_start,lesson_title,node_type) values
      ('${a}','${group}',null,null,'completed','2026-12-12','09:00','Практика','lesson'),
      ('${b}','${group}',null,null,'completed','2026-12-12','10:00','Практика','lesson');
  `)
  for (const migration of [
    '20261212042155_guard_journal_homework_transfer.sql',
    '20261212042156_isolate_journal_attendance_events.sql',
    '20261122052620_journal_attendance_fast_save_release.sql',
    '20261212060842_allow_multiple_daily_lesson_grades.sql',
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

  // Identical titles on the same day still have distinct event IDs.
  await Promise.all([mark(a, true, 5), mark(b, true, 3)])
  const first = { present: true, grade: 5, schedule_lesson_id: a }
  const second = { present: true, grade: 3, schedule_lesson_id: b }
  assert.deepEqual(await attendance(), [first, second])
  await db.query('select iskra_private.refresh_admin_test_data_for_owner($1,true)',[owner])
  await mark(a, true, 5)
  assert.deepEqual(await attendance(), [first, second])
  const snapshot = (await db.query('select teacher_journal_snapshot_v3($1,false) as data',[owner])).rows[0].data
  assert.deepEqual(Object.values(snapshot.attendanceLinks).map(([id]) => id).sort(), [a,b])
  const readCalendar = async () => (await db.query('select * from student_schedule_attendance($1,$2) order by schedule_id',[student,[a,b]])).rows
  assert.deepEqual(await readCalendar(), [{schedule_id:a,present:true},{schedule_id:b,present:true}])
  await mark(b, false, null)
  assert.deepEqual(await attendance(), [first, { ...second, present:false, grade:null }])
  assert.deepEqual(await readCalendar(), [{schedule_id:a,present:true},{schedule_id:b,present:false}])
  await mark(b, null, null)
  assert.deepEqual(await attendance(), [first])
  await db.query("update schedule_lessons set date='2026-12-13' where id=$1",[a])
  await mark(a, true, 4)
  assert.deepEqual(await attendance(), [{ ...first, grade:4 }])
  await mark(a, null, null)
  assert.deepEqual(await attendance(), [])
  await db.query("update schedule_lessons set date='2026-12-12' where id=$1",[a])

  // An unlinked historical mark cannot become either of two same-title events.
  await db.query("insert into lesson_attendance(student_id,lesson_date,present,lesson_title,grade) values($1,'2026-12-12',true,'Практика',4)",[student])
  const legacy = { present:true, grade:4, schedule_lesson_id:null }
  await mark(b, true, 3)
  assert.deepEqual(await attendance(), [second, legacy])
  await mark(b, null, null)
  assert.deepEqual(await attendance(), [legacy])
  await db.query("update schedule_lessons set status='cancelled' where id=$1",[a])
  const oldId = (await db.query('select id from lesson_attendance')).rows[0].id
  await mark(b, true, 3)
  assert.equal((await db.query('select id from lesson_attendance')).rows[0].id, oldId)
  assert.deepEqual(await attendance(), [second])
  await assert.rejects(db.query("insert into lesson_attendance(student_id,lesson_date,present,schedule_lesson_id) values($1,'2026-12-13',true,$2)",[student,b]), error => error.code === '23505')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other])
  await assert.rejects(callTransfer(true), error => error.code === '42501')
  await assert.rejects(mark(b, true, 5), /недоступно/)
  assert.deepEqual(await attendance(), [second])
  console.log('PASS: stale homework transfer and legacy upsert preserve real attempts, same-title journal events remain isolated')
} finally { await db.close() }
