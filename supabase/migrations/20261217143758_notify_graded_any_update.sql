-- Колокольчик «Домашку проверили» не создавался, когда статус работы менял не
-- сам запрос, а BEFORE-триггер prepare_homework_attempt (сохраняют балл — триггер
-- ставит completed): trg_notify_lesson_progress был объявлен как UPDATE OF status
-- и на такую смену не срабатывал. С 11.12 из 28 проверок в колокольчик попала 1.
-- Теперь триггер срабатывает на любое обновление, где статус изменился (или работа
-- в статусе returned — ветка автодоработки Тестли смотрит на attemptId), а функция
-- по-прежнему сама проверяет переход. Заодно «возвращено → проверено» тоже даёт
-- «Домашку проверили». Пересохранение балла у проверенной работы уведомлений не даёт.
-- Данные не меняются.

create or replace function public.notify_on_lesson_progress()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_hard     boolean := right(coalesce(NEW.lesson_ref,''), 5) = '-hard';
  v_base_ref text := case when right(coalesce(NEW.lesson_ref,''), 5) = '-hard'
                          then left(NEW.lesson_ref, length(NEW.lesson_ref) - 5)
                          else NEW.lesson_ref end;
  v_lesson   text;
  v_prefix   text;
  v_title    text;
  v_body     text;
  v_teacher  uuid;
  v_sname    text;
begin
  select title into v_lesson from public.lessons where short_id = v_base_ref limit 1;
  -- Отдельная домашка (hw-<id>) не урок: её название — в homework.title.
  if v_lesson is null and v_base_ref like 'hw-%' then
    select nullif(h.title, '') into v_lesson from public.homework h
    where h.id::text = substr(v_base_ref, 4);
  end if;
  v_prefix := case when v_lesson is not null and v_lesson <> ''
                   then 'Урок «' || v_lesson || '» · ' else '' end;

  if NEW.status = 'returned' and NEW.attachments #> '{rows,0,testly,autoRework}' = 'true'::jsonb then
    if TG_OP = 'INSERT' or OLD.attachments->>'attemptId' is distinct from NEW.attachments->>'attemptId'
      or OLD.attachments #> '{rows,0,testly,autoRework}' is distinct from 'true'::jsonb then
      insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
      values (NEW.student_id, 'student', 'hw_returned', 'Домашка на доработку',
              v_prefix || 'балл ниже проходного. Перерешай ошибки и отправь работу снова.',
              jsonb_build_object('page','home','lessonRef',v_base_ref,'subject',NEW.subject));
    end if;
  elsif NEW.status = 'returned' and TG_OP = 'UPDATE' and OLD.status in ('submitted', 'completed') then
    v_title := case when v_hard then 'Сложное задание вернули на доработку'
                    else 'Домашку вернули на доработку' end;
    v_body  := v_prefix || case when nullif(btrim(coalesce(NEW.review_comment, '')), '') is not null
                                then 'преподаватель оставил комментарий — исправь и отправь снова.'
                                else 'преподаватель открыл работу снова — исправь и отправь.' end;
    insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
    values (NEW.student_id, 'student', 'hw_returned', v_title, v_body,
            jsonb_build_object('page','home','lessonRef',v_base_ref,'subject',NEW.subject));

  elsif NEW.status = 'completed' and TG_OP = 'UPDATE' and OLD.status in ('submitted', 'returned') then
    if v_hard then
      v_title := 'Сложное задание проверено';
      v_body  := v_prefix || case when coalesce(NEW.score,0) > 0 then 'Оценка: ' || NEW.score || ' из 5.'
                                  else 'Работа принята.' end;
    else
      v_title := 'Домашку проверили';
      v_body  := v_prefix || case when coalesce(NEW.score,0) > 0 then 'Оценка: ' || NEW.score || '.'
                                  else 'Работа зачтена.' end;
    end if;
    insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
    values (NEW.student_id, 'student', 'hw_graded', v_title, v_body,
            jsonb_build_object('page','home','lessonRef',v_base_ref,'subject',NEW.subject));

  elsif NEW.status = 'submitted'
        and (TG_OP = 'INSERT' or OLD.status is distinct from 'submitted') then
    select coalesce(s.created_by, g.created_by), s.name into v_teacher, v_sname
    from public.students s
    left join public.groups g on g.id = s.group_id
    where s.id = NEW.student_id;
    if v_teacher is not null then
      insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
      values (v_teacher, 'teacher', 'hw_submitted',
              'Новая работа на проверку',
              coalesce(v_sname,'Ученик') || ' отправил(а) '
                || case when v_hard then 'решение сложного задания' else 'домашку' end
                || case when v_lesson is not null and v_lesson <> '' then ' · «' || v_lesson || '»' else '' end
                || '.',
              jsonb_build_object('page','teacher/gradebook','lessonRef',NEW.lesson_ref,
                                 'subject',NEW.subject,'studentId',NEW.student_id));
    end if;
  end if;
  return NEW;
end;
$function$;

drop trigger if exists trg_notify_lesson_progress on public.lesson_progress;
drop trigger if exists trg_notify_lesson_progress_insert on public.lesson_progress;
drop trigger if exists trg_notify_lesson_progress_update on public.lesson_progress;
create trigger trg_notify_lesson_progress_insert after insert on public.lesson_progress
  for each row execute function public.notify_on_lesson_progress();
create trigger trg_notify_lesson_progress_update after update on public.lesson_progress
  for each row when (old.status is distinct from new.status or new.status = 'returned')
  execute function public.notify_on_lesson_progress();
