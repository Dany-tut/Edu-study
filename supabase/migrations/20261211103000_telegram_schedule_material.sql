-- Exact schedule context; no title matching, catalogue limit or user data writes.
create function public.tg_class_schedule_material(p_schedule uuid,p_group uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare target public.schedule_lessons; resolved jsonb;
begin
 if not iskra_private.tg_owns_group(auth.uid(),p_group) or not exists(
  select 1 from public.groups g where g.id=p_group and g.is_individual=false
 ) then
  raise exception 'not your group' using errcode='42501';
 end if;
 select * into target from public.schedule_lessons s where s.id=p_schedule and s.group_id=p_group;
 if not found then raise exception 'not your lesson' using errcode='42501'; end if;
 -- Resolve only the canonical public allowlist used again at send time.
 select m.material into resolved from iskra_private.tg_class_material_rows(p_group) m
 where m.material->>'key'='l_'||target.lesson_id::text;
 return resolved;
end $$;
revoke all on function public.tg_class_schedule_material(uuid,uuid) from public,anon;
grant execute on function public.tg_class_schedule_material(uuid,uuid) to authenticated;
