// Проверка «Напомнить» ученикам курса в записи (миграция 20261201190000) на
// PGlite: автор курса напоминает своим слушателям, урок попадает в ссылку,
// повтор за 3 дня пропускается, чужой учитель и ученик без права — нет.
//
// ISKRA_PGLITE_TEST_MODULE=<путь к @electric-sql/pglite/dist/index.js> node scripts/checkTeacherNudgeDb.mjs
// (по умолчанию — node_modules/@electric-sql/pglite)
import { readFileSync } from 'node:fs'

const mod = process.env.ISKRA_PGLITE_TEST_MODULE ?? '@electric-sql/pglite'
const { PGlite } = await import(mod)
const db = new PGlite()
const A = '00000000-0000-0000-0000-00000000000a' // автор курса
const T = '00000000-0000-0000-0000-00000000000b' // другой учитель
const C = '00000000-0000-0000-0000-0000000000c1'
const S1 = '00000000-0000-0000-0000-0000000000e1' // слушатель с правом
const S2 = '00000000-0000-0000-0000-0000000000e2' // слушатель с правом
const S3 = '00000000-0000-0000-0000-0000000000e3' // ученик автора без права

const as = uid => `reset role; set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`
const rows = async text => { const r = await db.exec(text); return r[r.length - 1].rows }

await db.exec(`
  create role authenticated; create role anon;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function public.is_admin() returns boolean language sql stable as $$ select false $$;
  create table public.courses (id uuid primary key, created_by uuid, title text);
  create table public.lessons (id uuid primary key default gen_random_uuid(), course_id uuid, short_id text, title text);
  create table public.students (id uuid primary key, created_by uuid, name text);
  create table public.course_entitlements (id uuid primary key default gen_random_uuid(), course_id uuid, student_id uuid, revoked_at timestamptz);
  create table public.notifications (id uuid primary key default gen_random_uuid(), recipient_id uuid, recipient_role text, type text, title text, body text, link jsonb, read boolean default false, created_at timestamptz default now());
  grant usage on schema public, auth to authenticated, anon;
  insert into public.courses values ('${C}', '${A}', 'Бухгалтерия');
  insert into public.lessons (course_id, short_id, title) values ('${C}', 'acc-l18', 'Касса и ПКО');
  insert into public.students values ('${S1}', '${A}', 'Игорь'), ('${S2}', '${A}', 'Лена'), ('${S3}', '${A}', 'Без права');
  insert into public.course_entitlements (course_id, student_id) values ('${C}', '${S1}'), ('${C}', '${S2}');
`)
await db.exec(readFileSync(new URL('../supabase/migrations/20261201190000_teacher_nudge_learners.sql', import.meta.url), 'utf8'))

const fail = msg => { console.error('❌', msg); process.exit(1) }
const call = (uid, students, refs = 'null') => rows(`${as(uid)} select public.teacher_nudge_learners('${C}', array[${students.map(s => `'${s}'`).join(',')}]::uuid[], ${refs}) as r`)

let r = (await call(A, [S1, S2, S3], "array['acc-l18', 'nope', null]::text[]"))[0].r
if (r.sent !== 2 || r.skipped !== 1) fail(`первый вызов: ${JSON.stringify(r)}`)
await db.exec('reset role')
const n = await rows(`select recipient_id, body, link from public.notifications order by body`)
const igor = n.find(x => x.recipient_id === S1)
if (!igor || !igor.body.includes('Касса и ПКО') || igor.link.lessonRef !== 'acc-l18') fail(`урок не попал в уведомление: ${JSON.stringify(igor)}`)
const lena = n.find(x => x.recipient_id === S2)
if (!lena || lena.link.lessonRef !== null) fail(`чужой ref должен отброситься: ${JSON.stringify(lena)}`)

r = (await call(A, [S1]))[0].r
if (r.sent !== 0 || r.skipped !== 1) fail(`повтор за 3 дня должен пропускаться: ${JSON.stringify(r)}`)

try { await call(T, [S1]); fail('чужой учитель смог напомнить') } catch (e) { if (!/not your course/.test(String(e.message))) fail(`чужой учитель: ${e.message}`) }
await db.exec('reset role')
try { await db.exec(`set role anon; select public.teacher_nudge_learners('${C}', array['${S1}']::uuid[])`); fail('аноним смог вызвать') } catch (e) { if (!/permission denied/.test(String(e.message))) fail(`аноним: ${e.message}`) }

console.log('✅ teacher_nudge_learners: автор напоминает своим, урок в ссылке, повтор за 3 дня пропущен, чужой и аноним — отказ')
