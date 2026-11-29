import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const { PGlite } = await import(process.env.PGLITE_MODULE ?? '@electric-sql/pglite')
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
insert into auth.users values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');`)
await db.exec(readFileSync(new URL('../../supabase/migrations/20261129091620_teacher_screen_templates.sql', import.meta.url),'utf8'))
const a='10000000-0000-4000-8000-000000000001', b='10000000-0000-4000-8000-000000000002', id='20000000-0000-4000-8000-000000000001'
await db.exec(`set role authenticated; set request.jwt.claim.sub = '${a}';`)
const doc=JSON.stringify({version:1,title:'A',buttons:[],fields:[],text:''})
await db.query(`insert into public.teacher_screen_templates(id,title,document) values ($1,'A',$2)`,[id,doc])
assert.equal((await db.query('select * from public.teacher_screen_templates')).rows.length,1)
await assert.rejects(()=>db.query(`insert into public.teacher_screen_templates(id,created_by,title,document) values ('20000000-0000-4000-8000-000000000002',$1,'stolen',$2)`,[b,doc]),/row-level security/)
await assert.rejects(()=>db.exec(`update public.teacher_screen_templates set title='lost'`),/permission denied/)
await assert.rejects(()=>db.exec(`delete from public.teacher_screen_templates`),/permission denied/)
await assert.rejects(()=>db.query(`insert into public.teacher_screen_templates(id,title,document) values ('20000000-0000-4000-8000-000000000003','bad','{}')`),/check constraint/)
await db.exec(`set request.jwt.claim.sub = '${b}'`)
assert.equal((await db.query('select * from public.teacher_screen_templates')).rows.length,0)
await db.exec('reset role;set role anon;')
await assert.rejects(()=>db.exec('select * from public.teacher_screen_templates'),/permission denied/)
await db.exec('reset role')
assert.equal((await db.query('select title from public.teacher_screen_templates')).rows[0].title,'A')
await db.close()
console.log('PASS PostgreSQL RLS: owner read/insert, other owner hidden, forged owner rejected, anonymous denied, update/delete denied, malformed JSON rejected; original row preserved')
