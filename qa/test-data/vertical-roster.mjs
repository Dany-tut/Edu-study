import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const db = new PGlite()
const source=readFileSync('supabase/migrations/20261130015619_admin_test_data_weekly.sql','utf8')
const extract=name=>source.match(new RegExp('create or replace function '+name.replaceAll('.','\\.')+'\\([\\s\\S]*?end \\$\\$;'))[0]
const generator=extract('iskra_private.refresh_admin_test_data_for_owner')
const guard=extract('iskra_private.guard_test_data_roots')
const entry=extract('iskra_private.refresh_admin_test_data')
const migration=readFileSync('supabase/migrations/20261130034117_admin_test_data_vertical_roster.sql','utf8')
await db.exec(`
create schema auth;create schema iskra_private;
create role anon;create role authenticated;create role service_role;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.owner',true),'')::uuid$$;
create function public.is_admin() returns boolean language sql stable as $$select coalesce(nullif(current_setting('qa.admin',true),''),'false')::boolean$$;
create function public.mfa_ok() returns boolean language sql stable as $$select coalesce(nullif(current_setting('qa.mfa',true),''),'false')::boolean$$;
create table admin_test_data_sets(id uuid primary key default gen_random_uuid(),owner_id uuid unique,anchor_date date,populated_until date,next_refresh_date date,refreshed_at timestamptz);
create table groups(id uuid primary key default gen_random_uuid(),name text,subject text,level text,start_date date,created_by uuid,test_data_set_id uuid);
create table students(id uuid primary key default gen_random_uuid(),person_id uuid default gen_random_uuid(),group_id uuid,name text,subject text,subjects text[],started_at date,created_by uuid,comment text,invite_token text,test_data_set_id uuid,auth_user_id uuid,email text,phone text,telegram_link text,parent_contact text,billing_kind text);
create table courses(id uuid primary key default gen_random_uuid(),title text,short_id text,subject text,level text,status text,group_ids uuid[],student_ids uuid[] default '{}',created_by uuid,test_data_set_id uuid);
create table course_modules(id uuid primary key default gen_random_uuid(),course_id uuid,label text,position integer);
create table course_enrollments(id uuid primary key default gen_random_uuid(),course_id uuid,student_id text,access_mode text,created_by uuid);
create table lessons(id uuid primary key default gen_random_uuid(),course_id uuid,module_id uuid,title text,short_id text,position integer,lesson_number integer,kind text,test_tasks jsonb,homework jsonb,test_data_set_id uuid,scheduled_date text,scheduled_time text,scheduled_duration integer);
create table admin_test_data_plan(set_id uuid,course_id uuid,ordinal integer,lesson_id uuid,planned_date date,populated boolean default false,schedule_snapshot jsonb,primary key(set_id,course_id,ordinal));
create table schedule_lessons(id uuid primary key default gen_random_uuid(),group_id uuid,lesson_id uuid,date date,time_start text,time_end text,subject text,lesson_title text,lesson_number integer,status text);
create table homework(id uuid primary key default gen_random_uuid(),group_id uuid,lesson_id uuid,title text,due_date date,assigned_at date,total_students integer,created_by uuid,basic_tasks jsonb);
create table lesson_attendance(id uuid primary key default gen_random_uuid(),student_id uuid,group_id uuid,lesson_date date,lesson_title text,present boolean,grade smallint,source text,schedule_lesson_id uuid,unique(student_id,lesson_date));
create table lesson_progress(id uuid primary key default gen_random_uuid(),student_id uuid,lesson_ref text,subject text,status text,score integer,attachments jsonb,updated_at timestamptz,review_comment text,unique(student_id,lesson_ref));
create table teacher_lesson_sessions(schedule_id uuid);
create table teacher_tasks(id uuid primary key default gen_random_uuid(),created_by uuid,type_id text,type_label text,title text,date text,time text,comment text,done boolean default false,created_at timestamptz default now());
${guard}
${generator}
${entry}
revoke all on function iskra_private.refresh_admin_test_data_for_owner(uuid,boolean) from public,anon,authenticated,service_role;
`)
for(const table of ['students','groups','courses','lessons'])await db.exec(`create trigger test_root before insert or update on ${table} for each row execute function iskra_private.guard_test_data_roots()`)
const owner='00000000-0000-4000-8000-000000000001'
await db.exec(`set qa.owner='${owner}';set qa.admin='true';set qa.mfa='true';`)
// Independent non-test canaries with the SAME administrator owner.
await db.exec(`
insert into groups(id,name,subject,created_by) values('00000000-0000-4000-8000-000000000010','REAL CONTROL','Химия','${owner}');
insert into courses(id,title,short_id,subject,status,group_ids,created_by) values('00000000-0000-4000-8000-000000000011','REAL CONTROL','control','Химия','draft',array['00000000-0000-4000-8000-000000000010'::uuid],'${owner}');
insert into students(id,name,group_id,subject,subjects,email,created_by) values('00000000-0000-4000-8000-000000000012','REAL CONTROL','00000000-0000-4000-8000-000000000010','Химия',array['Химия'],'canary@example.invalid','${owner}');
insert into course_enrollments(course_id,student_id,access_mode,created_by) values('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012','full','${owner}');
insert into lessons(id,course_id,title,short_id) values('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000011','REAL CONTROL','real-control');
insert into homework(group_id,lesson_id,title,total_students,created_by) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000013','REAL CONTROL',1,'${owner}');
`)
const realHomework=await db.query("select to_jsonb(h) as row from homework h where title='REAL CONTROL'")
const refresh=()=>db.query('select iskra_private.refresh_admin_test_data()')
const scalar=async sql=>(await db.query(sql)).rows[0]
await refresh()
assert.equal((await scalar('select count(*)::int as n from students where test_data_set_id is not null')).n,24)
const oldIds=(await db.query('select id from students order by id')).rows.map(r=>r.id)
const oldIdsSQL=oldIds.map(v=>`'${v}'`).join(',')
const snapshot=async()=>{
 const result={}
 for(const [table,where]of [['students',`id in (${oldIdsSQL})`],['groups','true'],['courses','true'],['lessons','true'],['lesson_attendance',`student_id in (${oldIdsSQL})`],['lesson_progress',`student_id in (${oldIdsSQL})`]])result[table]=(await db.query(`select to_jsonb(t) as row from ${table} t where ${where} order by id`)).rows
 return result
}
// A manual mark/review is a preservation canary.
await db.exec(`update lesson_progress set score=73,review_comment='KEEP MANUAL REVIEW' where id=(select id from lesson_progress limit 1); update lesson_attendance set grade=2 where id=(select id from lesson_attendance limit 1);`)
const before=await snapshot()
const attrs=await db.query("select proowner,proacl,proconfig,prosecdef from pg_proc where oid='iskra_private.refresh_admin_test_data_for_owner(uuid,boolean)'::regprocedure")
await db.exec(migration)
assert.deepEqual((await db.query("select proowner,proacl,proconfig,prosecdef from pg_proc where oid='iskra_private.refresh_admin_test_data_for_owner(uuid,boolean)'::regprocedure")).rows,attrs.rows)
// The cron path still has six pupils until an interactive admin expands it.
await db.exec(`update admin_test_data_sets set next_refresh_date=current_date-1;set qa.owner='';set qa.admin='false';set qa.mfa='false';`)
await db.query('select iskra_private.refresh_admin_test_data_for_owner($1,true)',[owner])
assert.equal((await scalar('select count(*)::int as n from students where test_data_set_id is not null')).n,24)
await db.exec(`set qa.owner='${owner}';set qa.admin='true';set qa.mfa='true';`)
await refresh()
assert.equal((await scalar('select count(*)::int as n from students where test_data_set_id is not null')).n,120)
assert.deepEqual((await db.query('select count(*)::int as n from students where test_data_set_id is not null group by group_id')).rows.map(r=>r.n),[30,30,30,30])
assert.deepEqual(await snapshot(),before)
assert.deepEqual((await db.query("select to_jsonb(h) as row from homework h where title='REAL CONTROL'")).rows,realHomework.rows)
assert.equal((await scalar("select count(*)::int as n from homework h where h.title<>'REAL CONTROL' and total_students<>30")).n,0)
assert.equal((await scalar('select count(*)::int as n from students s left join course_enrollments e on e.student_id=s.id::text where e.id is null')).n,0)
assert.equal((await scalar('select count(*)::int as n from students where test_data_set_id is not null and (auth_user_id is not null or email is not null or phone is not null or billing_kind is not null or invite_token is not null)')).n,0)
assert.equal((await scalar('select count(distinct person_id)::int as n from students where test_data_set_id is not null')).n,120)
const counts=async()=>(await db.query(`select (select count(*) from students where test_data_set_id is not null)::int as students,(select count(*) from lesson_progress)::int as progress,(select count(*) from lesson_attendance)::int as attendance,(select count(*) from course_enrollments e join students s on s.id::text=e.student_id where s.test_data_set_id is not null)::int as enrolments`)).rows
const first=await counts();await refresh();assert.deepEqual(await counts(),first);assert.deepEqual(await snapshot(),before)
// Existing larger cohorts are never truncated to the new minimum.
await db.exec('begin')
const extra=(await db.query(`insert into students(group_id,name,subject,subjects,started_at,created_by,comment,invite_token,test_data_set_id) select g.id,'EXTRA KEEP',g.subject,array[g.subject],current_date,'${owner}','manual test pupil',null,g.test_data_set_id from groups g where g.test_data_set_id is not null limit 1 returning id,group_id`)).rows[0]
await db.query(`insert into course_enrollments(course_id,student_id,access_mode,created_by) select id,$1,'by_date',$2 from courses where group_ids[1]=$3 and test_data_set_id is not null`,[extra.id,owner,extra.group_id])
await refresh()
assert.equal((await db.query('select count(*)::int as n from students where group_id=$1',[extra.group_id])).rows[0].n,31)
assert.equal((await db.query('select count(*)::int as n from students where id=$1',[extra.id])).rows[0].n,1)
await db.exec('rollback')
for(const config of [`set qa.admin='false'`,`set qa.admin='true';set qa.mfa='false'`,`set qa.mfa='true';set qa.owner=''`]){await db.exec(config);await assert.rejects(refresh(),/Administrator access required/)}
assert.deepEqual(await counts(),first)
await assert.rejects(db.exec(migration),/Test generator changed/);await db.exec('rollback')
console.log(JSON.stringify({pass:true,originalPupils:24,pupils:120,groups:4,perGroup:30,counts:first[0],originalRowsUnchanged:true,realControlRootsAndHomeworkUnchanged:true,manualReviewAndMarkKept:true,retryNoDuplicates:true,cronNoNewPupils:true,authGuards:true,aclUnchanged:true,repeatDDLRejected:true,largerCohortPreserved:true,scope:'Isolated PGlite, actual function/root guard bodies, reduced schema and mocked auth functions. Not Supabase RLS/HTTP/full schema or production.'}))
await db.close()
