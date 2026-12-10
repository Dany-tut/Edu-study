-- Telegram для группы: одна ссылка учителя на группу (концепт — Figma «Искра», стр. 49).
--
-- Учитель берёт ссылку t.me/<бот>?start=g_<токен> (tg_group_link_get / _reset),
-- ученик открывает её → бот присылает кнопку «Войти в Искру» (мини-апп
-- <сайт>/?tgjoin=<токен>) → ученик входит своим аккаунтом → Edge Function
-- tg-group-join проверяет подпись Telegram (initData) и вызывает
-- tg_group_join(...) от service_role. Подключаются только карточки этого
-- аккаунта в этой группе (и другие его карточки — как у self-ссылки), поэтому
-- чужой человек по ссылке ничего не подключит.
-- Только добавления: новая таблица и функции, существующие данные не трогаем.

create table if not exists public.tg_group_links (
  token       text primary key,
  group_id    uuid not null references public.groups(id) on delete cascade,
  created_by  uuid not null,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create unique index if not exists tg_group_links_active on public.tg_group_links (group_id) where revoked_at is null;
alter table public.tg_group_links enable row level security;
revoke all on public.tg_group_links from anon, authenticated;

create or replace function iskra_private.tg_owns_group(p_uid uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_uid is not null and exists (
    select 1 from groups g where g.id = p_group
       and (g.created_by = p_uid or public.is_admin_user(p_uid)))
$$;

-- Действующая ссылка группы (создаёт, если нет). p_reset — старая перестаёт работать.
create or replace function public.tg_group_link_get(p_group uuid, p_reset boolean default false)
returns table (token text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v text;
begin
  if not iskra_private.tg_owns_group(uid, p_group) then
    raise exception 'not your group' using errcode = '42501';
  end if;
  if p_reset then
    update tg_group_links l set revoked_at = now() where l.group_id = p_group and l.revoked_at is null;
  end if;
  select l.token into v from tg_group_links l where l.group_id = p_group and l.revoked_at is null;
  if v is null then
    -- g_ + 24 hex: Telegram пускает в start только [A-Za-z0-9_-] до 64.
    v := 'g_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 24);
    insert into tg_group_links (token, group_id, created_by) values (v, p_group, uid);
  end if;
  return query select l.token, l.created_at from tg_group_links l where l.token = v;
end; $$;
revoke all on function public.tg_group_link_get(uuid, boolean) from public, anon;
grant execute on function public.tg_group_link_get(uuid, boolean) to authenticated;

-- Кто из группы подключён (для окна учителя).
create or replace function public.tg_group_status(p_group uuid)
returns table (student_id uuid, name text, linked boolean, username text, linked_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not iskra_private.tg_owns_group(auth.uid(), p_group) then
    raise exception 'not your group' using errcode = '42501';
  end if;
  return query
    select s.id, s.name, (l.student_id is not null and l.blocked_at is null), l.username, l.linked_at
      from students s left join student_tg_links l on l.student_id = s.id
     where s.group_id = p_group
     order by (l.student_id is not null and l.blocked_at is null), s.name;
end; $$;
revoke all on function public.tg_group_status(uuid) from public, anon;
grant execute on function public.tg_group_status(uuid) to authenticated;

-- Для мини-аппа: что за группа и есть ли у вошедшего карточка в ней.
create or replace function public.tg_group_info(p_token text)
returns table (group_name text, teacher_name text, student_name text, valid boolean)
language sql stable security definer set search_path = public as $$
  select g.name, coalesce(nullif(btrim(p.name), ''), nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '')),
         (select s.name from students s where s.group_id = g.id and s.auth_user_id = auth.uid() limit 1),
         l.revoked_at is null
    from tg_group_links l join groups g on g.id = l.group_id
    left join profiles p on p.id = g.created_by
   where l.token = p_token
$$;
revoke all on function public.tg_group_info(text) from public, anon;
grant execute on function public.tg_group_info(text) to authenticated;

-- Для бота: жива ли ссылка и как называется группа.
create or replace function public.tg_group_peek(p_token text)
returns text language sql stable security definer set search_path = public as $$
  select g.name from tg_group_links l join groups g on g.id = l.group_id
   where l.token = p_token and l.revoked_at is null
$$;
revoke all on function public.tg_group_peek(text) from public, anon, authenticated;
grant execute on function public.tg_group_peek(text) to service_role;

-- Подключение. Вызывает только tg-group-join (service_role) после проверки
-- подписи Telegram и входа ученика. Ответ: имя ученика или код ошибки.
create or replace function public.tg_group_join(p_token text, p_uid uuid, p_chat bigint, p_username text, p_first_name text)
returns text language plpgsql security definer set search_path = public as $$
declare v_group uuid; v_name text;
begin
  select l.group_id into v_group from tg_group_links l where l.token = p_token and l.revoked_at is null;
  if v_group is null then return 'error:link'; end if;
  select s.name into v_name from students s where s.group_id = v_group and s.auth_user_id = p_uid limit 1;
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
revoke all on function public.tg_group_join(text, uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.tg_group_join(text, uuid, bigint, text, text) to service_role;
