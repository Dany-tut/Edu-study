-- Multiple scheduled lessons can share a date. Historical rows without an
-- event retain their IDs, dates and grades, including after schedule removal.
alter table public.lesson_attendance
  add constraint lesson_attendance_student_event_key unique (student_id,schedule_lesson_id);
create index lesson_attendance_student_date_idx on public.lesson_attendance(student_id,lesson_date);
alter table public.lesson_attendance drop constraint lesson_attendance_student_id_lesson_date_key;

create function public.journal_attendance_row_id(p_event public.schedule_lessons,p_student uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select coalesce(
    (select a.id from public.lesson_attendance a where a.student_id=p_student and a.schedule_lesson_id=p_event.id),
    (select (array_agg(a.id))[1] from public.lesson_attendance a
      where a.student_id=p_student and a.schedule_lesson_id is null
        and a.lesson_date=p_event.date and a.lesson_title=p_event.lesson_title
        and public.journal_attendance_matches_event(a,p_event,p_student)
      having count(*)=1)
  )
$$;
revoke all on function public.journal_attendance_row_id(public.schedule_lessons,uuid) from public,anon;
grant execute on function public.journal_attendance_row_id(public.schedule_lessons,uuid) to authenticated;

create or replace function public.teacher_lesson_save(
  p_schedule uuid, p_action text default 'save', p_note text default null,
  p_attendance jsonb default null, p_draft jsonb default null, p_source text default null
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  sl public.schedule_lessons;
  st public.teacher_lesson_sessions;
  entry record;
  old_att public.lesson_attendance;
  sid uuid;
  gid uuid;
  v_source text;
begin
  if auth.uid() is null then raise exception 'Нужно войти в кабинет'; end if;
  select * into sl from public.schedule_lessons where id = p_schedule for update;
  if not found or not (
    exists(select 1 from public.groups g where g.id=sl.group_id and g.created_by=auth.uid()) or
    exists(select 1 from public.students s where s.id=sl.student_id and s.created_by=auth.uid())
  ) then raise exception 'Это занятие недоступно для изменения'; end if;
  if p_action not in ('save','start','complete') then raise exception 'Неизвестное действие'; end if;
  if sl.status='cancelled' then raise exception 'Занятие отменено'; end if;
  if p_action='start' and sl.status='completed' then raise exception 'Занятие уже завершено'; end if;
  if p_action='complete' and sl.status not in ('live','completed') then raise exception 'Сначала начните занятие'; end if;
  if length(coalesce(p_note,'')) > 10000 then raise exception 'Заметка слишком длинная'; end if;
  if p_attendance is not null and jsonb_typeof(p_attendance) <> 'object' then raise exception 'Неверные отметки'; end if;
  if p_draft is not null and (jsonb_typeof(p_draft)<>'object' or pg_column_size(p_draft)>1000000) then raise exception 'Слишком большой черновик'; end if;
  if p_source is not null and p_source <> 'transfer' then raise exception 'Неверный источник отметки'; end if;
  -- Формат урока решает сервер: клиент может только заявить перенос прошлого.
  v_source := case
    when p_source = 'transfer' then 'transfer'
    when coalesce(sl.node_type,'lesson') = 'rec' or exists(select 1 from public.lessons l
      where l.id = sl.lesson_id and l.delivery_mode = 'recording') then 'recording'
    else 'live' end;

  insert into public.teacher_lesson_sessions(schedule_id,owner_id,homework_id) values(p_schedule,auth.uid(),
    (select id from public.homework where lesson_id=sl.lesson_id and group_id=sl.group_id and created_by=auth.uid() and status='active' order by created_at desc limit 1))
  on conflict (schedule_id) do nothing;
  select * into st from public.teacher_lesson_sessions where schedule_id=p_schedule for update;
  if not found then raise exception 'Сеанс недоступен'; end if;

  if p_attendance is not null then
    for entry in select * from jsonb_each(p_attendance) loop
      sid := entry.key::uuid;
      if jsonb_typeof(entry.value) not in ('boolean','null') then raise exception 'Неверная отметка'; end if;
      select s.group_id into gid from public.students s where s.id=sid
        and ((sl.group_id is not null and s.group_id=sl.group_id) or (sl.group_id is null and s.id=sl.student_id and s.created_by=auth.uid()));
      if not found then raise exception 'Ученик не относится к этому занятию'; end if;
      select * into old_att from public.lesson_attendance
      where id=public.journal_attendance_row_id(sl,sid) for update;
      if old_att.grade is not null and entry.value <> 'true'::jsonb then
        raise exception 'У ученика уже есть оценка. Измените её в журнале перед снятием присутствия';
      end if;
      if entry.value='null'::jsonb then
        delete from public.lesson_attendance where id=old_att.id and grade is null;
      elsif old_att.id is not null then
        -- Keep the original balance source and row ID, including when linking
        -- a historical mark or editing a rescheduled lesson.
        update public.lesson_attendance set present=(entry.value#>>'{}')::boolean,
          lesson_title=sl.lesson_title,schedule_lesson_id=sl.id
        where id=old_att.id;
      else
        insert into public.lesson_attendance(student_id,group_id,lesson_date,present,lesson_title,source,schedule_lesson_id)
        values(sid,coalesce(sl.group_id,gid),sl.date,(entry.value#>>'{}')::boolean,sl.lesson_title,v_source,sl.id);
      end if;
    end loop;
  end if;

  update public.teacher_lesson_sessions set
    private_note=coalesce(p_note,private_note), attendance=coalesce(p_attendance,attendance),
    homework_draft=coalesce(p_draft,homework_draft),
    started_at=case when p_action='start' then coalesce(started_at,now()) else started_at end,
    completed_at=case when p_action='complete' then coalesce(completed_at,now()) else completed_at end,
    updated_at=now()
  where schedule_id=p_schedule returning * into st;
  if p_action in ('start','complete') then
    update public.schedule_lessons target set status=case when p_action='start' then 'live' else 'completed' end
    where target.id=sl.id or (
      sl.group_id is not null and target.date=sl.date
      and lpad(target.time_start,5,'0')=lpad(sl.time_start,5,'0')
      and target.lesson_title=sl.lesson_title and target.node_type=sl.node_type
      and (target.group_id=sl.group_id or (target.group_id is null and target.student_id in
        (select s.id from public.students s where s.group_id=sl.group_id)))
    );
  end if;
  return to_jsonb(st) || jsonb_build_object('journalSkipped',0);
end $$;
revoke all on function public.teacher_lesson_save(uuid,text,text,jsonb,jsonb,text) from public, anon;
grant execute on function public.teacher_lesson_save(uuid,text,text,jsonb,jsonb,text) to authenticated;

CREATE OR REPLACE FUNCTION public.teacher_journal_save(p_schedule uuid, p_entries jsonb, p_source text default null)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  sl public.schedule_lessons;
  entry jsonb;
  sid uuid;
  marks jsonb := '{}'::jsonb;
  previous_marks jsonb;
  grade_value integer;
begin
  if auth.uid() is null then raise exception 'Нужно войти в кабинет'; end if;
  select * into sl from public.schedule_lessons where id=p_schedule for update;
  if not found or not (
    exists(select 1 from public.groups g where g.id=sl.group_id and g.created_by=auth.uid()) or
    exists(select 1 from public.students s where s.id=sl.student_id and s.created_by=auth.uid())
  ) then raise exception 'Это занятие недоступно для изменения'; end if;
  -- The schedule row lock serializes attendance editors for this event.
  select attendance into previous_marks from public.teacher_lesson_sessions where schedule_id=p_schedule;
  if jsonb_typeof(p_entries) is distinct from 'array' then raise exception 'Неверные отметки'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    sid := (entry->>'studentId')::uuid;
    if sid is null or not (entry ? 'present') or jsonb_typeof(entry->'present') not in ('boolean','null')
      or marks ? sid::text then raise exception 'Неверные отметки'; end if;
    if not exists(select 1 from public.students s where s.id=sid and
      ((sl.group_id is not null and s.group_id=sl.group_id) or (sl.group_id is null and s.id=sl.student_id and s.created_by=auth.uid())))
      then raise exception 'Ученик не относится к этому занятию'; end if;
    if entry ? 'grade' then
      if jsonb_typeof(entry->'grade') not in ('number','null') then raise exception 'Неверная оценка'; end if;
      grade_value := (entry->>'grade')::integer;
      if grade_value is not null and (grade_value not between 1 and 5 or entry->'grade' <> to_jsonb(grade_value)
        or entry->'present' <> 'true'::jsonb) then raise exception 'Неверная оценка'; end if;
      -- Explicitly clearing a grade in the journal permits clearing presence.
      if grade_value is null then
        update public.lesson_attendance set grade=null where id=public.journal_attendance_row_id(sl,sid);
      end if;
    end if;
    marks := marks || jsonb_build_object(sid::text,entry->'present');
  end loop;
  perform public.teacher_lesson_save(p_schedule,'save',null,marks,null,p_source);
  -- teacher_lesson_save accepts a full snapshot; journal editors send a patch.
  update public.teacher_lesson_sessions
    set attendance=coalesce(previous_marks, '{}'::jsonb) || marks
    where schedule_id=p_schedule;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if entry ? 'grade' and entry->'present'='true'::jsonb then
      sid := (entry->>'studentId')::uuid;
      grade_value := (entry->>'grade')::integer;
      update public.lesson_attendance set grade=grade_value where student_id=sid and schedule_lesson_id=sl.id;
    end if;
  end loop;
end $function$
;
revoke all on function public.teacher_journal_save(uuid,jsonb,text) from public, anon;
grant execute on function public.teacher_journal_save(uuid,jsonb,text) to authenticated;

create or replace function public.student_schedule_attendance(p_student uuid, p_schedules uuid[])
returns table(schedule_id uuid, present boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.students s left join public.groups g on g.id=s.group_id
    where s.id=p_student and (s.auth_user_id=auth.uid() or s.created_by=auth.uid()
      or g.created_by=auth.uid() or public.is_admin())
  ) then raise exception 'Посещаемость недоступна'; end if;
  if coalesce(cardinality(p_schedules),0)>500 then raise exception 'Слишком много занятий'; end if;
  return query
  select sl.id,
    case when mark.schedule_id is not null then
      case when jsonb_typeof(mark.attendance->p_student::text)='boolean'
        then (mark.attendance->>p_student::text)::boolean else null end
    else saved.present end
  from public.students s
  join public.schedule_lessons sl on (sl.group_id=s.group_id or sl.student_id=s.id)
  left join lateral (
    select ts.schedule_id,ts.attendance from public.teacher_lesson_sessions ts
    join public.schedule_lessons origin on origin.id=ts.schedule_id
    where ts.attendance ? p_student::text and (origin.id=sl.id or (
      origin.date=sl.date and origin.time_start=sl.time_start and origin.lesson_title=sl.lesson_title
      and origin.subject=sl.subject and origin.lesson_number=sl.lesson_number
      and origin.node_type is not distinct from sl.node_type
      and (origin.group_id=s.group_id or origin.student_id=s.id)))
    order by (origin.id=sl.id) desc, ts.updated_at desc limit 1
  ) mark on true
  left join public.lesson_attendance saved on saved.id=public.journal_attendance_row_id(sl,p_student)
  where s.id=p_student and sl.id=any(p_schedules) and sl.status is distinct from 'cancelled';
end $$;
revoke all on function public.student_schedule_attendance(uuid,uuid[]) from public,anon;
grant execute on function public.student_schedule_attendance(uuid,uuid[]) to authenticated;

create or replace function public._journal_pending(p_owner uuid, p_now timestamptz default now())
returns table (
  schedule_id uuid, date date, time_start text, lesson_title text,
  group_id uuid, student_id uuid, scope_name text
)
language sql stable security definer set search_path = public
as $$
  with roster as (
    select s.id, s.group_id from students s where s.created_by = p_owner
  ),
  events as (
    select sl.id, sl.date, sl.time_start, sl.lesson_title, sl.group_id, sl.student_id,
           sl.lesson_id, sl.subject, sl.node_type,
           (sl.date + case when sl.time_start ~ '^\d{1,2}:\d{2}$'
                           then (sl.time_start || ':00')::interval else interval '0' end)
             at time zone 'Europe/Moscow' as starts_at
    from schedule_lessons sl
    where sl.status is distinct from 'cancelled'
      -- Отметка у записи и теста необязательна: о них журнал не напоминает.
      and coalesce(sl.node_type, 'lesson') <> 'rec'
      and not exists (select 1 from lessons l where l.id = sl.lesson_id
        and (l.delivery_mode = 'recording' or l.kind = 'test'))
      and sl.date between (p_now at time zone 'Europe/Moscow')::date - 30
                      and (p_now at time zone 'Europe/Moscow')::date
      and (sl.group_id in (select g.id from groups g where g.created_by = p_owner)
           or sl.student_id in (select id from roster))
  ),
  due as (
    select e.*,
      coalesce((select t.attendance from teacher_lesson_sessions t where t.schedule_id = e.id), '{}'::jsonb) as marks
    from events e
    where e.starts_at + interval '2 hours' <= p_now
  ),
  members as (
    select d.id as event_id, r.id as sid
      from due d join roster r on d.group_id is not null and r.group_id = d.group_id
    union
    select d.id, d.student_id from due d where d.group_id is null and d.student_id is not null
  ),
  unmarked as (
    select distinct m.event_id
    from members m join due d on d.id = m.event_id
    where not case
      when d.marks ? m.sid::text then jsonb_typeof(d.marks -> m.sid::text) = 'boolean'
      else exists (
        select 1 from public.schedule_lessons sl
        join public.lesson_attendance la on la.id=public.journal_attendance_row_id(sl,m.sid)
        where sl.id=d.id and la.present is not null)
    end
  ),
  pending as (
    select distinct on (coalesce(d.group_id, d.student_id), d.date, d.time_start, d.lesson_title)
      d.id, d.date, d.time_start, d.lesson_title, d.group_id, d.student_id
    from due d
    where d.id in (select event_id from unmarked)
       or not exists (select 1 from members m where m.event_id = d.id)
    order by coalesce(d.group_id, d.student_id), d.date, d.time_start, d.lesson_title, d.id
  )
  select p.id, p.date, coalesce(p.time_start, ''), coalesce(p.lesson_title, ''),
         coalesce(p.group_id, st.group_id), p.student_id, coalesce(g.name, st.name, '')
  from pending p
  left join groups g on g.id = p.group_id
  left join students st on st.id = p.student_id
  order by p.date desc, p.time_start desc, p.id
$$;
revoke all on function public._journal_pending(uuid,timestamptz) from public,anon,authenticated;

-- Keep the v3 compact wire columns compatible with already-open tabs.
-- New clients associate grade rows with schedule IDs using this keyed metadata.
do $snapshot$
declare
  body text := pg_get_functiondef('public.teacher_journal_snapshot_v3(uuid,boolean)'::regprocedure);
  anchor constant text := $sql$      'attempts',(select json_build_object$sql$;
begin
  if strpos(body,anchor)=0 then raise exception 'Unexpected journal snapshot definition'; end if;
  execute replace(body,anchor,$sql$      'attendanceLinks',(select coalesce(json_object_agg(a.id,json_build_array(a.schedule_lesson_id,a.source)),'{}'::json)
        from public.lesson_attendance a where a.student_id in(select id from student_scope)),
$sql$ || anchor);
end
$snapshot$;

-- The weekly test dataset is deliberately idempotent and never overwrites marks.
do $test_data$
declare
  body text := pg_get_functiondef('iskra_private.refresh_admin_test_data_for_owner(uuid,boolean)'::regprocedure);
  anchor constant text := 'on conflict(student_id,lesson_date) do nothing';
begin
  if strpos(body,anchor)=0 then raise exception 'Unexpected test data refresh definition'; end if;
  execute replace(body,anchor,'on conflict(student_id,schedule_lesson_id) do nothing');
end
$test_data$;

notify pgrst,'reload schema';
