-- Run after prepare_homework_attempt and before the existing history trigger.
-- Only trusted Testly synchronization can change the automatic rework state.
create function private.testly_automatic_rework() returns trigger
language plpgsql set search_path = '' as $$
declare
  test jsonb := new.attachments #> '{rows,0,testly}';
  previous jsonb;
  submitted_at timestamptz;
  previous_submitted_at timestamptz;
  threshold numeric;
  percent numeric;
begin
  if auth.role() is distinct from 'service_role' or new.status <> 'completed'
    or new.attachments->>'v' is distinct from 'basic-1'
    or new.attachments->>'reviewedAt' is not null
    or new.lesson_ref like '%-hard'
    or jsonb_typeof(new.attachments->'rows') is distinct from 'array'
    or new.attachments #>> '{rows,0,type}' is distinct from 'testly'
    or not coalesce(pg_input_is_valid(test->>'submittedAt', 'timestamptz'), false)
    or test->'requiresManual' is distinct from 'false'::jsonb
    or test->'pending' is distinct from 'false'::jsonb
    or jsonb_typeof(test->'got') is distinct from 'number'
    or jsonb_typeof(test->'max') is distinct from 'number' then
    return new;
  end if;
  if jsonb_array_length(new.attachments->'rows') <> 1 or (test->>'max')::numeric <= 0 then
    return new;
  end if;

  submitted_at := (test->>'submittedAt')::timestamptz;
  if TG_OP = 'UPDATE' then
    previous := old.attachments #> '{rows,0,testly}';
    if pg_input_is_valid(previous->>'submittedAt', 'timestamptz') then
      previous_submitted_at := (previous->>'submittedAt')::timestamptz;
    end if;
    if submitted_at < previous_submitted_at then
      return old;
    end if;
    if previous->'autoRework' = 'true'::jsonb then
      if submitted_at = previous_submitted_at then
        return old;
      end if;
      -- This is a new Testly submission. Preserve the first Iskra history row.
      new.attachments := jsonb_set(new.attachments, '{attemptId}', to_jsonb(gen_random_uuid()));
    elsif old.status = 'returned' or previous->'pending' = 'true'::jsonb
      or (old.status = 'completed' and submitted_at = previous_submitted_at) then
      return new;
    end if;
  end if;

  new.attachments := new.attachments #- '{rows,0,testly,autoRework}';
  threshold := case when jsonb_typeof(new.attachments->'recommendationScore') = 'number'
    then least(100, greatest(0, ceil((new.attachments->>'recommendationScore')::numeric))) else 80 end;
  percent := 100 * greatest(0, least(1, (test->>'got')::numeric / (test->>'max')::numeric));
  if percent < threshold then
    new.status := 'returned';
    new.score := least(new.score, threshold::integer - 1);
    new.attachments := jsonb_set(new.attachments, '{rows,0,testly,autoRework}', 'true'::jsonb);
  end if;
  return new;
end;
$$;

revoke all on function private.testly_automatic_rework() from public, anon, authenticated;
create trigger testly_automatic_rework before insert or update on public.lesson_progress
for each row execute function private.testly_automatic_rework();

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

  elsif NEW.status = 'completed' and TG_OP = 'UPDATE' and OLD.status = 'submitted' then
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
