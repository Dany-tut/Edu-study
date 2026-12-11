-- Keep archived lessons in the content witness and retain their calendar IDs.
-- Existing student RLS already honors hidden lesson visibility.
alter table public.course_item_visibility add column archived_at timestamptz,
  add constraint course_item_archive_hidden check (archived_at is null or (item_kind = 'lesson' and hidden));

create function public.get_course_editor_visibility(p_course text)
returns table(item_kind text, item_key text, hidden boolean, archived_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select v.item_kind, v.item_key, v.hidden, v.archived_at
  from public.course_item_visibility v join public.courses c on c.id = v.course_id
  where c.short_id = p_course;
$$;

create function public.archive_course_lessons(p_course text, p_refs text[], p_pending_refs text[] default '{}')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  cid uuid;
  lesson_ids uuid[];
  archived_refs text[];
  cancelled_count integer;
  local_now timestamp := statement_timestamp() at time zone 'Europe/Moscow';
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Course owner required'; end if;
  select c.id into cid from public.courses c where c.short_id = p_course and c.created_by = auth.uid() for update;
  if cid is null then raise insufficient_privilege using message = 'Course owner required'; end if;

  if p_refs is null or p_pending_refs is null or cardinality(p_refs || p_pending_refs) not between 1 and 500
    or exists (select 1 from unnest(p_refs || p_pending_refs) ref where ref is null or length(ref) not between 1 and 160)
    or (select count(distinct ref) from unnest(p_refs || p_pending_refs) ref) <> cardinality(p_refs || p_pending_refs)
    or exists (select 1 from unnest(p_pending_refs) ref where not starts_with(ref, p_course || '-')) then
    raise invalid_parameter_value using message = 'Explicit lesson references required';
  end if;
  select array_agg(l.id), array_agg(l.short_id) into lesson_ids, archived_refs
  from (select id, short_id from public.lessons where course_id = cid and short_id = any(p_refs || p_pending_refs) order by id for update) l;
  if cardinality(p_refs) > 0 and not (p_refs <@ coalesce(archived_refs, '{}')) then
    raise invalid_parameter_value using message = 'Lesson selection changed';
  end if;
  -- A queued autosave may materialize a newly added lesson after the click.
  -- Archive that known course reference even if the content row is not yet visible.
  archived_refs := p_refs || p_pending_refs;

  -- Idempotent even when the browser loses the first acknowledgement.
  insert into public.course_item_visibility as v (course_id, item_kind, item_key, hidden, archived_at)
  select cid, 'lesson', ref, true, statement_timestamp() from unnest(archived_refs) ref
  on conflict (course_id, item_kind, item_key) do update
    set archived_at = excluded.archived_at, hidden = true where v.archived_at is null;

  -- Cancel future occurrences in place. Historical, live, or recorded visits
  -- and every lesson, attendance and session identity are retained.
  update public.schedule_lessons s set status = 'cancelled'
  where s.lesson_id = any(lesson_ids) and s.status = 'upcoming'
    and (s.date > local_now::date or (s.date = local_now::date and
      case when s.time_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
           then s.time_start::time > local_now::time else false end))
    and not exists (select 1 from public.teacher_lesson_sessions ts where ts.schedule_id = s.id)
    and not exists (select 1 from public.lesson_attendance a where a.schedule_lesson_id = s.id);
  get diagnostics cancelled_count = row_count;
  return jsonb_build_object('archived_refs', to_jsonb(archived_refs), 'cancelled_count', cancelled_count);
end;
$$;

-- Stale clients may still serialize the complete active list. They cannot
-- physically delete an archived lesson or recreate a future cancelled slot.
create function public.guard_archived_course_lesson() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.course_item_visibility v where v.course_id = old.course_id
      and v.item_kind = 'lesson' and v.item_key = old.short_id and v.archived_at is not null)
    and exists (select 1 from public.courses c where c.id = old.course_id) then
    raise check_violation using message = 'Archived lesson history must be retained';
  end if;
  return old;
end;
$$;
create trigger guard_archived_course_lesson before delete on public.lessons
for each row execute function public.guard_archived_course_lesson();

create function public.guard_archived_lesson_schedule() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.lesson_id is not distinct from old.lesson_id
    and not (old.status = 'cancelled' and new.status <> 'cancelled') then return new; end if;
  if new.lesson_id is null then return new; end if;
  -- Serialize creation with archive_course_lessons, then read current visibility.
  perform 1 from public.lessons l where l.id = new.lesson_id for key share;
  if exists (select 1 from public.lessons l join public.course_item_visibility v
      on v.course_id = l.course_id and v.item_kind = 'lesson' and v.item_key = l.short_id
      where l.id = new.lesson_id and v.archived_at is not null) then
    raise check_violation using message = 'Archived lesson cannot be scheduled';
  end if;
  return new;
end;
$$;
create trigger guard_archived_lesson_schedule before insert or update of lesson_id, status on public.schedule_lessons
for each row execute function public.guard_archived_lesson_schedule();

revoke all on function public.get_course_editor_visibility(text), public.archive_course_lessons(text,text[],text[]),
  public.guard_archived_course_lesson(), public.guard_archived_lesson_schedule() from public, anon;
grant execute on function public.get_course_editor_visibility(text), public.archive_course_lessons(text,text[],text[]) to authenticated;
