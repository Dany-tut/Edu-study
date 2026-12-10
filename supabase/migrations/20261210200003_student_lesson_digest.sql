-- One preparation message per connected chat, lesson day and morning/evening window.
create function iskra_private.plan_student_lesson_digest(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp := p_now at time zone 'Europe/Moscow';
  evening boolean := local_now::time >= time '19:00';
  target_day date := local_now::date + evening::integer;
  inserted integer;
begin
  if local_now::time not between time '08:00' and time '08:29:59'
     and local_now::time not between time '19:00' and time '19:29:59' then
    return 0;
  end if;

  with upcoming as (
    select distinct on (tg.chat_id)
      tg.chat_id, st.id as student_id, st.group_id, sl.subject, sl.time_start,
      coalesce(l.title, sl.lesson_title, 'Урок') as title, l.short_id, l.trainer_id, l.course_id
    from public.schedule_lessons sl
    join public.students st on st.id = sl.student_id or (sl.student_id is null and st.group_id = sl.group_id)
    join public.student_tg_links tg on tg.student_id = st.id and tg.blocked_at is null
    left join public.lessons l on l.id = sl.lesson_id
    where sl.date = target_day and sl.status is distinct from 'cancelled'
      and sl.time_start ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$'
      and (evening or sl.time_start::time > local_now::time)
      and coalesce(sl.node_type, '') <> 'rec'
      and iskra_private.tg_pref_on(tg.prefs, 'reminders')
    order by tg.chat_id, sl.time_start::time, st.id
  ), preparation as (
    select u.*, todo.items, todo.first_ref
    from upcoming u
    left join lateral (
      select string_agg(i.line, E'\n' order by i.priority, i.ref) as items,
             (array_agg(i.ref order by i.priority, i.ref))[1] as first_ref
      from (
        select distinct on (x.ref) x.ref, x.priority, x.line
        from (
          select p.lesson_ref as ref, 0 as priority,
                 '• Доработай «' || left(coalesce(l.title, h.title, 'домашка'), 85) || '»' as line
          from public.lesson_progress p
          left join public.lessons l on l.short_id = p.lesson_ref
          left join public.homework h on p.lesson_ref = 'hw-' || h.id::text
          where p.student_id = u.student_id and p.status = 'returned'
            and (l.course_id = u.course_id or h.group_id = u.group_id
                 or (l.id is null and h.id is null and p.subject = u.subject))
            and (h.id is null or h.status = 'active')
          union all
          select 'hw-' || h.id::text, 1,
                 case when h.basic_tasks @> '[{"type":"testly"}]'::jsonb then '• Пройди тест Testly «'
                      else '• Доделай «' end || left(coalesce(h.title, 'домашка'), 85) || '»'
          from public.homework h
          where h.group_id = u.group_id and h.status = 'active'
            and (h.assigned_at is null or h.assigned_at <= local_now::date)
            and not iskra_private.reminders_hw_done(u.student_id, h.id)
          union all
          select l.short_id, 2, '• Пройди тест Testly «' || left(l.title, 85) || '»'
          from public.lessons l
          where l.course_id = u.course_id and l.short_id is not null
            and (l.homework->'hwTasks' @> '[{"type":"testly"}]'::jsonb
                 or l.test_tasks @> '[{"type":"testly"}]'::jsonb)
            and exists (select 1 from public.schedule_lessons s where s.lesson_id = l.id
              and s.date <= local_now::date and s.status is distinct from 'cancelled'
              and (s.student_id = u.student_id or (s.student_id is null and s.group_id = u.group_id)))
            and not exists (select 1 from public.lesson_progress p where p.student_id = u.student_id
              and p.lesson_ref = l.short_id and p.status in ('submitted','completed','returned'))
        ) x
        order by x.ref, x.priority
      ) i
    ) todo on true
  )
  insert into public.tg_outbox(student_id, event, lesson_ref, title, body, due_at, dedupe_key)
  select student_id, 'lesson_digest', coalesce(first_ref, short_id),
    case when evening then 'Подготовься к уроку завтра' else 'Подготовься к уроку сегодня' end,
    concat_ws(E'\n', left(title, 100) || ' · ' || to_char(time_start::time, 'HH24:MI') || ' МСК',
      left(items, 540),
      case when trainer_id is not null then '• Повтори тему в тренажёре урока.' end),
    p_now, 'student-lesson-digest:' || chat_id || ':' || target_day || ':' || evening
  from preparation
  where items is not null or trainer_id is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

revoke all on function iskra_private.plan_student_lesson_digest(timestamptz) from public, anon, authenticated;
select cron.schedule('student-lesson-digest', '*/5 * * * *', $$select iskra_private.plan_student_lesson_digest()$$);
