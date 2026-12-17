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
const one=async(sql)=>(await db.query(sql)).rows[0]
const scalar=async(sql)=>Object.values(await one(sql))[0]
let checks=0
function equal(a,b,label){assert.deepEqual(a,b,label);checks++}
const sid='10000000-0000-0000-0000-000000000001', other='10000000-0000-0000-0000-000000000002',hw='20000000-0000-0000-0000-000000000001'
await db.exec(`insert into students(id,name) values('${sid}','Fixture A'),('${other}','Fixture B');
insert into student_tg_links(student_id,chat_id) values('${sid}',11),('${other}',22);
insert into homework(id,title,status) values('${hw}','Fixture work','active');
insert into lessons(id,short_id,title) values(gen_random_uuid(),'course-1','Fixture lesson');`)
equal(await scalar(`select iskra_private.tg_quiet('2026-12-11 20:00Z')='2026-12-12 05:00Z'::timestamptz`),true,'night postpones until morning')
// Make delivery fixtures independent of test host time; production function is tested above.
await db.exec(`create or replace function iskra_private.tg_quiet(p_at timestamptz) returns timestamptz language sql stable as $$ select p_at $$`)
async function claim(){await db.exec(`update tg_outbox set due_at=now()-interval '1 minute' where status='queued'`);return (await db.query('select * from tg_notify_claim(30)')).rows}
async function finish(r,id){return scalar(`select tg_notify_finish('${r.id}',${r.chat_id},true,${id},true,${r.event!=='submitted'})`)}
async function progress(status,ref='hw-'+hw,student=sid){await db.query(`insert into lesson_progress(student_id,lesson_ref,status,score) values($1,$2,$3,4) on conflict(student_id,lesson_ref) do update set status=excluded.status`,[student,ref,status])}
async function notification(type,ref='hw-'+hw,student=sid){await db.query(`insert into notifications(recipient_id,recipient_role,type,title,body,link) values($1,'student',$2,'Fixture work','Assignment',$3)`,[student,type,{lessonRef:ref,...(type==='homework_assigned'?{homeworkId:hw}:{})}])}
await notification('homework_assigned')
let [r]=await claim();equal(r.event,'assigned','assignment event');const key=r.entity_key
await finish(r,101)
const originalDate=await scalar(`select sent_at from tg_cards where message_id=101`)
equal((await scalar(`select tg_snooze(11,'q:${r.id}','later')`)).startsWith('Напомню'),true,'short callback schedules reminder')
equal(await scalar(`select tg_snooze(22,'q:${r.id}','later')`),'Это задание уже не актуально','foreign chat cannot snooze')
await progress('submitted')
equal(await scalar(`select count(*)::int from tg_outbox where event='reminder' and status='cancelled'`),1,'submission cancels queued reminder')
;[r]=await claim();equal([r.event,r.entity_key,r.card_message_id],['submitted',key,101],'same card on submission')
await finish(r,101)
equal(await scalar(`select sent_at from tg_cards where message_id=101`),originalDate,'editing preserves original send date')
equal(await scalar(`select state from tg_cards where message_id=101`),'submitted','card on review')
await progress('completed');[r]=await claim();equal([r.event,r.card_message_id,r.entity_key],['graded',101,key],'grade replaces same card');await finish(r,102)
await progress('returned');[r]=await claim();equal([r.event,r.card_message_id],['returned',102],'return replaces grade');await finish(r,103)
await progress('submitted');[r]=await claim();equal([r.event,r.card_message_id],['submitted',103],'resubmission edits return');await finish(r,103)
// Do not enqueue a second review event from the existing in-app notification.
const before=await scalar('select count(*)::int from tg_outbox');await notification('hw_graded');equal(await scalar('select count(*)::int from tg_outbox'),before,'no duplicate from notifications')
await notification('lesson_unlocked');[r]=await claim();assert.notEqual(r.entity_key,key);checks++;await finish(r,104)
// Two independent works in a chat cannot be leased concurrently, including overlapping cron invocations.
await progress('submitted','course-1~extra')
await progress('submitted','course-1-hard')
let rows=await claim();equal(rows.length,1,'one row per chat');equal((await claim()).length,0,'sending lease excludes second worker')
await finish(rows[0],105);rows=await claim();equal(rows.length,1,'next work available after acknowledgement');await finish(rows[0],106)
equal(await scalar(`select count(distinct entity_key)::int from tg_cards where lesson_ref in ('course-1~extra','course-1-hard')`),2,'extra and hard remain distinct')
// Superseded submission must not arrive after a grade.
await progress('submitted','late');await progress('completed','late');rows=await claim();equal(rows.map(r=>r.event),['graded'],'late submission cancelled before grade');await finish(rows[0],107)
// Same lesson for another student remains a different card.
await progress('submitted','hw-'+hw,other);[r]=await claim();assert.notEqual(r.entity_key,key);checks++;await finish(r,201)
// Revoke/relink after claim: no message can be recorded under a different chat.
await progress('returned','hw-'+hw,other);[r]=await claim();await db.exec(`update student_tg_links set chat_id=33 where student_id='${other}'`)
equal(await scalar(`select tg_notify_ready('${r.id}',22)`),false,'relinked preflight denied')
equal(await finish(r,202),false,'late acknowledgement rejected')
equal(await scalar(`select count(*)::int from tg_cards where chat_id=33`),0,'no card assigned to new chat')
// Switching preferences cancels future messages; stale snooze never schedules work after submission.
await progress('returned','prefs');[r]=await claim();await db.exec(`update student_tg_links set prefs='{"homework":false}' where student_id='${sid}'`)
equal(await scalar(`select tg_notify_ready('${r.id}',11)`),false,'preferences checked at delivery')
equal(await scalar(`select tg_snooze(11,'${key}','later')`),'Это задание уже не актуально','submitted work cannot be snoozed')
for (const fn of ['tg_notify_claim(integer)','tg_notify_ready(uuid,bigint)','tg_notify_finish(uuid,bigint,boolean,bigint,boolean,boolean,text,boolean,boolean,integer)']) {
 equal(await scalar(`select has_function_privilege('anon','public.${fn}','execute')`),false,'anon denied '+fn)
 equal(await scalar(`select has_function_privilege('authenticated','public.${fn}','execute')`),false,'authenticated denied '+fn)
 equal(await scalar(`select has_function_privilege('service_role','public.${fn}','execute')`),true,'service granted '+fn)
}
// Retirement is atomic with receipt, same-message edits never enqueue it.
equal(await scalar(`select count(*)::int from tg_outbox where retire_message_id=101`),1,'replacement queues exactly previous card')
equal(await scalar(`select count(*)::int from tg_outbox where event='submitted' and retire_message_id is not null`),0,'silent edit does not retire current message')
let retirees=(await db.query('select * from tg_notify_retire_claim(30)')).rows
const old=retirees.find(x=>x.message_id===101)
equal(!!old,true,'old message claimed')
equal(retirees.some(x=>x.message_id===201),false,'another entity current card is preserved')
await db.query('select tg_notify_retire_mark($1,$2,false,$3,true,83)',[old.id,old.attempt,'telegram_429'])
equal(await scalar(`select retire_status from tg_outbox where id='${old.id}'`),'queued','429 retry persisted')
equal((await db.query('select * from tg_notify_retire_claim(30)')).rows.length,0,'retry honors delay and leases others')
await db.exec(`update tg_outbox set retire_due_at=now()-interval '1 second' where id='${old.id}'`)
const retry=(await db.query('select * from tg_notify_retire_claim(30)')).rows.find(x=>x.id===old.id)
equal(retry.attempt,2,'retry increments lease token')
await db.query('select tg_notify_retire_mark($1,$2,true)',[old.id,old.attempt])
equal(await scalar(`select retire_status from tg_outbox where id='${old.id}'`),'sending','late acknowledgement cannot complete another lease')
await db.query('select tg_notify_retire_mark($1,$2,true)',[retry.id,retry.attempt])
equal(await scalar(`select retire_status from tg_outbox where id='${old.id}'`),'done','successful deletion completes')
for(const fn of ['tg_notify_retire_claim(integer)','tg_notify_retire_mark(uuid,integer,boolean,text,boolean,integer)']) {
 equal(await scalar(`select has_function_privilege('anon','public.${fn}','execute')`),false,'retire anon denied')
 equal(await scalar(`select has_function_privilege('authenticated','public.${fn}','execute')`),false,'retire teacher denied')
 equal(await scalar(`select has_function_privilege('service_role','public.${fn}','execute')`),true,'retire service only')
}
await db.exec(`update student_tg_links set prefs='{"homework":true,"lessons":true,"reminders":true}' where student_id='${sid}'`)
await progress('returned','synthetic-bot-test')
const testDelivery=(await claim()).find(row=>row.lesson_ref==='synthetic-bot-test')
assert.ok(testDelivery,'separate returned homework for test student')
await finish(testDelivery,801)
const testCard = await one(`select o.id,o.entity_key from tg_outbox o join tg_cards c using(student_id,entity_key)
  where o.student_id='${sid}' and o.status='sent' and o.delivery_chat_id=11
    and c.lesson_ref='synthetic-bot-test' limit 1`)
assert.ok(testCard)
const replyTarget = 'q:' + testCard.id
let updateId = 500
const converse = async(action, payload = {}, chat = 11, event = ++updateId) => {
  await db.exec('set role service_role')
  try { return (await db.query('select public.tg_student_conversation($1,$2,$3,$4) as result',[chat,event,action,payload])).rows[0].result }
  finally { await db.exec('reset role') }
}
equal((await converse('help',{target:replyTarget},33)).kind,'expired','foreign chat cannot access the card')
equal((await converse('help',{target:replyTarget})).kind,'help','help button opens contextual support')
equal((await converse('issue_homework')).kind,'issue_homework','topic selection retains help context')
const details={id:999,text:'Скриншот',image:'fixture-image'}
equal((await converse('report',details,11,600)).kind,'logged','report and attachment accepted')
equal((await converse('report',details,11,600)).kind,'duplicate','duplicate update cannot open a second report')
const report=await one(`select m.* from tg_messages m join tg_threads t on t.id=m.thread_id where t.chat_id=11`)
equal(report.telegram_image_id,'fixture-image','attachment is retained for support')
equal(report.lesson_context.studentId,sid,'correct student and lesson context')
equal(await scalar('select count(*)::int from tg_messages'),1,'exactly one inbound message')
equal((await converse('thanks')).kind,'thanks','thanks does not open support')
equal((await converse('tired')).kind,'tired','tired does not pause notifications')
equal((await converse('later')).target,replyTarget,'plain later can resolve a card with production worker privileges')
await db.exec(`update student_tg_links set prefs='{"homework":true,"lessons":true,"reminders":true}' where student_id='${sid}'`)
await db.exec(`insert into tg_outbox(student_id,event,entity_key,lesson_ref,title,body,dedupe_key,due_at)
  select student_id,'reminder',entity_key,lesson_ref,title,body,'automatic-before',now() from tg_cards where entity_key='${testCard.entity_key}' and chat_id=11`)
assert.match((await converse('hour',{target:replyTarget})).kind,/^Напомню .* МСК$/)
equal(await scalar(`select iskra_private.tg_stale(o) from tg_outbox o where dedupe_key='automatic-before'`),'snoozed','no earlier automatic reminder')
assert.match((await converse('tomorrow',{target:replyTarget})).kind,/^Напомню завтра в 18:00 МСК$/)
equal(await scalar(`select count(*)::int from tg_outbox where student_id='${sid}' and status='queued' and dedupe_key like 'sm:%'`),1,'second time replaces pending reminder')
equal((await converse('pause')).kind,'pause','pause works in the linked chat')
equal(await scalar(`select prefs->>'reminders' from student_tg_links where student_id='${sid}'`),'false','only reminders paused')
equal(await scalar(`select prefs->>'homework' from student_tg_links where student_id='${sid}'`),'true','grades still enabled')
equal(await scalar(`select count(*)::int from tg_outbox where student_id='${sid}' and event='reminder' and status='queued'`),0,'queued reminders cancelled')
equal((await converse('resume')).kind,'resume','pause can be reversed')
equal(await scalar(`select prefs->>'reminders' from student_tg_links where student_id='${sid}'`),'true','reminders restored')
equal(await converse('report',{text:'stranger'},901),null,'unlinked chat has no student actions')
for (const role of ['anon','authenticated','service_role'])
  equal(await scalar(`select has_function_privilege('${role}','public.tg_student_conversation(bigint,bigint,text,jsonb)','execute')`),
    role==='service_role','student conversation RPC restricted to worker')
console.log(`Telegram lifecycle SQL: ${checks} checks passed`)
await db.close()
