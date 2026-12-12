-- Preserve the historical one-row-per-day attendance contract while ensuring
-- the exact per-event journal cannot write another lesson's row.
create function public.journal_attendance_matches_event(
  p_row public.lesson_attendance, p_event public.schedule_lessons, p_student uuid
) returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when p_row.schedule_lesson_id is not null then p_row.schedule_lesson_id=p_event.id
    else coalesce(p_row.lesson_title,'')=p_event.lesson_title
      and 1=(select count(*) from public.schedule_lessons s
        left join public.students st on st.id=p_student
        where s.date=p_row.lesson_date and s.lesson_title=p_row.lesson_title
          and s.status is distinct from 'cancelled'
          and (s.student_id=p_student or (s.group_id is not null and s.group_id=st.group_id)))
  end
$$;
revoke all on function public.journal_attendance_matches_event(public.lesson_attendance,public.schedule_lessons,uuid) from public, anon;
grant execute on function public.journal_attendance_matches_event(public.lesson_attendance,public.schedule_lessons,uuid) to authenticated;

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
  skipped integer := 0;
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
      select * into old_att from public.lesson_attendance where student_id=sid and lesson_date=sl.date for update;
      -- A legacy title match is usable only when it names exactly one event.
      -- A linked row always belongs to its event, even if titles are identical.
      if found and not public.journal_attendance_matches_event(old_att, sl, sid) then
        skipped := skipped + 1;
        continue;
      end if;
      if old_att.grade is not null and entry.value <> 'true'::jsonb then
        raise exception 'У ученика уже есть оценка. Измените её в журнале перед снятием присутствия';
      end if;
      if entry.value='null'::jsonb then
        delete from public.lesson_attendance where id=old_att.id and grade is null;
      else
        -- Источник строки фиксируется при создании: правка отметки не возвращает
        -- и не списывает занятие задним числом.
        insert into public.lesson_attendance(student_id,group_id,lesson_date,present,lesson_title,source,schedule_lesson_id)
        values(sid,coalesce(sl.group_id,gid),sl.date,(entry.value#>>'{}')::boolean,sl.lesson_title,v_source,sl.id)
        on conflict (student_id,lesson_date) do update set present=excluded.present,lesson_title=excluded.lesson_title,
          schedule_lesson_id=excluded.schedule_lesson_id
          where public.lesson_attendance.schedule_lesson_id=excluded.schedule_lesson_id
            or (public.lesson_attendance.id=old_att.id and public.lesson_attendance.schedule_lesson_id is null);
        if not found then skipped := skipped + 1; end if;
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
  return to_jsonb(st) || jsonb_build_object('journalSkipped',skipped);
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
        update public.lesson_attendance a set grade=null where a.student_id=sid and a.lesson_date=sl.date
          and public.journal_attendance_matches_event(a,sl,sid);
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
      if grade_value is not null and exists(select 1 from public.lesson_attendance where student_id=sid
        and lesson_date=sl.date and schedule_lesson_id is distinct from sl.id) then
        raise exception 'На эту дату уже есть оценка другого занятия. Посещаемость можно сохранить отдельно без оценки';
      end if;
      update public.lesson_attendance set grade=grade_value where student_id=sid and lesson_date=sl.date
        and schedule_lesson_id=sl.id;
    end if;
  end loop;
end $function$
;
revoke all on function public.teacher_journal_save(uuid,jsonb,text) from public, anon;
grant execute on function public.teacher_journal_save(uuid,jsonb,text) to authenticated;
