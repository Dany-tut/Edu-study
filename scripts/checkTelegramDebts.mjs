import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transformSync} from 'esbuild'
import vm from 'node:vm'
import {PGlite} from '@electric-sql/pglite'
const module={exports:{}};vm.runInNewContext(transformSync(readFileSync('supabase/functions/_shared/tgDebts.ts','utf8'),{loader:'ts',format:'cjs'}).code,{module,exports:module.exports,URLSearchParams,Response,Deno:{env:{get:()=>undefined}}});
const {currentDebts,debtMessage,showDebts}=module.exports;let checks=0;const eq=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++}
const w={student:'a',ref:'lesson~extra-hard',title:'Work <A>',course_title:'Course',due:'2026-12-10',status:'current',score:null,best_score:null,grading:{}};
const snap=(items,linked=true)=>({linked,today:'2026-12-11',items});const r=(patch)=>currentDebts(snap([{...w,...patch}]))[0]?.reason??null;
eq(r({}),'missing','unsubmitted');eq(r({status:'returned'}),'returned','returned');eq(r({status:'completed',score:0}),'retake','zero is failed');eq(r({status:'completed',score:85}),null,'passed');eq(r({status:'submitted'}),null,'pending');eq(r({status:'completed'}),null,'accepted without numeric grade');eq(r({status:'completed',score:65,grading:{recommendationScore:60}}),null,'custom threshold');eq(r({status:'completed',score:65,best_score:90}),null,'best successful attempt');eq(r({status:'current',best_score:30,grading:{draft:true}}),'retake','unfinished retake draft');eq(r({status:'submitted',score:30,grading:{v:'basic-1',rows:[{type:'text',verdict:'correct'}]}}),'retake','auto fail');eq(r({status:'submitted',score:30,grading:{reviewRequired:true}}),null,'teacher pending');eq(r({status:'submitted',score:30,grading:{v:'basic-1',rows:[{type:'testly',testly:{pending:true}}]}}),null,'testly pending');eq(r({status:'locked'}),null,'locked');eq(currentDebts(snap([w,w])).length,1,'dedupe');eq(currentDebts(snap([w],false)).length,0,'unlinked');
const msg=debtMessage(snap(Array.from({length:13},(_,i)=>({...w,ref:w.ref+i}))),99);eq(msg.text.includes('Страница 3 из 3'),true,'stale page clamped');eq(msg.reply_markup.inline_keyboard.length,4,'three works in two rows + navigation + footer');eq(msg.text.includes('&lt;A&gt;'),true,'HTML escaped');const url=new URL(msg.reply_markup.inline_keyboard[0][0].url);eq(url.searchParams.get('student'),'a','student exact');eq(url.searchParams.get('open'),'lesson~extra-hard7','exact ref according stable sort');
eq(debtMessage(snap([])).text.includes('долгов нет'),true,'empty');
let calls=[];eq(await showDebts({rpc:async()=>({error:'offline'})},async(m,b)=>{calls.push([m,b]);return Response.json({ok:true})},11,0,55),false,'read failure');eq(calls.length,0,'failed refresh preserves old card');
const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;
create schema iskra_private;
create table students(id uuid primary key,group_id uuid);
create table student_tg_links(student_id uuid,chat_id bigint,blocked_at timestamptz);
create table courses(id uuid primary key,title text,status text,student_ids uuid[],group_ids uuid[]);
create table course_enrollments(course_id uuid,student_id text,access_mode text);
create table course_modules(id uuid primary key,course_id uuid,position integer);
create table lessons(id uuid primary key,course_id uuid,module_id uuid,short_id text,title text,kind text,lesson_number integer,scheduled_date date,rec_date date,has_hard boolean,homework jsonb);
create table course_item_visibility(course_id uuid,hidden boolean,item_kind text,item_key text);
create table lesson_progress(student_id uuid,lesson_ref text,status text,score integer,attachments jsonb);
create table homework(id uuid primary key,group_id uuid,lesson_id uuid,title text,due_date date,assigned_at date,status text,task_ids jsonb,basic_tasks jsonb,hard_tasks jsonb);
create table homework_attempts(student_id uuid,lesson_ref text,status text,score integer,passing_score integer);
create table schedule_lessons(lesson_id uuid,student_id uuid,group_id uuid,node_type text,status text,date date,time_start text,time_end text);
`);await db.exec(readFileSync('supabase/migrations/20261211074055_telegram_debts_command.sql','utf8'));
const q=async(sql)=>(await db.query(sql)).rows;const scalar=async(sql)=>Object.values((await q(sql))[0])[0];const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',g='20000000-0000-4000-8000-000000000001',co='30000000-0000-4000-8000-000000000001',mo='40000000-0000-4000-8000-000000000001',ls='50000000-0000-4000-8000-000000000001',hw='60000000-0000-4000-8000-000000000001';
await db.exec(`insert into students values('${a}','${g}'),('${b}',null);insert into student_tg_links values('${a}',11,null),('${b}',22,null);
insert into courses values('${co}','Course A','published','{}',array['${g}']::uuid[]);insert into course_modules values('${mo}','${co}',1);insert into lessons values('${ls}','${co}','${mo}','lesson','Lesson A','lesson',1,null,current_date-1,true,'{"hwTasks":[{}],"hwDate":"10.12.2026","recHwTasks":[{}],"extraHw":[{"id":"extra","tasks":[{}]}]}');
insert into homework values('${hw}','${g}',null,'Standalone',current_date-1,null,'active','[1]','[]',null);`);
const snapshot=async(chat=11)=>scalar(`select public.tg_debts_list(${chat})`);
eq((await snapshot()).items.length,1,'custom locked course excluded');eq((await snapshot(22)).items.length,0,'other chat excluded');eq((await snapshot(33)).linked,false,'unlinked');
await db.exec(`insert into course_enrollments values('${co}','${a}','full')`);eq((await snapshot()).items.length,4,'all active base/rec/extra + standalone without notifications');
await db.exec(`insert into lesson_progress values('${a}','lesson~extra-hard','returned',20,'{}')`);eq((await snapshot()).items.some(x=>x.ref==='lesson~extra-hard'),true,'extra hard own ref');
await db.exec(`update lessons set scheduled_date=current_date+1`);eq((await snapshot()).items.some(x=>x.ref==='lesson'),false,'future base excluded');
await db.exec(`update lessons set scheduled_date=null;insert into course_item_visibility values('${co}',true,'module','${mo}')`);eq((await snapshot()).items.length,1,'hidden module excluded');await db.exec('delete from course_item_visibility');
await db.exec(`insert into schedule_lessons values('${ls}','${a}',null,null,'planned',current_date+1,'12:00','13:00')`);eq((await snapshot()).items.some(x=>x.ref==='lesson'),false,'future schedule excluded');await db.exec('delete from schedule_lessons');
await db.exec(`update homework set status='closed'`);eq((await snapshot()).items.some(x=>x.ref==='hw-${hw}'),false,'closed removed');
await db.exec(`update courses set status='draft'`);eq((await snapshot()).items.length,0,'unpublished removed');
eq(await scalar("select iskra_private.tg_debt_day('31.02.2026')"),null,'invalid date safe');eq(await scalar("select has_function_privilege('anon','public.tg_debts_list(bigint)','execute')"),false,'anon denied');eq(await scalar("select has_function_privilege('authenticated','public.tg_debts_list(bigint)','execute')"),false,'student cannot query arbitrary chats');
await db.exec(`update student_tg_links set blocked_at=now() where chat_id=11`);eq((await snapshot()).linked,false,'blocked link excluded');
await db.close();console.log(`Telegram debts: ${checks} classification, navigation, ownership and assignment cases passed`);
