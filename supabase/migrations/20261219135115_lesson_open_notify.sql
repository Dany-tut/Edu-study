-- «Урок открыт» ученикам, когда учитель сам нажал «Открыть урок» у урока «В записи».
--
-- Почему не триггер на lesson_progress. Строки со статусом 'current' пишут и без
-- нажатия: публикация курса («Всё открыто» засевает 'current' на все уроки), пересдача
-- ДЗ, Тестли. Триггер разослал бы ученикам десятки сообщений на каждую публикацию.
-- Поэтому уведомление шлёт только явное действие учителя — через эту функцию.
--
-- Что делает. Для урока «В записи» (lessons.delivery_mode = 'recording') создаёт ученикам
-- notifications.type = 'lesson_unlocked'. Дальше его подхватывает уже существующая цепочка
-- бота (tg_from_notification → tg_outbox → карточка «lesson», настройка «Уроки»,
-- тихие часы, лимиты). Тот же тип, что у утреннего крона «по дате».
--
-- Защита:
--   * только свои ученики (students.created_by или groups.created_by = вызывающий; админ — любые);
--   * только тем, у кого строка lesson_progress по уроку уже 'current' (то есть урок открыт);
--   * один раз на ученика и урок (повторное нажатие ничего не шлёт);
--   * живые уроки не трогаем: там открытие не событие, а ДЗ открывает «Завершить урок».
-- Данные не меняются: только вставка в notifications.

set local lock_timeout = '5s';
set local statement_timeout = '30s';

create or replace function public.lesson_open_notify(p_lesson_ref text, p_student_ids uuid[])
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor  uuid := auth.uid();
  v_ref    text := regexp_replace(coalesce(p_lesson_ref, ''), '~rec$', '');
  v_title  text;
  v_course text;
  v_cshort text;
  v_count  integer;
begin
  if v_actor is null or v_ref = '' or coalesce(array_length(p_student_ids, 1), 0) = 0 then
    return 0;
  end if;

  select l.title, c.title, c.short_id into v_title, v_course, v_cshort
  from public.lessons l
  join public.courses c on c.id = l.course_id
  where l.short_id = v_ref and l.delivery_mode = 'recording'
  limit 1;
  if not found then
    return 0;
  end if;

  insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
  select s.id, 'student', 'lesson_unlocked', 'Урок открыт',
         '«' || coalesce(nullif(trim(v_title), ''), 'Новый урок') || '»'
           || coalesce(' · ' || nullif(trim(v_course), ''), '')
           || '. Можно смотреть запись и делать домашку.',
         jsonb_build_object('page', 'home', 'lessonRef', v_ref, 'subject', v_cshort)
  from public.students s
  left join public.groups g on g.id = s.group_id
  where s.id = any(p_student_ids)
    and (s.created_by = v_actor or g.created_by = v_actor or public.is_admin())
    and exists (
      select 1 from public.lesson_progress lp
      where lp.student_id = s.id and lp.lesson_ref in (v_ref, v_ref || '~rec')
        and lp.status = 'current')
    and not exists (
      select 1 from public.notifications n
      where n.recipient_id = s.id and n.type = 'lesson_unlocked'
        and n.link->>'lessonRef' = v_ref);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.lesson_open_notify(text, uuid[]) from public, anon;
grant execute on function public.lesson_open_notify(text, uuid[]) to authenticated;
