-- Additive, opt-in fixture set. No production row is selected as a template.
-- Every refresh is atomic and owner-serialized. Manual educational records are preserved.
create table public.admin_test_data_sets (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users(id),
 anchor_date date not null,
 populated_until date,
 next_refresh_date date,
 refreshed_at timestamptz
);
alter table public.admin_test_data_sets enable row level security;
revoke all on public.admin_test_data_sets from public, anon, authenticated;
-- Anon needs SELECT privilege for the policy subquery; RLS exposes zero rows.
grant select on public.admin_test_data_sets to anon, authenticated;
create policy test_data_owner_read on public.admin_test_data_sets for select to authenticated
 using (owner_id = (select auth.uid()) and (select public.is_admin()) and (select public.mfa_ok()));

alter table public.groups add column test_data_set_id uuid references public.admin_test_data_sets(id);
alter table public.students add column test_data_set_id uuid references public.admin_test_data_sets(id);
alter table public.courses add column test_data_set_id uuid references public.admin_test_data_sets(id);
alter table public.lessons add column test_data_set_id uuid references public.admin_test_data_sets(id);
create index groups_test_data_idx on public.groups(test_data_set_id) where test_data_set_id is not null;
create index students_test_data_idx on public.students(test_data_set_id) where test_data_set_id is not null;
create index courses_test_data_idx on public.courses(test_data_set_id) where test_data_set_id is not null;
create index lessons_test_data_idx on public.lessons(test_data_set_id) where test_data_set_id is not null;

create table public.admin_test_data_plan (
 set_id uuid not null references public.admin_test_data_sets(id),
 course_id uuid not null references public.courses(id),
 ordinal integer not null check (ordinal >= 0),
 lesson_id uuid not null references public.lessons(id),
 planned_date date not null,
 populated boolean not null default false,
 schedule_snapshot jsonb,
 primary key (set_id, course_id, ordinal), unique(lesson_id)
);
alter table public.admin_test_data_plan enable row level security;
revoke all on public.admin_test_data_plan from public, anon, authenticated;
grant select on public.admin_test_data_plan to authenticated;
create policy test_plan_owner_read on public.admin_test_data_plan for select to authenticated
 using (exists(select 1 from public.admin_test_data_sets d where d.id=set_id));

-- Reject moving real people into the fixture set or connecting fixture accounts.
create function iskra_private.guard_test_data_roots() returns trigger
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
  where d.id=new.test_data_set_id and d.owner_id=auth.uid() and public.is_admin() and public.mfa_ok())
 then raise exception 'Test set is not owned by this administrator'; end if;
 if tg_table_name<>'lessons' then
  if new.test_data_set_id is not null and new.created_by is distinct from auth.uid() then raise exception 'Test set owner cannot change'; end if;
 end if;
 return new;
end $$;
revoke all on function iskra_private.guard_test_data_roots() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['groups','students','courses','lessons'] loop
  execute format('create trigger guard_test_data_roots before insert or update on public.%I for each row execute function iskra_private.guard_test_data_roots()',t);
  execute format('create policy test_data_private on public.%I as restrictive for all to anon, authenticated using (test_data_set_id is null or exists(select 1 from public.admin_test_data_sets d where d.id=test_data_set_id)) with check (test_data_set_id is null or exists(select 1 from public.admin_test_data_sets d where d.id=test_data_set_id))',t);
 end loop;
end $$;

-- Skip paid automatic grading and outgoing notifications for synthetic students,
-- including later manual reviews, without changing behavior for real students.
do $$
declare fn text; definition text; guard text;
begin
 foreach fn in array array['notify_on_student_insert','notify_on_lesson_progress','hw_ai_grade_track'] loop
  definition:=pg_get_functiondef(('public.'||fn||'()')::regprocedure);
  guard:=case when fn='notify_on_student_insert' then
   'if new.test_data_set_id is not null then return new; end if;'
   else 'if exists(select 1 from public.students s where s.id=new.student_id and s.test_data_set_id is not null) then return new; end if;' end;
  if definition !~* '\mBEGIN\M' then raise exception 'Unsupported trigger function %',fn; end if;
  definition:=regexp_replace(definition,'\mBEGIN\M','BEGIN '||guard,'i');
  execute definition;
 end loop;
end $$;

create function iskra_private.refresh_admin_test_data() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 owner uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Moscow')::date;
 ds public.admin_test_data_sets%rowtype; gr uuid; co uuid; mo uuid; le uuid; ev uuid; hw uuid; pupil uuid;
 gi integer; si integer; li integer; variant integer; score_value integer;
 subjects text[]:=array['Биология','Химия','Английский','Корейский'];
 names text[]:=array['Алиса Примерова','Марк Тестов','Соня Макетова','Илья Образцов','Ева Пробная','Лев Учебников'];
 subject_name text; title_text text; ref text; lesson_day date; tasks jsonb; answers jsonb;
 r record; st record; state text; max_ordinal integer; refresh_task uuid;
begin
 if owner is null or not public.is_admin() or not public.mfa_ok() then raise exception 'Administrator access required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('iskra-test-data:'||owner::text,0));
 select * into ds from public.admin_test_data_sets where owner_id=owner for update;
 if not found then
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
 -- One pending task, kept at a stable id and moved after a successful refresh.
 select id into refresh_task from public.teacher_tasks where created_by=owner and type_id='iskra-test-data-refresh' order by created_at limit 1;
 if refresh_task is null then
  insert into public.teacher_tasks(created_by,type_id,type_label,title,date,time,comment)
   values(owner,'iskra-test-data-refresh','Тестовые данные','Обновить тестовый календарь',(today+7)::text,'10:00','Открыть админку и продолжить тестовые данные на 20 дней') returning id into refresh_task;
 else
  update public.teacher_tasks set date=(today+7)::text,done=false where id=refresh_task and created_by=owner and type_id='iskra-test-data-refresh' and date<(today+7)::text;
 end if;
 update public.admin_test_data_sets set populated_until=greatest(populated_until,today+19),next_refresh_date=today+7,refreshed_at=now() where id=ds.id;
 return jsonb_build_object('id',ds.id,'until',today+19,'nextRefresh',today+7);
end $$;
revoke all on function iskra_private.refresh_admin_test_data() from public,anon,authenticated;
grant usage on schema iskra_private to authenticated;
grant execute on function iskra_private.refresh_admin_test_data() to authenticated;
create function public.admin_refresh_test_data() returns jsonb language sql security invoker set search_path=''
 as $$ select iskra_private.refresh_admin_test_data() $$;
revoke all on function public.admin_refresh_test_data() from public,anon;
grant execute on function public.admin_refresh_test_data() to authenticated;

-- A normal UI write must also respect the boundary, even outside the generator.
create function iskra_private.guard_test_data_links() returns trigger
language plpgsql security definer set search_path='' as $$
declare j jsonb:=to_jsonb(new); sets uuid[]:='{}'; member uuid; found_set uuid; reference text;
begin
 foreach reference in array array['group_id','student_id','lesson_id','course_id','schedule_lesson_id','schedule_id'] loop
  if nullif(j->>reference,'') is null then continue; end if;
  if reference='student_id' and tg_table_name='course_enrollments' then
   -- Existing enrollments accept a UUID person id as well as a student card id.
   if (j->>reference) !~* '^[0-9a-f-]{36}$' then sets:=array_append(sets,null); continue; end if;
  end if;
  member:=(j->>reference)::uuid;
  case reference
   when 'group_id' then select g.test_data_set_id into found_set from public.groups g where g.id=member;
   when 'student_id' then select s.test_data_set_id into found_set from public.students s where s.id=member or (tg_table_name='course_enrollments' and s.person_id=member) order by s.id limit 1;
   when 'lesson_id' then select l.test_data_set_id into found_set from public.lessons l where l.id=member;
   when 'course_id' then select c.test_data_set_id into found_set from public.courses c where c.id=member;
   else select g.test_data_set_id into found_set from public.schedule_lessons s join public.groups g on g.id=s.group_id where s.id=member;
  end case;
  sets:=array_append(sets,found_set);
 end loop;
 if tg_table_name='teacher_lesson_sessions' and exists(select 1 from unnest(sets) s where s is not null) then
  if exists(select 1 from jsonb_object_keys(new.attendance) k left join public.students s on s.id::text=k where s.test_data_set_id is distinct from sets[1]) then raise exception 'Test attendance must contain only test students'; end if;
 end if;
 if tg_table_name='lesson_progress' then
  reference:=regexp_replace(regexp_replace(new.lesson_ref,'^video-',''), '(-hard|~rec)$','');
  if reference like 'hw-%' then
   select g.test_data_set_id into found_set from public.homework h join public.groups g on g.id=h.group_id where h.id::text=substr(reference,4);
  else select l.test_data_set_id into found_set from public.lessons l where l.short_id=reference; end if;
  sets:=array_append(sets,found_set);
 end if;
 if exists(select 1 from unnest(sets) s where s is not null) and
  (exists(select 1 from unnest(sets) s where s is null) or (select count(distinct s) from unnest(sets) s)>1)
 then raise exception 'Real and test educational records cannot be linked'; end if;
 return new;
end $$;
revoke all on function iskra_private.guard_test_data_links() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['homework','schedule_lessons','lesson_progress','lesson_attendance','course_enrollments','teacher_lesson_sessions'] loop
  execute format('create trigger guard_test_data_links before insert or update on public.%I for each row execute function iskra_private.guard_test_data_links()',t);
 end loop;
end $$;

create function public.admin_test_data_status() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',d.id,'until',d.populated_until,'nextRefresh',d.next_refresh_date,'refreshedAt',d.refreshed_at,
 'students',(select count(*) from public.students s where s.test_data_set_id=d.id),
 'groups',(select count(*) from public.groups g where g.test_data_set_id=d.id),
 'courses',(select count(*) from public.courses c where c.test_data_set_id=d.id),
 'lessons',(select count(*) from public.lessons l where l.test_data_set_id=d.id),
 'homework',(select count(*) from public.homework h join public.lessons l on l.id=h.lesson_id where l.test_data_set_id=d.id),
 'progress',(select count(*) from public.lesson_progress p join public.students s on s.id=p.student_id where s.test_data_set_id=d.id),
 'attendance',(select count(*) from public.lesson_attendance a join public.students s on s.id=a.student_id where s.test_data_set_id=d.id),
 'calendar',(select count(*) from public.schedule_lessons e join public.lessons l on l.id=e.lesson_id where l.test_data_set_id=d.id))
 from public.admin_test_data_sets d where d.owner_id=auth.uid() and public.is_admin() and public.mfa_ok()
$$;
revoke all on function public.admin_test_data_status() from public,anon;
grant execute on function public.admin_test_data_status() to authenticated;

-- Synthetic pupils must not consume the real student allowance.
create or replace function public.enforce_student_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max integer; v_used bigint;
begin
  if new.test_data_set_id is not null then return new; end if;
  if new.source = 'purchase' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.created_by::text, 0));
  if exists(select 1 from public.students s where s.created_by = new.created_by and s.person_id = new.person_id) then return new; end if;
  select p.max_students into v_max from public.teacher_subscriptions sub join public.plans p on p.code = sub.plan_code
  where sub.teacher_id = new.created_by and sub.status = 'active' and (sub.expires_at is null or sub.expires_at > now());
  if v_max is null then return new; end if;
  select count(distinct coalesce(person_id,id)) into v_used from public.students
   where created_by = new.created_by and source = 'teacher' and test_data_set_id is null;
  if v_used >= v_max then raise exception 'STUDENT_LIMIT:%', v_max; end if;
  return new;
end $$;

create or replace function public.my_plan()
returns table(plan_code text, plan_name text, price_rub integer, max_students integer,
expires_at timestamptz, status text, students_used bigint)
language sql stable security definer set search_path = public as $$
select s.plan_code,p.name,p.price_rub,p.max_students,s.expires_at,s.status,
(select count(distinct coalesce(st.person_id,st.id)) from public.students st
  where st.created_by = auth.uid() and st.source = 'teacher' and st.test_data_set_id is null)
from public.teacher_subscriptions s join public.plans p on p.code=s.plan_code where s.teacher_id=auth.uid();
$$;
