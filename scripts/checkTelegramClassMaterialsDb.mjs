import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
process.on('uncaughtException',error=>{console.error(error.message,'code:',error.code,'position:',error.position);process.exit(1)})
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema iskra_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key);create table groups(id uuid primary key,created_by uuid,is_individual boolean default false);create table schedule_lessons(id uuid primary key,group_id uuid,lesson_id uuid);
create function iskra_private.tg_owns_group(p_uid uuid,p_group uuid) returns boolean language sql stable as $$select exists(select 1 from public.groups where id=p_group and created_by=p_uid)$$;
create table courses(id uuid primary key,status text,group_ids uuid[]);create table lessons(id uuid primary key,course_id uuid,module_id uuid,short_id text,title text,homework jsonb default '{}',scheduled_date text,rec_date text,kind text default 'lesson',updated_at timestamptz default now());
create table course_item_visibility(course_id uuid,item_kind text,item_key text,hidden boolean);
create table homework(id uuid primary key,group_id uuid,lesson_id uuid,title text,status text,assigned_at date,due_date date,updated_at timestamptz default now());`)
await db.exec(readFileSync('supabase/migrations/20261211064956_telegram_group_chat_manual.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261211074055_telegram_debts_command.sql','utf8').split('create function public.tg_debts_list')[0])
await db.exec(readFileSync('supabase/migrations/20261211074344_telegram_class_materials.sql','utf8'))
await db.exec(readFileSync('supabase/migrations/20261211103000_telegram_schedule_material.sql','utf8'))
let checks=0
const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002',g='20000000-0000-0000-0000-000000000001',g2='20000000-0000-0000-0000-000000000002',h='30000000-0000-0000-0000-000000000001',course='40000000-0000-0000-0000-000000000001',lesson='50000000-0000-0000-0000-000000000001'
const q=async(sql,args=[])=>(await db.query(sql,args)).rows
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const bad=async(sql,args=[])=>{await assert.rejects(()=>q(sql,args));checks++}
const post=n=>`60000000-0000-0000-0000-${String(n).padStart(12,'0')}`
await db.exec(`insert into auth.users values('${a}'),('${b}');insert into groups(id,created_by) values('${g}','${a}'),('${g2}','${b}');set test.uid='${a}';
insert into courses values('${course}','published',array['${g}']::uuid[]);
insert into lessons(id,course_id,short_id,title) values('${lesson}','${course}','lesson-a','Урок <A>');
insert into homework(id,group_id,title,status,due_date) values('${h}','${g}','ДЗ А','active','2026-12-20');`)
let rows=await q('select * from tg_class_materials($1)',[g]);eq(rows.length,2)
let hw=rows.find(x=>x.tg_class_materials.key==='h_'+h).tg_class_materials
const lessonMaterial=rows.find(x=>x.tg_class_materials.view==='lesson').tg_class_materials
eq(hw.ref,'hw-'+h);eq(hw.due,'2026-12-20');eq(Object.keys(hw).sort(),['due','key','ref','title','view'])
eq((await q('select * from tg_class_materials($1,$2)',[g,'дз а'])).length,1)
eq((await q('select * from tg_class_materials($1,$2)',[g,'%'])).length,0)
await db.exec(`update lessons set rec_date=current_date,homework='{"hwTasks":[{}],"hwDate":"20.12.2026","recHwTasks":[{}],"extraHw":[{"id":"extra","tasks":[{}]}]}'`)
rows=await q('select * from tg_class_materials($1)',[g]);eq(rows.length,5)
eq(rows.find(x=>x.tg_class_materials.key==='w_'+lesson).tg_class_materials.due,'2026-12-20')
eq(rows.filter(x=>x.tg_class_materials.ref==='lesson-a~extra').length,1)
await db.exec(`update homework set lesson_id='${lesson}'`)
eq((await q('select * from tg_class_materials($1)',[g])).filter(x=>x.tg_class_materials.ref==='lesson-a'&&x.tg_class_materials.view==='work').length,1)
await db.exec(`update homework set lesson_id=null;update lessons set scheduled_date=current_date+1`)
eq((await q('select * from tg_class_materials($1)',[g])).length,2)
await db.exec(`update lessons set scheduled_date='31.02.2026'`)
eq((await q('select * from tg_class_materials($1)',[g])).length,2)
await db.exec(`update lessons set scheduled_date=null,homework='{}'`)
await db.exec(`insert into course_item_visibility values('${course}','lesson','lesson-a',true)`)
eq((await q('select * from tg_class_materials($1)',[g])).length,1)
await db.exec('delete from course_item_visibility')
await db.exec('begin')
await db.exec(`insert into homework(id,group_id,title,status) select gen_random_uuid(),'${g}','Search '||n,'active' from generate_series(1,101) n`)
eq((await q('select * from tg_class_materials($1,$2)',[g,'Search '])).length,100)
eq((await q('select * from tg_class_materials($1,$2)',[g,'Search 101'])).length,1)
await db.exec('rollback')
await db.exec('set role authenticated')
eq((await q('select * from tg_class_materials($1)',[g])).length,2)
await bad('select tg_class_post_context(-11,42)')
await db.exec('reset role')
await bad('select * from tg_class_materials($1)',[g2])
const [c]=await q('select * from tg_class_connect($1)',[g]);await q('select tg_class_capture($1,-11,$2)',[c.token,'Chat A']);await q('select tg_class_confirm($1,-11)',[c.id])
// Exact lesson resolution is independent of title and the generic 100-item cap.
const schedule='70000000-0000-0000-0000-000000000001'
await db.exec(`insert into schedule_lessons values('${schedule}','${g}','${lesson}')`)
const resolveLesson=()=>q('select tg_class_schedule_material($1,$2) m',[schedule,g])
eq((await resolveLesson())[0].m,lessonMaterial)
await bad('select tg_class_schedule_material($1,$2)',[schedule,g2])
await bad('select tg_class_schedule_material(gen_random_uuid(),$1)',[g])
await db.exec(`insert into lessons(id,course_id,short_id,title,updated_at) select gen_random_uuid(),'${course}','duplicate-'||n,'Урок <A>',now()+interval '1 day' from generate_series(1,105) n`)
eq((await resolveLesson())[0].m,lessonMaterial)
await db.exec(`update groups set is_individual=true where id='${g}'`)
await assert.rejects(resolveLesson);checks++
await db.exec(`update groups set is_individual=false where id='${g}';update courses set status='draft' where id='${course}'`)
eq((await resolveLesson())[0].m,null)
await db.exec(`update courses set status='published' where id='${course}';insert into course_item_visibility values('${course}','lesson','lesson-a',true)`)
eq((await resolveLesson())[0].m,null)
await db.exec(`delete from course_item_visibility;update schedule_lessons set lesson_id=null`)
eq((await resolveLesson())[0].m,null)
await db.exec(`update schedule_lessons set lesson_id='${lesson}';delete from lessons where short_id like 'duplicate-%'`)
await db.exec('set role anon')
await assert.rejects(resolveLesson);checks++
await db.exec('reset role')
const claim=(id,material=hw,text='')=>q('select * from tg_class_material_post_claim($1,$2,-11,$3,$4)',[id,c.id,text,material])
await bad('select * from tg_class_material_post_claim($1,$2,-22,$3,$4)',[post(1),c.id,'',hw])
await assert.rejects(()=>claim(post(1),{...hw,ref:'foreign'}));checks++
await assert.rejects(()=>claim(post(1),{...hw,score:5}));checks++
eq((await claim(post(1)))[0].mode,'send');eq((await claim(post(1)))[0].mode,'sending')
await assert.rejects(()=>claim(post(1),lessonMaterial));checks++
await assert.rejects(()=>claim(post(1),hw,'changed'));checks++
await db.exec(`update tg_class_posts set status='sent',message_id=42 where id='${post(1)}';update homework set due_date='2026-12-21' where id='${h}'`)
eq((await claim(post(1)))[0].mode,'sent')
await assert.rejects(()=>claim(post(2)));checks++
let ctx=(await q('select tg_class_post_context(-11,42) as x'))[0].x;eq(ctx.material.due,'2026-12-21')
eq((await q('select tg_class_post_context(-22,42) as x'))[0].x,null)
hw={...hw,due:'2026-12-21'};eq((await claim(post(2),hw,'Комментарий'))[0].mode,'send')
await db.exec(`update courses set status='draft'`)
eq((await q('select * from tg_class_materials($1)',[g])).length,1)
await assert.rejects(()=>claim(post(3),lessonMaterial));checks++
await db.exec(`update homework set assigned_at='2099-01-01'`)
eq((await q('select * from tg_class_materials($1)',[g])).length,0)
eq((await q('select tg_class_post_context(-11,42) as x'))[0].x,null)
await db.exec(`update homework set assigned_at=null,status='closed'`)
eq((await q('select * from tg_class_materials($1)',[g])).length,0)
eq((await claim(post(4),null,'Announcement'))[0].mode,'send')
await assert.rejects(()=>claim(post(5),null,''));checks++
await db.exec(`set test.uid='${b}'`);await assert.rejects(()=>claim(post(1)));checks++
await db.exec(`set test.uid='${a}'`);await q('select tg_class_disconnect($1)',[c.id]);await assert.rejects(()=>claim(post(1)));checks++
for(const role of ['anon','authenticated']){
 for(const fn of ['tg_class_post_context(bigint,bigint)','iskra_private.tg_class_material_rows(uuid)']){
  const qualified=fn.includes('.')?fn:'public.'+fn
  eq((await q('select has_function_privilege($1,$2,\'execute\') as ok',[role,qualified]))[0].ok,false)
 }
}
eq((await q("select has_function_privilege('anon','public.tg_class_material_post_claim(uuid,uuid,bigint,text,jsonb)','execute') as ok"))[0].ok,false)
eq((await q('select count(*)::int as n from tg_class_posts'))[0].n,3)
await db.close();console.log(`Telegram materials: ${checks} SQL assertions passed; no production requests`)
