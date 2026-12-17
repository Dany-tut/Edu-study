-- Канал отчётов Taskly со стороны Искры (контракт — Taskly/server/HUB.md).
--
-- Только добавления: три новые таблицы, функции, один AFTER INSERT триггер на
-- notifications и крон. Существующие строки и функции не меняются.
--
-- 1. Подключение: вошедший ученик или учитель берёт одноразовый код
--    (taskly_my_link_create, 15 минут) — Edge Function taskly отдаёт ссылку
--    https://<taskly-api>/hub/connect?src=iskra&code=<код>. Сервер Taskly
--    возвращает код вместе с id подключения (taskly_claim) — оно сохраняется
--    в taskly_links. У аккаунта и роли одно активное подключение.
-- 2. События: то же, что приходит человеку в колокольчик Искры (notifications),
--    кладётся в taskly_outbox, если подключение есть и вид события не выключен.
--    Сбой в этом триггере не мешает самому уведомлению.
-- 3. Отправка: крон раз в минуту зовёт функцию taskly, только когда есть что
--    слать; 410 от Taskly закрывает подключение (как блокировка бота).
-- Тихие часы (21:30–8:00 МСК, как в Telegram): событие уходит без пуша (silent).

-- ── 1. Таблицы ──────────────────────────────────────────────────────────────

create table if not exists public.taskly_link_codes (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('student', 'teacher')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index if not exists taskly_link_codes_user_idx on public.taskly_link_codes (user_id);

create table if not exists public.taskly_links (
  id            uuid primary key default gen_random_uuid(),
  -- id подключения, который выдал сервер Taskly
  link          text not null unique,
  user_id       uuid not null references auth.users(id) on delete cascade,
  role          text not null check (role in ('student', 'teacher')),
  -- вид события → false, если выключен; нет ключа — включён
  prefs         jsonb not null default '{}'::jsonb,
  linked_at     timestamptz not null default now(),
  -- отключено: человеком в Искре (user), новым подключением (replaced) или Taskly ответил 410 (closed)
  revoked_at    timestamptz,
  revoke_reason text,
  -- сервер Taskly знает, что подключение закрыто
  hub_closed_at timestamptz
);
create unique index if not exists taskly_links_active_uq on public.taskly_links (user_id, role) where revoked_at is null;
create index if not exists taskly_links_close_idx on public.taskly_links (revoked_at) where revoked_at is not null and hub_closed_at is null;

create table if not exists public.taskly_outbox (
  id              uuid primary key default gen_random_uuid(),
  link_id         uuid not null references public.taskly_links(id) on delete cascade,
  notification_id uuid,
  -- n:<id уведомления> · test:<uuid>; повтор с тем же ключом ничего не создаёт
  dedupe_key      text not null unique,
  -- вид события для Taskly (по нему человек глушит пуши) и исходный тип уведомления
  type            text not null,
  event           text not null,
  title           text not null,
  body            text not null default '',
  link            jsonb not null default '{}'::jsonb,
  student_id      uuid,
  silent          boolean not null default false,
  happened_at     timestamptz not null default now(),
  status          text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts        integer not null default 0,
  due_at          timestamptz not null default now(),
  error           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists taskly_outbox_due_idx on public.taskly_outbox (due_at) where status in ('queued', 'sending');
create index if not exists taskly_outbox_link_idx on public.taskly_outbox (link_id, created_at desc);

alter table public.taskly_link_codes enable row level security;
alter table public.taskly_links      enable row level security;
alter table public.taskly_outbox     enable row level security;
revoke all on public.taskly_link_codes from anon, authenticated;
revoke all on public.taskly_links      from anon, authenticated;
revoke all on public.taskly_outbox     from anon, authenticated;

-- ── 2. Подключение из кабинета ──────────────────────────────────────────────

-- Может ли текущий пользователь подключать эту роль.
create or replace function iskra_private.taskly_role_ok(p_role text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and case p_role
    when 'teacher' then exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'teacher')
    when 'student' then exists (select 1 from students s where s.auth_user_id = auth.uid())
    else false end
$$;
revoke all on function iskra_private.taskly_role_ok(text) from public, anon, authenticated;

-- Виды событий роли (их же объявляет функция taskly при подключении).
create or replace function iskra_private.taskly_types(p_role text)
returns text[] language sql immutable as $$
  select case p_role
    when 'student' then array['homework', 'lessons', 'reminders']
    when 'teacher' then array['works', 'lessons', 'students', 'payments', 'service']
    else array[]::text[] end
$$;

-- Тип уведомления Искры → вид события Taskly. Нет в списке — в Taskly не идёт.
create or replace function iskra_private.taskly_type(p_role text, p_notification text)
returns text language sql immutable as $$
  select case p_role
    when 'student' then case
      when p_notification in ('homework_assigned', 'hw_graded', 'hw_returned', 'test_assigned') then 'homework'
      when p_notification in ('lesson_unlocked', 'lesson_moved', 'lesson_cancelled') then 'lessons'
      when p_notification = 'course_nudge' then 'reminders' end
    when 'teacher' then case
      when p_notification in ('hw_submitted', 'test_completed') then 'works'
      when p_notification in ('fill_journal', 'lesson_readiness') then 'lessons'
      when p_notification = 'student_joined' then 'students'
      when p_notification = 'payment_due' then 'payments'
      when p_notification in ('course_save_failure', 'course_review') then 'service' end
    end
$$;

create or replace function public.taskly_my_link_create(p_role text)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_code text; v_exp timestamptz := now() + interval '15 minutes';
begin
  if not iskra_private.taskly_role_ok(p_role) then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from taskly_link_codes c where c.user_id = auth.uid() and c.role = p_role and c.used_at is null;
  v_code := replace(gen_random_uuid()::text, '-', '');
  insert into taskly_link_codes (code, user_id, role, expires_at) values (v_code, auth.uid(), p_role, v_exp);
  return query select v_code, v_exp;
end; $$;
revoke all on function public.taskly_my_link_create(text) from public, anon;
grant execute on function public.taskly_my_link_create(text) to authenticated;

create or replace function public.taskly_my_status(p_role text)
returns table (linked boolean, linked_at timestamptz, prefs jsonb)
language sql stable security definer set search_path = public as $$
  select l.id is not null, l.linked_at, coalesce(l.prefs, '{}'::jsonb)
    from (select 1) one
    left join taskly_links l
      on auth.uid() is not null and l.user_id = auth.uid() and l.role = p_role and l.revoked_at is null
$$;
revoke all on function public.taskly_my_status(text) from public, anon;
grant execute on function public.taskly_my_status(text) to authenticated;

create or replace function public.taskly_my_prefs(p_role text, p_prefs jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb; k text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  foreach k in array iskra_private.taskly_types(p_role) loop
    if jsonb_typeof(p_prefs -> k) = 'boolean' then v := v || jsonb_build_object(k, p_prefs -> k); end if;
  end loop;
  update taskly_links set prefs = coalesce(prefs, '{}'::jsonb) || v
   where user_id = auth.uid() and role = p_role and revoked_at is null;
  return v;
end; $$;
revoke all on function public.taskly_my_prefs(text, jsonb) from public, anon;
grant execute on function public.taskly_my_prefs(text, jsonb) to authenticated;

-- Отключить в Искре. Возвращает id подключений: функция taskly сообщит о них серверу Taskly.
create or replace function public.taskly_my_unlink(p_role text)
returns setof text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from taskly_link_codes where user_id = auth.uid() and role = p_role and used_at is null;
  update taskly_outbox o set status = 'cancelled', error = 'unlinked', updated_at = now()
    from taskly_links l
   where o.link_id = l.id and o.status = 'queued' and l.user_id = auth.uid() and l.role = p_role;
  return query
    update taskly_links set revoked_at = now(), revoke_reason = 'user'
     where user_id = auth.uid() and role = p_role and revoked_at is null
    returning link;
end; $$;
revoke all on function public.taskly_my_unlink(text) from public, anon;
grant execute on function public.taskly_my_unlink(text) to authenticated;

-- Пробное событие из настроек.
create or replace function public.taskly_my_test(p_role text)
returns boolean language plpgsql security definer set search_path = public as $$
declare l record;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into l from taskly_links where user_id = auth.uid() and role = p_role and revoked_at is null;
  if not found then return false; end if;
  if exists (select 1 from taskly_outbox o where o.link_id = l.id and o.event = 'test' and o.created_at > now() - interval '30 seconds') then
    return true;
  end if;
  insert into taskly_outbox (link_id, dedupe_key, type, event, title, body)
  values (l.id, 'test:' || gen_random_uuid(), 'lessons', 'test', 'Проверка связи',
          'Искра подключена к Taskly. Сюда будут приходить события из кабинета.');
  return true;
end; $$;
revoke all on function public.taskly_my_test(text) from public, anon;
grant execute on function public.taskly_my_test(text) to authenticated;

-- ── 3. Приём подключения от сервера Taskly ──────────────────────────────────

-- null — код плохой (нет, истёк, использован) или id подключения занят другим аккаунтом.
create or replace function public.taskly_claim(p_code text, p_link text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; v_old text; v_prefs jsonb; v_name text;
begin
  select * into c from taskly_link_codes where code = p_code for update;
  if not found or c.used_at is not null or c.expires_at < now() then return null; end if;
  if exists (select 1 from taskly_links k where k.link = p_link and (k.user_id <> c.user_id or k.role <> c.role or k.revoked_at is not null)) then
    return null;
  end if;
  update taskly_link_codes set used_at = now() where id = c.id;

  -- Прежнее подключение этого аккаунта и роли отзывается, его настройки переходят новому.
  select k.link, k.prefs into v_old, v_prefs from taskly_links k
   where k.user_id = c.user_id and k.role = c.role and k.revoked_at is null and k.link <> p_link;
  if v_old is not null then
    update taskly_outbox o set status = 'cancelled', error = 'replaced', updated_at = now()
      from taskly_links k where o.link_id = k.id and k.link = v_old and o.status = 'queued';
    update taskly_links set revoked_at = now(), revoke_reason = 'replaced' where link = v_old;
  end if;
  insert into taskly_links (link, user_id, role, prefs)
  values (p_link, c.user_id, c.role, coalesce(v_prefs, '{}'::jsonb))
  on conflict (link) do nothing;

  if c.role = 'teacher' then
    select p.name into v_name from profiles p where p.id = c.user_id;
  else
    select s.name into v_name from students s where s.auth_user_id = c.user_id order by s.created_at limit 1;
  end if;
  return jsonb_build_object('account', coalesce(nullif(btrim(v_name), ''), 'Аккаунт Искры'), 'role', c.role, 'replaces', v_old);
end; $$;
revoke all on function public.taskly_claim(text, text) from public, anon, authenticated;
grant execute on function public.taskly_claim(text, text) to service_role;

-- ── 4. События из колокольчика ──────────────────────────────────────────────

create or replace function iskra_private.taskly_from_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_type text; l record;
begin
  v_type := iskra_private.taskly_type(new.recipient_role, new.type);
  if v_type is null then return new; end if;
  if new.recipient_role = 'student' then
    select k.* into l from taskly_links k join students s on s.auth_user_id = k.user_id
     where s.id = new.recipient_id and k.role = 'student' and k.revoked_at is null limit 1;
  else
    select k.* into l from taskly_links k
     where k.user_id = new.recipient_id and k.role = 'teacher' and k.revoked_at is null limit 1;
  end if;
  if not found or not coalesce((l.prefs ->> v_type)::boolean, true) then return new; end if;
  insert into taskly_outbox (link_id, notification_id, dedupe_key, type, event, title, body, link, student_id, silent, happened_at)
  values (l.id, new.id, 'n:' || new.id, v_type, new.type, coalesce(new.title, ''), coalesce(new.body, ''),
          coalesce(new.link, '{}'::jsonb), case when new.recipient_role = 'student' then new.recipient_id end,
          iskra_private.tg_quiet(now()) > now(), coalesce(new.created_at, now()))
  on conflict (dedupe_key) do nothing;
  return new;
exception when others then
  -- Канал Taskly не должен ломать само уведомление в Искре.
  return new;
end; $$;
revoke all on function iskra_private.taskly_from_notification() from public, anon, authenticated;

drop trigger if exists taskly_from_notification on public.notifications;
create trigger taskly_from_notification after insert on public.notifications
  for each row execute function iskra_private.taskly_from_notification();

-- ── 5. Отправка ─────────────────────────────────────────────────────────────

create or replace function public.taskly_outbox_claim(p_limit integer default 40)
returns table (id uuid, hub_link text, role text, type text, event text, title text, body text,
               link jsonb, student_id uuid, silent boolean, happened_at timestamptz, dedupe_key text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  -- Зависшие в отправке (функция упала) возвращаются в очередь.
  update taskly_outbox o set status = 'queued', updated_at = now()
   where o.status = 'sending' and o.updated_at < now() - interval '5 minutes';
  update taskly_outbox o set status = 'cancelled', error = 'unlinked', updated_at = now()
    from taskly_links k where o.link_id = k.id and o.status = 'queued' and k.revoked_at is not null;
  return query
  with picked as (
    select o.id from taskly_outbox o
     where o.status = 'queued' and o.due_at <= now()
     order by o.due_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update taskly_outbox o set status = 'sending', attempts = o.attempts + 1, updated_at = now()
    from picked, taskly_links k
   where o.id = picked.id and k.id = o.link_id
  returning o.id, k.link, k.role, o.type, o.event, o.title, o.body, o.link, o.student_id, o.silent, o.happened_at, o.dedupe_key;
end; $$;
revoke all on function public.taskly_outbox_claim(integer) from public, anon, authenticated;
grant execute on function public.taskly_outbox_claim(integer) to service_role;

-- p_result: ok · closed (Taskly ответил 410) · failed (повтор до пяти попыток).
create or replace function public.taskly_outbox_mark(p_id uuid, p_result text)
returns void language plpgsql security definer set search_path = public as $$
declare o record;
begin
  select * into o from taskly_outbox where id = p_id for update;
  if not found or o.status <> 'sending' then return; end if;
  if p_result = 'ok' then
    update taskly_outbox set status = 'sent', error = null, updated_at = now() where id = p_id;
  elsif p_result = 'closed' then
    update taskly_links set revoked_at = coalesce(revoked_at, now()), revoke_reason = coalesce(revoke_reason, 'closed'),
           hub_closed_at = coalesce(hub_closed_at, now())
     where id = o.link_id;
    update taskly_outbox set status = 'cancelled', error = 'closed', updated_at = now()
     where link_id = o.link_id and status in ('queued', 'sending');
  elsif o.attempts >= 5 then
    update taskly_outbox set status = 'failed', error = 'hub_failed', updated_at = now() where id = p_id;
  else
    update taskly_outbox set status = 'queued', error = 'hub_failed', updated_at = now(),
           due_at = now() + make_interval(mins => o.attempts * 2)
     where id = p_id;
  end if;
end; $$;
revoke all on function public.taskly_outbox_mark(uuid, text) from public, anon, authenticated;
grant execute on function public.taskly_outbox_mark(uuid, text) to service_role;

-- Отключённые в Искре подключения, о которых сервер Taskly ещё не знает (не старше недели).
create or replace function public.taskly_close_pending(p_limit integer default 20)
returns setof text language sql stable security definer set search_path = public as $$
  select k.link from taskly_links k
   where k.revoked_at is not null and k.hub_closed_at is null and k.revoked_at > now() - interval '7 days'
   order by k.revoked_at limit greatest(1, least(p_limit, 100))
$$;
revoke all on function public.taskly_close_pending(integer) from public, anon, authenticated;
grant execute on function public.taskly_close_pending(integer) to service_role;

create or replace function public.taskly_closed(p_link text)
returns void language sql security definer set search_path = public as $$
  update taskly_links set hub_closed_at = now() where link = p_link and revoked_at is not null and hub_closed_at is null
$$;
revoke all on function public.taskly_closed(text) from public, anon, authenticated;
grant execute on function public.taskly_closed(text) to service_role;

-- Крон: функцию зовём, только когда есть работа (каждый вызов — в квоту Supabase).
create or replace function public.taskly_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare secret text;
begin
  if not exists (select 1 from taskly_outbox where (status = 'queued' and due_at <= now())
                    or (status = 'sending' and updated_at < now() - interval '5 minutes'))
     and not exists (select 1 from taskly_links where revoked_at is not null and hub_closed_at is null
                        and revoked_at > now() - interval '7 days' and revoked_at < now() - interval '2 minutes') then
    return;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reminders_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(url := 'https://igsdwvwiqnozgwczzycx.supabase.co/functions/v1/taskly',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminders-secret', secret),
    body := '{"action":"dispatch"}'::jsonb, timeout_milliseconds := 60000);
end; $$;
revoke all on function public.taskly_dispatch() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'taskly-dispatch';
select cron.schedule('taskly-dispatch', '* * * * *', $$select public.taskly_dispatch()$$);
