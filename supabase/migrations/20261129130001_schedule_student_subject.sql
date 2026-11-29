-- Additive endpoint: a personal lesson needs an owned learner and subject,
-- not a course. Both creation and subject assignment are one transaction.
-- No existing rows, grants, policies or course/enrolment arrays are rewritten.
create or replace function public.schedule_add_student(
  p_student uuid, p_subject text, p_title text, p_date date, p_time text,
  p_notify boolean default true
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb;
  affected integer;
  existing_id uuid;
begin
  -- SELECT and UPDATE below retain the caller's RLS. The original endpoint
  -- also validates ownership and returns the established undo payload.
  if not exists (
    select 1 from public.students s
    left join public.groups g on g.id = s.group_id
    where s.id = p_student and s.created_by = (select auth.uid())
      and btrim(p_subject) <> ''
      and (p_subject = s.subject or p_subject = any(coalesce(s.subjects, '{}'::text[])) or p_subject = g.subject
        or exists (select 1 from jsonb_array_elements(coalesce(g.tracks, '[]'::jsonb)) track where track->>'subject' = p_subject))
  ) then
    raise exception 'Выберите предмет этого ученика';
  end if;
  -- Serialize identical retries before creating a row (including a lost reply).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_student::text || '/' || p_date::text || '/' || p_time || '/' || p_subject, 0));
  select id into existing_id from public.schedule_lessons
    where student_id = p_student and group_id is null and date = p_date
      and time_start = lpad(p_time, 5, '0') and subject = p_subject
      and lesson_title = btrim(p_title) and status <> 'cancelled' limit 1;
  if existing_id is not null then
    -- No undo here: a repeat must not grant deletion of a pre-existing lesson.
    return jsonb_build_object('id', existing_id, 'reused', true);
  end if;
  result := public.schedule_add(null::uuid, p_student, p_title, p_date, p_time, null::text, p_notify);
  update public.schedule_lessons set subject = p_subject where id = (result->>'id')::uuid;
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'Не удалось назначить занятие';
  end if;
  return result;
end;
$$;
revoke all on function public.schedule_add_student(uuid, text, text, date, text, boolean) from public, anon;
grant execute on function public.schedule_add_student(uuid, text, text, date, text, boolean) to authenticated;

-- Create every 1:1 direction together. An invalid second direction/quota/RLS
-- error rolls back the complete statement; a retry cannot duplicate half a form.
create or replace function public.create_individual_student(
  p_owner uuid, p_name text, p_cards jsonb, p_details jsonb default '{}'::jsonb, p_person uuid default gen_random_uuid()
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  person uuid := p_person;
  card jsonb;
  group_id uuid;
  student_id uuid;
  invite text;
  first_result jsonb;
  existing_count integer;
begin
  if p_owner is distinct from auth.uid() then
    raise exception 'Нельзя добавить ученика другому преподавателю';
  end if;
  if auth.uid() is null or coalesce(btrim(p_name), '') = '' then
    raise exception 'Укажите имя ученика';
  end if;
  if jsonb_typeof(p_cards) is distinct from 'array' then
    raise exception 'Выберите предметы и уровни';
  end if;
  if jsonb_array_length(p_cards) = 0 or exists (
    select 1 from jsonb_array_elements(p_cards) c
    where coalesce(btrim(c->>'subject'), '') = '' or coalesce(btrim(c->>'level'), '') = ''
  ) or exists (
    select 1 from jsonb_array_elements(p_cards) c group by lower(btrim(c->>'subject')) having count(*) > 1
  ) then
    raise exception 'Выберите предметы и уровни';
  end if;
  if person is null then raise exception 'Не удалось добавить ученика'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text || '/' || person::text, 0));
  select count(*) into existing_count from public.students where person_id = person and created_by = p_owner;
  if existing_count > 0 then
    if existing_count <> jsonb_array_length(p_cards) or exists (
      select 1 from jsonb_array_elements(p_cards) c where not exists (
        select 1 from public.students s join public.groups g on g.id = s.group_id
        where s.person_id = person and s.created_by = p_owner and s.name = btrim(p_name)
          and g.subject = btrim(c->>'subject') and g.level = btrim(c->>'level')
          and s.desired_score = coalesce((c->>'desiredScore')::integer, 0)
          and s.phone = coalesce(p_details->>'phone', '') and s.telegram_link = coalesce(p_details->>'telegramLink', '')
          and s.parent_contact = coalesce(p_details->>'parentContact', '') and s.payment_amount = coalesce((p_details->>'paymentAmount')::numeric, 0)
      )
    ) then raise exception 'Ученик уже добавлен — откройте его карточку'; end if;
    select jsonb_build_object('studentId', s.id, 'groupId', s.group_id, 'inviteToken', s.invite_token)
      into first_result from public.students s join public.groups g on g.id = s.group_id
      where s.person_id = person and s.created_by = p_owner and g.subject = btrim(p_cards->0->>'subject') limit 1;
    return first_result;
  end if;
  -- Invoker INSERTs deliberately preserve all existing RLS/plan/quota checks.
  for card in select value from jsonb_array_elements(p_cards) loop
    insert into public.groups(name, subject, level, icon, color, color_soft, start_date, total_lessons, is_individual, created_by)
    values (btrim(p_name), btrim(card->>'subject'), btrim(card->>'level'), card->>'icon', card->>'color', card->>'colorSoft', null, 0, true, p_owner)
    returning id into group_id;
    insert into public.students(group_id, name, created_by, person_id, subject, subjects, phone, telegram_link, parent_contact, desired_score, payment_amount)
    values (group_id, btrim(p_name), p_owner, person, btrim(card->>'subject'), array[btrim(card->>'subject')],
      coalesce(p_details->>'phone', ''), coalesce(p_details->>'telegramLink', ''), coalesce(p_details->>'parentContact', ''),
      coalesce((card->>'desiredScore')::integer, 0), coalesce((p_details->>'paymentAmount')::numeric, 0))
    returning id, invite_token into student_id, invite;
    if first_result is null then
      first_result := jsonb_build_object('studentId', student_id, 'groupId', group_id, 'inviteToken', invite);
    end if;
  end loop;
  return first_result;
end;
$$;
revoke all on function public.create_individual_student(uuid, text, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.create_individual_student(uuid, text, jsonb, jsonb, uuid) to authenticated;
