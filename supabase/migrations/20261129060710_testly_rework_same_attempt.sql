-- «На доработку» для ДЗ с тестом Тестли.
-- 1. Повторная попытка после возврата продолжает ту же работу в Тестли
--    (ключ testlyKey прошлой попытки), а не открывает пустой тест по новому ключу.
--    Иначе возвращённая (переоткрытая) работа в Тестли и новая попытка в Искре
--    расходились: учитель оценивал одну, Искра показывала другую.
--    Пересдача после проваленного итога (не возврат) по-прежнему с чистого листа.
-- 2. Уведомление «вернули на доработку» — и из «Проверено автоматически» (completed),
--    и без комментария (возврат из Тестли кнопкой «Дать дописать»).

create or replace function public.start_homework_retake(p_student uuid, p_ref text, p_expected uuid)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare
  p public.lesson_progress;
  threshold integer;
  next_id uuid;
  draft jsonb;
  questions jsonb;
  archived jsonb;
  testly_key text;
begin
  if not exists (select 1 from public.students where id = p_student and auth_user_id = auth.uid()) then
    raise exception 'Only the student can start a new attempt';
  end if;
  if p_ref ~ '^(video-|course-reset:|trainer-)' or p_ref like '%-hard' then
    raise exception 'Not basic homework';
  end if;
  select * into strict p from public.lesson_progress
    where student_id = p_student and lesson_ref = p_ref for update;
  if p.attachments->>'draft' = 'true' then
    draft := p.attachments;
  else
    if p.attachments->>'attemptId' is distinct from p_expected::text then
      raise exception 'Attempt changed; refresh';
    end if;
    threshold := case when jsonb_typeof(p.attachments->'recommendationScore') = 'number'
      then least(100, greatest(0, ceil((p.attachments->>'recommendationScore')::numeric)))::integer else 80 end;
    if p_expected is null and (p.status is distinct from 'completed' or p.score is null
       or p.score < 0 or p.score >= threshold) then
      raise exception 'A final grade below the threshold is required for a legacy retake';
    end if;
    if exists (select 1 from public.homework_attempts
      where progress_id = p.id and status = 'completed' and score >= threshold) then
      raise exception 'Homework already passed';
    end if;

    next_id := gen_random_uuid();
    -- Returned for rework: keep the Testly attempt the teacher reopened.
    testly_key := 'iskra:' || next_id::text;
    if p.status = 'returned' and p.attachments->>'v' = 'basic-1' and exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(p.attachments->'rows') = 'array'
        then p.attachments->'rows' else '[]'::jsonb end) r where r->>'type' = 'testly') then
      testly_key := coalesce(p.attachments->>'testlyKey', 'iskra:' || auth.uid()::text);
    end if;
    -- Only versioned snapshots have a known task format. Clear all answers
    -- while retaining task ids needed by Testly to reconcile a new submission.
    select coalesce(jsonb_agg((r - 'answer' - 'heard' - 'attempts' - 'voice' - 'testly')
      || jsonb_build_object('answer', '', 'verdict', 'empty')
      || case when r->>'type' = 'testly' then jsonb_build_object('testly', jsonb_build_object('testId', r->'testly'->>'testId'))
              else '{}'::jsonb end order by n), '[]'::jsonb) into questions
    from jsonb_array_elements(case when p.attachments->>'v' = 'basic-1' and jsonb_typeof(p.attachments->'rows') = 'array'
      then p.attachments->'rows' else '[]'::jsonb end) with ordinality as q(r,n);
    draft := jsonb_build_object('v','basic-1', 'attemptId',next_id, 'draft',true, 'testlyKey',testly_key,
      'reviewRequired',p.attachments->'reviewRequired' is not distinct from 'true'::jsonb,
      'recommendationScore',threshold, 'rows',questions, 'correct',0,
      'gradable',case when p.attachments->>'v' = 'basic-1' then coalesce((p.attachments->>'gradable')::integer,0) else 0 end);
    update public.lesson_progress set status = 'current', score = null, attachments = draft, updated_at = clock_timestamp(),
      review_comment = null, review_attachments = null where id = p.id returning attachments into strict draft;
  end if;

  -- The summary is response-only. A retried first click returns the same
  -- committed draft and history id; the new attempt never contains old answers.
  if p_expected is null then
    select jsonb_build_object('id',id, 'number',number, 'status',status, 'score',score,
      'passing_score',passing_score, 'submitted_at',submitted_at, 'review_comment',review_comment) into archived
    from public.homework_attempts where progress_id = p.id order by number desc limit 1;
    if archived is not null then return draft || jsonb_build_object('archivedAttempt', archived); end if;
  end if;
  return draft;
end;
$function$;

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

  if NEW.status = 'returned' and TG_OP = 'UPDATE' and OLD.status in ('submitted', 'completed') then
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
