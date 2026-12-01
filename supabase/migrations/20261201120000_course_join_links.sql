-- Запись на курс по закрытой ссылке (вариант A, Figma «Искра» стр. 40).
--
-- Учитель включает во вкладке «Ученики» ссылку iskra-study.ru/c/<token>.
-- Человек открывает её, входит (Яндекс / VK / почта) и сразу получает курс,
-- либо оставляет заявку, если учитель включил подтверждение.
--
-- Только ДОБАВЛЯЕТ. Механика доступа — та же, что у площадки
-- (20261125200000): пришедший = строка students(source='purchase') без
-- группы у автора курса, право = course_entitlements (новый source='link'),
-- проекция в courses.student_ids + course_enrollments. Ни одна существующая
-- строка не переписывается. Изменения существующих объектов:
--   • course_entitlements_source_check: + 'link' (старые значения остаются);
--   • _enrollment_keep_entitled(): для source='link' уровень доступа
--     (full / by_date) не перетирается на 'full' — его меняет учитель.
--     Для всех прежних источников поведение то же.

-- ── 1. Источник права «по ссылке» ─────────────────────────────────────────
alter table public.course_entitlements drop constraint if exists course_entitlements_source_check;
alter table public.course_entitlements add constraint course_entitlements_source_check
  check (source in ('free','preview','purchase','manual','admin','link'));

-- ── 2. Ссылки ─────────────────────────────────────────────────────────────
create table if not exists public.course_join_links (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9]{10,40}$'),
  enabled boolean not null default true,
  access_mode text not null default 'full' check (access_mode in ('full','by_date')),
  max_seats integer check (max_seats is null or max_seats between 1 and 100000),
  expires_at timestamptz,
  needs_approval boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- «Новая ссылка» не удаляет старую строку, а гасит её (история приходов).
  revoked_at timestamptz
);
create unique index if not exists course_join_links_one_active on public.course_join_links(course_id) where revoked_at is null;

alter table public.course_join_links enable row level security;
drop policy if exists course_join_links_owner_read on public.course_join_links;
create policy course_join_links_owner_read on public.course_join_links for select to authenticated
  using ((select public.is_admin()) or course_id = any ((select public.my_owned_course_ids())::uuid[]));
grant select on public.course_join_links to authenticated;
-- Запись — только через функции ниже.

-- ── 3. Заявки (когда включено «Подтверждать») ─────────────────────────────
create table if not exists public.course_join_requests (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.course_join_links(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  auth_user_id uuid not null,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested','accepted','declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
create unique index if not exists course_join_requests_one_open on public.course_join_requests(course_id, auth_user_id)
  where status = 'requested';
create index if not exists course_join_requests_course_idx on public.course_join_requests(course_id, status);

alter table public.course_join_requests enable row level security;
drop policy if exists course_join_requests_read on public.course_join_requests;
create policy course_join_requests_read on public.course_join_requests for select to authenticated
  using ((select public.is_admin())
      or auth_user_id = (select auth.uid())
      or course_id = any ((select public.my_owned_course_ids())::uuid[]));
grant select on public.course_join_requests to authenticated;

-- ── 4. Уровень доступа пришедших по ссылке меняет учитель ─────────────────
create or replace function public._enrollment_keep_entitled() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_source text;
begin
  select e.source into v_source from public.course_entitlements e
   where e.course_id = old.course_id and e.student_id::text = old.student_id
     and e.revoked_at is null
     and old.student_id is distinct from nullif(current_setting('iskra.catalog_revoke', true), '')
   limit 1;
  if v_source is not null then
    if tg_op = 'DELETE' then return null; end if;
    if v_source <> 'link' or new.access_mode not in ('full','by_date') then new.access_mode := 'full'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Проекция права «по ссылке»: в курс и в окно доступа с режимом ссылки.
-- Уже существующую строку окна не понижает (ученик мог быть там раньше).
create or replace function public._link_project(p_course uuid, p_student uuid, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select created_by into v_owner from public.courses where id = p_course;
  update public.courses set student_ids = array_append(coalesce(student_ids,'{}'), p_student)
   where id = p_course and not (p_student = any (coalesce(student_ids,'{}')));
  insert into public.course_enrollments(course_id, student_id, access_mode, created_by)
  values (p_course, p_student::text, p_mode, v_owner)
  on conflict (course_id, student_id) do nothing;
end $$;
revoke all on function public._link_project(uuid, uuid, text) from public, anon, authenticated;

-- Состояние ссылки: open | closed | expired | full | not_found.
create or replace function public._link_state(l public.course_join_links) returns text
language sql stable security definer set search_path = public as $$
  select case
    when l.id is null or l.revoked_at is not null then 'not_found'
    when not exists (select 1 from public.courses c where c.id = l.course_id and c.status = 'published') then 'closed'
    when not l.enabled then 'closed'
    when l.expires_at is not null and l.expires_at <= now() then 'expired'
    when l.max_seats is not null and (
      (select count(*) from public.course_entitlements e where e.course_id = l.course_id and e.source = 'link' and e.revoked_at is null)
      + (select count(*) from public.course_join_requests r where r.course_id = l.course_id and r.status = 'requested')
    ) >= l.max_seats then 'full'
    else 'open' end;
$$;
revoke all on function public._link_state(public.course_join_links) from public, anon, authenticated;

-- ── 5. Гость: что за курс по ссылке ───────────────────────────────────────
create or replace function public.course_link_info(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.course_join_links; c public.courses; li public.course_listings; v_uid uuid := auth.uid();
  v_ent public.course_entitlements; v_req public.course_join_requests; v_state text;
begin
  select * into l from public.course_join_links where token = p_token and revoked_at is null;
  v_state := public._link_state(l);
  if v_state = 'not_found' then return jsonb_build_object('state', 'not_found'); end if;
  select * into c from public.courses where id = l.course_id;
  select * into li from public.course_listings where course_id = c.id;
  if v_uid is not null then
    select * into v_ent from public.course_entitlements where course_id = c.id and auth_user_id = v_uid and revoked_at is null;
    select * into v_req from public.course_join_requests where course_id = c.id and auth_user_id = v_uid order by created_at desc limit 1;
  end if;
  return jsonb_build_object(
    'state', v_state,
    'title', c.title, 'subject', c.subject,
    'subtitle', coalesce(li.subtitle, ''), 'outcomes', to_jsonb(coalesce(li.outcomes, '{}'::text[])),
    'cover_tone', coalesce(li.cover_tone, ''), 'category', coalesce(li.category, 'other'),
    'content_checked_on', li.content_checked_on,
    'author', public._catalog_author_name(c.created_by),
    'modules', (select count(*) from public.course_modules m where m.course_id = c.id),
    'lessons', (select count(*) from public.lessons x join public.course_modules m on m.id = x.module_id where m.course_id = c.id),
    'needs_approval', l.needs_approval,
    'viewer', jsonb_build_object(
      'signed_in', v_uid is not null,
      'is_owner', v_uid is not null and c.created_by = v_uid,
      'access', coalesce(v_ent.access, 'none'),
      'request_status', v_req.status
    )
  );
end $$;
revoke all on function public.course_link_info(text) from public;
grant execute on function public.course_link_info(text) to anon, authenticated;

-- Для edge social-oauth: можно ли по этой ссылке завести новый аккаунт.
create or replace function public.course_link_open(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public._link_state(l) = 'open' from public.course_join_links l
                    where l.token = p_token and l.revoked_at is null), false);
$$;
revoke all on function public.course_link_open(text) from public, anon, authenticated;
grant execute on function public.course_link_open(text) to service_role;

-- ── 6. Записаться по ссылке ───────────────────────────────────────────────
create or replace function public.course_link_join(p_token text, p_pd_version text, p_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_email text; l public.course_join_links; c public.courses;
  v_student public.students; v_ent public.course_entitlements; v_req public.course_join_requests;
  v_name text; v_state text;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'LINK_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(trim(p_pd_version), '') = '' then raise exception 'LINK_CONSENT_REQUIRED'; end if;
  select * into l from public.course_join_links where token = p_token and revoked_at is null for share;
  if not found then raise exception 'LINK_NOT_FOUND'; end if;
  select * into c from public.courses where id = l.course_id;
  if c.created_by = v_uid then raise exception 'LINK_OWN_COURSE'; end if;

  -- Один человек — одна запись; параллельные нажатия ждут друг друга.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || c.id::text, 0));

  -- Уже есть доступ — просто вернуть ученика (ссылка могла и закрыться).
  select * into v_ent from public.course_entitlements where course_id = c.id and auth_user_id = v_uid and revoked_at is null;
  if found then
    select * into v_student from public.students where id = v_ent.student_id;
    return jsonb_build_object('access', v_ent.access, 'request_status', null,
      'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'groupId', coalesce(v_student.group_id::text, '')),
      'course_short_id', c.short_id);
  end if;
  -- Учитель снимал доступ — ссылка его не возвращает.
  if exists (select 1 from public.course_entitlements where course_id = c.id and auth_user_id = v_uid and revoked_at is not null) then
    raise exception 'LINK_REVOKED';
  end if;
  select * into v_req from public.course_join_requests where course_id = c.id and auth_user_id = v_uid and status in ('requested','declined')
   order by created_at desc limit 1;
  if found and v_req.status = 'declined' then raise exception 'LINK_DECLINED'; end if;

  v_state := public._link_state(l);
  if v_req.id is null and v_state <> 'open' then raise exception 'LINK_%', upper(v_state); end if;

  select email into v_email from auth.users where id = v_uid;
  insert into public.user_consents(auth_user_id, kind, document_version, context)
  values (v_uid, 'pd_processing', p_pd_version, 'link:' || c.id::text);

  -- Ученик автора для этого человека: переиспользуем, если уже есть.
  select * into v_student from public.students
   where auth_user_id = v_uid and created_by = c.created_by
   order by (source = 'purchase') desc, created_at limit 1;
  if not found then
    v_name := coalesce(nullif(trim(p_name), ''),
      (select nullif(trim(coalesce(first_name,'') || ' ' || coalesce(last_name,'')), '') from public.profiles where id = v_uid),
      (select nullif(name, '') from public.profiles where id = v_uid),
      split_part(coalesce(v_email, ''), '@', 1), 'Ученик');
    insert into public.students(name, created_by, auth_user_id, email, source, group_id, invite_token)
    values (left(v_name, 120), c.created_by, v_uid, v_email, 'purchase', null, null)
    returning * into v_student;
  end if;

  if l.needs_approval then
    if v_req.id is null then
      insert into public.course_join_requests(link_id, course_id, auth_user_id, student_id)
      values (l.id, c.id, v_uid, v_student.id) returning * into v_req;
    end if;
    return jsonb_build_object('access', 'none', 'request_status', 'requested',
      'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'groupId', coalesce(v_student.group_id::text, '')),
      'course_short_id', c.short_id);
  end if;

  insert into public.course_entitlements(course_id, student_id, auth_user_id, access, source)
  values (c.id, v_student.id, v_uid, 'full', 'link')
  on conflict (course_id, auth_user_id) do nothing;
  perform public._link_project(c.id, v_student.id, l.access_mode);
  return jsonb_build_object('access', 'full', 'request_status', null,
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'groupId', coalesce(v_student.group_id::text, '')),
    'course_short_id', c.short_id);
end $$;
revoke all on function public.course_link_join(text, text, text) from public, anon;
grant execute on function public.course_link_join(text, text, text) to authenticated;

-- ── 7. Учитель: настроить ссылку, сменить, решить заявку ──────────────────
create or replace function public.course_link_save(p_course uuid, p_enabled boolean, p_access_mode text,
  p_max_seats integer, p_expires_at timestamptz, p_needs_approval boolean, p_rotate boolean default false)
returns public.course_join_links language plpgsql security definer set search_path = public as $$
declare l public.course_join_links; v_token text;
begin
  if not public._catalog_can_manage(p_course) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  if p_access_mode not in ('full','by_date') then raise exception 'LINK_BAD_MODE'; end if;
  perform pg_advisory_xact_lock(hashtextextended('course_link:' || p_course::text, 0));
  select * into l from public.course_join_links where course_id = p_course and revoked_at is null;
  if found and p_rotate then
    update public.course_join_links set revoked_at = now(), enabled = false, updated_at = now() where id = l.id;
    l := null;
  end if;
  if l.id is null then
    v_token := translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', 'xyz');
    insert into public.course_join_links(course_id, token, enabled, access_mode, max_seats, expires_at, needs_approval, created_by)
    values (p_course, v_token, p_enabled, p_access_mode, p_max_seats, p_expires_at, p_needs_approval, auth.uid())
    returning * into l;
  else
    update public.course_join_links set enabled = p_enabled, access_mode = p_access_mode, max_seats = p_max_seats,
      expires_at = p_expires_at, needs_approval = p_needs_approval, updated_at = now()
     where id = l.id returning * into l;
  end if;
  return l;
end $$;
revoke all on function public.course_link_save(uuid, boolean, text, integer, timestamptz, boolean, boolean) from public, anon;
grant execute on function public.course_link_save(uuid, boolean, text, integer, timestamptz, boolean, boolean) to authenticated;

-- Сводка для вкладки «Ученики»: ссылка, пришедшие, заявки.
create or replace function public.course_link_overview(p_course uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.course_join_links;
begin
  if not public._catalog_can_manage(p_course) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  select * into l from public.course_join_links where course_id = p_course and revoked_at is null;
  return jsonb_build_object(
    'link', case when l.id is null then null else to_jsonb(l) end,
    'state', case when l.id is null then null else public._link_state(l) end,
    'learners', (select coalesce(jsonb_agg(jsonb_build_object(
        'entitlement_id', e.id, 'student_id', e.student_id, 'name', s.name, 'email', s.email,
        'granted_at', e.granted_at,
        'access_mode', (select ce.access_mode from public.course_enrollments ce where ce.course_id = p_course and ce.student_id = e.student_id::text)
      ) order by e.granted_at desc), '[]'::jsonb)
      from public.course_entitlements e join public.students s on s.id = e.student_id
     where e.course_id = p_course and e.source = 'link' and e.revoked_at is null),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', s.name, 'email', s.email, 'created_at', r.created_at
      ) order by r.created_at), '[]'::jsonb)
      from public.course_join_requests r join public.students s on s.id = r.student_id
     where r.course_id = p_course and r.status = 'requested')
  );
end $$;
revoke all on function public.course_link_overview(uuid) from public, anon;
grant execute on function public.course_link_overview(uuid) to authenticated;

create or replace function public.course_link_decide(p_request uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.course_join_requests; l public.course_join_links;
begin
  select * into r from public.course_join_requests where id = p_request for update;
  if not found or not public._catalog_can_manage(r.course_id) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  if p_decision not in ('accepted','declined') then raise exception 'LINK_BAD_DECISION'; end if;
  if r.status <> 'requested' then return jsonb_build_object('status', r.status); end if;
  update public.course_join_requests set status = p_decision, decided_at = now(), decided_by = auth.uid()
   where id = r.id returning * into r;
  if p_decision = 'accepted' then
    select * into l from public.course_join_links where id = r.link_id;
    insert into public.course_entitlements(course_id, student_id, auth_user_id, access, source)
    values (r.course_id, r.student_id, r.auth_user_id, 'full', 'link')
    on conflict (course_id, auth_user_id) do update
      set access = 'full', source = 'link', student_id = excluded.student_id, revoked_at = null, revoked_by = null, granted_at = now();
    perform public._link_project(r.course_id, r.student_id, coalesce(l.access_mode, 'full'));
  end if;
  return jsonb_build_object('status', r.status);
end $$;
revoke all on function public.course_link_decide(uuid, text) from public, anon;
grant execute on function public.course_link_decide(uuid, text) to authenticated;

-- Снять доступ пришедшему по ссылке — существующая catalog_revoke(entitlement)
-- (строка права и прогресс остаются, docs/data-preservation.md).

-- Уровень доступа пришедшего (все сразу / по датам) меняет учитель.
create or replace function public.course_link_set_mode(p_entitlement uuid, p_mode text)
returns void language plpgsql security definer set search_path = public as $$
declare e public.course_entitlements;
begin
  select * into e from public.course_entitlements where id = p_entitlement;
  if not found or e.source <> 'link' or not public._catalog_can_manage(e.course_id) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  if p_mode not in ('full','by_date') then raise exception 'LINK_BAD_MODE'; end if;
  update public.course_enrollments set access_mode = p_mode where course_id = e.course_id and student_id = e.student_id::text;
end $$;
revoke all on function public.course_link_set_mode(uuid, text) from public, anon;
grant execute on function public.course_link_set_mode(uuid, text) to authenticated;
