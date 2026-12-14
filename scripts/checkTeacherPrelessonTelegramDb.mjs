import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const teacher = id(1)
const unlinked = id(2)
const course = id(3)
const otherCourse = id(4)
const group = id(5)
const lesson = id(6)
const otherLesson = id(7)
const recording = id(8)
const rows = async (sql, params = []) => (await db.query(sql, params)).rows
const plan = async now => (await rows('select iskra_private.teacher_prelesson_plan($1) as n', [now]))[0].n

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema iskra_private; create schema cron;
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
    create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
    create table courses(id uuid primary key,created_by uuid,status text);
    create table lessons(id uuid primary key,course_id uuid,title text,kind text,delivery_mode text,
      rec_date date,youtube_url text,materials jsonb,content jsonb);
    create table groups(id uuid primary key,created_by uuid);
    create table students(id uuid primary key,created_by uuid,group_id uuid);
    create table schedule_lessons(id uuid primary key,lesson_id uuid,date date,time_start text,time_end text,
      group_id uuid,student_id uuid,node_type text,status text,lesson_title text);
    create table notifications(recipient_id uuid,recipient_role text,type text,title text,body text,link jsonb);
    create table reminder_outbox(status text,send_at timestamptz);
  `)
  for (const file of [
    '20261210131433_teacher_lesson_readiness.sql',
    '20261210200001_teacher_readiness_calendar_coverage.sql',
    '20261212080000_teacher_prelesson_telegram.sql',
    '20261214090000_teacher_digest_dual_time.sql',
    '20261214115100_teacher_digest_meridiem.sql',
    '20261214115600_teacher_digest_time_punctuation.sql',
  ]) await db.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'))

  const labels = await rows(`select
    iskra_private.teacher_digest_time('2026-12-14 12:03:00+00','Asia/Bangkok') as thailand,
    iskra_private.teacher_digest_time('2026-12-14 13:00:00+00','Europe/Moscow') as moscow,
    iskra_private.teacher_digest_time('2026-12-14 17:05:00+00','Asia/Bangkok') as midnight`)
  assert.deepEqual(labels[0], {
    thailand: '7:03 PM | 19:03 · (15:03 МСК)',
    moscow: '4:00 PM | 16:00 МСК',
    midnight: '12:05 AM | 00:05 · (20:05 МСК, 14.12)',
  })

  await db.query('insert into auth.users values ($1,\'{"timezone":"Asia/Bangkok"}\'),($2,\'{}\')', [teacher, unlinked])
  await db.query('insert into courses values ($1,$2,\'published\'),($3,$4,\'published\')', [course, teacher, otherCourse, unlinked])
  await db.query('insert into groups values ($1,$2)', [group, teacher])
  await db.query(`insert into lessons(id,course_id,title,delivery_mode) values
    ($1,$2,'Живой урок',null),($3,$4,'Без подписки',null),($5,$2,'Запись','recording')`,
    [lesson, course, otherLesson, otherCourse, recording])
  await db.query("insert into public.teacher_lesson_telegram values ($1,100,now()-interval '3 days')", [teacher])

  const now = (await rows("select date_trunc('minute',now()) as value"))[0].value
  const insert = (number, lessonId, ownerGroup, minutes, status = 'upcoming', start = now) => db.query(`
    insert into schedule_lessons(id,lesson_id,date,time_start,group_id,status,lesson_title)
    select $1,$2,msk::date,to_char(msk,'HH24:MI'),$3,$4,'Ручной урок'
    from (select (($5::timestamptz+make_interval(mins=>$6)) at time zone 'Europe/Moscow') as msk) t
  `, [id(number), lessonId, ownerGroup, status, start, minutes])

  await insert(10, lesson, null, 6)
  await insert(11, lesson, null, 9)
  await insert(12, null, group, 10)
  await insert(13, otherLesson, null, 9)
  await insert(14, recording, null, 9)
  await insert(15, lesson, null, 9, 'cancelled')
  await insert(16, lesson, null, 11)
  await insert(17, lesson, null, 9, 'completed')

  assert.equal(await plan(now), 2)
  assert.equal(await plan(now), 0)
  const queued = await rows('select schedule_id,body from iskra_private.teacher_lesson_digests order by schedule_id')
  assert.deepEqual(queued.map(row => row.schedule_id), [id(11), id(12)])
  assert.match(queued[0].body, /^\d{1,2}:\d{2} [AP]M \| \d{2}:\d{2} · \(\d{2}:\d{2} МСК(?:, \d{2}\.\d{2})?\) · Живой урок/)
  assert.match(queued[0].body, /Добавить материалы/)
  assert.match(queued[1].body, /Проверьте привязку/)
  assert.equal((await rows('select count(*)::int as n from notifications'))[0].n, 0)

  await db.query("update schedule_lessons set status='cancelled' where id=$1", [id(12)])
  const claimed = await rows('select * from public.teacher_lesson_digest_claim(20)')
  assert.equal(claimed.length, 1)
  assert.equal(Number(claimed[0].chat_id), 100)
  const crossesMidnight = (await rows(`select (($1::timestamptz+interval '9 minutes') at time zone 'Asia/Bangkok')::date >
    (now() at time zone 'Asia/Bangkok')::date as value`, [now]))[0].value
  assert.equal(claimed[0].phase, crossesMidnight ? 'before_lesson_tomorrow' : 'before_lesson')
  await db.query('select public.teacher_lesson_digest_mark($1,100,true,false,false)', [claimed[0].id])
  assert.equal((await rows('select * from public.teacher_lesson_digest_claim(20)')).length, 0)

  await db.query(`update schedule_lessons set status='upcoming',
    time_start=to_char(time_start::time+interval '1 hour','HH24:MI') where id=$1`, [id(12)])
  assert.equal((await rows('select * from public.teacher_lesson_digest_claim(20)')).length, 0)

  const testDate = (await rows(`select
    (((now() at time zone 'Asia/Bangkok')::date+7+time '23:55') at time zone 'Asia/Bangkok') as near_midnight,
    (((now() at time zone 'Asia/Bangkok')::date+7+time '08:00') at time zone 'Asia/Bangkok') as morning,
    (((now() at time zone 'Asia/Bangkok')::date+7+time '19:00') at time zone 'Asia/Bangkok') as evening,
    ((now() at time zone 'Asia/Bangkok')::date+8)::text as next_day`))[0]
  const midnight = testDate.near_midnight
  await insert(20, lesson, null, 10, 'upcoming', midnight)
  assert.equal(await plan(midnight), 1)
  const nextDay = (await rows('select lesson_date::text as day from iskra_private.teacher_lesson_digests where schedule_id=$1', [id(20)]))[0]
  assert.equal(nextDay.day, testDate.next_day)
  await db.query("update iskra_private.teacher_lesson_digests set next_attempt_at=now(),created_at=now() where schedule_id=$1", [id(20)])
  assert.equal((await rows('select * from public.teacher_lesson_digest_claim(20)'))[0].phase, 'before_lesson_tomorrow')

  const later = new Date(new Date(now).getTime()+300000)
  await insert(22, null, group, 10, 'upcoming', later)
  assert.equal(await plan(later), 1)
  assert.equal((await rows('select state from iskra_private.teacher_lesson_digests where schedule_id=$1', [id(22)]))[0].state, 'queued')
  await db.query("update iskra_private.teacher_lesson_digests set next_attempt_at=now(),created_at=now()-interval '1 second' where schedule_id=$1", [id(22)])
  await db.query('update public.teacher_lesson_telegram set chat_id=200,linked_at=now() where teacher_id=$1', [teacher])
  assert.equal((await rows('select * from public.teacher_lesson_digest_claim(20)')).length, 0)

  const morning = testDate.morning
  await insert(21, lesson, null, 240, 'upcoming', morning)
  const dailyPlan = async value => (await rows('select iskra_private.teacher_lesson_plan($1) as n', [value]))[0].n
  assert.equal(await dailyPlan(morning), 1)
  assert.equal(await dailyPlan(morning), 0)
  assert.equal(await dailyPlan(testDate.evening), 1)
  const dailyDigests = await rows("select title,body from iskra_private.teacher_lesson_digests where phase in ('morning','evening') order by phase")
  assert.equal(dailyDigests.length, 2)
  assert.equal(dailyDigests[0].title, 'Уроки завтра')
  assert.equal(dailyDigests[1].title, 'Уроки сегодня')
  assert.match(dailyDigests[0].body, /12:05 AM \| 00:05 · \(20:05 МСК, \d{2}\.\d{2}\) · Живой урок/)
  assert.match(dailyDigests[1].body, /12:00 PM \| 12:00 · \(08:00 МСК\) · Живой урок/)
  assert.equal((await rows("select count(*)::int as n from notifications where type='lesson_readiness'"))[0].n, 2)
  assert.equal((await rows("select has_function_privilege('authenticated','iskra_private.teacher_prelesson_plan(timestamptz)','EXECUTE') as allowed"))[0].allowed, false)
  const dispatch = (await rows("select pg_get_functiondef('public.reminders_dispatch()'::regprocedure) as definition"))[0].definition
  assert.match(dispatch, /perform iskra_private.teacher_prelesson_plan\(\)/)
  assert.ok(dispatch.indexOf('perform iskra_private.teacher_prelesson_plan()') < dispatch.indexOf('if not exists (select 1 from public.reminder_outbox'))
  console.log('PASS pre-lesson Telegram: opt-in, timing, deduplication, moved/cancelled classes, timezone, daily digests and permissions')
} finally {
  await db.close()
}
