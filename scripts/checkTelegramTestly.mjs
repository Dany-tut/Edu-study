import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema iskra_private;
create function public.is_admin() returns boolean language sql as $$select false$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table students(id uuid primary key,auth_user_id uuid,name text,person_id uuid,group_id uuid,created_by uuid);
create table student_tg_links(student_id uuid primary key references students(id),chat_id bigint,username text,first_name text,linked_at timestamptz default now(),blocked_at timestamptz);
create table tg_link_codes(code text primary key,student_id uuid,created_by uuid,used_at timestamptz,expires_at timestamptz);
create table notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid,recipient_role text,type text,title text,body text,link jsonb);
create table homework(id uuid primary key,lesson_id uuid,title text,status text,due_date date,created_by uuid);
create table lessons(id uuid primary key,short_id text,title text);
create table lesson_progress(id uuid primary key default gen_random_uuid(),student_id uuid,lesson_ref text,status text,score integer,unique(student_id,lesson_ref));
create function iskra_private.reminders_teacher_of(uuid) returns uuid language sql as $$select null::uuid$$;
create function iskra_private.reminders_hw_done(uuid,uuid) returns boolean language sql as $$select exists(select 1 from lesson_progress where student_id=$1 and lesson_ref='hw-'||$2 and status in ('submitted','completed'))$$;
create function iskra_private.teacher_feature_on(uuid,text) returns boolean language sql as $$select false$$;
`)
const previous=readFileSync('supabase/migrations/20261210111138_student_tg_notify.sql','utf8')
await db.exec(previous.slice(previous.indexOf('alter table'),previous.indexOf('-- ── 5. Расписание')))
await db.exec(readFileSync('supabase/migrations/20261211053708_student_tg_live_card_lifecycle.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261211062055_tg_card_retirement_retry.sql','utf8'))
await db.exec('create publication supabase_realtime')
await db.exec(readFileSync('supabase/migrations/0044_tg_dialogs.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261217070400_student_bot_conversation.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261217071500_student_bot_worker_role.sql','utf8'))
await db.exec(`create table auth.users(id uuid primary key,email text);
alter table lesson_progress add column attachments jsonb, add column updated_at timestamptz default now();
create or replace function iskra_private.reminders_teacher_of(p uuid) returns uuid language sql as $$select created_by from students where id=p$$;`)
await db.exec(readFileSync('supabase/migrations/20261217150000_testly_teacher_tg_message.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261217213000_testly_tg_student_any_card.sql','utf8'))
const one=async(sql,p)=>(await db.query(sql,p)).rows[0]
const scalar=async(sql,p)=>Object.values(await one(sql,p))[0]
let checks=0
function equal(a,b,label){assert.deepEqual(a,b,label);checks++}
await db.exec(`create or replace function iskra_private.tg_quiet(p_at timestamptz) returns timestamptz language sql stable as $$ select p_at $$`)
const auth='30000000-0000-0000-0000-000000000001', teacher='40000000-0000-0000-0000-000000000001', stranger='40000000-0000-0000-0000-000000000002'
const sid='10000000-0000-0000-0000-000000000001', other='10000000-0000-0000-0000-000000000002'
const msg='50000000-0000-0000-0000-000000000001', msg2='50000000-0000-0000-0000-000000000002'
await db.exec(`insert into auth.users values('${teacher}','Teacher@x.ru'),('${stranger}','other@x.ru');
insert into students(id,name,auth_user_id,created_by) values('${sid}','Эрик','${auth}','${teacher}'),('${other}','Эрик','${auth}','${stranger}');
insert into lesson_progress(student_id,lesson_ref,status,score,attachments) values('${sid}','hw-alk','completed',80,'{"v":"basic-1","rows":[{"type":"testly","testly":{"testId":"z2e73sgdb8"}}]}');`)
const send=(m,kind='result',email='teacher@x.ru')=>scalar(`select tg_testly_message($1,$2,'z2e73sgdb8',$3,$4,'✅ ДЗ № 1','16 из 20')`,[auth,email,m,kind])
equal((await send(msg)).state,'unlinked','not linked: message waits')
equal(await scalar(`select tg_testly_state($1,'teacher@x.ru')`,[auth]),{student:true,linked:false,blocked:false},'state: not linked')
equal(await scalar(`select tg_testly_state($1,'nobody@x.ru')`,[auth]),{student:true,linked:false,blocked:false},'other teacher email: still an Iskra student')
equal(await scalar(`select tg_testly_state('30000000-0000-0000-0000-000000000009','teacher@x.ru')`),{student:false,linked:false,blocked:false},'unknown account is not an Iskra student')
const inv=await scalar(`select tg_testly_invite($1,'teacher@x.ru')`,[auth])
equal(/^[0-9a-f]{32}$/.test(inv.code),true,'invite code')
equal(await scalar(`select self and student_id='${sid}' and created_by='${teacher}' from tg_link_codes where code=$1`,[inv.code]),true,'self code for the teacher card')
equal(await scalar(`select tg_link_claim($1,77,null,null)`,[inv.code]),'Эрик','student presses Start')
equal(await scalar(`select count(*)::int from student_tg_links where chat_id=77`),2,'self code links every card of the account')
const q=await send(msg)
equal(q.state,'queued','linked: queued')
equal((await send(msg)).id,q.id,'resend is idempotent')
await db.exec(`update tg_outbox set due_at=now()-interval '1 minute' where status='queued'`)
const rows=(await db.query('select * from tg_notify_claim(30)')).rows
equal(rows.length,1,'one row')
const r=rows[0]
equal([r.event,r.student_id,r.lesson_ref,r.entity_key],['teacher',sid,'hw-alk','work:'+sid+':hw-alk'],'teacher card of this homework')
equal([r.link.kind,r.link.testlyMessageId,r.link.lessonRef],['result',msg,'hw-alk'],'link carries kind and message')
equal(await scalar(`select tg_notify_ready($1,77)`,[r.id]),true,'not stale')
equal(await scalar(`select tg_testly_read(77,$1)`,[msg]),false,'read before delivery is refused')
equal(await scalar(`select tg_notify_finish($1,77,true,900,true,true)`,[r.id]),true,'delivered')
equal(await scalar(`select tg_testly_read(77,$1)`,[msg]),true,'read by the recipient')
equal(await scalar(`select tg_testly_read(78,$1)`,[msg]),false,'foreign chat cannot mark read')
equal(await scalar(`select state from tg_cards where chat_id=77 and message_id=900`),'teacher','live card state')
// Iskra's own grade later replaces the same card: one card per homework, no duplicates.
await db.exec(`update lesson_progress set score=90 where student_id='${sid}'`)
await db.exec(`update tg_outbox set due_at=now()-interval '1 minute' where status='queued'`)
const [g]=(await db.query('select * from tg_notify_claim(30)')).rows
equal([g.event,g.entity_key,g.card_message_id],['graded','work:'+sid+':hw-alk',900],'Iskra grade replaces teacher card')
await db.exec(`update tg_outbox set status='sent' where id='${g.id}'`)
const p=await send(msg2,'progress')
await db.exec(`update tg_outbox set due_at=now()-interval '1 minute' where status='queued'`)
const [pr]=(await db.query('select * from tg_notify_claim(30)')).rows
equal([pr.event,pr.entity_key,pr.lesson_ref,pr.link.kind],['teacher',null,null,'progress'],'progress is not a homework card')
equal(p.state,'queued','progress queued')
await db.exec(`update student_tg_links set blocked_at=now() where student_id='${sid}'`)
equal((await send('50000000-0000-0000-0000-000000000003')).state,'blocked','blocked chat')
equal(await scalar(`select has_function_privilege('authenticated','public.tg_testly_message(uuid,text,text,uuid,text,text,text)','execute')`),false,'browser cannot call')
console.log(`Telegram Testly SQL: ${checks} checks passed`)
