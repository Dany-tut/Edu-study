-- On-demand private bot summary. Read-only: no progress or notification mutations.
create function iskra_private.tg_debt_day(v text) returns date
language plpgsql immutable set search_path='' as $$
begin
 if v ~ '^\d{4}-\d{2}-\d{2}$' then return v::date; end if;
 if v ~ '^\d{2}\.\d{2}\.\d{4}$' then return (substr(v,7,4)||'-'||substr(v,4,2)||'-'||substr(v,1,2))::date; end if;
 return null;
exception when datetime_field_overflow or invalid_datetime_format then return null;
end $$;
revoke all on function iskra_private.tg_debt_day(text) from public,anon,authenticated;

create function iskra_private.tg_debt_array(v jsonb) returns jsonb
language sql immutable set search_path='' as $$select case when jsonb_typeof(v)='array' then v else '[]'::jsonb end$$;
revoke all on function iskra_private.tg_debt_array(jsonb) from public,anon,authenticated;

create function public.tg_debts_list(p_chat bigint) returns jsonb
language sql stable security definer set search_path='' as $$
 with linked as materialized (
  select s.id,s.group_id from public.student_tg_links t join public.students s on s.id=t.student_id
  where t.chat_id=p_chat and t.blocked_at is null and p_chat>0
 ), cs as materialized (
  select s.id student,s.group_id,c.id course,c.title course_title,coalesce(e.access_mode,'custom') mode
  from linked s join public.courses c on c.status='published'
   and (s.id=any(c.student_ids) or s.group_id=any(c.group_ids))
  left join public.course_enrollments e on e.course_id=c.id and e.student_id=s.id::text
 ), visible as materialized (
  select cs.*,l.*,m.position module_position,p.status progress_status,
   coalesce(p.status,'locked')<>'locked' or cs.mode='full'
    or (cs.mode='by_date' and iskra_private.tg_debt_day(l.scheduled_date::text)<=(now() at time zone 'Europe/Moscow')::date) unlocked
  from cs join public.lessons l on l.course_id=cs.course join public.course_modules m on m.id=l.module_id
  left join public.lesson_progress p on p.student_id=cs.student and p.lesson_ref=l.short_id
  where not exists(select 1 from public.course_item_visibility v where v.course_id=cs.course and v.hidden
   and ((v.item_kind='lesson' and v.item_key=l.short_id) or (v.item_kind='module' and v.item_key=l.module_id::text)))
 ), available as (
  select v.* from visible v where
  case when v.kind='test' and coalesce(v.progress_status,'') not in ('submitted','completed','returned') then
   not exists(select 1 from visible prev left join public.lesson_progress pp on pp.student_id=prev.student and pp.lesson_ref=prev.short_id
    where prev.student=v.student and prev.course=v.course and coalesce(prev.kind,'lesson')<>'test'
     and (prev.module_position,prev.lesson_number)<(v.module_position,v.lesson_number)
     and not(coalesce(pp.status='completed' and coalesce(pp.score,100)>=case when jsonb_typeof(pp.attachments->'recommendationScore')='number' then (pp.attachments->>'recommendationScore')::numeric else 80 end,false)
      or exists(select 1 from public.homework_attempts a where a.student_id=prev.student and a.lesson_ref=prev.short_id and a.status='completed' and a.score>=a.passing_score)))
  else v.unlocked end
 ), candidates as (
  -- Standalone work is assigned by its group, not by a historical notification.
  select s.id student,'hw-'||h.id::text ref,coalesce(nullif(btrim(h.title),''),'Домашняя работа') title,
   h.due_date due,''::text course_title,0 source
  from linked s join public.homework h on h.group_id=s.group_id
  where h.lesson_id is null and h.status='active'
   and (h.assigned_at is null or h.assigned_at<=(now() at time zone 'Europe/Moscow')::date)
   and (coalesce(jsonb_array_length(iskra_private.tg_debt_array(h.task_ids)),0)>0 or coalesce(jsonb_array_length(iskra_private.tg_debt_array(h.basic_tasks)),0)>0
    or coalesce(jsonb_array_length(iskra_private.tg_debt_array(h.hard_tasks)),0)>0)
  union all
  select v.student,x.ref,coalesce(nullif(btrim(v.title),''),'Домашняя работа')||x.suffix,x.due,v.course_title,1
  from available v cross join lateral (
   select v.short_id ref,''::text suffix,iskra_private.tg_debt_day(v.homework->>'hwDate') due,false recording
    where coalesce(jsonb_array_length(iskra_private.tg_debt_array(v.homework->'hwTasks')),0)>0 or v.kind='test'
   union all
   select v.short_id||'~rec',' · запись',iskra_private.tg_debt_day(v.homework->>'recHwDate'),true
    where coalesce(jsonb_array_length(iskra_private.tg_debt_array(v.homework->'recHwTasks')),0)>0
     and iskra_private.tg_debt_day(v.rec_date::text)<=(now() at time zone 'Europe/Moscow')::date
   union all
   select v.short_id||'~'||(e->>'id'),' · доп. ДЗ',iskra_private.tg_debt_day(e->>'date'),false
    from jsonb_array_elements(iskra_private.tg_debt_array(v.homework->'extraHw')) e
    where nullif(e->>'id','') is not null and coalesce(jsonb_array_length(iskra_private.tg_debt_array(e->'tasks')),0)>0
   union all
   select p.lesson_ref,' · сложная часть',iskra_private.tg_debt_day(v.homework->>'hwDate'),false
    from public.lesson_progress p where p.student_id=v.student and p.lesson_ref=v.short_id||'-hard'
     and v.has_hard and coalesce(jsonb_array_length(iskra_private.tg_debt_array(v.homework->'hwTasks')),0)=0
  ) x
  where v.kind='test' or x.recording or v.progress_status in ('returned','submitted','completed') or
   ((v.scheduled_date is null or iskra_private.tg_debt_day(v.scheduled_date::text)<=(now() at time zone 'Europe/Moscow')::date) and not exists(select 1 from public.schedule_lessons sl where sl.lesson_id=v.id
    and (sl.student_id=v.student or (sl.student_id is null and sl.group_id=v.group_id))
    and coalesce(sl.node_type,'')<>'rec' and sl.status is distinct from 'cancelled'
    and sl.status is distinct from 'completed' and
      (sl.date>(now() at time zone 'Europe/Moscow')::date or
       (sl.time_start ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' and
        sl.date+case when sl.time_end ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' then sl.time_end::time else sl.time_start::time+interval '90 minutes' end>now() at time zone 'Europe/Moscow'))))
 ), all_candidates as (
  select * from candidates
  union all
  select c.student,c.ref||'-hard',c.title||' · сложная часть',c.due,c.course_title,c.source
  from candidates c where c.ref not like '%-hard' and exists(select 1 from public.lesson_progress p where p.student_id=c.student and p.lesson_ref=c.ref||'-hard')
 ), works as (
  select distinct on(c.student,c.ref) c.*,
   coalesce(p.status,'current') status,p.score,
   jsonb_build_object('v',p.attachments->'v','rows',
    (select coalesce(jsonb_agg(jsonb_build_object('type',r->'type','verdict',r->'verdict','testly',case when r->>'type'='testly' then jsonb_build_object('pending',r->'testly'->'pending','returned',r->'testly'->'returned','got',r->'testly'->'got','max',r->'testly'->'max') else null end)),'[]'::jsonb)
     from jsonb_array_elements(iskra_private.tg_debt_array(p.attachments->'rows')) r),
    'reviewRequired',p.attachments->'reviewRequired','recommendationScore',p.attachments->'recommendationScore',
    'draft',p.attachments->'draft','reviewedAt',p.attachments->'reviewedAt','attemptId',p.attachments->'attemptId') grading,
   (select max(a.score) from public.homework_attempts a where a.student_id=c.student and a.lesson_ref=c.ref and a.status='completed') best_score
  from all_candidates c left join public.lesson_progress p on p.student_id=c.student and p.lesson_ref=c.ref
  order by c.student,c.ref,c.source desc
 )
 select jsonb_build_object('linked',exists(select 1 from linked),'today',(now() at time zone 'Europe/Moscow')::date,
 'items',coalesce((select jsonb_agg(to_jsonb(w) order by due nulls last,title,student,ref) from works w),'[]'::jsonb))
$$;
revoke all on function public.tg_debts_list(bigint) from public,anon,authenticated;
grant execute on function public.tg_debts_list(bigint) to service_role;
