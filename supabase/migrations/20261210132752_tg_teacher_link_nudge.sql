-- Telegram: ссылка «Все мои ученики» и напоминание «Продолжим курс?».
--
-- 1. Ссылка группы работала только для обычных групп. Ученики 1:1 и те, кто
--    занимается только по курсу (без группы), тоже должны подключаться по
--    одной ссылке. Строка tg_group_links без group_id — ссылка учителя:
--    подключает карточки вошедшего ученика, которые принадлежат этому учителю
--    (reminders_owns_student). Чужой по ссылке по-прежнему ничего не подключит.
-- 2. «Продолжим курс?» (teacher_nudge_learners, тип course_nudge) теперь тоже
--    уходит в Telegram, по переключателю «Напоминания».
-- Только добавления: колонка, индекс, новые версии функций.

alter table public.tg_group_links alter column group_id drop not null;
create unique index if not exists tg_group_links_teacher_active
  on public.tg_group_links (created_by) where group_id is null and revoked_at is null;

-- p_group = null — ссылка «Все мои ученики».
create or replace function public.tg_group_link_get(p_group uuid, p_reset boolean default false)
returns table (token text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v text;
begin
  if uid is null or (p_group is not null and not iskra_private.tg_owns_group(uid, p_group)) then
    raise exception 'not your group' using errcode = '42501';
  end if;
  if p_reset then
    update tg_group_links l set revoked_at = now()
     where l.revoked_at is null
       and (case when p_group is null then l.group_id is null and l.created_by = uid else l.group_id = p_group end);
  end if;
  select l.token into v from tg_group_links l
   where l.revoked_at is null
     and (case when p_group is null then l.group_id is null and l.created_by = uid else l.group_id = p_group end);
  if v is null then
    v := 'g_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
    insert into tg_group_links (token, group_id, created_by) values (v, p_group, uid);
  end if;
  return query select l.token, l.created_at from tg_group_links l where l.token = v;
end; $$;

create or replace function public.tg_group_status(p_group uuid)
returns table (student_id uuid, name text, linked boolean, username text, linked_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or (p_group is not null and not iskra_private.tg_owns_group(uid, p_group)) then
    raise exception 'not your group' using errcode = '42501';
  end if;
  return query
    select s.id, s.name, (l.student_id is not null and l.blocked_at is null), l.username, l.linked_at
      from students s left join student_tg_links l on l.student_id = s.id
      left join groups g on g.id = s.group_id
     where case when p_group is null then (s.created_by = uid or g.created_by = uid) else s.group_id = p_group end
     order by (l.student_id is not null and l.blocked_at is null), s.name;
end; $$;

create or replace function public.tg_group_info(p_token text)
returns table (group_name text, teacher_name text, student_name text, valid boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(g.name, 'Ученики преподавателя'),
         coalesce(nullif(btrim(p.name), ''), nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '')),
         (select s.name from students s
           where s.auth_user_id = auth.uid()
             and (case when l.group_id is null then iskra_private.reminders_owns_student(l.created_by, s.id)
                       else s.group_id = l.group_id end)
           order by s.created_at limit 1),
         l.revoked_at is null
    from tg_group_links l
    left join groups g on g.id = l.group_id
    left join profiles p on p.id = coalesce(g.created_by, l.created_by)
   where l.token = p_token
$$;

create or replace function public.tg_group_peek(p_token text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(g.name, 'ученики преподавателя') from tg_group_links l left join groups g on g.id = l.group_id
   where l.token = p_token and l.revoked_at is null
$$;

create or replace function public.tg_group_join(p_token text, p_uid uuid, p_chat bigint, p_username text, p_first_name text)
returns text language plpgsql security definer set search_path = public as $$
declare k record; v_name text;
begin
  select l.group_id, l.created_by into k from tg_group_links l where l.token = p_token and l.revoked_at is null;
  if not found then return 'error:link'; end if;
  select s.name into v_name from students s
   where s.auth_user_id = p_uid
     and (case when k.group_id is null then iskra_private.reminders_owns_student(k.created_by, s.id)
               else s.group_id = k.group_id end)
   order by s.created_at limit 1;
  if v_name is null then return 'error:not_in_group'; end if;
  insert into student_tg_links (student_id, chat_id, username, first_name, linked_at, blocked_at, source)
  select s.id, p_chat, p_username, p_first_name, now(), null, 'group'
    from students s where s.auth_user_id = p_uid
  on conflict (student_id) do update
     set chat_id = excluded.chat_id, username = excluded.username,
         first_name = excluded.first_name, linked_at = now(), blocked_at = null,
         source = coalesce(student_tg_links.source, excluded.source);
  return coalesce(nullif(split_part(btrim(v_name), ' ', 1), ''), v_name);
end; $$;

-- Уведомление ученику → строка очереди (+ course_nudge → «Продолжим курс?»).
create or replace function iskra_private.tg_from_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_event text; v_pref text; l record; e record; v_due timestamptz := now(); v_key text;
begin
  if new.recipient_role is distinct from 'student' then return new; end if;
  v_event := case new.type
    when 'homework_assigned' then 'assigned' when 'hw_graded' then 'graded'
    when 'hw_returned' then 'returned' when 'lesson_unlocked' then 'lesson'
    when 'lesson_moved' then 'moved' when 'lesson_cancelled' then 'moved'
    when 'course_nudge' then 'nudge' end;
  if v_event is null then return new; end if;
  v_pref := case when v_event in ('lesson', 'moved') then 'lessons' when v_event = 'nudge' then 'reminders' else 'homework' end;
  begin
    select * into l from student_tg_links where student_id = new.recipient_id and blocked_at is null;
    if not found or not iskra_private.tg_pref_on(l.prefs, v_pref) then return new; end if;
    select * into e from iskra_private.tg_entity(coalesce(new.link, '{}'::jsonb));
    -- Напоминание — отдельная карточка, не правит карточку урока.
    v_key := case when v_event = 'nudge' then null else e.entity_key end;
    if v_event = 'assigned' then v_due := now() + interval '2 minutes'; end if;
    insert into tg_outbox (student_id, event, entity_key, homework_id, lesson_ref, title, body, link,
                           dedupe_key, due_at, notification_id)
    values (new.recipient_id, v_event, v_key, e.homework_id, e.lesson_ref,
            coalesce(new.title, ''), coalesce(new.body, ''), coalesce(new.link, '{}'::jsonb),
            'n:' || new.id, iskra_private.tg_quiet(v_due), new.id)
    on conflict (dedupe_key) do nothing;
  exception when others then
    raise warning 'tg_from_notification: %', sqlerrm;
  end;
  return new;
end; $$;
revoke all on function iskra_private.tg_from_notification() from public, anon, authenticated;
