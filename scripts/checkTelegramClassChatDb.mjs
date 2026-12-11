import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema iskra_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key);create table public.groups(id uuid primary key,created_by uuid);
create function iskra_private.tg_owns_group(p_uid uuid,p_group uuid) returns boolean language sql stable as $$select exists(select 1 from groups where id=p_group and created_by=p_uid)$$;`)
await db.exec(readFileSync('supabase/migrations/20261211064956_telegram_group_chat_manual.sql','utf8'))
const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002',g='20000000-0000-0000-0000-000000000001',pid='30000000-0000-0000-0000-000000000001';let checks=0
const query=async(q,p=[])=>(await db.query(q,p)).rows
async function rejected(q,p=[]){await assert.rejects(()=>query(q,p));checks++}
function eq(a,b){assert.deepEqual(a,b);checks++}
await db.exec(`insert into auth.users values('${a}'),('${b}');insert into groups values('${g}','${a}');set test.uid='${a}';`)
const [c]=await query('select * from tg_class_connect($1)',[g]);eq(c.chat_id,null)
await rejected('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class'])
let [r]=await query('select tg_class_capture($1,-11,$2) as ok',[c.token,'Fixture class']);eq(r.ok,true)
;[r]=await query('select tg_class_capture($1,-22,$2) as ok',[c.token,'Another chat']);eq(r.ok,false)
;[r]=await query('select tg_class_confirm($1,-22) as ok',[c.id]);eq(r.ok,false)
await db.exec(`set test.uid='${b}'`);await rejected('select * from tg_class_connect($1)',[g]);[r]=await query('select tg_class_confirm($1,-11) as ok',[c.id]);eq(r.ok,false)
await db.exec(`set test.uid='${a}'`);[r]=await query('select tg_class_confirm($1,-11) as ok',[c.id]);eq(r.ok,true)
await rejected('select * from tg_class_post_claim($1,$2,-22,$3)',[pid,c.id,'Hello class'])
;[r]=await query('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class']);eq(r.mode,'send');eq(r.chat_id,-11)
;[r]=await query('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class']);eq(r.mode,'sending')
await rejected('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Changed after preview'])
await db.exec(`update tg_class_posts set status='sent',message_id=1 where id='${pid}'`)
;[r]=await query('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class']);eq(r.mode,'sent')
await db.exec(`set test.uid='${b}'`);await rejected('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class'])
await db.exec(`set test.uid='${a}'`);await query('select tg_class_disconnect($1)',[c.id]);await rejected('select * from tg_class_post_claim($1,$2,-11,$3)',[pid,c.id,'Hello class'])
eq((await query('select count(*)::int as count from tg_class_posts'))[0].count,1)
for(const fn of ['tg_class_connect(uuid)','tg_class_confirm(uuid,bigint)','tg_class_disconnect(uuid)','tg_class_post_claim(uuid,uuid,bigint,text)']){eq((await query(`select has_function_privilege('anon','public.${fn}','execute') as ok`))[0].ok,false)}
eq((await query(`select has_function_privilege('authenticated','public.tg_class_capture(text,bigint,text)','execute') as ok`))[0].ok,false)
await db.close();console.log(`Telegram class chat: ${checks} SQL checks passed; no messages sent`)
