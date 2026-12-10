-- Telegram-бот ученика: уведомления из кабинета живыми карточками.
-- Концепт: Figma «Искра», стр. 47 (вариант A), design/telegram-bot/README.md.
--
-- Только добавления: новые колонки, таблицы и функции. Старые данные не
-- трогаются; tg_link_claim переписан совместимо (ссылка учителя работает как раньше).
--
-- 1. Подключение: ученик сам берёт ссылку в «Профиль → Настройки»
--    (tg_my_link_create → tg-link → t.me/<бот>?start=<код>, 15 минут).
--    Код self=true связывает все карточки этого аккаунта (students.auth_user_id).
-- 2. События: триггер на notifications (ученические типы) кладёт строку в
--    tg_outbox, если чат подключён и тип включён в настройках ученика.
-- 3. Живая карточка: tg_cards помнит, какое сообщение в чате относится к ДЗ или
--    уроку. Важное событие — старое удаляется и приходит новое со звуком;
--    Edge Function tg-notify.
-- 4. Лесенка напоминаний для ДЗ: не больше двух, тихие часы 21:30–8:00, после
--    сдачи всё гаснет. Если у учителя включены свои напоминания (reminders),
--    лесенка не работает, чтобы не было двойных сообщений.

-- ── 1. Привязка ─────────────────────────────────────────────────────────────

alter table public.student_tg_links add column if not exists prefs jsonb not null default '{}'::jsonb;
alter table public.student_tg_links add column if not exists source text;
alter table public.student_tg_links add column if not exists last_tap_at timestamptz;
alter table public.tg_link_codes add column if not exists self boolean not null default false;

-- Настройка ученика (по умолчанию всё включено, кроме итога дня).
create or replace function iskra_private.tg_pref_on(p_prefs jsonb, p_key text)
returns boolean language sql immutable as $$
  select coalesce((p_prefs ->> p_key)::boolean, p_key <> 'digest')
$$;

-- Тихие часы: с 21:30 до 8:00 по Москве ничего не уходит — переносим на 8:00.
create or replace function iskra_private.tg_quiet(p_at timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select case
    when (p_at at time zone 'Europe/Moscow')::time >= time '21:30'
      then ((((p_at at time zone 'Europe/Moscow')::date + 1) + time '08:00') at time zone 'Europe/Moscow')
    when (p_at at time zone 'Europe/Moscow')::time < time '08:00'
      then (((p_at at time zone 'Europe/Moscow')::date + time '08:00') at time zone 'Europe/Moscow')
    else p_at end
$$;

-- Ссылка учителя (self=false): как раньше — тот же человек у этого учителя.
-- Ссылка ученика (self=true): все карточки его аккаунта.
create or replace function public.tg_link_claim(p_code text, p_chat bigint, p_username text, p_first_name text)
returns text language plpgsql security definer set search_path = public as $$
declare c record; v_person uuid; v_teacher uuid; v_name text; v_auth uuid;
begin
  select * into c from tg_link_codes where code = p_code for update;
  if not found or c.used_at is not null or c.expires_at < now() then return null; end if;
  update tg_link_codes set used_at = now() where code = p_code;

  select s.person_id, s.name, s.auth_user_id into v_person, v_name, v_auth from students s where s.id = c.student_id;
  v_teacher := iskra_private.reminders_teacher_of(c.student_id);

  insert into student_tg_links (student_id, chat_id, username, first_name, linked_at, blocked_at, source)
  select s.id, p_chat, p_username, p_first_name, now(), null, case when c.self then 'student' else 'teacher' end
    from students s
   where s.id = c.student_id
      or (c.self and v_auth is not null and s.auth_user_id = v_auth)
      or (not c.self and v_person is not null and s.person_id = v_person
          and iskra_private.reminders_teacher_of(s.id) is not distinct from v_teacher)
  on conflict (student_id) do update
     set chat_id = excluded.chat_id, username = excluded.username,
         first_name = excluded.first_name, linked_at = now(), blocked_at = null,
         source = coalesce(student_tg_links.source, excluded.source);
  return coalesce(nullif(split_part(btrim(v_name), ' ', 1), ''), v_name);
end; $$;
revoke all on function public.tg_link_claim(text, bigint, text, text) from public, anon, authenticated;

-- Карточки текущего ученика (один аккаунт — несколько предметов/учителей).
create or replace function iskra_private.tg_my_students()
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from students s where auth.uid() is not null and s.auth_user_id = auth.uid()
$$;
revoke all on function iskra_private.tg_my_students() from public, anon, authenticated;

create or replace function public.tg_my_link_create()
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_student uuid; v_code text; v_exp timestamptz := now() + interval '15 minutes';
begin
  select s into v_student from iskra_private.tg_my_students() s limit 1;
  if v_student is null then raise exception 'not a student' using errcode = '42501'; end if;
  delete from tg_link_codes c where c.student_id in (select iskra_private.tg_my_students()) and c.used_at is null and c.self;
  v_code := replace(gen_random_uuid()::text, '-', '');
  insert into tg_link_codes (code, student_id, created_by, expires_at, self)
  values (v_code, v_student, auth.uid(), v_exp, true);
  return query select v_code, v_exp;
end; $$;
revoke all on function public.tg_my_link_create() from public, anon;
grant execute on function public.tg_my_link_create() to authenticated;

create or replace function public.tg_my_status()
returns table (linked boolean, username text, first_name text, linked_at timestamptz,
               blocked_at timestamptz, prefs jsonb)
language sql stable security definer set search_path = public as $$
  select l.student_id is not null, l.username, l.first_name, l.linked_at, l.blocked_at,
         coalesce(l.prefs, '{}'::jsonb)
    from (select 1) one
    left join lateral (
      select * from student_tg_links x
       where x.student_id in (select iskra_private.tg_my_students())
       order by x.linked_at desc limit 1) l on true
$$;
revoke all on function public.tg_my_status() from public, anon;
grant execute on function public.tg_my_status() to authenticated;


-- ── 2. Очередь и живые карточки ─────────────────────────────────────────────

create table if not exists public.tg_outbox (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students(id) on delete cascade,
  -- assigned · graded · returned · lesson · moved · reminder · test
  event       text not null,
  -- hw:<uuid> · ls:<lessonRef> · sc:<scheduleId> — к какой карточке относится.
  entity_key  text,
  homework_id uuid,
  lesson_ref  text,
  title       text not null,
  body        text not null default '',
  link        jsonb not null default '{}'::jsonb,
  sound       boolean not null default true,
  -- Повторы не нужны: напоминания и уведомления — по ключу.
  dedupe_key  text unique,
  due_at      timestamptz not null default now(),
  status      text not null default 'queued'
              check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  attempts    integer not null default 0,
  error       text,
  notification_id uuid,
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists tg_outbox_due_idx on public.tg_outbox (due_at) where status in ('queued', 'sending');
create index if not exists tg_outbox_student_idx on public.tg_outbox (student_id, created_at desc);

create table if not exists public.tg_cards (
  chat_id     bigint not null,
  entity_key  text not null,
  student_id  uuid references public.students(id) on delete cascade,
  message_id  bigint not null,
  has_photo   boolean not null default true,
  -- Последнее событие карточки: assigned · reminder · graded · returned · lesson · moved.
  state       text not null,
  homework_id uuid,
  lesson_ref  text,
  title       text not null default '',
  body        text not null default '',
  link        jsonb not null default '{}'::jsonb,
  reminders   integer not null default 0,
  sent_at     timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (chat_id, entity_key)
);
create index if not exists tg_cards_state_idx on public.tg_cards (state, sent_at);

alter table public.tg_outbox enable row level security;
alter table public.tg_cards  enable row level security;
revoke all on public.tg_outbox from anon, authenticated;
revoke all on public.tg_cards  from anon, authenticated;

-- Переключатели: homework, reminders, lessons, digest. Остальные ключи не пишутся.
create or replace function public.tg_my_prefs(p_prefs jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb := '{}'::jsonb; k text;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  foreach k in array array['homework', 'reminders', 'lessons', 'digest'] loop
    if jsonb_typeof(p_prefs -> k) = 'boolean' then v := v || jsonb_build_object(k, p_prefs -> k); end if;
  end loop;
  update student_tg_links set prefs = coalesce(prefs, '{}'::jsonb) || v
   where student_id in (select iskra_private.tg_my_students());
  if not coalesce((v ->> 'reminders')::boolean, true) then
    update tg_outbox set status = 'cancelled', error = 'pref_off', updated_at = now()
     where status = 'queued' and event = 'reminder' and student_id in (select iskra_private.tg_my_students());
  end if;
  return v;
end; $$;
revoke all on function public.tg_my_prefs(jsonb) from public, anon;
grant execute on function public.tg_my_prefs(jsonb) to authenticated;

create or replace function public.tg_my_unlink()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from student_tg_links where student_id in (select iskra_private.tg_my_students());
  get diagnostics n = row_count;
  delete from tg_link_codes where student_id in (select iskra_private.tg_my_students()) and used_at is null;
  update tg_outbox set status = 'cancelled', error = 'unlinked', updated_at = now()
   where status = 'queued' and student_id in (select iskra_private.tg_my_students());
  return n;
end; $$;
revoke all on function public.tg_my_unlink() from public, anon;
grant execute on function public.tg_my_unlink() to authenticated;

-- Ключ карточки из ссылки уведомления.
create or replace function iskra_private.tg_entity(p_link jsonb)
returns table (entity_key text, homework_id uuid, lesson_ref text)
language plpgsql immutable as $$
declare v_hw text := nullif(p_link ->> 'homeworkId', ''); v_ref text := nullif(p_link ->> 'lessonRef', '');
begin
  if v_hw is null and v_ref ~* '^hw-[0-9a-f-]{36}$' then v_hw := substr(v_ref, 4); end if;
  if v_hw !~* '^[0-9a-f-]{36}$' then v_hw := null; end if;
  if v_hw is not null then return query select 'hw:' || lower(v_hw), v_hw::uuid, v_ref; return; end if;
  if v_ref is not null then return query select 'ls:' || v_ref, null::uuid, v_ref; return; end if;
  if nullif(p_link ->> 'scheduleId', '') is not null then
    return query select 'sc:' || (p_link ->> 'scheduleId'), null::uuid, null::text; return;
  end if;
  return query select null::text, null::uuid, null::text;
end; $$;

-- Уведомление ученику → строка очереди. Никогда не мешает самому уведомлению.
create or replace function iskra_private.tg_from_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_event text; v_pref text; l record; e record; v_due timestamptz := now();
begin
  if new.recipient_role is distinct from 'student' then return new; end if;
  v_event := case new.type
    when 'homework_assigned' then 'assigned' when 'hw_graded' then 'graded'
    when 'hw_returned' then 'returned' when 'lesson_unlocked' then 'lesson'
    when 'lesson_moved' then 'moved' when 'lesson_cancelled' then 'moved' end;
  if v_event is null then return new; end if;
  v_pref := case when v_event in ('lesson', 'moved') then 'lessons' else 'homework' end;
  begin
    select * into l from student_tg_links where student_id = new.recipient_id and blocked_at is null;
    if not found or not iskra_private.tg_pref_on(l.prefs, v_pref) then return new; end if;
    select * into e from iskra_private.tg_entity(coalesce(new.link, '{}'::jsonb));
    -- Новые задания ждут 2 минуты: если учитель выдал несколько, придут вместе.
    if v_event = 'assigned' then v_due := now() + interval '2 minutes'; end if;
    insert into tg_outbox (student_id, event, entity_key, homework_id, lesson_ref, title, body, link,
                           dedupe_key, due_at, notification_id)
    values (new.recipient_id, v_event, e.entity_key, e.homework_id, e.lesson_ref,
            coalesce(new.title, ''), coalesce(new.body, ''), coalesce(new.link, '{}'::jsonb),
            'n:' || new.id, iskra_private.tg_quiet(v_due), new.id)
    on conflict (dedupe_key) do nothing;
  exception when others then
    raise warning 'tg_from_notification: %', sqlerrm;
  end;
  return new;
end; $$;
revoke all on function iskra_private.tg_from_notification() from public, anon, authenticated;

drop trigger if exists tg_from_notification on public.notifications;
create trigger tg_from_notification after insert on public.notifications
  for each row execute function iskra_private.tg_from_notification();


-- ── 3. Лесенка напоминаний ──────────────────────────────────────────────────

-- ДЗ ещё ждёт ученика (не сдано и не закрыто).
create or replace function iskra_private.tg_hw_open(p_student uuid, p_hw uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from homework h where h.id = p_hw and h.status = 'active')
     and not iskra_private.reminders_hw_done(p_student, p_hw)
$$;
revoke all on function iskra_private.tg_hw_open(uuid, uuid) from public, anon, authenticated;

-- Почему строка больше не должна уходить (null — всё в силе).
create or replace function iskra_private.tg_stale(o public.tg_outbox)
returns text language plpgsql stable security definer set search_path = public as $$
declare l record;
begin
  select * into l from student_tg_links where student_id = o.student_id;
  if not found then return 'unlinked'; end if;
  if l.blocked_at is not null then return 'blocked'; end if;
  if o.event = 'reminder' then
    if not iskra_private.tg_pref_on(l.prefs, 'reminders') then return 'pref_off'; end if;
    if o.homework_id is not null and not iskra_private.tg_hw_open(o.student_id, o.homework_id) then
      return 'homework_done';
    end if;
    if o.homework_id is null and o.lesson_ref is not null and not exists (
         select 1 from lesson_progress lp where lp.student_id = o.student_id
            and lp.lesson_ref = o.lesson_ref and lp.status = 'returned') then
      return 'homework_done';
    end if;
  end if;
  return null;
end; $$;
revoke all on function iskra_private.tg_stale(public.tg_outbox) from public, anon, authenticated;

-- Раз в 5 минут: ставит напоминания на ближайшие сутки.
--  · новое ДЗ: 1-е — в 18:00 того же дня (выдано после 17:00 — назавтра в 17:00);
--    2-е — в день срока в 15:00 (без срока — через день в 17:00). Больше не будет.
--  · на доработку: одно — назавтра в 17:00.
create or replace function public.tg_notify_plan(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer := 0;
begin
  with cards as (
    select c.*, h.due_date, h.created_by as teacher,
           (c.sent_at at time zone 'Europe/Moscow') as local_sent
      from tg_cards c
      join student_tg_links l on l.chat_id = c.chat_id and l.student_id = c.student_id and l.blocked_at is null
      left join homework h on h.id = c.homework_id
     where c.state in ('assigned', 'reminder', 'returned')
       and c.sent_at > p_now - interval '10 days'
       and iskra_private.tg_pref_on(l.prefs, 'reminders')
  ), plan as (
    -- Первое напоминание о новом ДЗ.
    select c.student_id as sid, c.entity_key, c.homework_id, c.lesson_ref, c.title, c.body, c.link, 1 as n,
           case when c.local_sent::time < time '17:00'
                then ((c.local_sent::date + time '18:00') at time zone 'Europe/Moscow')
                else (((c.local_sent::date + 1) + time '17:00') at time zone 'Europe/Moscow') end as at,
           c.due_date, c.teacher
      from cards c where c.homework_id is not null and c.state = 'assigned'
    union all
    -- Второе: в день срока в 15:00 или через день в 17:00.
    select c.student_id, c.entity_key, c.homework_id, c.lesson_ref, c.title, c.body, c.link, 2,
           case when c.due_date is not null and c.due_date > c.local_sent::date + 1
                then ((c.due_date + time '15:00') at time zone 'Europe/Moscow')
                when c.due_date is null
                then (((c.local_sent::date + 2) + time '17:00') at time zone 'Europe/Moscow') end,
           c.due_date, c.teacher
      from cards c where c.homework_id is not null and c.state in ('assigned', 'reminder')
    union all
    -- На доработку — одно, назавтра.
    select c.student_id, c.entity_key, c.homework_id, c.lesson_ref, c.title, c.body, c.link, 3,
           (((c.local_sent::date + 1) + time '17:00') at time zone 'Europe/Moscow'), null::date, null::uuid
      from cards c where c.state = 'returned'
  )
  insert into tg_outbox (student_id, event, entity_key, homework_id, lesson_ref, title, body, link, dedupe_key, due_at)
  select p.sid, 'reminder', p.entity_key, p.homework_id, p.lesson_ref, p.title, p.body, p.link,
         'r' || p.n || ':' || p.sid || ':' || p.entity_key, iskra_private.tg_quiet(p.at)
    from plan p
   where p.at is not null
     and p.at > p_now - interval '10 minutes' and p.at <= p_now + interval '26 hours'
     -- Срок прошёл — не напоминаем (просрочки остаются за напоминаниями учителя).
     and (p.due_date is null or (p.at at time zone 'Europe/Moscow')::date <= p.due_date)
     -- У учителя свои напоминания — лесенка молчит.
     and (p.teacher is null or not iskra_private.teacher_feature_on(p.teacher, 'reminders'))
     and (p.homework_id is null or iskra_private.tg_hw_open(p.sid, p.homework_id))
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;

  update tg_outbox o set status = 'cancelled', error = iskra_private.tg_stale(o), updated_at = now()
   where o.status = 'queued' and iskra_private.tg_stale(o) is not null;

  update tg_outbox
     set status = case when attempts >= 3 then 'failed' else 'queued' end,
         error = case when attempts >= 3 then 'send_timeout' else error end, updated_at = now()
   where status = 'sending' and updated_at < p_now - interval '10 minutes';
  return v_n;
end; $$;
revoke all on function public.tg_notify_plan(timestamptz) from public, anon, authenticated;


-- ── 4. Отправка (Edge Function tg-notify, service_role) ─────────────────────

create or replace function public.tg_notify_claim(p_limit integer default 50)
returns table (id uuid, student_id uuid, chat_id bigint, event text, entity_key text,
               homework_id uuid, lesson_ref text, title text, body text, link jsonb,
               card_message_id bigint, card_sent_at timestamptz, card_has_photo boolean,
               card_state text, sounds_today integer)
language plpgsql security definer set search_path = public as $$
begin
  update tg_outbox o set status = 'cancelled', error = iskra_private.tg_stale(o), updated_at = now()
   where o.status = 'queued' and o.due_at <= now() and iskra_private.tg_stale(o) is not null;

  return query
  with c as (
    select o.id from tg_outbox o
     where o.status = 'queued' and o.due_at <= now()
     order by o.due_at
     limit greatest(1, least(p_limit, 200))
     for update skip locked
  ), u as (
    update tg_outbox o set status = 'sending', attempts = o.attempts + 1, updated_at = now()
      from c where o.id = c.id
    returning o.*
  )
  select u.id, u.student_id, l.chat_id, u.event, u.entity_key, u.homework_id, u.lesson_ref,
         u.title, u.body, u.link, k.message_id, k.sent_at, k.has_photo, k.state,
         (select count(*)::integer from tg_outbox x join student_tg_links y on y.student_id = x.student_id
           where y.chat_id = l.chat_id and x.status = 'sent' and x.sound
             and x.sent_at > (date_trunc('day', now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow'))
    from u
    join student_tg_links l on l.student_id = u.student_id
    left join tg_cards k on k.chat_id = l.chat_id and k.entity_key = u.entity_key;
end; $$;
revoke all on function public.tg_notify_claim(integer) from public, anon, authenticated;

-- Итог отправки. p_message_id — новое сообщение карточки (null — старое
-- поправлено на месте). p_retry — 429/5xx: обратно через p_retry_after секунд.
create or replace function public.tg_notify_mark(
  p_id uuid, p_ok boolean, p_message_id bigint default null, p_has_photo boolean default true,
  p_sound boolean default true, p_error text default null, p_blocked boolean default false,
  p_retry boolean default false, p_retry_after integer default 120)
returns void language plpgsql security definer set search_path = public as $$
declare o public.tg_outbox; v_chat bigint;
begin
  select * into o from tg_outbox where id = p_id;
  if not found then return; end if;
  select chat_id into v_chat from student_tg_links where student_id = o.student_id;
  if p_ok then
    update tg_outbox set status = 'sent', sent_at = now(), sound = p_sound, error = null, updated_at = now() where id = p_id;
    if o.entity_key is not null and v_chat is not null and o.event <> 'test' then
      insert into tg_cards as k (chat_id, entity_key, student_id, message_id, has_photo, state, homework_id,
                                 lesson_ref, title, body, link, reminders, sent_at, updated_at)
      values (v_chat, o.entity_key, o.student_id, coalesce(p_message_id, 0), p_has_photo, o.event, o.homework_id,
              o.lesson_ref, o.title, o.body, o.link, case when o.event = 'reminder' then 1 else 0 end, now(), now())
      on conflict (chat_id, entity_key) do update set
        message_id = coalesce(p_message_id, k.message_id),
        has_photo  = case when p_message_id is null then k.has_photo else p_has_photo end,
        sent_at    = case when p_message_id is null then k.sent_at else now() end,
        state      = o.event,
        homework_id = coalesce(o.homework_id, k.homework_id),
        lesson_ref = coalesce(o.lesson_ref, k.lesson_ref),
        -- Напоминание показывает исходное задание, а не текст «напоминание».
        title = case when o.event = 'reminder' then k.title else o.title end,
        body  = case when o.event = 'reminder' then k.body else o.body end,
        link  = case when o.event = 'reminder' then k.link else o.link end,
        reminders = k.reminders + case when o.event = 'reminder' then 1 else 0 end,
        updated_at = now();
    end if;
    return;
  end if;
  if p_retry and o.attempts < 3 then
    update tg_outbox set status = 'queued', due_at = now() + make_interval(secs => greatest(5, least(p_retry_after, 3600))),
           error = left(p_error, 300), updated_at = now() where id = p_id;
    return;
  end if;
  update tg_outbox set status = 'failed', error = left(coalesce(p_error, 'unknown'), 300), updated_at = now() where id = p_id;
  if p_blocked and v_chat is not null then
    update student_tg_links set blocked_at = now() where chat_id = v_chat;
    update tg_outbox x set status = 'cancelled', error = 'blocked', updated_at = now()
     where x.status = 'queued' and x.student_id in (select student_id from student_tg_links where chat_id = v_chat);
  end if;
end; $$;
revoke all on function public.tg_notify_mark(uuid, boolean, bigint, boolean, boolean, text, boolean, boolean, integer) from public, anon, authenticated;

-- Кнопки «Напомнить в 18:00» / «Позже» (tg-webhook, callback_query).
create or replace function public.tg_snooze(p_chat bigint, p_entity text, p_mode text)
returns text language plpgsql security definer set search_path = public as $$
declare k record; v_at timestamptz; v_local timestamp := now() at time zone 'Europe/Moscow';
begin
  select * into k from tg_cards where chat_id = p_chat and entity_key = p_entity;
  if not found then return 'Это задание уже не актуально'; end if;
  update student_tg_links set last_tap_at = now() where chat_id = p_chat;
  if p_mode = '18' then
    v_at := case when v_local::time < time '17:55' then (v_local::date + time '18:00') at time zone 'Europe/Moscow'
                 else ((v_local::date + 1) + time '18:00') at time zone 'Europe/Moscow' end;
  else
    v_at := iskra_private.tg_quiet(now() + interval '3 hours');
  end if;
  insert into tg_outbox (student_id, event, entity_key, homework_id, lesson_ref, title, body, link, dedupe_key, due_at)
  values (k.student_id, 'reminder', k.entity_key, k.homework_id, k.lesson_ref, k.title, k.body, k.link,
          's:' || k.student_id || ':' || k.entity_key || ':' || to_char(v_at at time zone 'Europe/Moscow', 'YYYYMMDDHH24MI'), v_at)
  on conflict (dedupe_key) do nothing;
  return 'Напомню ' || case when (v_at at time zone 'Europe/Moscow')::date = v_local::date then 'сегодня' else 'завтра' end
         || ' в ' || to_char(v_at at time zone 'Europe/Moscow', 'HH24:MI');
end; $$;
revoke all on function public.tg_snooze(bigint, text, text) from public, anon, authenticated;

-- «Прислать пробное сообщение» из настроек.
create or replace function public.tg_my_test()
returns boolean language plpgsql security definer set search_path = public as $$
declare v_student uuid;
begin
  select l.student_id into v_student from student_tg_links l
   where l.student_id in (select iskra_private.tg_my_students()) and l.blocked_at is null limit 1;
  if v_student is null then return false; end if;
  if exists (select 1 from tg_outbox where student_id = v_student and event = 'test' and created_at > now() - interval '1 minute') then
    return true;
  end if;
  insert into tg_outbox (student_id, event, title, body, link)
  values (v_student, 'test', 'Проверка связи', 'Так будут выглядеть уведомления Искры. Всё работает!', '{"page":"home"}'::jsonb);
  return true;
end; $$;
revoke all on function public.tg_my_test() from public, anon;
grant execute on function public.tg_my_test() to authenticated;


-- ── 5. Расписание ───────────────────────────────────────────────────────────
-- Тот же секрет Vault, что у reminders-send (reminders_cron_secret).
create or replace function public.tg_notify_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare secret text;
begin
  if not exists (select 1 from tg_outbox where status = 'queued' and due_at <= now()) then return; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reminders_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(
    url     := 'https://igsdwvwiqnozgwczzycx.supabase.co/functions/v1/tg-notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminders-secret', secret),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000);
end; $$;
revoke all on function public.tg_notify_dispatch() from public, anon, authenticated;

select cron.unschedule('tg-notify-plan') where exists (select 1 from cron.job where jobname = 'tg-notify-plan');
select cron.unschedule('tg-notify-dispatch') where exists (select 1 from cron.job where jobname = 'tg-notify-dispatch');
select cron.schedule('tg-notify-plan', '*/5 * * * *', $$select public.tg_notify_plan()$$);
select cron.schedule('tg-notify-dispatch', '* * * * *', $$select public.tg_notify_dispatch()$$);
