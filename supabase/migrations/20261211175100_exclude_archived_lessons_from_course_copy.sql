-- Archived lessons belong to the history of the source course.
-- All source reads share one statement snapshot, including chapter variants and visibility.
-- Keep the existing private execution boundary for admin, teacher and invite wrappers.
create or replace function public.duplicate_course(p_course_id uuid, p_new_owner uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  cid uuid := gen_random_uuid();
  cref text := replace(cid::text, '-', '');
begin
  with copied_course as (
    insert into public.courses
      (id, short_id, created_by, kind, title, subject, level, description, status, color, bg, number_start, group_ids, student_ids)
    select cid, cref, p_new_owner, kind, title, subject, level, description, 'draft', color, bg, number_start, '{}', '{}'
    from public.courses where id=p_course_id returning id
  ), module_map as materialized (
    select m.*, gen_random_uuid() as copy_id from public.course_modules m where course_id=p_course_id
  ), copied_modules as (
    insert into public.course_modules(id, course_id, label, position)
    select m.copy_id,c.id,m.label,m.position from module_map m cross join copied_course c returning id
  ), lesson_map as materialized (
    select l.*, cref || '-' || (row_number() over(order by l.position nulls last,l.id)-1)::text as copy_ref
    from public.lessons l where l.course_id=p_course_id
      and not exists (select 1 from public.course_item_visibility v
        where v.course_id=l.course_id and v.item_kind='lesson' and v.item_key=l.short_id
          and v.archived_at is not null)
  ), copied_lessons as (
    insert into public.lessons(course_id,module_id,short_id,title,position,lesson_number,kind,shape,
      trainer_id,widget_id,test_tasks,content,youtube_url,description,timecodes,chapter_variants,homework,materials,
      scheduled_date,scheduled_time,scheduled_duration,rec_date,rec_time,rec_duration,lesson_sched_manual,delivery_mode)
    select c.id, cm.id,l.copy_ref,l.title,l.position,l.lesson_number,l.kind,l.shape,
      l.trainer_id,l.widget_id,l.test_tasks,
      case when jsonb_typeof(l.content->'paragraphs')='array' then jsonb_set(l.content,'{paragraphs}',coalesce((
        select jsonb_agg(case when p.elem->>'id'=l.short_id || '-p' || p.idx::text
          then jsonb_set(p.elem,'{id}',to_jsonb(l.copy_ref || '-p' || p.idx::text)) else p.elem end order by p.idx)
        from jsonb_array_elements(l.content->'paragraphs') with ordinality p(elem,idx)
      ),'[]'::jsonb)) else l.content end,
      l.youtube_url,l.description,l.timecodes,l.chapter_variants,l.homework,l.materials,
      l.scheduled_date,l.scheduled_time,l.scheduled_duration,l.rec_date,l.rec_time,l.rec_duration,l.lesson_sched_manual,l.delivery_mode
    from lesson_map l cross join copied_course c left join module_map m on m.id=l.module_id
    left join copied_modules cm on cm.id=m.copy_id returning short_id
  ), copied_flags as (
    insert into public.course_item_visibility(course_id,item_kind,item_key,hidden)
    select c.id,v.item_kind,coalesce(m.copy_id::text,l.copy_ref),v.hidden
    from public.course_item_visibility v cross join copied_course c
    left join module_map m on v.item_kind='module' and v.item_key=m.id::text
    left join lesson_map l on v.item_kind='lesson' and v.item_key=l.short_id
    where v.course_id=p_course_id and coalesce(m.copy_id::text,l.copy_ref) is not null
  ) select id into cid from copied_course;
  if cid is null then raise exception 'course % not found',p_course_id; end if;
  return cid;
end;
$$;
revoke all on function public.duplicate_course(uuid,uuid) from public,anon,authenticated;
