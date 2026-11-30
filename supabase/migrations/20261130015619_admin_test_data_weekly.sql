-- Extend only existing synthetic sets. Both entry points use the same generator and lock.
begin;

-- The database job may write lessons for the one due synthetic set in its transaction.
-- Interactive callers still need the original owner, admin, and MFA checks.
create or replace function iskra_private.guard_test_data_roots() returns trigger
language plpgsql security definer set search_path='' as $$
declare parent_set uuid;
begin
 if tg_op='UPDATE' and old.test_data_set_id is distinct from new.test_data_set_id then
  raise exception 'Test data membership is immutable';
 end if;
 if tg_table_name='students' then
  if exists(select 1 from public.students s where s.person_id=new.person_id and s.id<>new.id and s.test_data_set_id is distinct from new.test_data_set_id) then raise exception 'Real and test people cannot share an identity'; end if;
  if new.group_id is not null then
   select g.test_data_set_id into parent_set from public.groups g where g.id=new.group_id;
   if new.test_data_set_id is distinct from parent_set then raise exception 'Real and test students cannot share a group'; end if;
  end if;
  if new.test_data_set_id is not null and (new.auth_user_id is not null or new.email is not null
   or new.phone is not null or new.telegram_link is not null or new.parent_contact is not null
   or new.billing_kind is not null or new.invite_token is not null) then raise exception 'Test students cannot use accounts, contacts or billing'; end if;
 elsif tg_table_name='lessons' then
  select c.test_data_set_id into parent_set from public.courses c where c.id=new.course_id;
  if tg_op='INSERT' and new.test_data_set_id is null then new.test_data_set_id:=parent_set; end if;
  if new.test_data_set_id is distinct from parent_set then raise exception 'Real and test lessons cannot share a course'; end if;
 elsif tg_table_name='courses' then
  if exists(select 1 from public.groups g where g.id=any(new.group_ids) and g.test_data_set_id is distinct from new.test_data_set_id)
   or exists(select 1 from public.students s where s.id=any(new.student_ids) and s.test_data_set_id is distinct from new.test_data_set_id)
  then raise exception 'Real and test course audiences cannot be mixed'; end if;
 end if;
 if new.test_data_set_id is not null and not exists(select 1 from public.admin_test_data_sets d
  where d.id=new.test_data_set_id and (
   (d.owner_id=auth.uid() and public.is_admin() and public.mfa_ok())
   or (tg_table_name='lessons'
       and session_user=current_user
       and current_setting('role',true) in ('none', current_user::text)
       and current_setting('iskra.admin_test_data_cron_set',true)=d.id::text)
  ))
 then raise exception 'Test set is not owned by this administrator'; end if;
 if tg_table_name<>'lessons' then
  if new.test_data_set_id is not null and new.created_by is distinct from auth.uid() then raise exception 'Test set owner cannot change'; end if;
 end if;
 return new;
end $$;

create or replace function iskra_private.refresh_admin_test_data_for_owner(owner uuid, existing_only boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Europe/Moscow')::date;
 ds public.admin_test_data_sets%rowtype; gr uuid; co uuid; mo uuid; le uuid; ev uuid; hw uuid; pupil uuid;
 gi integer; si integer; li integer; variant integer; score_value integer;
 subjects text[]:=array['Биология','Химия','Английский','Корейский'];
 names text[]:=array['Алиса Примерова','Марк Тестов','Соня Макетова','Илья Образцов','Ева Пробная','Лев Учебников'];
 subject_name text; title_text text; ref text; lesson_day date; tasks jsonb; answers jsonb;
 r record; st record; state text; max_ordinal integer; refresh_task uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('iskra-test-data:'||owner::text,0));
 select * into ds from public.admin_test_data_sets where owner_id=owner for update;
 -- Recheck eligibility after acquiring the same lock as the manual action.
 if existing_only and (ds.id is null or ds.next_refresh_date > today) then
  return null;
 end if;
 if ds.id is null then
  insert into public.admin_test_data_sets(owner_id,anchor_date) values(owner,today-28) returning * into ds;
  for gi in 1..4 loop
   subject_name:=subjects[gi];
   insert into public.groups(name,subject,level,start_date,created_by,test_data_set_id)
    values('[Тест] '||subject_name,subject_name,'Учебный пример',ds.anchor_date,owner,ds.id) returning id into gr;
   insert into public.courses(title,short_id,subject,level,status,group_ids,created_by,test_data_set_id)
    values('[Тест] '||subject_name,'test-'||ds.id||'-'||gi,subject_name,'Учебный пример','published',array[gr],owner,ds.id) returning id into co;
   insert into public.course_modules(course_id,label,position) values(co,'Учебные сценарии',0);
   for si in 1..6 loop
    insert into public.students(group_id,name,subject,subjects,started_at,created_by,comment,invite_token,test_data_set_id)
     values(gr,names[si]||' · Тест '||gi,subject_name,array[subject_name],ds.anchor_date,owner,'Вымышленный ученик для проверки Искры',null,ds.id) returning id into pupil;
    insert into public.course_enrollments(course_id,student_id,access_mode,created_by) values(co,pupil::text,'by_date',owner);
   end loop;
  end loop;
 end if;
 if existing_only then
  perform set_config('iskra.admin_test_data_cron_set', ds.id::text, true);
 end if;
 -- The fixed anchor keeps lesson identities stable across weeks and long gaps.
 max_ordinal:=((today+19-ds.anchor_date)/7+1)*3+11;
 for r in select c.id,c.subject,c.group_ids[1] as group_id from public.courses c where c.test_data_set_id=ds.id and c.created_by=owner loop
  co:=r.id; gr:=r.group_id; subject_name:=r.subject;
  if gr is null or not exists(select 1 from public.groups g where g.id=gr and g.test_data_set_id=ds.id and g.created_by=owner)
   or exists(select 1 from public.students s where s.group_id=gr and s.test_data_set_id is distinct from ds.id)
  then raise exception 'Test set links have changed; no data was updated'; end if;
  select id into mo from public.course_modules where course_id=co order by position limit 1;
  for li in 0..max_ordinal loop
   lesson_day:=ds.anchor_date+(li/3)*7+(array[0,2,4])[li%3+1];
   select p.lesson_id into le from public.admin_test_data_plan p where p.set_id=ds.id and p.course_id=co and p.ordinal=li;
   if not found then
    ref:='test-'||ds.id||'-'||co||'-'||li;
    title_text:=(array['Основные понятия','Практика и примеры','Разбор ошибок'])[li%3+1]||' · '||subject_name;
    tasks:=jsonb_build_array(
     jsonb_build_object('id',ref||'-q1','type','single','title','Выбери число 2','question','Выбери число 2','isHard',false,'label','Выбор','choices',jsonb_build_array('1','2','3'),'correctChoices',jsonb_build_array(1)),
     jsonb_build_object('id',ref||'-q2','type','extended','isHard',false,'label','Развёрнутый ответ','title','Объясни ответ своими словами','question','Объясни ответ своими словами'));
    insert into public.lessons(course_id,module_id,title,short_id,position,lesson_number,kind,test_tasks,homework,test_data_set_id)
     values(co,mo,title_text,ref,li,li,case when li%3=2 then 'test' else 'lesson' end,
      case when li%3=2 then tasks else '[]'::jsonb end,
      jsonb_build_object('hwTitle','Практика · '||title_text,'hwTasks',tasks,'hwTarget','80'),ds.id) returning id into le;
    insert into public.admin_test_data_plan(set_id,course_id,ordinal,lesson_id,planned_date) values(ds.id,co,li,le,lesson_day);
   end if;
   if lesson_day>today+19 then continue; end if;
   if exists(select 1 from public.admin_test_data_plan p where p.lesson_id=le and not p.populated) then
    -- Narrow patch, only once on newly activated synthetic lessons.
    update public.lessons set scheduled_date=coalesce(scheduled_date,lesson_day::text),scheduled_time=coalesce(scheduled_time,lpad((10+array_position(subjects,subject_name)*2)::text,2,'0')||':00'),scheduled_duration=coalesce(scheduled_duration,60),
     homework=case when nullif(homework->>'hwDate','') is null and coalesce(homework->>'hwDateManual','false')<>'true' then jsonb_set(homework,'{hwDate}',to_jsonb((lesson_day+2)::text)) else homework end where id=le and test_data_set_id=ds.id;
    insert into public.schedule_lessons(group_id,lesson_id,date,time_start,time_end,subject,lesson_title,lesson_number,status)
     select gr,id,scheduled_date::date,scheduled_time,lpad((11+array_position(subjects,subject_name)*2)::text,2,'0')||':00',subject_name,title,li,
      case when lesson_day<today then 'completed' else 'upcoming' end from public.lessons where id=le and test_data_set_id=ds.id returning id into ev;
    insert into public.homework(group_id,lesson_id,title,due_date,assigned_at,total_students,created_by,basic_tasks)
     select gr,id,'Практика · '||title,nullif(homework->>'hwDate','')::date,scheduled_date::date,6,owner,homework->'hwTasks' from public.lessons where id=le and test_data_set_id=ds.id;
    update public.admin_test_data_plan set populated=true,schedule_snapshot=(select to_jsonb(e) from public.schedule_lessons e where e.id=ev) where lesson_id=le and set_id=ds.id;
   end if;
   -- Advance only an untouched generated event, never a manual/cancelled/live one.
   update public.schedule_lessons e set status='completed' from public.admin_test_data_plan p
    where p.lesson_id=le and p.set_id=ds.id and e.id::text=p.schedule_snapshot->>'id'
    and e.status='upcoming' and e.date<today and to_jsonb(e)=p.schedule_snapshot
    and not exists(select 1 from public.teacher_lesson_sessions session where session.schedule_id=e.id);
   -- Only fill missing historical states. Existing reviews/marks/dates never move.
   if lesson_day>=today then continue; end if;
   select s.id,s.date,s.lesson_title into st from public.schedule_lessons s where s.lesson_id=le and s.group_id=gr order by s.id limit 1;
   if not found or st.date>=today then continue; end if;
   ev:=st.id; lesson_day:=st.date;
   select l.short_id into ref from public.lessons l where l.id=le and l.test_data_set_id=ds.id;
   si:=0;
   for st in select s.id from public.students s where s.group_id=gr and s.test_data_set_id=ds.id and s.created_by=owner order by s.name loop
    si:=si+1; variant:=(si+li)%6;
    insert into public.lesson_attendance(student_id,group_id,lesson_date,lesson_title,present,grade,source,schedule_lesson_id)
     select st.id,gr,s.date,s.lesson_title,variant<>4,case when variant=4 then null else (3+variant%3)::smallint end,'live',ev
      from public.schedule_lessons s where s.id=ev
     on conflict(student_id,lesson_date) do nothing;
    if variant=4 then continue; end if; -- Deliberately missing work exercises overdue UI.
    state:=case variant when 0 then 'submitted' when 1 then 'returned' when 5 then 'current' else 'completed' end;
    score_value:=case when variant=2 then 100 when variant=3 then 50 else 0 end;
    answers:=jsonb_build_object('v','basic-1','recommendationScore',80,'gradable',2,'correct',case when variant=2 then 2 else 1 end,
     'reviewRequired',state='submitted','draft',state='current','rows',jsonb_build_array(
      jsonb_build_object('n',1,'prompt','Выбери число 2','type','single','answer',case when variant=3 then '3' else '2' end,'correct','2','verdict',case when variant=3 then 'wrong' else 'correct' end),
      jsonb_build_object('n',2,'prompt','Объясни ответ своими словами','type','extended','answer','Тестовый ответ ученика','verdict',case when state='completed' then 'correct' else 'review' end)));
    if state='completed' then answers:=answers||jsonb_build_object('reviewedAt',(lesson_day+1)::timestamptz); end if;
    insert into public.lesson_progress(student_id,lesson_ref,subject,status,score,attachments,updated_at,review_comment)
     values(st.id,ref,subject_name,state,score_value,answers,(lesson_day+1)::timestamptz,case when state='returned' then 'Уточни объяснение и отправь ещё раз' end)
     on conflict(student_id,lesson_ref) do nothing;
   end loop;
  end loop;
 end loop;
 -- Standalone homework uses hw-<id>; course work uses the lesson short id.
 -- Copy only missing synthetic answer states to the matching homework audience.
 -- Preserve all existing manual answers, scores and reviews on either surface.
 insert into public.lesson_progress(student_id,lesson_ref,subject,status,score,attachments,updated_at,review_comment)
 select p.student_id,'hw-'||h.id,p.subject,p.status,p.score,p.attachments,p.updated_at,p.review_comment
 from public.lesson_progress p
 join public.students s on s.id=p.student_id and s.test_data_set_id=ds.id and s.created_by=owner
 join public.lessons l on l.short_id=p.lesson_ref and l.test_data_set_id=ds.id
 join public.homework h on h.lesson_id=l.id and h.group_id=s.group_id and h.created_by=owner
 join public.groups g on g.id=h.group_id and g.test_data_set_id=ds.id
 where exists(select 1 from public.admin_test_data_plan plan where plan.set_id=ds.id and plan.lesson_id=l.id and plan.populated)
 on conflict(student_id,lesson_ref) do nothing;
 -- One pending task, kept at a stable id and moved after a successful refresh.
 select id into refresh_task from public.teacher_tasks where created_by=owner and type_id='iskra-test-data-refresh' order by created_at limit 1;
 if refresh_task is null then
  insert into public.teacher_tasks(created_by,type_id,type_label,title,date,time,comment)
   values(owner,'iskra-test-data-refresh','Тестовые данные','Обновить тестовый календарь',(today+7)::text,'10:00','Открыть админку и продолжить тестовые данные на 20 дней') returning id into refresh_task;
 else
  update public.teacher_tasks set date=(today+7)::text,done=false where id=refresh_task and created_by=owner and type_id='iskra-test-data-refresh' and date<(today+7)::text;
 end if;
 update public.admin_test_data_sets set populated_until=greatest(populated_until,today+19),next_refresh_date=today+7,refreshed_at=now() where id=ds.id;
 if existing_only then
  perform set_config('iskra.admin_test_data_cron_set', '', true);
 end if;
 return jsonb_build_object('id',ds.id,'until',today+19,'nextRefresh',today+7);
end $$;
revoke all on function iskra_private.refresh_admin_test_data_for_owner(uuid, boolean)
 from public, anon, authenticated, service_role;

create or replace function iskra_private.refresh_admin_test_data() returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner uuid := auth.uid();
begin
 if owner is null or not coalesce(public.is_admin(), false) or not coalesce(public.mfa_ok(), false) then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 return iskra_private.refresh_admin_test_data_for_owner(owner, false);
end $$;

create function iskra_private.refresh_due_admin_test_data() returns integer
language plpgsql security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Europe/Moscow')::date;
 dataset record;
 refreshed integer := 0;
begin
 for dataset in
  select s.owner_id
  from public.admin_test_data_sets s
  join auth.users u on u.id = s.owner_id and u.raw_app_meta_data->>'role' = 'admin'
  where s.next_refresh_date <= today
  order by s.next_refresh_date, s.owner_id
 loop
  if iskra_private.refresh_admin_test_data_for_owner(dataset.owner_id, true) is not null then
   refreshed := refreshed + 1;
  end if;
 end loop;
 return refreshed;
end $$;
revoke all on function iskra_private.refresh_due_admin_test_data()
 from public, anon, authenticated, service_role;

-- A daily due-date check retries missed runs. A successful run sets the next date seven days ahead.
select cron.schedule('iskra-admin-test-data-weekly', '13 1 * * *',
 'select iskra_private.refresh_due_admin_test_data()');
commit;
