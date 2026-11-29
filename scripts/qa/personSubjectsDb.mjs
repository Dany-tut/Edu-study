import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(process.env.ISKRA_PGLITE_MODULE ? pathToFileURL(process.env.ISKRA_PGLITE_MODULE).href : '@electric-sql/pglite')
const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const original = await readFile('supabase/migrations/0122_schedule_add.sql', 'utf8')
await db.exec(`
create role authenticated; create role anon; create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
create table public.groups(id uuid primary key default gen_random_uuid(), name text, subject text, level text, icon text, color text, color_soft text, tracks jsonb not null default '[]', start_date date, total_lessons integer, is_individual boolean, created_by uuid);
create table public.students(id uuid primary key default gen_random_uuid(), invite_token text default gen_random_uuid()::text, group_id uuid references public.groups, name text, created_by uuid, person_id uuid default gen_random_uuid(), subject text, subjects text[], phone text, telegram_link text, parent_contact text, desired_score integer, payment_amount numeric);
create table public.schedule_lessons(id uuid primary key default gen_random_uuid(), group_id uuid, student_id uuid, date date, time_start text, time_end text, lesson_title text, lesson_number integer, subject text, status text, node_type text);
create table public.test_notifications(id uuid);
alter table public.groups enable row level security; alter table public.students enable row level security; alter table public.schedule_lessons enable row level security;
create policy group_owner on public.groups for all to authenticated using(created_by=auth.uid()) with check(created_by=auth.uid());
create policy student_owner on public.students for all to authenticated using(created_by=auth.uid()) with check(created_by=auth.uid());
create policy schedule_owner on public.schedule_lessons for all to authenticated using(exists(select 1 from public.students s where s.id=student_id and s.created_by=auth.uid())) with check(exists(select 1 from public.students s where s.id=student_id and s.created_by=auth.uid()));
grant select,insert,update,delete on public.groups,public.students,public.schedule_lessons to authenticated;
create function public._schedule_owner(p_group uuid,p_student uuid) returns uuid language sql stable security definer set search_path=public as $$select coalesce((select created_by from groups where id=p_group),(select created_by from students where id=p_student))$$;
create function public._hhmm_plus(t text,m integer) returns text language sql as $$select to_char(t::time + make_interval(mins=>m),'HH24:MI')$$;
create function public._schedule_notify(p_id uuid,p_kind text,p_title text,p_body text) returns void language sql security definer as $$insert into public.test_notifications values(p_id)$$;
create function public._schedule_label(p_date date,p_time text) returns text language sql as $$select p_date::text||' '||p_time$$;
`)
await db.exec(original.slice(original.indexOf('create or replace function public.schedule_add('), original.indexOf('-- schedule_undo')))
await db.exec(await readFile('supabase/migrations/20261129130001_schedule_student_subject.sql','utf8'))
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
await db.exec('set role authenticated')
const cards = [{subject:'Химия',level:'ОГЭ',icon:'chem',color:'#786ad7',colorSoft:'#eee',desiredScore:30},{subject:'Биология',level:'ОГЭ',icon:'bio',color:'#786ad7',colorSoft:'#eee',desiredScore:40}]
const create = async (cardList=cards, own=owner, person) => (await db.query(person ? 'select public.create_individual_student($1,$2,$3,$4,$5) as result' : 'select public.create_individual_student($1,$2,$3,$4) as result',[own,'Тимур',JSON.stringify(cardList),JSON.stringify({phone:'fixture'}),...(person?[person]:[])])).rows[0].result
const snapshot = async () => (await db.query('select coalesce(jsonb_agg(s order by s.id),\'[]\') as data from public.students s')).rows[0].data
const request='33333333-3333-4333-8333-333333333333'
const first=await create(cards,owner,request)
assert.ok(first.studentId && first.groupId && first.inviteToken)
const existing=await snapshot()
assert.equal(existing.length,2);assert.equal(new Set(existing.map(s=>s.person_id)).size,1)
assert.deepEqual(existing.map(s=>s.desired_score).sort(),[30,40])
assert.deepEqual(await create(cards,owner,request),first);assert.deepEqual(await snapshot(),existing)
await assert.rejects(create([{...cards[0],desiredScore:31},cards[1]],owner,request));assert.deepEqual(await snapshot(),existing)
await assert.rejects(create([cards[0],{...cards[1],level:''}]))
await assert.rejects(create(cards,other));assert.deepEqual(await snapshot(),existing)
// Production also has permissive staff INSERT policies: ownership must be
// checked by the endpoint itself, even when table policies allow the write.
await db.exec('reset role;create policy test_staff_insert_groups on public.groups for insert to authenticated with check(true);create policy test_staff_insert_students on public.students for insert to authenticated with check(true);set role authenticated;')
await assert.rejects(create(cards,other),/другому преподавателю/);assert.deepEqual(await snapshot(),existing)
await db.exec('reset role;drop policy test_staff_insert_groups on public.groups;drop policy test_staff_insert_students on public.students;set role authenticated;')
await db.exec("reset role; create function public.test_second_card_failure() returns trigger language plpgsql as $$begin if new.subject='Биология' then raise exception 'fixture second-card failure';end if;return new;end$$;create trigger test_failure before insert on public.students for each row execute function public.test_second_card_failure();set role authenticated;")
await assert.rejects(create());assert.deepEqual(await snapshot(),existing)
await db.exec('reset role;drop trigger test_failure on public.students;set role authenticated;')
const independent=(await db.query("insert into public.students(name,created_by,subject,subjects) values('Без курса',$1,'Химия',array['Химия','Биология']) returning id",[owner])).rows[0].id
const add=async (id=independent,subject='Биология',title='Клетка')=>(await db.query("select public.schedule_add_student($1,$2,$3,'2026-12-01','16:00',true) as result",[id,subject,title])).rows[0].result
const added=await add();let rows=(await db.query('select * from public.schedule_lessons')).rows
assert.equal(rows.length,1);assert.equal(rows[0].subject,'Биология');assert.equal(rows[0].student_id,independent);assert.equal(rows[0].group_id,null);assert.equal(added.undo.created[0],rows[0].id)
const retried=await add();assert.equal(retried.id,added.id);assert.equal(retried.reused,true);assert.equal(retried.undo,undefined);assert.equal((await db.query('select * from public.schedule_lessons')).rows.length,1)
await assert.rejects(add(independent,'Математика'))
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);await assert.rejects(add());await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
await db.exec('reset role;drop policy schedule_owner on public.schedule_lessons;create policy schedule_read on public.schedule_lessons for select to authenticated using(true);set role authenticated;')
await assert.rejects(add(independent,'Биология','Другая тема'));assert.equal((await db.query('select * from public.schedule_lessons')).rows.length,1)
await db.exec('reset role;');assert.equal((await db.query('select * from public.test_notifications')).rows.length,1)
await db.exec('set role anon;');await assert.rejects(add())
await db.close()
console.log('PASS: atomic multi-subject registration; second-row/RLS failure rollback; lost-response retries do not duplicate or overwrite; no-course subject-specific scheduling; ownership; invalid subject; notifications rollback; anonymous denial')
