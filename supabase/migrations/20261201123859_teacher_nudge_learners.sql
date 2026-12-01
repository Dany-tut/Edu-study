-- «Напомнить» ученикам курса в записи (вариант A, Figma «Искра» стр. 44).
--
-- Учитель выбирает в «Группах → В записи» нескольких учеников и жмёт
-- «Напомнить»: каждому приходит уведомление в Искре со ссылкой на урок,
-- где он остановился. Клиент сам вставлять в notifications не может
-- (только SECURITY DEFINER), поэтому — эта функция.
--
-- Только ДОБАВЛЯЕТ функцию. Таблицы и строки не меняются, кроме новых
-- строк в notifications. Права:
--   • курс — свой (courses.created_by = auth.uid()) или админ;
--   • ученик — свой (students.created_by = автор курса) и с живым правом
--     course_entitlements на этот курс;
--   • не чаще раза в 3 дня одному ученику по одному курсу (повтор — skipped).

create or replace function public.teacher_nudge_learners(
  p_course uuid,
  p_students uuid[],
  p_lesson_refs text[] default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_owner uuid;
  v_title text;
  v_sent int := 0;
  v_skipped int := 0;
  v_student uuid;
  v_ref text;
  v_lesson text;
  i int;
begin
  select c.created_by, c.title into v_owner, v_title from public.courses c where c.id = p_course;
  if v_owner is null then raise exception 'course not found' using errcode = 'P0002'; end if;
  if v_owner <> (select auth.uid()) and not (select public.is_admin()) then
    raise exception 'not your course' using errcode = '42501';
  end if;
  if coalesce(array_length(p_students, 1), 0) > 200 then
    raise exception 'too many students' using errcode = '22023';
  end if;

  for i in 1 .. coalesce(array_length(p_students, 1), 0) loop
    v_student := p_students[i];
    v_ref := case when p_lesson_refs is not null and i <= coalesce(array_length(p_lesson_refs, 1), 0) then p_lesson_refs[i] end;
    if not exists (
      select 1 from public.course_entitlements e join public.students s on s.id = e.student_id
       where e.course_id = p_course and e.student_id = v_student and e.revoked_at is null and s.created_by = v_owner
    ) or exists (
      select 1 from public.notifications n
       where n.recipient_id = v_student and n.type = 'course_nudge'
         and n.link ->> 'courseId' = p_course::text and n.created_at > now() - interval '3 days'
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_lesson := null;
    if v_ref is not null then
      select l.title into v_lesson from public.lessons l where l.course_id = p_course and l.short_id = v_ref limit 1;
      if v_lesson is null then v_ref := null; end if;
    end if;
    insert into public.notifications (recipient_id, recipient_role, type, title, body, link)
    values (
      v_student, 'student', 'course_nudge',
      'Продолжим курс?',
      case when v_lesson is not null then 'Курс «' || coalesce(v_title, '') || '» · вы остановились на уроке «' || v_lesson || '»'
           else 'Курс «' || coalesce(v_title, '') || '» ждёт вас' end,
      jsonb_build_object('courseId', p_course, 'lessonRef', v_ref)
    );
    v_sent := v_sent + 1;
  end loop;
  return jsonb_build_object('sent', v_sent, 'skipped', v_skipped);
end $$;

revoke all on function public.teacher_nudge_learners(uuid, uuid[], text[]) from public, anon;
grant execute on function public.teacher_nudge_learners(uuid, uuid[], text[]) to authenticated;
