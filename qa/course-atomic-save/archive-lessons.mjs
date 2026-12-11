import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [owner, other, course, otherCourse, first, second, neighbor, foreign] = Array.from({ length: 8 }, (_, i) => id(i + 1))
const [future, past, live, withHistory, untouched] = Array.from({ length: 5 }, (_, i) => id(i + 20))

try {
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.actor_id', true)::uuid $$;
    create table courses (id uuid primary key, short_id text unique, created_by uuid not null);
    create table lessons (id uuid primary key, course_id uuid references courses(id) on delete cascade, short_id text unique, title text);
    create table course_item_visibility (course_id uuid references courses(id) on delete cascade, item_kind text, item_key text, hidden boolean,
      primary key (course_id, item_kind, item_key));
    create table schedule_lessons (id uuid primary key, lesson_id uuid references lessons(id) on delete set null, date date, time_start text, status text);
    create table teacher_lesson_sessions (schedule_id uuid references schedule_lessons(id));
    create table lesson_attendance (schedule_lesson_id uuid references schedule_lessons(id));
    grant usage on schema auth, public to authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    insert into courses values ('${course}', 'archive-qa', '${owner}'), ('${otherCourse}', 'foreign-qa', '${other}');
    insert into lessons values
      ('${first}', '${course}', 'archive-qa-first', 'First'), ('${second}', '${course}', 'archive-qa-second', 'Second'),
      ('${neighbor}', '${course}', 'archive-qa-neighbor', 'Neighbor'), ('${foreign}', '${otherCourse}', 'foreign-qa-first', 'Foreign');
    insert into schedule_lessons values
      ('${future}', '${first}', current_date + 4, '12:00', 'upcoming'),
      ('${past}', '${first}', current_date - 4, '12:00', 'upcoming'),
      ('${live}', '${second}', current_date + 4, '12:00', 'live'),
      ('${withHistory}', '${second}', current_date + 4, '12:20', 'upcoming'),
      ('${untouched}', '${neighbor}', current_date + 4, '12:40', 'upcoming'),
      ('${id(26)}', '${foreign}', current_date + 4, '13:00', 'upcoming');
    insert into teacher_lesson_sessions values ('${withHistory}');
    insert into lesson_attendance values ('${past}');
  `)
  await db.exec(readFileSync('supabase/migrations/20261211161828_archive_course_lessons.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/20261211175000_guard_scheduled_lesson_deletion.sql', 'utf8'))
  await db.exec(`alter table schedule_lessons enable row level security;
    create policy test_calendar on schedule_lessons to authenticated
      using (current_setting('test.calendar_hidden', true) is distinct from 'on')`)
  await db.exec(`set role authenticated; set test.actor_id = '${owner}'`)
  const archive = (refs, pending = []) => db.query("select archive_course_lessons('archive-qa', $1::text[], $2::text[]) as result", [refs, pending])
  const selected = ['archive-qa-first', 'archive-qa-second']
  await db.exec("set test.calendar_hidden = 'on'")
  assert.deepEqual((await db.query('select id from schedule_lessons')).rows, [])
  await assert.rejects(db.query(`delete from lessons where id = '${first}'`), { code: '22023' })
  await db.exec("set test.calendar_hidden = 'off'")
  assert.equal((await db.query(`select lesson_id from schedule_lessons where id = '${future}'`)).rows[0].lesson_id, first)
  await assert.rejects(archive(['archive-qa-first', 'foreign-qa-first']), /Lesson selection changed/)
  assert.deepEqual((await db.query("select * from get_course_editor_visibility('archive-qa')")).rows, [])
  const accepted = (await archive(selected)).rows[0].result
  assert.deepEqual(accepted, { archived_refs: selected, cancelled_count: 1 })
  const saved = (await db.query("select item_key, hidden, archived_at from get_course_editor_visibility('archive-qa') order by item_key")).rows
  assert.deepEqual(saved.map(r => [r.item_key, r.hidden, !!r.archived_at]), selected.map(ref => [ref, true, true]))
  assert.deepEqual((await archive(selected)).rows[0].result, { archived_refs: selected, cancelled_count: 0 })
  assert.deepEqual((await db.query("select item_key, hidden, archived_at from get_course_editor_visibility('archive-qa') order by item_key")).rows, saved)
  await assert.rejects(db.query(`delete from lessons where id = '${first}'`), /history must be retained/)
  await assert.rejects(db.query(`update schedule_lessons set status = 'live' where id = '${future}'`), /cannot be scheduled/)
  await assert.rejects(db.query(`insert into schedule_lessons values ('${id(30)}', '${first}', current_date + 5, '13:00', 'upcoming')`), /cannot be scheduled/)
  await db.query(`update lessons set title = 'Neighbor autosave' where id = '${neighbor}'`)
  assert.equal((await db.query(`select title from lessons where id = '${neighbor}'`)).rows[0].title, 'Neighbor autosave')
  const slots = (await db.query(`select id, status from schedule_lessons where id <> '${id(26)}' order by id`)).rows
  assert.deepEqual(slots, [[future, 'cancelled'], [past, 'upcoming'], [live, 'live'], [withHistory, 'upcoming'], [untouched, 'upcoming']]
    .map(([slotId, status]) => ({ id: slotId, status })))
  assert.deepEqual((await db.query('select * from teacher_lesson_sessions')).rows, [{ schedule_id: withHistory }])
  assert.deepEqual((await db.query('select * from lesson_attendance')).rows, [{ schedule_lesson_id: past }])
  await assert.rejects(archive([], ['foreign-qa-pending']), /Explicit lesson references/)
  const pending = ['archive-qa-lesson-pending']
  assert.deepEqual((await archive([], pending)).rows[0].result, { archived_refs: pending, cancelled_count: 0 })
  const view = (await db.query("select item_key from get_course_editor_visibility('archive-qa') where archived_at is not null order by item_key")).rows
  assert.deepEqual(view.map(r => r.item_key), [...selected, ...pending].sort())
  await db.exec(`set test.actor_id = '${other}'`)
  await assert.rejects(archive(selected), /Course owner required/)
  await db.query(`delete from courses where id = '${otherCourse}'`)
  assert.deepEqual((await db.query(`select lesson_id from schedule_lessons where id = '${id(26)}'`)).rows, [{ lesson_id: null }])
  console.log('PASS archive: history, neighboring edit, retry and reload; legacy deletion blocked through RLS; course teardown unchanged')
} finally {
  await db.close()
}
