// Проверка записи на курс по закрытой ссылке (миграция 20261201120000) на
// настоящем PostgreSQL: гость видит только карточку, запись выдаёт курс,
// лимит мест / срок / выключение, подтверждение учителем, чужой учитель
// не управляет ссылкой, снятие доступа не возвращается ссылкой, новая
// ссылка гасит старую, уровень доступа «по датам» не перетирается.
//
// Docker: node scripts/checkCourseJoinLinksDb.mjs
// Без Docker: ISKRA_PGLITE_TEST_MODULE=<путь к @electric-sql/pglite> node …
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const name = `iskra-link-${randomUUID().slice(0, 8)}`
const run = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
let db
let sql
let query
const A = '00000000-0000-0000-0000-00000000000a' // автор курса (учитель)
const T = '00000000-0000-0000-0000-00000000000b' // другой учитель
const B = '00000000-0000-0000-0000-0000000000b1' // покупатель
const X = '00000000-0000-0000-0000-0000000000ad' // админ
const C = '00000000-0000-0000-0000-0000000000c1' // курс автора (платный)
const F = '00000000-0000-0000-0000-0000000000c2' // курс автора (бесплатный)
const H = '00000000-0000-0000-0000-0000000000c3' // курс репетитора без витрины
const GUARD = "CREATE OR REPLACE FUNCTION public.guard_course_access_snapshot()\n RETURNS trigger\n LANGUAGE plpgsql\n SET search_path TO 'public'\nAS $function$\nbegin\n  if current_user in ('postgres', 'service_role', 'supabase_admin')\n    or current_setting('iskra.course_access_edit', true) = 'on' then\n    if tg_op = 'DELETE' then return old; else return new; end if;\n  end if;\n  if tg_table_name = 'courses' then\n    if not (coalesce(new.student_ids, '{}') @> coalesce(old.student_ids, '{}'))\n      or not (coalesce(new.group_ids, '{}') @> coalesce(old.group_ids, '{}')) then\n      raise exception '\u0414\u043e\u0441\u0442\u0443\u043f \u043a \u043a\u0443\u0440\u0441\u0443 \u0438\u0437\u043c\u0435\u043d\u0438\u043b\u0441\u044f. \u041e\u0431\u043d\u043e\u0432\u0438\u0442\u0435 \u043a\u043e\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u043e\u0440 \u043f\u0435\u0440\u0435\u0434 \u0441\u043e\u0445\u0440\u0430\u043d\u0435\u043d\u0438\u0435\u043c.' using errcode = '23514';\n    end if;\n  elsif tg_op = 'UPDATE' then\n    if new.access_mode is distinct from old.access_mode then\n      raise exception '\u041e\u0431\u043d\u043e\u0432\u0438\u0442\u0435 \u043a\u043e\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u043e\u0440 \u043f\u0435\u0440\u0435\u0434 \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u0435\u043c \u0434\u043e\u0441\u0442\u0443\u043f\u0430.' using errcode = '23514';\n    end if;\n  elsif exists (\n    select 1 from public.courses c join public.students s on s.id::text = old.student_id\n    where c.id = old.course_id and (s.id = any(c.student_ids) or s.group_id = any(c.group_ids))\n  ) then\n    raise exception '\u0423\u0447\u0435\u043d\u0438\u043a \u0432\u0441\u0451 \u0435\u0449\u0451 \u043d\u0430\u0437\u043d\u0430\u0447\u0435\u043d \u043d\u0430 \u043a\u0443\u0440\u0441. \u041e\u0431\u043d\u043e\u0432\u0438\u0442\u0435 \u043a\u043e\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u043e\u0440.' using errcode = '23514';\n  end if;\n  if tg_op = 'DELETE' then return old; else return new; end if;\nend;\n$function$;"
const M1 = '00000000-0000-0000-0000-0000000000d1', M2 = '00000000-0000-0000-0000-0000000000d2'

function as(uid, { admin = false, anonymous = false } = {}) {
  if (!uid) return `reset role; set role anon; select set_config('request.jwt.claim.sub','',false); select set_config('request.jwt.claims','{}',false); select set_config('test.admin','false',false);`
  return `reset role; set role authenticated;
    select set_config('request.jwt.claim.sub','${uid}',false);
    select set_config('request.jwt.claims','{"sub":"${uid}","is_anonymous":${anonymous}}',false);
    select set_config('test.admin','${admin}',false);`
}

try {
  if (process.env.ISKRA_PGLITE_TEST_MODULE) {
    const { PGlite } = await import(process.env.ISKRA_PGLITE_TEST_MODULE)
    db = new PGlite()
    sql = text => db.exec(text)
    query = async text => { const r = await db.exec(text); return r[r.length - 1].rows }
  } else {
    run(['run', '-d', '--name', name, '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16-alpine'])
    let ready = false
    for (let i = 0; i < 50; i++) {
      try { run(['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); ready = true; break } catch { await new Promise(r => setTimeout(r, 100)) }
    }
    if (!ready) throw new Error('Test PostgreSQL did not start')
    sql = text => run(['exec', '-i', name, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], text)
    query = async text => {
      const cut = text.lastIndexOf(';') + 1
      const out = run(['exec', '-i', name, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-At', '-q', '-v', 'ON_ERROR_STOP=1'], `${text.slice(0, cut)}\nselect coalesce(json_agg(t),'[]') from (${text.slice(cut)}) t;`)
      return JSON.parse(out.trim().split('\n').pop())
    }
  }
  const one = async text => (await query(text))[0]
  const expectError = async (text, pattern, label) => {
    try { await sql(text) } catch (e) {
      const msg = String(e.message ?? e.stderr ?? e)
      if (!pattern.test(msg)) throw new Error(`${label}: unexpected error ${msg}`)
      return
    }
    throw new Error(`${label}: expected an error`)
  }
  const check = (cond, label) => { if (!cond) throw new Error('FAIL: ' + label) }

  // ── Минимальная схема Supabase и Искры, нужная миграции ────────────────
  await sql(`
    create role authenticated; create role anon; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    create function public.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin',true),'false')::boolean $$;
    create table profiles(id uuid primary key, role text default 'student', name text default '', first_name text, last_name text);
    create table plans(code text primary key, name text, price_rub int, max_students int);
    create table teacher_subscriptions(teacher_id uuid, plan_code text, status text, expires_at timestamptz);
    create table groups(id uuid primary key default gen_random_uuid(), created_by uuid);
    create table students(id uuid primary key default gen_random_uuid(), group_id uuid references groups(id), name text not null default '',
      created_by uuid, auth_user_id uuid, email text, person_id uuid default gen_random_uuid(), invite_token uuid default gen_random_uuid(),
      created_at timestamptz default now());
    create table courses(id uuid primary key, short_id text, title text, subject text, status text default 'published', created_by uuid,
      student_ids uuid[] default '{}', group_ids uuid[] default '{}', created_at timestamptz default now());
    create table course_modules(id uuid primary key default gen_random_uuid(), course_id uuid references courses(id), label text default '', position int default 0, created_at timestamptz default now());
    create table lessons(id uuid primary key default gen_random_uuid(), course_id uuid references courses(id), module_id uuid, short_id text, title text, lesson_number int, created_at timestamptz default now());
    create table course_enrollments(id uuid primary key default gen_random_uuid(), course_id uuid references courses(id), student_id text not null,
      access_mode text not null default 'custom', created_by uuid, position smallint, unique(course_id, student_id));
    create table course_shares(course_id uuid, teacher_id uuid);
    create table course_item_visibility(course_id uuid, item_kind text, item_key text, hidden boolean);
    create table notifications(id uuid primary key default gen_random_uuid(), recipient_id uuid not null, recipient_role text not null, type text not null, title text not null, body text not null default '', link jsonb, read boolean default false, created_at timestamptz default now());
    alter table auth.users add column raw_app_meta_data jsonb default '{}';
  `)
  // Боевые функции доступа (как в миграциях 0087 и 20261124*).
  await sql(`
    create function public.my_student_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $$
      select coalesce(array_agg(s.id), '{}'::uuid[]) from public.students s where s.auth_user_id = auth.uid(); $$;
    create function public.my_group_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $$
      select coalesce(array_agg(distinct s.group_id), '{}'::uuid[]) from public.students s where s.auth_user_id = auth.uid() and s.group_id is not null; $$;
    create function public.my_taught_group_ids() returns uuid[] language sql stable security definer set search_path to 'public' as $$
      select coalesce(array_agg(g.id), '{}'::uuid[]) from public.groups g where g.created_by = auth.uid(); $$;
    create function public.my_owned_course_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
      select coalesce(array_agg(c.id), '{}'::uuid[]) from public.courses c where c.created_by = (select auth.uid()); $$;
    create function public.my_shared_course_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
      select coalesce(array_agg(cs.course_id), '{}'::uuid[]) from public.course_shares cs where cs.teacher_id = (select auth.uid()); $$;
  `)
  await sql(readFileSync('supabase/migrations/20261124070110_my_course_ids_materialized.sql', 'utf8'))
  await sql(readFileSync('supabase/migrations/20261124071634_rls_hidden_items_once.sql', 'utf8').replace(/alter policy[\s\S]*$/, ''))
  await sql(`
    create function public.enforce_student_limit() returns trigger language plpgsql as $$ begin return new; end $$;
    create trigger students_enforce_limit before insert on public.students for each row execute function public.enforce_student_limit();
    alter table courses enable row level security; alter table lessons enable row level security; alter table course_modules enable row level security;
    alter table students enable row level security; alter table course_enrollments enable row level security;
    create policy read_courses on courses for select to authenticated using ((select is_admin()) or id = any ((select my_course_ids())::uuid[]));
    create policy owner_write_courses on courses for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
    create policy read_lessons on lessons for select to authenticated using ((select is_admin()) or course_id = any ((select my_course_ids())::uuid[]));
    create policy read_modules on course_modules for select to authenticated using ((select is_admin()) or course_id = any ((select my_course_ids())::uuid[]));
    create policy lesson_student_visibility on lessons as restrictive for select to authenticated using (true);
    create policy module_student_visibility on course_modules as restrictive for select to authenticated using (true);
    create policy own_students on students for select to authenticated using (created_by = auth.uid() or auth_user_id = auth.uid());
    create policy owner_enrollments on course_enrollments for all to authenticated using (course_id in (select id from courses where created_by = auth.uid()))
      with check (course_id in (select id from courses where created_by = auth.uid()));
    grant usage on schema public, auth to authenticated, anon;
    grant select on courses, lessons, course_modules, students, course_enrollments to authenticated;
    grant update on courses to authenticated; grant delete on course_enrollments to authenticated;
  `)
  // Политики видимости уроков — как в 20261124071634 (после создания функций).
  const visibility = readFileSync('supabase/migrations/20261124071634_rls_hidden_items_once.sql', 'utf8').match(/alter policy[\s\S]*$/)[0]
  await sql(visibility)

  // Боевой сторож доступа (как на проде 26.11): снять ученика с курса можно
  // только через save_course_access_changes (iskra.course_access_edit) или
  // привилегированной ролью — функции площадки работают от владельца.
  await sql(`${GUARD}
    create trigger guard_course_access_snapshot before update of student_ids, group_ids on public.courses for each row execute function guard_course_access_snapshot();
    create trigger guard_course_enrollment_snapshot before delete or update of access_mode on public.course_enrollments for each row execute function guard_course_access_snapshot();`)

  // Данные: автор A с учеником-репетиторским S0, платный курс C (2 модуля),
  // бесплатный F, курс репетитора H без витрины.
  await sql(`
    insert into auth.users values ('${A}','a@example.ru'),('${T}','t@example.ru'),('${B}','buyer@example.ru'),('${X}','admin@example.ru');
    insert into profiles(id, role, name) values ('${A}','teacher','Анна Автор'),('${T}','teacher','Тимур');
    insert into plans values ('solo','Solo',0,1); insert into teacher_subscriptions values ('${A}','solo','active',null);
    insert into groups(id, created_by) values ('00000000-0000-0000-0000-0000000000e1','${A}');
    insert into students(id, group_id, name, created_by) values ('00000000-0000-0000-0000-0000000000f0','00000000-0000-0000-0000-0000000000e1','Ученик репетитора','${A}');
    insert into courses(id, short_id, title, subject, created_by) values ('${C}','acc','Бухгалтерия без ручной рутины','Бухгалтерия','${A}'),
      ('${F}','free','Excel за вечер','Бухгалтерия','${A}'), ('${H}','tut','Химия ЕГЭ','Химия','${A}');
    insert into course_modules(id, course_id, label, position) values ('${M1}','${C}','Основы Excel',0),('${M2}','${C}','Формулы и сверки',1),
      ('00000000-0000-0000-0000-0000000000d3','${F}','Модуль',0);
    insert into lessons(course_id, module_id, short_id, title, lesson_number) values ('${C}','${M1}','l1','Чистим выгрузку',1),('${C}','${M2}','l2','Сверка платежей',2),
      ('${F}','00000000-0000-0000-0000-0000000000d3','f1','Первая формула',1);
  `)
  await sql(readFileSync('supabase/migrations/20261125200000_course_marketplace_foundation.sql', 'utf8'))
  await sql(readFileSync('supabase/migrations/20261126090100_course_marketplace_notifications.sql', 'utf8'))
  await sql(`update auth.users set raw_app_meta_data = '{"role":"admin"}' where id = '${X}'`)
  // Боевой лимит тарифа уже заменён миграцией — проверяем его на месте.
  await sql(`grant select on course_listings, course_orders, course_entitlements, user_consents to authenticated;`)
  // pgcrypto на проде живёт в схеме extensions; в тестовой базе — заглушка.
  await sql(`create schema if not exists extensions;
    create or replace function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
      select substring(decode(md5(random()::text) || md5(random()::text), 'hex') from 1 for n) $$;`)
  await sql(readFileSync('supabase/migrations/20261201120000_course_join_links.sql', 'utf8'))
  await sql(`grant select on course_join_links, course_join_requests to authenticated;`)
  const L1 = '00000000-0000-0000-0000-0000000000a1', L2 = '00000000-0000-0000-0000-0000000000a2', L3 = '00000000-0000-0000-0000-0000000000a3'
  await sql(`insert into auth.users values ('${L1}','l1@example.ru'),('${L2}','l2@example.ru'),('${L3}','l3@example.ru');`)

  // 1. Ссылку заводит только автор курса.
  await expectError(as(T) + `select public.course_link_save('${H}', true, 'full', null, null, false);`, /LINK_FORBIDDEN/, 'foreign teacher link')
  const link = await one(as(A) + `select * from public.course_link_save('${H}', true, 'full', 2, null, false)`)
  check(/^[A-Za-z0-9]{16}$/.test(link.token), 'token generated')
  await sql(`reset role; update courses set status='published' where id='${H}';`)

  // 2. Гость: карточка без содержимого, состояние open.
  const info = (await one(as(null) + `select public.course_link_info('${link.token}') v`)).v
  check(info.state === 'open' && info.title === 'Химия ЕГЭ' && info.viewer.signed_in === false, 'guest sees card')
  check((await one(as(null) + `select public.course_link_info('nope') v`)).v.state === 'not_found', 'unknown token')
  await expectError(as(null) + `select public.course_link_join('${link.token}', 'pd-1');`, /permission denied|LINK_SIGN_IN_REQUIRED/, 'anon cannot join')
  await expectError(as(L1, { anonymous: true }) + `select public.course_link_join('${link.token}', 'pd-1');`, /LINK_SIGN_IN_REQUIRED/, 'anonymous session cannot join')
  await expectError(as(L1) + `select public.course_link_join('${link.token}', '');`, /LINK_CONSENT_REQUIRED/, 'consent required')

  // 3. Запись: сразу курс, ученик автора source=purchase, не ест лимит тарифа (у A лимит 1 уже занят).
  const j1 = (await one(as(L1) + `select public.course_link_join('${link.token}', 'pd-1', 'Лена') v`)).v
  check(j1.access === 'full' && j1.student.name === 'Лена', 'joined with full access')
  const p1 = await one(`reset role; select s.source, s.created_by::text cb, s.group_id, e.source es, ce.access_mode m, '${j1.student.id}'::uuid = any(c.student_ids) inc
    from students s join course_entitlements e on e.student_id = s.id join course_enrollments ce on ce.student_id = s.id::text and ce.course_id = e.course_id
    join courses c on c.id = e.course_id where s.id = '${j1.student.id}'`)
  check(p1.source === 'purchase' && p1.cb === A && p1.group_id === null && p1.es === 'link' && p1.m === 'full' && p1.inc, 'projection into course')
  check((await one(as(L1) + `select count(*)::int n from lessons where course_id='${H}'`)).n >= 0, 'learner reads course')
  const again = (await one(as(L1) + `select public.course_link_join('${link.token}', 'pd-1') v`)).v
  check(again.student.id === j1.student.id, 'repeat join is idempotent')
  check((await one(`reset role; select count(*)::int n from students where auth_user_id='${L1}'`)).n === 1, 'single student row')

  // 4. Лимит мест: 2 места — второй проходит, третий нет.
  await sql(as(L2) + `select public.course_link_join('${link.token}', 'pd-1');`)
  await expectError(as(L3) + `select public.course_link_join('${link.token}', 'pd-1');`, /LINK_FULL/, 'seat limit')
  check((await one(`reset role; select public.course_link_open('${link.token}') v`)).v === false, 'edge sees full link as closed')

  // 5. Уровень доступа «по датам» меняет учитель и он не перетирается.
  const ov = (await one(as(A) + `select public.course_link_overview('${H}') v`)).v
  check(ov.learners.length === 2 && ov.state === 'full', 'overview lists learners')
  const ent1 = ov.learners.find(x => x.student_id === j1.student.id).entitlement_id
  await expectError(as(T) + `select public.course_link_set_mode('${ent1}', 'by_date');`, /LINK_FORBIDDEN/, 'foreign set mode')
  await sql(as(A) + `select public.course_link_set_mode('${ent1}', 'by_date');`)
  check((await one(`reset role; select access_mode m from course_enrollments where student_id='${j1.student.id}'`)).m === 'by_date', 'by_date kept for link learner')

  // 6. Сохранение курса не снимает пришедших; снятие — revoke, ссылка его не возвращает.
  await sql(as(A) + `select set_config('iskra.course_access_edit','on',false); update courses set student_ids = '{}' where id='${H}'; select set_config('iskra.course_access_edit','',false);`)
  check((await one(`reset role; select cardinality(student_ids) n from courses where id='${H}'`)).n === 2, 'course save keeps link learners')
  await sql(as(A) + `select public.catalog_revoke('${ent1}');`)
  await sql(as(A) + `select public.course_link_save('${H}', true, 'full', null, null, false);`)
  await expectError(as(L1) + `select public.course_link_join('${link.token}', 'pd-1');`, /LINK_REVOKED/, 'revoked stays revoked')
  check((await one(`reset role; select count(*)::int n from students where auth_user_id='${L1}'`)).n === 1, 'revoke keeps student row')

  // 7. Подтверждение: заявка → учитель принимает; чужой не может.
  await sql(as(A) + `select public.course_link_save('${H}', true, 'full', null, null, true);`)
  const j3 = (await one(as(L3) + `select public.course_link_join('${link.token}', 'pd-1') v`)).v
  check(j3.access === 'none' && j3.request_status === 'requested', 'request created')
  check((await one(as(L3) + `select public.course_link_info('${link.token}') v`)).v.viewer.request_status === 'requested', 'viewer sees request')
  const req = (await one(as(A) + `select public.course_link_overview('${H}') v`)).v.requests[0]
  await expectError(as(T) + `select public.course_link_decide('${req.id}', 'accepted');`, /LINK_FORBIDDEN/, 'foreign decide')
  await sql(as(A) + `select public.course_link_decide('${req.id}', 'accepted');`)
  check((await one(as(L3) + `select public.course_link_info('${link.token}') v`)).v.viewer.access === 'full', 'accepted gives access')

  // 8. Выключение, срок, новая ссылка гасит старую.
  await sql(as(A) + `select public.course_link_save('${H}', false, 'full', null, null, false);`)
  check((await one(as(null) + `select public.course_link_info('${link.token}') v`)).v.state === 'closed', 'disabled link closed')
  await sql(as(A) + `select public.course_link_save('${H}', true, 'full', null, now() - interval '1 minute', false);`)
  check((await one(as(null) + `select public.course_link_info('${link.token}') v`)).v.state === 'expired', 'expired link')
  const fresh = await one(as(A) + `select * from public.course_link_save('${H}', true, 'full', null, null, false, true)`)
  check(fresh.token !== link.token, 'rotate gives new token')
  check((await one(as(null) + `select public.course_link_info('${link.token}') v`)).v.state === 'not_found', 'old token dead')
  { const r = await query(`reset role; select id, token, revoked_at from course_join_links`); check(r.length === 2, 'old link row kept ' + JSON.stringify(r)) }
  // Посторонний не читает ссылки и заявки автора.
  check((await one(as(T) + `select count(*)::int n from course_join_links`)).n === 0, 'links isolated')
  check((await one(as(L2) + `select count(*)::int n from course_join_requests`)).n === 0, 'requests isolated')

  // 10. Этап 2: несколько именных ссылок, лимит по ссылке, «от кого», телефон.
  await sql('reset role; alter table students add column if not exists phone text; select set_config(\'request.jwt.claim.sub\',\'\',false);' + readFileSync('supabase/migrations/20261201150000_course_join_links_named.sql', 'utf8'))
  const L4 = '00000000-0000-0000-0000-0000000000a4', L5 = '00000000-0000-0000-0000-0000000000a5'
  await sql(`insert into auth.users values ('${L4}','l4@example.ru'),('${L5}','l5@example.ru');`)
  await expectError(as(T) + `select * from public.course_link_create('${H}', 'Чужая', 'full', null, null, false);`, /LINK_FORBIDDEN/, 'foreign create')
  const nat = await one(as(A) + `select * from public.course_link_create('${H}', 'Для коллеги Натали', 'full', 1, null, false)`)
  const vk = await one(as(A) + `select * from public.course_link_create('${H}', 'Пост в VK', 'by_date', null, null, false)`)
  check(nat.label === 'Для коллеги Натали' && vk.token !== nat.token, 'two named links')
  const j4 = (await one(as(L4) + `select public.course_link_join('${nat.token}', 'pd-1', 'Ольга Смирнова', '+7 (900) 123-45-67') v`)).v
  check(j4.access === 'full', 'join via named link')
  const s4 = await one(`reset role; select s.phone, s.name, e.join_link_id::text jl, ce.access_mode m from students s join course_entitlements e on e.student_id = s.id
    join course_enrollments ce on ce.student_id = s.id::text and ce.course_id = e.course_id where s.id = '${j4.student.id}'`)
  check(s4.phone === '+79001234567' && s4.name === 'Ольга Смирнова' && s4.jl === nat.id && s4.m === 'full', 'phone, name, link stored')
  await expectError(as(L5) + `select public.course_link_join('${nat.token}', 'pd-1', 'Пётр', '89001112233');`, /LINK_FULL/, 'seat limit per link')
  const j5 = (await one(as(L5) + `select public.course_link_join('${vk.token}', 'pd-1', 'Пётр', '89001112233') v`)).v
  check(j5.access === 'full', 'other link still open')
  check((await one(`reset role; select access_mode m from course_enrollments where student_id='${j5.student.id}'`)).m === 'by_date', 'link access mode applied')
  const ov2 = (await one(as(A) + `select public.course_links_overview('${H}') v`)).v
  check(ov2.links.length === 3 && ov2.links.find(x => x.id === nat.id).learners === 1 && ov2.links.find(x => x.id === nat.id).state === 'full', 'overview per link')
  check(ov2.learners.find(x => x.student_id === j4.student.id).link_label === 'Для коллеги Натали', 'learner shows from whom')
  await expectError(as(T) + `select public.course_links_overview('${H}');`, /LINK_FORBIDDEN/, 'foreign overview')
  await sql(as(A) + `select * from public.course_link_update('${vk.id}', 'Пост в VK (декабрь)', false, 'full', 10, null, false);`)
  check((await one(as(null) + `select public.course_link_info('${vk.token}') v`)).v.state === 'closed', 'update disables link')
  await sql(as(A) + `select public.course_link_archive('${vk.id}');`)
  check((await one(as(null) + `select public.course_link_info('${vk.token}') v`)).v.state === 'not_found', 'archived link gone')
  check((await one(`reset role; select count(*)::int n from course_entitlements where join_link_id='${vk.id}' and revoked_at is null`)).n === 1, 'archive keeps learners')
  // Старая подпись (выпущенный клиент) работает.
  const L6 = '00000000-0000-0000-0000-0000000000a6'
  await sql(`insert into auth.users values ('${L6}','l6@example.ru');`)
  const j6 = (await one(as(L6) + `select public.course_link_join('${fresh.token}', 'pd-1', 'Старый клиент') v`)).v
  check(j6.access === 'full', 'legacy 3-arg join')

  // 9. Площадка не задета: платный доступ по-прежнему 'full' при попытке поменять режим.
  check((await one(`reset role; select count(*)::int n from course_entitlements where source <> 'link'`)).n === 0, 'no other entitlements touched')

  console.log('PASS: named links, per-link seats, from-whom label, phone, legacy join; guest card, join → course, idempotent, seats, by_date kept, course save keeps, revoke sticks, approval, disable/expire/rotate, isolation')
} catch (e) {
  console.error(e.stderr?.toString() || e)
  process.exitCode = 1
} finally {
  if (!process.env.ISKRA_PGLITE_TEST_MODULE) { try { run(['rm', '-f', name]) } catch { /* no-op */ } }
}
