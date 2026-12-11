-- The older whole-course RPC and the direct save path must retain the same
-- calendar protection as FULL. Explicit removal uses archive_course_lessons.
create or replace function public.guard_archived_course_lesson() returns trigger
-- A course owner can lack SELECT on a shared class's calendar row. The
-- trigger must still protect that foreign key. It returns only a guard error.
language plpgsql security definer set search_path = '' as $$
begin
  -- The course deletion flow owns its cascading teardown separately.
  if not exists (select 1 from public.courses c where c.id = old.course_id) then return old; end if;

  if exists (select 1 from public.course_item_visibility v where v.course_id = old.course_id
      and v.item_kind = 'lesson' and v.item_key = old.short_id and v.archived_at is not null) then
    raise check_violation using message = 'Archived lesson history must be retained';
  end if;
  if exists (select 1 from public.schedule_lessons s where s.lesson_id = old.id) then
    raise invalid_parameter_value using message = 'Scheduled lesson deletion requires schedule-aware coordinator';
  end if;
  return old;
end;
$$;
revoke all on function public.guard_archived_course_lesson() from public, anon, authenticated;
