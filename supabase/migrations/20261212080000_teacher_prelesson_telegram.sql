-- Keep the two daily digests and queue individual Telegram messages in the same outbox.
-- Release the teacher-prelesson cover and updated reminders-send before enabling this planner.
-- The occurrence ID remains in the delivery history if the calendar row is removed.
alter table iskra_private.teacher_lesson_digests
  add column schedule_id uuid,
  add column starts_at timestamptz,
  drop constraint teacher_lesson_digests_phase_check,
  drop constraint teacher_lesson_digests_teacher_id_lesson_date_phase_key,
  add constraint teacher_lesson_digests_phase_check check (
    (phase in ('morning','evening') and schedule_id is null and starts_at is null)
    or (phase='before_lesson' and schedule_id is not null and starts_at is not null)
  );

create unique index teacher_lesson_digests_daily_uq
  on iskra_private.teacher_lesson_digests(teacher_id,lesson_date,phase)
  where schedule_id is null;
create unique index teacher_lesson_digests_occurrence_uq
  on iskra_private.teacher_lesson_digests(teacher_id,schedule_id,starts_at)
  where schedule_id is not null;

do $migration$
declare
  definition text := pg_get_functiondef('iskra_private.teacher_lesson_plan(timestamptz)'::regprocedure);
  old_target constant text := 'on conflict (teacher_id,lesson_date,phase) do nothing';
begin
  if length(definition)-length(replace(definition,old_target,'')) <> length(old_target) then
    raise exception 'Unexpected teacher_lesson_plan conflict target';
  end if;
  execute replace(definition,old_target,
    'on conflict (teacher_id,lesson_date,phase) where schedule_id is null do nothing');
end;
$migration$;

create function iskra_private.teacher_prelesson_plan(p_now timestamptz default now())
returns integer language plpgsql set search_path = '' as $$
declare v_count integer;
begin
  update iskra_private.teacher_lesson_digests
  set state='failed'
  where phase='before_lesson' and state='queued' and starts_at<=p_now;

  with upcoming as materialized (
    select s.lesson_id, s.group_id, s.student_id,
      case when s.time_start ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$'
        then (s.date+lpad(s.time_start,5,'0')::time) at time zone 'Europe/Moscow' end as starts_at
    from public.schedule_lessons s
    where s.date between (p_now at time zone 'Europe/Moscow')::date
      and ((p_now+interval '10 minutes') at time zone 'Europe/Moscow')::date
      and s.status='upcoming' and s.node_type is distinct from 'rec'
  ), target_days as (
    select distinct t.teacher_id,tz.name as tz,(s.starts_at at time zone tz.name)::date as day
    from upcoming s
    left join public.lessons l on l.id=s.lesson_id
    left join public.courses c on c.id=l.course_id
    join public.teacher_lesson_telegram t on t.teacher_id=case
      when s.lesson_id is null then iskra_private.teacher_readiness_manual_owner(s.group_id,s.student_id)
      when c.status='published' and l.delivery_mode is distinct from 'recording' then c.created_by end
    join auth.users u on u.id=t.teacher_id
    cross join lateral iskra_private.teacher_readiness_timezone(u.raw_user_meta_data->>'timezone') as tz(name)
    where s.starts_at>p_now+interval '8 minutes' and s.starts_at<=p_now+interval '10 minutes'
  )
  insert into iskra_private.teacher_lesson_digests
    (teacher_id,lesson_date,phase,schedule_id,starts_at,title,body,state,created_at,next_attempt_at)
  select t.teacher_id,t.day,'before_lesson',r.schedule_id,r.starts_at,'Скоро урок',
    to_char(r.starts_at at time zone t.tz,'HH24:MI') || ' · ' || left(r.title,150) || E'\n\n' ||
    case
      when r.lesson_id is null then 'Проверьте привязку к уроку курса.'
      when l.kind='test' then 'В расписании тест.'
      when r.materials_missing or r.recording_missing or r.recording_after then concat_ws(E'\n',
        case when r.materials_missing then '• Добавить материалы' end,
        case when r.recording_missing then '• Добавить запись' end,
        case when r.recording_after then '• Запись нужна после урока' end)
      else 'Материалы готовы.'
    end,
    'queued',p_now,p_now
  from target_days t
  cross join lateral iskra_private.teacher_readiness_rows(t.teacher_id,t.day,t.tz,p_now) r
  join public.schedule_lessons s on s.id=r.schedule_id and s.status='upcoming'
  left join public.lessons l on l.id=r.lesson_id
  where r.starts_at>p_now+interval '8 minutes' and r.starts_at<=p_now+interval '10 minutes'
    and not r.recording_lesson and s.node_type is distinct from 'rec'
  on conflict (teacher_id,schedule_id,starts_at) where schedule_id is not null do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function iskra_private.teacher_prelesson_plan(timestamptz) from public,anon,authenticated,service_role;

create or replace function public.teacher_lesson_digest_claim(p_limit integer default 20)
returns table (id uuid,chat_id bigint,title text,body text,phase text)
language sql security definer set search_path = '' as $$
  with picked as (
    select d.id,t.chat_id,
      case when d.phase='before_lesson' and d.lesson_date >
        (now() at time zone iskra_private.teacher_readiness_timezone(u.raw_user_meta_data->>'timezone'))::date
        then 'before_lesson_tomorrow' else d.phase end as link_phase
    from iskra_private.teacher_lesson_digests d
    join public.teacher_lesson_telegram t using (teacher_id)
    join auth.users u on u.id=d.teacher_id
    where d.state='queued' and d.next_attempt_at<=now() and d.created_at>now()-interval '45 minutes'
      and (d.schedule_id is null or (
        d.starts_at>now() and t.linked_at<=d.created_at and exists (
          select 1 from public.schedule_lessons s
          left join public.lessons l on l.id=s.lesson_id
          left join public.courses c on c.id=l.course_id
          where s.id=d.schedule_id and s.status='upcoming' and s.node_type is distinct from 'rec'
            and (case when s.time_start ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$'
              then (s.date+lpad(s.time_start,5,'0')::time) at time zone 'Europe/Moscow' end)=d.starts_at
            and (case when s.lesson_id is null then iskra_private.teacher_readiness_manual_owner(s.group_id,s.student_id)
              when c.status='published' and l.delivery_mode is distinct from 'recording' then c.created_by end)=d.teacher_id
        )))
    order by d.next_attempt_at,d.id limit greatest(1,least(p_limit,50))
    for update of d skip locked
  )
  update iskra_private.teacher_lesson_digests d set state='sending',attempts=d.attempts+1,next_attempt_at=now()
  from picked p where d.id=p.id returning d.id,p.chat_id,d.title,d.body,p.link_phase
$$;

-- Plan synchronously in the existing one-minute dispatcher before it checks the outbox.
-- The existing Edge Function accepts the new messages via the same claim/mark API.
do $migration$
declare
  definition text := pg_get_functiondef('public.reminders_dispatch()'::regprocedure);
  outbox_check constant text := 'if not exists (select 1 from public.reminder_outbox';
begin
  if length(definition)-length(replace(definition,outbox_check,'')) <> length(outbox_check) then
    raise exception 'Unexpected reminders_dispatch outbox check';
  end if;
  execute replace(definition,outbox_check,
    'perform iskra_private.teacher_prelesson_plan();' || chr(10) || '  ' || outbox_check);
end;
$migration$;
