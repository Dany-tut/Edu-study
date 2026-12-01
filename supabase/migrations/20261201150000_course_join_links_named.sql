-- Запись по ссылке, этап 2 (решение Дани 01.12): у курса несколько ссылок
-- с названиями («для коллеги Натали»), у каждой свой срок, лимит мест,
-- уровень доступа и подтверждение. У пришедшего видно, по какой ссылке он
-- пришёл («от Натали»), его ФИО, телефон и почта.
--
-- Только ДОБАВЛЯЕТ, существующие строки не переписываются:
--   • course_join_links.label — название ссылки (новая колонка, '' по умолчанию);
--   • снят уникальный индекс «одна активная ссылка на курс» (данные не трогаются);
--   • course_entitlements.join_link_id — по какой ссылке выдан доступ (новая
--     колонка, NULL по умолчанию). Уже выданным по ссылке проставляется
--     единственная ссылка их курса (на 01.12 таких 0);
--   • _link_state(): лимит мест считается по ссылке, а не по курсу;
--   • course_link_join(token, pd, name, phone) — новая перегрузка с телефоном.
--     Прежняя (3 аргумента) остаётся для уже выпущенного клиента и зовёт новую.
-- Прежние course_link_save / course_link_overview не меняются (старый клиент).

alter table public.course_join_links add column if not exists label text not null default ''
  check (length(label) <= 80);
drop index if exists public.course_join_links_one_active;
create index if not exists course_join_links_course_idx on public.course_join_links(course_id) where revoked_at is null;

alter table public.course_entitlements add column if not exists join_link_id uuid
  references public.course_join_links(id) on delete set null;
create index if not exists course_entitlements_join_link_idx on public.course_entitlements(join_link_id) where join_link_id is not null;
update public.course_entitlements e set join_link_id = l.id
  from public.course_join_links l
 where e.source = 'link' and e.join_link_id is null and l.course_id = e.course_id and l.revoked_at is null;

-- Лимит мест — у каждой ссылки свой.
create or replace function public._link_state(l public.course_join_links) returns text
language sql stable security definer set search_path = public as $$
  select case
    when l.id is null or l.revoked_at is not null then 'not_found'
    when not exists (select 1 from public.courses c where c.id = l.course_id and c.status = 'published') then 'closed'
    when not l.enabled then 'closed'
    when l.expires_at is not null and l.expires_at <= now() then 'expired'
    when l.max_seats is not null and (
      (select count(*) from public.course_entitlements e where e.join_link_id = l.id and e.revoked_at is null)
      + (select count(*) from public.course_join_requests r where r.link_id = l.id and r.status = 'requested')
    ) >= l.max_seats then 'full'
    else 'open' end;
$$;
revoke all on function public._link_state(public.course_join_links) from public, anon, authenticated;

-- ── Запись с ФИО и телефоном ──────────────────────────────────────────────
create or replace function public.course_link_join(p_token text, p_pd_version text, p_name text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_email text; l public.course_join_links; c public.courses;
  v_student public.students; v_ent public.course_entitlements; v_req public.course_join_requests;
  v_name text; v_phone text; v_state text;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'LINK_SIGN_IN_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(trim(p_pd_version), '') = '' then raise exception 'LINK_CONSENT_REQUIRED'; end if;
  v_phone := nullif(left(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), 20), '');
  select * into l from public.course_join_links where token = p_token and revoked_at is null for share;
  if not found then raise exception 'LINK_NOT_FOUND'; end if;
  select * into c from public.courses where id = l.course_id;
  if c.created_by = v_uid then raise exception 'LINK_OWN_COURSE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || c.id::text, 0));

  select * into v_ent from public.course_entitlements where course_id = c.id and auth_user_id = v_uid and revoked_at is null;
  if found then
    select * into v_student from public.students where id = v_ent.student_id;
    return jsonb_build_object('access', v_ent.access, 'request_status', null,
      'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'groupId', coalesce(v_student.group_id::text, '')),
      'course_short_id', c.short_id);
  end if;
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
  values (v_uid, 'pd_processing', p_pd_version, 'link:' || l.id::text);

  select * into v_student from public.students
   where auth_user_id = v_uid and created_by = c.created_by
   order by (source = 'purchase') desc, created_at limit 1;
  if not found then
    v_name := coalesce(nullif(trim(p_name), ''),
      (select nullif(trim(coalesce(first_name,'') || ' ' || coalesce(last_name,'')), '') from public.profiles where id = v_uid),
      (select nullif(name, '') from public.profiles where id = v_uid),
      split_part(coalesce(v_email, ''), '@', 1), 'Ученик');
    insert into public.students(name, created_by, auth_user_id, email, phone, source, group_id, invite_token)
    values (left(v_name, 120), c.created_by, v_uid, v_email, v_phone, 'purchase', null, null)
    returning * into v_student;
  elsif v_phone is not null and coalesce(v_student.phone, '') = '' then
    -- Пустой телефон дополняем; заполненный не перезаписываем.
    update public.students set phone = v_phone where id = v_student.id returning * into v_student;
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

  insert into public.course_entitlements(course_id, student_id, auth_user_id, access, source, join_link_id)
  values (c.id, v_student.id, v_uid, 'full', 'link', l.id)
  on conflict (course_id, auth_user_id) do nothing;
  perform public._link_project(c.id, v_student.id, l.access_mode);
  return jsonb_build_object('access', 'full', 'request_status', null,
    'student', jsonb_build_object('id', v_student.id, 'name', v_student.name, 'groupId', coalesce(v_student.group_id::text, '')),
    'course_short_id', c.short_id);
end $$;
revoke all on function public.course_link_join(text, text, text, text) from public, anon;
grant execute on function public.course_link_join(text, text, text, text) to authenticated;

-- Прежняя подпись (выпущенный клиент): та же запись, без телефона.
create or replace function public.course_link_join(p_token text, p_pd_version text, p_name text default null)
returns jsonb language sql security definer set search_path = public as $$
  select public.course_link_join(p_token, p_pd_version, p_name, null::text);
$$;
revoke all on function public.course_link_join(text, text, text) from public, anon;
grant execute on function public.course_link_join(text, text, text) to authenticated;

-- Принятая заявка помнит свою ссылку.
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
    insert into public.course_entitlements(course_id, student_id, auth_user_id, access, source, join_link_id)
    values (r.course_id, r.student_id, r.auth_user_id, 'full', 'link', r.link_id)
    on conflict (course_id, auth_user_id) do update
      set access = 'full', source = 'link', student_id = excluded.student_id, join_link_id = excluded.join_link_id,
          revoked_at = null, revoked_by = null, granted_at = now();
    perform public._link_project(r.course_id, r.student_id, coalesce(l.access_mode, 'full'));
  end if;
  return jsonb_build_object('status', r.status);
end $$;

-- ── Учитель: несколько ссылок ─────────────────────────────────────────────
create or replace function public.course_link_create(p_course uuid, p_label text, p_access_mode text,
  p_max_seats integer, p_expires_at timestamptz, p_needs_approval boolean)
returns public.course_join_links language plpgsql security definer set search_path = public as $$
declare l public.course_join_links;
begin
  if not public._catalog_can_manage(p_course) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  if p_access_mode not in ('full','by_date') then raise exception 'LINK_BAD_MODE'; end if;
  if (select count(*) from public.course_join_links where course_id = p_course and revoked_at is null) >= 50 then
    raise exception 'LINK_TOO_MANY';
  end if;
  insert into public.course_join_links(course_id, token, enabled, access_mode, max_seats, expires_at, needs_approval, created_by, label)
  values (p_course, translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=', 'xyz'), true, p_access_mode,
          p_max_seats, p_expires_at, coalesce(p_needs_approval, false), auth.uid(), left(trim(coalesce(p_label, '')), 80))
  returning * into l;
  return l;
end $$;
revoke all on function public.course_link_create(uuid, text, text, integer, timestamptz, boolean) from public, anon;
grant execute on function public.course_link_create(uuid, text, text, integer, timestamptz, boolean) to authenticated;

create or replace function public.course_link_update(p_link uuid, p_label text, p_enabled boolean, p_access_mode text,
  p_max_seats integer, p_expires_at timestamptz, p_needs_approval boolean)
returns public.course_join_links language plpgsql security definer set search_path = public as $$
declare l public.course_join_links;
begin
  select * into l from public.course_join_links where id = p_link and revoked_at is null for update;
  if not found or not public._catalog_can_manage(l.course_id) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  if p_access_mode not in ('full','by_date') then raise exception 'LINK_BAD_MODE'; end if;
  update public.course_join_links set label = left(trim(coalesce(p_label, '')), 80), enabled = p_enabled,
    access_mode = p_access_mode, max_seats = p_max_seats, expires_at = p_expires_at,
    needs_approval = coalesce(p_needs_approval, false), updated_at = now()
   where id = l.id returning * into l;
  return l;
end $$;
revoke all on function public.course_link_update(uuid, text, boolean, text, integer, timestamptz, boolean) from public, anon;
grant execute on function public.course_link_update(uuid, text, boolean, text, integer, timestamptz, boolean) to authenticated;

-- «Удалить ссылку» = погасить: строка и пришедшие по ней остаются.
create or replace function public.course_link_archive(p_link uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l public.course_join_links;
begin
  select * into l from public.course_join_links where id = p_link for update;
  if not found or not public._catalog_can_manage(l.course_id) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  update public.course_join_links set revoked_at = coalesce(revoked_at, now()), enabled = false, updated_at = now() where id = l.id;
end $$;
revoke all on function public.course_link_archive(uuid) from public, anon;
grant execute on function public.course_link_archive(uuid) to authenticated;

-- Сводка вкладки «По ссылке»: ссылки с числами, пришедшие с меткой «от кого», заявки.
create or replace function public.course_links_overview(p_course uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public._catalog_can_manage(p_course) then raise exception 'LINK_FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'links', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object(
        'state', public._link_state(l),
        'learners', (select count(*) from public.course_entitlements e where e.join_link_id = l.id and e.revoked_at is null),
        'waiting', (select count(*) from public.course_join_requests r where r.link_id = l.id and r.status = 'requested')
      ) order by l.created_at), '[]'::jsonb)
      from public.course_join_links l where l.course_id = p_course and l.revoked_at is null),
    'learners', (select coalesce(jsonb_agg(jsonb_build_object(
        'entitlement_id', e.id, 'student_id', e.student_id, 'name', s.name, 'email', s.email, 'phone', s.phone,
        'granted_at', e.granted_at, 'link_id', e.join_link_id, 'link_label', jl.label,
        'access_mode', (select ce.access_mode from public.course_enrollments ce where ce.course_id = p_course and ce.student_id = e.student_id::text)
      ) order by e.granted_at desc), '[]'::jsonb)
      from public.course_entitlements e join public.students s on s.id = e.student_id
      left join public.course_join_links jl on jl.id = e.join_link_id
     where e.course_id = p_course and e.source = 'link' and e.revoked_at is null),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'student_id', r.student_id, 'name', s.name, 'email', s.email, 'phone', s.phone,
        'created_at', r.created_at, 'link_id', r.link_id, 'link_label', jl.label
      ) order by r.created_at), '[]'::jsonb)
      from public.course_join_requests r join public.students s on s.id = r.student_id
      left join public.course_join_links jl on jl.id = r.link_id
     where r.course_id = p_course and r.status = 'requested')
  );
end $$;
revoke all on function public.course_links_overview(uuid) from public, anon;
grant execute on function public.course_links_overview(uuid) to authenticated;
