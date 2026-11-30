-- Additive top-up through the EXISTING interactive admin/MFA entry point.
-- Never invoke a refresh, write data, change grants/guards or impersonate a user
-- from this migration. The background cron keeps its existing lesson-only lane.
begin;
do $migration$
declare
 fn regprocedure := 'iskra_private.refresh_admin_test_data_for_owner(uuid,boolean)'::regprocedure;
 definition text; old_source text; old_acl aclitem[]; old_owner oid; old_config text[];
 anchor text := '  select id into mo from public.course_modules where course_id=co order by position limit 1;';
 old_total text := 'scheduled_date::date,6,owner,homework->''hwTasks''';
 replacement text := $body$
  -- Only a manual, authenticated administrator action may add pupils. The
  -- original root guard still checks auth.uid(), ownership, admin and MFA.
  if not existing_only then
   if exists(select 1 from public.students s where s.group_id=gr
     and (s.test_data_set_id is distinct from ds.id or s.created_by is distinct from owner))
   then raise exception 'Test group contains foreign students'; end if;
   select count(*) into si from public.students s
    where s.group_id=gr and s.test_data_set_id=ds.id and s.created_by=owner;
   for si in (si+1)..30 loop
    insert into public.students(group_id,name,subject,subjects,started_at,created_by,comment,invite_token,test_data_set_id)
     values(gr,'Ученик Примеров '||lpad(si::text,2,'0')||' · Тест · '||subject_name,
      subject_name,array[subject_name],ds.anchor_date,owner,
      'Вымышленный ученик для проверки вертикальной прокрутки',null,ds.id) returning id into pupil;
    insert into public.course_enrollments(course_id,student_id,access_mode,created_by)
     values(co,pupil::text,'by_date',owner);
   end loop;
   -- Only the audience count of generated homework is updated; existing
   -- answers, scores, task text, dates and reviews are never replaced.
   update public.homework h set total_students=(select count(*) from public.students s
      where s.group_id=gr and s.test_data_set_id=ds.id and s.created_by=owner)
    where h.group_id=gr and h.created_by=owner
     and exists(select 1 from public.admin_test_data_plan p join public.lessons l on l.id=p.lesson_id
      where p.set_id=ds.id and p.course_id=co and p.lesson_id=h.lesson_id and p.populated
       and l.course_id=co and l.test_data_set_id=ds.id)
     and h.total_students is distinct from (select count(*) from public.students s
      where s.group_id=gr and s.test_data_set_id=ds.id and s.created_by=owner);
  end if;
$body$;
begin
 select pg_get_functiondef(fn),p.prosrc,p.proacl,p.proowner,p.proconfig
  into definition,old_source,old_acl,old_owner,old_config from pg_proc p where p.oid=fn;
 if md5(old_source) <> 'a376090a6dc7ba6b43c7c584781774f8'
  or not (select p.prosecdef from pg_proc p where p.oid=fn)
  or old_config is distinct from array['search_path=""']::text[]
 then raise exception 'Test generator changed; review before applying'; end if;
 if (length(definition)-length(replace(definition,anchor,'')))<>length(anchor)
  or (length(definition)-length(replace(definition,old_total,'')))<>length(old_total)
 then raise exception 'Test generator anchors must match exactly once'; end if;
 definition:=replace(definition,anchor,replacement||anchor);
 definition:=replace(definition,old_total,
  'scheduled_date::date,(select count(*) from public.students s where s.group_id=gr and s.test_data_set_id=ds.id and s.created_by=owner),owner,homework->''hwTasks''');
 execute definition;
 if exists(select 1 from pg_proc p where p.oid=fn and
  (p.proacl is distinct from old_acl or p.proowner<>old_owner or p.proconfig is distinct from old_config or not p.prosecdef))
 then raise exception 'Generator privilege metadata changed'; end if;
end $migration$;
commit;
