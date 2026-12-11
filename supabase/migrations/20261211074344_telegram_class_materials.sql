-- Add metadata to existing posts. No assignment/progress data is changed.
alter table public.tg_class_posts add column material jsonb;
create index tg_class_posts_message on public.tg_class_posts(chat_id,message_id) where status='sent';

-- Deliberate allowlist: currently assigned group homework and published lessons
-- of courses explicitly assigned to this group. No student results or raw files.
create function iskra_private.tg_class_material_rows(p_group uuid)
returns table(material jsonb, stamp timestamptz)
language sql stable security definer set search_path='' as $$
 with course_lessons as materialized (
  select l.id,l.title,l.short_id,l.homework,l.scheduled_date,l.rec_date,l.kind,l.updated_at
  from public.lessons l join public.courses c on c.id=l.course_id
  where p_group=any(c.group_ids) and c.status='published' and nullif(l.short_id,'') is not null
    and not exists(select 1 from public.course_item_visibility v where v.course_id=c.id and v.hidden
      and ((v.item_kind='lesson' and v.item_key=l.short_id) or (v.item_kind='module' and v.item_key=l.module_id::text)))
 )
 select jsonb_build_object('key','h_'||h.id,'title',left(h.title,200),
   'ref',coalesce(nullif(l.short_id,''),'hw-'||h.id::text),'view','work','due',h.due_date::text),h.updated_at
 from public.homework h left join public.lessons l on l.id=h.lesson_id
 where h.group_id=p_group and h.status='active'
   and (h.assigned_at is null or h.assigned_at<=(now() at time zone 'Europe/Moscow')::date)
 union all
 select jsonb_build_object('key','l_'||l.id,'title',left(l.title,200),
   'ref',l.short_id,'view','lesson','due',null),l.updated_at
 from course_lessons l
 union all
 select jsonb_build_object('key','w_'||l.id||x.suffix,'title',left(l.title||x.label,200),
   'ref',l.short_id||x.suffix,'view','work','due',x.due::text),l.updated_at
 from course_lessons l cross join lateral (
  select ''::text suffix,''::text label,iskra_private.tg_debt_day(l.homework->>'hwDate') due
   where (jsonb_array_length(iskra_private.tg_debt_array(l.homework->'hwTasks'))>0 or l.kind='test')
    and not exists(select 1 from public.homework h where h.group_id=p_group and h.lesson_id=l.id and h.status='active'
      and (h.assigned_at is null or h.assigned_at<=(now() at time zone 'Europe/Moscow')::date))
  union all
  select '~rec',' · запись',iskra_private.tg_debt_day(l.homework->>'recHwDate')
   where jsonb_array_length(iskra_private.tg_debt_array(l.homework->'recHwTasks'))>0
    and iskra_private.tg_debt_day(l.rec_date::text)<=(now() at time zone 'Europe/Moscow')::date
  union all
  select '~'||(e->>'id'),' · доп. ДЗ',iskra_private.tg_debt_day(e->>'date')
   from jsonb_array_elements(iskra_private.tg_debt_array(l.homework->'extraHw')) e
   where nullif(e->>'id','') is not null and jsonb_array_length(iskra_private.tg_debt_array(e->'tasks'))>0
 ) x
 where nullif(btrim(l.scheduled_date::text),'') is null or iskra_private.tg_debt_day(l.scheduled_date::text)<=(now() at time zone 'Europe/Moscow')::date
$$;
revoke all on function iskra_private.tg_class_material_rows(uuid) from public,anon,authenticated;

create function public.tg_class_materials(p_group uuid,p_search text default '')
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not iskra_private.tg_owns_group(auth.uid(),p_group) then raise exception 'not your group' using errcode='42501'; end if;
 return query select m.material from iskra_private.tg_class_material_rows(p_group) m
 where strpos(lower(m.material->>'title'),lower(left(btrim(coalesce(p_search,'')),100)))>0
 order by m.stamp desc nulls last,m.material->>'key' limit 100;
end $$;
revoke all on function public.tg_class_materials(uuid,text) from public,anon;
grant execute on function public.tg_class_materials(uuid,text) to authenticated;

create function public.tg_class_material_post_claim(p_id uuid,p_connection uuid,p_chat bigint,p_text text,p_material jsonb)
returns table(mode text,chat_id bigint,material jsonb)
language plpgsql security definer set search_path='' as $$
declare c public.tg_class_chats; existing public.tg_class_posts; resolved jsonb; inserted uuid;
begin
 if p_text is null or length(btrim(p_text))>(case when p_material is null then 850 else 500 end)
   or (p_material is null and btrim(p_text)='') then raise exception 'invalid message';end if;
 select * into c from public.tg_class_chats target where target.id=p_connection and target.created_by=auth.uid()
   and target.confirmed_at is not null and target.revoked_at is null and target.chat_id=p_chat and target.chat_id<0 for update;
 if not found or not iskra_private.tg_owns_group(auth.uid(),c.group_id) then raise exception 'chat not connected' using errcode='42501';end if;
 -- Check immutable request before live data: a delivery retry must return its
 -- receipt even when the teacher has since renamed/closed the assignment.
 perform pg_advisory_xact_lock(hashtext('tgclasspost:'||p_id));
 select * into existing from public.tg_class_posts where id=p_id;
 if found then
   if existing.created_by<>auth.uid() or existing.connection_id<>c.id or existing.body<>btrim(p_text)
     or existing.material is distinct from p_material then raise exception 'request conflict' using errcode='42501'; end if;
   return query select existing.status,c.chat_id,existing.material; return;
 end if;
 if p_material is not null then
   select m.material into resolved from iskra_private.tg_class_material_rows(c.group_id) m where m.material->>'key'=p_material->>'key';
   if resolved is null or resolved is distinct from p_material then raise exception 'material changed' using errcode='40001';end if;
 end if;
 insert into public.tg_class_posts(id,connection_id,created_by,chat_id,body,status,material)
 values(p_id,c.id,auth.uid(),c.chat_id,btrim(p_text),'sending',resolved)
 on conflict(id) do nothing returning id into inserted;
 if inserted is null then raise exception 'request conflict' using errcode='42501';end if;
 return query select 'send'::text,c.chat_id,resolved;
end $$;
revoke all on function public.tg_class_material_post_claim(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function public.tg_class_material_post_claim(uuid,uuid,bigint,text,jsonb) to authenticated;

-- Service-only lookup ties an explicit reply/callback to the exact sent post and
-- to a still connected chat. Resolve shared metadata, never personal data.
create function public.tg_class_post_context(p_chat bigint,p_message bigint)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'material',m.material)
 from public.tg_class_posts p join public.tg_class_chats c on c.id=p.connection_id
 cross join lateral iskra_private.tg_class_material_rows(c.group_id) m
 where p.chat_id=p_chat and p.message_id=p_message and p.status='sent'
 and c.chat_id=p_chat and c.confirmed_at is not null and c.revoked_at is null
 and iskra_private.tg_owns_group(c.created_by,c.group_id)
 and m.material->>'key'=p.material->>'key' limit 1
$$;
revoke all on function public.tg_class_post_context(bigint,bigint) from public,anon,authenticated;
grant execute on function public.tg_class_post_context(bigint,bigint) to service_role;
