/** Isolated PostgreSQL tests. Install @electric-sql/pglite@0.3.14 outside the repo,
 * then PGLITE_MODULE=/path/to/pglite/dist/index.js node scripts/checkAdminTestData.mjs.
 * This script never connects to Supabase and contains no real user rows. */
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite')
process.on('uncaughtException', error => { console.error(error.message, error.detail ?? '', error.where ?? ''); process.exit(1) })
const db = new PGlite()
const owner = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const realGroup = '00000000-0000-0000-0000-000000000010'
const scalar = async sql => Object.values((await db.query(sql)).rows[0])[0]
async function denied(sql, pattern) {
  await assert.rejects(db.exec(sql), pattern)
}
try {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema iskra_private;
    create schema cron;
    create table cron.job(jobname text, schedule text, command text);
    create function cron.schedule(text,text,text) returns bigint language sql
      as $$insert into cron.job values($1,$2,$3) returning 1::bigint$$;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select current_setting('test.admin',true)='yes'$$;
    create function public.mfa_ok() returns boolean language sql stable as $$select current_setting('test.mfa',true)='yes'$$;
    create table public.notifications(recipient_id uuid,recipient_role text,type text,title text,body text,link jsonb);
    create table public.app_flags(key text,enabled boolean);
    create table public.plans(code text,name text,price_rub integer,max_students integer);
    create table public.teacher_subscriptions(teacher_id uuid,plan_code text,status text,expires_at timestamptz);`)
  await db.exec(fs.readFileSync(new URL('./fixtures/adminTestDataSchema.sql', import.meta.url), 'utf8'))
  await db.exec(`insert into auth.users(id,raw_app_meta_data) values('${owner}','{"role":"admin"}'),('${other}','{}');set test.uid='${owner}';set test.admin='yes';set test.mfa='yes';set test.today='2026-11-29';
    insert into plans values('small','Small',100,2);insert into teacher_subscriptions values('${owner}','small','active',null);
    insert into groups(id,name,created_by) values('${realGroup}','Real group sentinel','${owner}');
    insert into students(name,group_id,created_by,comment) values('Real student sentinel','${realGroup}','${owner}','MUST SURVIVE');
    insert into courses(id,title,created_by,group_ids) values('00000000-0000-0000-0000-000000000030','Real course sentinel','${owner}',array['${realGroup}']::uuid[]);
    insert into lessons(id,course_id,short_id,title,scheduled_date) values('00000000-0000-0000-0000-000000000040','00000000-0000-0000-0000-000000000030','real-lesson-sentinel','Real lesson sentinel','2027-01-01');
    insert into schedule_lessons(group_id,lesson_id,date,time_start,subject,lesson_title) values('${realGroup}','00000000-0000-0000-0000-000000000040','2027-01-01','09:00','Real subject','Real calendar sentinel');
    insert into homework(group_id,lesson_id,title,due_date,created_by) values('${realGroup}','00000000-0000-0000-0000-000000000040','Real homework sentinel','2027-01-03','${owner}');
    insert into lesson_progress(student_id,lesson_ref,status,score,attachments) select id,'real-lesson-sentinel','completed',93,'{"sentinel":true}'::jsonb from students;
    insert into lesson_attendance(student_id,group_id,lesson_date,present,grade) select id,group_id,'2026-11-27',true,5 from students;`)
  const attempts=fs.readFileSync(new URL('../supabase/migrations/20261101025458_homework_attempt_history.sql',import.meta.url),'utf8');
  const prepare=attempts.slice(attempts.indexOf('create schema if not exists private;'),attempts.indexOf('-- Backfill only existing snapshots.'));
  await db.exec(prepare);
  const record=fs.readFileSync(new URL('../supabase/migrations/20261101101728_preserve_returned_homework_attempt_answers.sql',import.meta.url),'utf8');
  await db.exec(record.slice(record.indexOf('create or replace function'),record.indexOf('commit;')));
  await db.exec('create trigger prepare_homework_attempt before insert or update on lesson_progress for each row execute function private.prepare_homework_attempt();create trigger record_homework_attempt after insert or update on lesson_progress for each row execute function private.record_homework_attempt();');
  const migration = fs.readFileSync(new URL('../supabase/migrations/20261129134841_admin_test_data_release.sql', import.meta.url), 'utf8')
    .replace("today date:=(now() at time zone 'Europe/Moscow')::date;", "today date:=current_setting('test.today')::date;")
  await db.exec(migration)
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261129145550_admin_test_data_homework_answers.sql', import.meta.url), 'utf8').replace("today date:=(now() at time zone 'Europe/Moscow')::date;", "today date:=current_setting('test.today')::date;"))
  const weekly = fs.readFileSync(new URL('../supabase/migrations/20261130015619_admin_test_data_weekly.sql', import.meta.url), 'utf8')
    .replaceAll("today date:=(now() at time zone 'Europe/Moscow')::date;", "today date:=current_setting('test.today')::date;")
  await db.exec(weekly)
  const cronCommand = await scalar("select command from cron.job where jobname='iskra-admin-test-data-weekly'")
  assert.equal(await scalar("select has_function_privilege('authenticated','iskra_private.refresh_due_admin_test_data()','EXECUTE')"),false)
  assert.equal(await scalar("select has_function_privilege('authenticated','iskra_private.refresh_admin_test_data_for_owner(uuid,boolean)','EXECUTE')"),false)
  assert.equal(await scalar(cronCommand),0,'Cron never creates a new test set')
  await db.exec(`create trigger students_enforce_limit before insert on students for each row execute function public.enforce_student_limit();
    create trigger notify_test_student after insert on students for each row execute function public.notify_on_student_insert();
    create trigger notify_test_progress after insert or update on lesson_progress for each row execute function public.notify_on_lesson_progress();
    create trigger ai_test_progress after insert or update on lesson_progress for each row execute function public.hw_ai_grade_track();`)
  const realSnapshot = () => scalar(`select jsonb_build_object('students',(select jsonb_agg(to_jsonb(s)) from students s where test_data_set_id is null),'groups',(select jsonb_agg(to_jsonb(g)) from groups g where test_data_set_id is null),'courses',(select jsonb_agg(to_jsonb(c)) from courses c where test_data_set_id is null),'lessons',(select jsonb_agg(to_jsonb(l)) from lessons l where test_data_set_id is null),'homework',(select jsonb_agg(to_jsonb(h)) from homework h where group_id='${realGroup}'),'schedule',(select jsonb_agg(to_jsonb(e)) from schedule_lessons e where group_id='${realGroup}'),'progress',(select jsonb_agg(to_jsonb(p)) from lesson_progress p where lesson_ref='real-lesson-sentinel'),'attendance',(select jsonb_agg(to_jsonb(a)) from lesson_attendance a where group_id='${realGroup}'))`)
  const before = await realSnapshot()
  await db.query('select public.admin_refresh_test_data()')
  let status = await scalar('select public.admin_test_data_status()')
  assert.equal(await scalar('select students_used from public.my_plan()'),1,'Test students do not consume the real allowance');
  assert.equal(await scalar("select count(*) from course_enrollments where access_mode='by_date'"),24,'Only scheduled days unlock for test students');
  assert.equal(status.students, 24); assert.equal(status.groups, 4); assert.equal(status.courses, 4)
  assert.equal(status.until, '2026-12-18'); assert.equal(status.nextRefresh, '2026-12-06')
  assert.equal(await scalar(`select count(*) from lesson_progress p join students s on s.id=p.student_id where s.test_data_set_id is not null and not exists(select 1 from lessons l join courses c on c.id=l.course_id left join homework h on h.lesson_id=l.id and h.group_id=s.group_id where (l.short_id=p.lesson_ref or p.lesson_ref='hw-'||h.id) and s.group_id=any(c.group_ids) and l.test_data_set_id=s.test_data_set_id)`),0,'Every work and score reaches its own group and course');
  assert.equal(await scalar("select count(*) from lesson_progress where lesson_ref like 'hw-%'"),240,'Standalone homework contains linked answer/score states');
  assert.equal(await scalar("select count(distinct status) from lesson_progress where lesson_ref like 'hw-%'"),4,'Standalone homework covers review, returned, draft and completed');
  assert.equal(await scalar('select count(distinct status) from lesson_progress'),4,'Journal has completed, submitted, returned, current and overdue/missing scenarios');
  assert(status.progress > 100 && status.attendance > 100 && status.homework > 60)
  assert.equal(await scalar('select count(*) from notifications'), 0, 'Synthetic notifications suppressed')
  assert.equal(await scalar(`select count(*) from lessons where test_data_set_id is not null and scheduled_date>'2026-12-18'`), 0)
  assert(await scalar('select count(*) from lessons where scheduled_date is null') > 0, 'Future lessons remain unstarted')
  const allRows = () => scalar(`select jsonb_build_object('students',(select jsonb_agg(to_jsonb(s) order by id) from students s),'lessons',(select jsonb_agg(to_jsonb(l) order by id) from lessons l),'calendar',(select jsonb_agg(to_jsonb(e) order by id) from schedule_lessons e),'homework',(select jsonb_agg(to_jsonb(h) order by id) from homework h),'progress',(select jsonb_agg(to_jsonb(p) order by id) from lesson_progress p),'attendance',(select jsonb_agg(to_jsonb(a) order by id) from lesson_attendance a),'tasks',(select jsonb_agg(to_jsonb(t) order by id) from teacher_tasks t))`)
  const standaloneId = await scalar("select id from lesson_progress where lesson_ref like 'hw-%' and status='completed' order by lesson_ref, student_id limit 1")
  await db.exec(`update lesson_progress set score=61,review_comment='Manual standalone review' where id='${standaloneId}'`)
  const first = await allRows()
  await db.query('select public.admin_refresh_test_data()')
  assert.deepEqual(await allRows(), first, 'Same-day refresh is idempotent')
  // Manual changes survive extension, including a rescheduled future lesson.
  const progressId = await scalar("select id from lesson_progress where lesson_ref like 'test-%' and status='completed' order by lesson_ref, student_id limit 1")
  const eventId = await scalar(`select e.id from schedule_lessons e join lessons l on l.id=e.lesson_id where l.test_data_set_id is not null and e.date>'2026-12-06' limit 1`)
  const dormant=await scalar(`select id from lessons where scheduled_date is null order by lesson_number limit 1`);
  await db.exec(`update lessons set scheduled_date='2026-12-22',scheduled_time='09:30',title='Edited before activation',homework=homework||'{"hwDate":"2026-12-24"}'::jsonb where id='${dormant}'`);
  const lessonId = await scalar(`select lesson_id from schedule_lessons where id='${eventId}'`)
  await db.exec(`update lesson_progress set score=37,status='completed',attachments=attachments||'{"draft":false}'::jsonb,review_comment='Manual review' where id='${progressId}';
    update schedule_lessons set date='2026-12-30',status='cancelled' where id='${eventId}';
    update lessons set scheduled_date='2026-12-30',title='Manual lesson' where id='${lessonId}';
    set test.today='2026-12-06';`)
  await db.exec(`set test.uid='';set test.admin='no';set test.mfa='no';
    update auth.users set raw_app_meta_data='{}' where id='${owner}';`)
  assert.equal(await scalar(cronCommand),0,'Cron skips a former administrator')
  await db.exec(`update auth.users set raw_app_meta_data='{"role":"admin"}' where id='${owner}';`)
  assert.equal(await scalar(cronCommand),1,'Cron refreshes the due set without an authentication session')
  assert.equal(await scalar(cronCommand),0,'A second run cannot extend it early')
  await db.exec(`set test.uid='${owner}';set test.admin='yes';set test.mfa='yes';`)
  status = await scalar('select public.admin_test_data_status()')
  assert.equal(await scalar(`select date::text from schedule_lessons where lesson_id='${dormant}'`),'2026-12-22','Preserve manually scheduled dormant template');
  assert.equal(await scalar(`select due_date::text from homework where lesson_id='${dormant}'`),'2026-12-24');
  assert.equal(await scalar("select count(*) from schedule_lessons where date<'2026-12-06' and status='upcoming'"),0,'Untouched generated past sessions advance to completed');
  assert.equal(status.until, '2026-12-25'); assert.equal(status.nextRefresh, '2026-12-13')
  assert.equal(status.students,24);assert.equal(status.courses,4)
  assert.equal(await scalar(`select score from lesson_progress where id='${progressId}'`),37)
  assert.equal(await scalar(`select review_comment from lesson_progress where id='${progressId}'`),'Manual review')
  assert.equal(await scalar(`select date::text from schedule_lessons where id='${eventId}'`),'2026-12-30')
  assert.equal(await scalar(`select title from lessons where id='${lessonId}'`),'Manual lesson')
  assert.equal(await scalar(`select score from lesson_progress where id='${standaloneId}'`),61,'Manual standalone homework score survives weekly extension')
  assert.equal(await scalar('select count(*) from teacher_tasks'),1)
  assert.equal(await scalar('select count(*) from (select 1 from schedule_lessons group by lesson_id,group_id having count(*)>1) duplicates'),0)
  assert.equal(await scalar('select count(*) from (select 1 from homework group by lesson_id,group_id having count(*)>1) duplicates'),0)
  assert.deepEqual(await realSnapshot(),before,'Real rows byte-for-byte unchanged')
  await db.exec(`alter table courses enable row level security;create policy fixture_public_courses on courses for select using(true);grant select on courses to anon;grant usage on schema auth to anon;set role anon;`);
  assert.equal(await scalar('select count(*) from courses'),1,'Anon can still read permitted real content but cannot read test courses');
  assert.equal(await scalar('select count(*) from admin_test_data_sets'),0);
  await denied('select public.admin_refresh_test_data()',/permission denied/);
  await db.exec('reset role');
  const fakeStudent=await scalar('select id from students where test_data_set_id is not null limit 1')
  const fakeGroup=await scalar('select id from groups where test_data_set_id is not null limit 1')
  await denied(`update students set group_id='${fakeGroup}' where test_data_set_id is null`,/cannot share a group/)
  await denied(`update students set test_data_set_id=null where id='${fakeStudent}'`,/immutable/)
  await denied(`update students set email='real@example.com' where id='${fakeStudent}'`,/contacts or billing/)
  await denied(`insert into lesson_progress(student_id,lesson_ref) select id,(select short_id from lessons where test_data_set_id is not null limit 1) from students where test_data_set_id is null`,/cannot be linked/)
  await denied(`update courses set group_ids=array['${realGroup}']::uuid[] where test_data_set_id is not null`,/cannot be mixed/)
  await db.exec("set test.admin='no'")
  await denied('select public.admin_refresh_test_data()',/Administrator access required/)
  assert.equal(await scalar('select public.admin_test_data_status()'),null)
  await db.exec("set test.admin='yes';set test.mfa='no'")
  await denied('select public.admin_refresh_test_data()',/Administrator access required/)
  await db.exec("set test.mfa='yes'")
  // Failure partway through extension must roll back new lessons, works and task date.
  await db.exec(`create function fail_fixture_write() returns trigger language plpgsql as $$begin raise exception 'Injected failure'; end$$;
    create trigger injected_failure before insert on homework for each row execute function fail_fixture_write();
    set test.today='2026-12-13';`)
  const preFailure=await allRows()
  await denied('select public.admin_refresh_test_data()',/Injected failure/)
  assert.deepEqual(await allRows(),preFailure,'Atomic rollback after partial generation')
  await db.exec('drop trigger injected_failure on homework')
  await db.query('select public.admin_refresh_test_data()')
  // RLS: a different administrator cannot read the first administrator's set.
  await db.exec(`grant usage on schema auth to authenticated;grant select on all tables in schema public to authenticated;
    set test.uid='${other}'; set role authenticated;`)
  assert.equal(await scalar('select count(*) from admin_test_data_sets'),0)
  assert.equal(await scalar('select public.admin_test_data_status()'),null)
  await denied(`insert into admin_test_data_sets(owner_id,anchor_date) values('${other}',current_date)`,/permission denied/)
  await db.exec(`reset role;set test.uid='${owner}'`)
  assert.deepEqual(await realSnapshot(),before)
  console.log('PASS: linked fixtures, 20-day horizon, unstarted lessons, idempotency, weekly extension, manual edits, real-row isolation, mixed-link rejection, admin/MFA/RLS, notification suppression and atomic rollback.')
} finally { await db.close() }
