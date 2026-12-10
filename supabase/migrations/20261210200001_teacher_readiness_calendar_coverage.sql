-- The teacher calendar also contains scheduled tests and events created directly in the calendar.
create index if not exists schedule_lessons_teacher_manual_readiness_idx
  on public.schedule_lessons(date,group_id,student_id) where status <> 'cancelled' and lesson_id is null;

create function iskra_private.teacher_readiness_manual_owner(p_group uuid,p_student uuid)
returns uuid language sql stable set search_path = '' as $$
  select coalesce(
    (select g.created_by from public.groups g where g.id=p_group),
    (select coalesce(st.created_by,g.created_by) from public.students st
      left join public.groups g on g.id=st.group_id where st.id=p_student)
  )
$$;
revoke all on function iskra_private.teacher_readiness_manual_owner(uuid,uuid) from public,anon,authenticated;


create or replace function iskra_private.teacher_readiness_rows(p_teacher uuid, p_day date, p_timezone text, p_now timestamptz)
returns table (
  schedule_id uuid, lesson_id uuid, starts_at timestamptz, title text, recording_lesson boolean,
  workbook boolean, notebook boolean, materials boolean, recording boolean,
  materials_optional boolean, recording_optional boolean, recording_after boolean,
  materials_missing boolean, recording_missing boolean
)
language sql stable set search_path = '' as $$
  with scheduled as (
    select s.id, l.id as lesson, l.title, l.kind, l.delivery_mode, l.rec_date, l.youtube_url, l.materials, l.content,
           s.group_id, s.student_id, s.node_type, s.status,
           (s.date + lpad(s.time_start, 5, '0')::time) at time zone 'Europe/Moscow' as starts,
           (s.date + coalesce(lpad(nullif(s.time_end,''), 5, '0')::time, lpad(s.time_start, 5, '0')::time))
             at time zone 'Europe/Moscow' as ends
    from public.courses c
    join public.lessons l on l.course_id = c.id
    join public.schedule_lessons s on s.lesson_id = l.id
    where c.created_by = p_teacher and c.status = 'published'
      and s.status <> 'cancelled'
      and s.date between p_day - 1 and p_day + 1
      and s.time_start ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$'
      and (nullif(s.time_end,'') is null or s.time_end ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$')
  ), manual as (
    select s.id, s.lesson_title, ((s.date +
        case when s.time_start ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$'
          then lpad(s.time_start,5,'0')::time end) at time zone 'Europe/Moscow') as starts
    from public.schedule_lessons s
    left join public.students st on st.id=s.student_id
    where s.lesson_id is null and s.status <> 'cancelled'
      and s.date between p_day - 1 and p_day + 1
      and iskra_private.teacher_readiness_manual_owner(s.group_id,s.student_id)=p_teacher
      and (s.group_id is not null or st.group_id is null or not exists (
        select 1 from public.schedule_lessons g
        where g.group_id=st.group_id and g.date=s.date and g.status<>'cancelled'
          and g.lesson_title is not distinct from s.lesson_title
          and lpad(g.time_start,5,'0')=lpad(s.time_start,5,'0')
          and g.node_type is not distinct from s.node_type
      ))
  ), rows as (
    select distinct on (lesson, starts, group_id, student_id) *,
      (coalesce(delivery_mode = 'recording', false) or coalesce(node_type = 'rec', false)) as is_recording,
      exists (select 1 from public.teacher_lesson_optional o
        where o.teacher_id=p_teacher and o.lesson_id=lesson and o.item='materials') as skip_material,
      exists (select 1 from public.teacher_lesson_optional o
        where o.teacher_id=p_teacher and o.lesson_id=lesson and o.item='recording') as skip_recording,
      coalesce(nullif(btrim(materials #>> '{workbook,path}'), '') is not null, false) as has_workbook,
      (nullif(btrim(materials #>> '{notebook,path}'), '') is not null
        or case when jsonb_typeof(content->'paragraphs')='array' then jsonb_array_length(content->'paragraphs') > 0 else false end) as has_notebook,
      exists (select 1 from jsonb_array_elements(
        case when jsonb_typeof(materials->'materials')='array' then materials->'materials' else '[]'::jsonb end
      ) m where nullif(btrim(m->>'path'), '') is not null) as has_materials,
      nullif(btrim(youtube_url), '') is not null as has_recording
    from scheduled
    where (starts at time zone p_timezone)::date = p_day
    order by lesson, starts, group_id, student_id, case when node_type='rec' then 1 else 0 end, id
  )
  select id, lesson, starts, coalesce(nullif(title,''),'Урок'), is_recording,
         has_workbook, has_notebook, has_materials, has_recording, skip_material, skip_recording and not is_recording,
         kind is distinct from 'test' and not is_recording and rec_date is not null and not skip_recording and not has_recording and ends > p_now and status <> 'completed',
         kind is distinct from 'test' and not skip_material and not (has_workbook or has_notebook or has_materials),
         kind is distinct from 'test' and not has_recording
           and (is_recording or (not skip_recording and rec_date is not null and (ends <= p_now or status = 'completed')))
    from rows
  union all
  select id,null::uuid,starts,coalesce(nullif(lesson_title,''),'Занятие'),
    false,false,false,false,false,false,false,false,false,false
  from manual
  where (starts at time zone p_timezone)::date=p_day
  order by 3,1
$$;

create or replace function public.teacher_lesson_readiness(p_tomorrow boolean default false, p_timezone text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (select iskra_private.teacher_readiness_timezone(p_timezone) as tz)
  select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('is_test',coalesce(l.kind='test',false)) order by r.starts_at, r.schedule_id), '[]'::jsonb)
  from k cross join lateral iskra_private.teacher_readiness_rows(
    auth.uid(), (now() at time zone k.tz)::date + case when p_tomorrow then 1 else 0 end, k.tz, now()
  ) r left join public.lessons l on l.id=r.lesson_id
$$;

create or replace function iskra_private.teacher_lesson_plan(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  -- A crashed sender might already have delivered. Do not resend an ambiguous attempt.
  update iskra_private.teacher_lesson_digests set state='failed'
  where state in ('queued','sending') and next_attempt_at < p_now - interval '45 minutes';

  with owners as (
    select distinct c.created_by as id
    from public.schedule_lessons s
    join public.lessons l on l.id=s.lesson_id
    join public.courses c on c.id=l.course_id
    where s.date between (p_now at time zone 'Europe/Moscow')::date - 1 and (p_now at time zone 'Europe/Moscow')::date + 2
      and c.status='published' and s.status <> 'cancelled'
    union
    select iskra_private.teacher_readiness_manual_owner(s.group_id,s.student_id)
    from public.schedule_lessons s
    where s.lesson_id is null and s.status <> 'cancelled'
      and s.date between (p_now at time zone 'Europe/Moscow')::date - 1 and (p_now at time zone 'Europe/Moscow')::date + 2
  ), preferences as (
    select o.id, iskra_private.teacher_readiness_timezone(u.raw_user_meta_data->>'timezone') as tz
    from owners o join auth.users u on u.id=o.id
  ), local_clock as (
    select *, p_now at time zone tz as local_now from preferences
  ), targets as (
    select id,tz,local_now::date + case when local_now::time>=time '19:00' then 1 else 0 end as target,
      case when local_now::time>=time '19:00' then 'evening' else 'morning' end as phase
    from local_clock
    where local_now::time between time '08:00' and time '08:44:59'
       or local_now::time between time '19:00' and time '19:44:59'
  ), inserted as (
    insert into iskra_private.teacher_lesson_digests (teacher_id,lesson_date,phase,title,body,state,next_attempt_at)
    select t.id,t.target,t.phase,
      case when t.phase='morning' then 'Уроки сегодня' else 'Уроки завтра' end,
      'Всего занятий: ' || count(*) || E'\n' || left(string_agg(to_char(r.starts_at at time zone t.tz,'HH24:MI') || ' · ' || left(r.title,110) || ' — ' ||
        concat_ws('; ',
          case when r.materials_missing then 'добавить материалы' end,
          case when r.recording_missing then 'добавить запись' end,
          case when r.recording_after then 'запись после урока' end,
          case
            when r.lesson_id is null then 'проверить привязку к уроку курса'
            when l.kind='test' then 'тест'
            when not (r.materials_missing or r.recording_missing or r.recording_after) then 'готово'
          end,
          case when not r.materials_missing and (r.workbook or r.notebook or r.materials) then concat_ws(', ',
            case when r.workbook then 'тетрадь' end,case when r.notebook then 'конспект' end,
            case when r.materials then 'материалы' end) end,
          case when r.recording then 'видео есть' end), E'\n' order by r.starts_at,r.schedule_id), 3100),
      case when tg.chat_id is null then 'in_app' else 'queued' end,p_now
    from targets t
    cross join lateral iskra_private.teacher_readiness_rows(t.id,t.target,t.tz,p_now) r
    left join public.lessons l on l.id=r.lesson_id
    left join public.teacher_lesson_telegram tg on tg.teacher_id=t.id
    group by t.id,t.target,t.phase,t.tz,tg.chat_id
    on conflict (teacher_id,lesson_date,phase) do nothing
    returning teacher_id,title,body,phase
  )
  insert into public.notifications(recipient_id,recipient_role,type,title,body,link)
  select teacher_id,'teacher','lesson_readiness',title,left(body,950),
    jsonb_build_object('page','teacher','tab',phase) from inserted;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.teacher_lesson_telegram_create()
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := replace(gen_random_uuid()::text,'-','');
begin
  if auth.uid() is null or (
    not exists(select 1 from public.courses where created_by=auth.uid())
    and not exists(select 1 from public.groups where created_by=auth.uid())
    and not exists(select 1 from public.students where created_by=auth.uid())
  )
  then raise exception 'teacher unavailable' using errcode='42501'; end if;
  insert into iskra_private.teacher_lesson_telegram_codes values(auth.uid(),v_code,now()+interval '15 minutes')
  on conflict (teacher_id) do update set code=excluded.code, expires_at=excluded.expires_at;
  return 't_' || v_code;
end;
$$;
