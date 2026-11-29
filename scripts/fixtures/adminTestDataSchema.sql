create table public.course_modules (id uuid default gen_random_uuid(), course_id uuid, label text default ''::text, "position" int4 default 0, created_at timestamptz default now());
create table public.courses (id uuid default gen_random_uuid(), kind text default 'course'::text, title text default ''::text, subject text default ''::text, level text default ''::text, description text default ''::text, status text default 'draft'::text, color text default '#B98FFF'::text, bg text default '#EFE0FF'::text, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(), short_id text, group_ids _uuid default '{}'::uuid[], student_ids _uuid default '{}'::uuid[], published_at timestamptz, seed_stamp text, number_start int4 default 1);
create table public.groups (id uuid default gen_random_uuid(), name text default ''::text, subject text default ''::text, icon text default '📚'::text, level text default ''::text, color text default '#9B6DFF'::text, color_soft text default '#E4D9FF'::text, start_date date, total_lessons int4 default 0, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(), is_individual bool default false, tracks jsonb default '[]'::jsonb);
create table public.homework (id uuid default gen_random_uuid(), group_id uuid, title text default ''::text, due_date date, status text default 'active'::text, task_ids jsonb default '[]'::jsonb, total_students int4 default 0, created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(), reviewed_count int4 default 0, assigned_at date, lesson_id uuid, hard_task_ids jsonb default '[]'::jsonb, hard_total int4 default 0, hard_tasks jsonb default '[]'::jsonb, basic_tasks jsonb default '[]'::jsonb);
create table public.lesson_attendance (id uuid default gen_random_uuid(), student_id uuid, group_id uuid, lesson_date date, present bool default true, created_at timestamptz default now(), grade int2, lesson_title text, source text default 'live'::text, schedule_lesson_id uuid);
create table public.lesson_progress (id uuid default gen_random_uuid(), student_id uuid, lesson_ref text, subject text, status text default 'locked'::text, score int4 default 0, comment text default ''::text, updated_at timestamptz default now(), hard_submitted bool default false, review_comment text, attachments jsonb default '{}'::jsonb, review_attachments jsonb);
create table public.lessons (id uuid default gen_random_uuid(), course_id uuid, title text default ''::text, "position" int4 default 0, trainer_id uuid, widget_id uuid, youtube_url text, description text, materials jsonb default '[]'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), module_id uuid, short_id text, shape text default 'circle'::text, lesson_number int4 default 0, content jsonb default '{}'::jsonb, timecodes jsonb default '[]'::jsonb, kind text default 'lesson'::text, test_tasks jsonb default '[]'::jsonb, scheduled_date text, scheduled_time text, scheduled_duration int4, rec_date text, rec_time text, rec_duration int4, lesson_sched_manual bool default false, homework jsonb default '{}'::jsonb, has_hard bool, delivery_mode text default 'live'::text, journal_homework_summary jsonb, chapter_variants jsonb, journal_hw_sources jsonb, journal_rec_sources jsonb, journal_extra_sources jsonb);
create table public.schedule_lessons (id uuid default gen_random_uuid(), group_id uuid, date date, time_start text, subject text, lesson_title text default ''::text, lesson_number int4 default 1, time_end text default '10:30'::text, status text default 'upcoming'::text, lesson_id uuid, student_id uuid, node_type text default 'lesson'::text);
create table public.students (id uuid default gen_random_uuid(), group_id uuid, name text default ''::text, phone text, telegram_link text, parent_contact text, started_at date, desired_score int4 default 80, comment text, payment_due date, payment_amount int4, last_payment date, debt int4 default 0, created_at timestamptz default now(), updated_at timestamptz default now(), invite_token uuid default gen_random_uuid(), auth_user_id uuid, email text, temp_password text, hw_score int4 default 0, test_score int4 default 0, trial_score int4, attendance int4 default 0, last_visit date, preferences jsonb default '{}'::jsonb, lesson_balance int4 default 0, hidden_widgets _int4 default '{}'::integer[], person_id uuid default gen_random_uuid(), avatar_path text, created_by uuid default auth.uid(), subject text, school_class text, subjects _text default '{}'::text[], source text default 'teacher'::text, billing_kind text, billing_amount int4, billing_lessons int4, billing_period_weeks int4, billing_start date, billing_miss text default 'burn'::text, billing_rec_counts bool default true, billing_carry bool default false, billing_extra text default 'free'::text);
create table public.teacher_tasks (id uuid default gen_random_uuid(), created_by uuid default auth.uid(), type_id text, type_label text, type_bg text, type_color text, title text default ''::text, date text default ''::text, "time" text default ''::text, comment text default ''::text, done bool default false, created_at timestamptz default now(), student_id uuid, group_id uuid);
create table public.course_enrollments (id uuid default gen_random_uuid(), course_id uuid, student_id text, access_mode text default 'custom'::text, granted_at timestamptz default now(), created_by uuid default auth.uid(), "position" int2);
create table public.teacher_lesson_sessions (schedule_id uuid, owner_id uuid, started_at timestamptz, completed_at timestamptz, private_note text default ''::text, attendance jsonb default '{}'::jsonb, homework_draft jsonb default '{}'::jsonb, homework_id uuid, updated_at timestamptz default now());
alter table courses add constraint courses_kind_check CHECK ((kind = ANY (ARRAY['course'::text, 'intensive'::text])));
alter table courses add constraint courses_number_start_check CHECK (((number_start >= 1) AND (number_start <= 9999)));
alter table courses add constraint courses_pkey PRIMARY KEY (id);
alter table courses add constraint courses_short_id_key UNIQUE (short_id);
alter table courses add constraint courses_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text])));
alter table lessons add constraint lessons_delivery_mode_check CHECK ((delivery_mode = ANY (ARRAY['live'::text, 'recording'::text])));
alter table lessons add constraint lessons_pkey PRIMARY KEY (id);
alter table lessons add constraint lessons_shape_check CHECK ((shape = ANY (ARRAY['circle'::text, 'square'::text, 'diamond'::text])));
alter table lessons add constraint lessons_short_id_key UNIQUE (short_id);
alter table groups add constraint groups_pkey PRIMARY KEY (id);
alter table students add constraint students_billing_check CHECK ((((billing_kind IS NULL) OR (billing_kind = ANY (ARRAY['subscription'::text, 'per_lesson'::text]))) AND ((billing_amount IS NULL) OR ((billing_amount >= 1) AND (billing_amount <= 10000000))) AND ((billing_lessons IS NULL) OR ((billing_lessons >= 1) AND (billing_lessons <= 200))) AND ((billing_period_weeks IS NULL) OR ((billing_period_weeks >= 1) AND (billing_period_weeks <= 52))) AND (billing_miss = ANY (ARRAY['burn'::text, 'makeup'::text, 'free'::text])) AND (billing_extra = ANY (ARRAY['free'::text, 'charge'::text])) AND ((billing_kind IS NULL) OR ((billing_amount IS NOT NULL) AND (billing_start IS NOT NULL))) AND ((billing_kind IS DISTINCT FROM 'subscription'::text) OR (billing_lessons IS NOT NULL))));
alter table students add constraint students_invite_token_key UNIQUE (invite_token);
alter table students add constraint students_no_plaintext_password CHECK ((temp_password IS NULL));
alter table students add constraint students_pkey PRIMARY KEY (id);
alter table students add constraint students_school_class_check CHECK ((char_length(school_class) <= 32));
alter table students add constraint students_source_check CHECK ((source = ANY (ARRAY['teacher'::text, 'purchase'::text])));
alter table homework add constraint homework_pkey PRIMARY KEY (id);
alter table homework add constraint homework_status_check CHECK ((status = ANY (ARRAY['active'::text, 'closed'::text])));
alter table lesson_progress add constraint lesson_progress_pkey PRIMARY KEY (id);
alter table lesson_progress add constraint lesson_progress_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'returned'::text, 'unviewed'::text, 'submitted'::text, 'current'::text, 'locked'::text])));
alter table lesson_progress add constraint lesson_progress_student_id_lesson_ref_key UNIQUE (student_id, lesson_ref);
alter table schedule_lessons add constraint schedule_lessons_group_id_date_time_start_key UNIQUE (group_id, date, time_start) DEFERRABLE INITIALLY DEFERRED;
alter table schedule_lessons add constraint schedule_lessons_node_type_chk CHECK ((node_type = ANY (ARRAY['lesson'::text, 'rec'::text])));
alter table schedule_lessons add constraint schedule_lessons_pkey PRIMARY KEY (id);
alter table schedule_lessons add constraint schedule_lessons_scope_chk CHECK (((group_id IS NOT NULL) OR (student_id IS NOT NULL)));
alter table schedule_lessons add constraint schedule_lessons_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'live'::text, 'upcoming'::text, 'cancelled'::text])));
alter table lesson_attendance add constraint lesson_attendance_pkey PRIMARY KEY (id);
alter table lesson_attendance add constraint lesson_attendance_source_check CHECK ((source = ANY (ARRAY['live'::text, 'recording'::text, 'transfer'::text])));
alter table lesson_attendance add constraint lesson_attendance_student_id_lesson_date_key UNIQUE (student_id, lesson_date);
alter table teacher_tasks add constraint teacher_tasks_pkey PRIMARY KEY (id);
CREATE OR REPLACE FUNCTION public.hw_ai_grade_track()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  g record;
  hw uuid;
  base text;
  hard boolean;
begin
  -- Работа ушла из submitted (учитель проверил): незавершённая предоценка
  -- больше не нужна.
  if TG_OP = 'UPDATE' and OLD.status = 'submitted' and NEW.status <> 'submitted' then
    update hw_ai_grades
       set status = case status when 'graded' then 'dismissed' else 'skipped' end,
           updated_at = now()
     where progress_id = NEW.id
       and status in ('pending', 'working', 'graded', 'error');
    return null;
  end if;

  hard := NEW.lesson_ref like '%-hard';
  if NEW.status <> 'submitted' then
    return null;
  end if;
  -- Та же сдача без изменений (повторная запись статуса) — очередь не трогаем.
  if TG_OP = 'UPDATE' and OLD.status = 'submitted'
     and OLD.attachments is not distinct from NEW.attachments
     and OLD.comment is not distinct from NEW.comment then
    return null;
  end if;
  if not exists (select 1 from app_flags where key = 'ai_hw_grade' and enabled) then
    return null;
  end if;

  -- Предмет и учитель — по группе ученика; домашка (условия, эталоны) —
  -- по ключу `hw-<id>` или по уроку, к которому она привязана.
  select gr.created_by, gr.id as group_id,
         case gr.subject when 'Химия' then 'chemistry' when 'Биология' then 'biology' end as subj,
         case gr.level   when 'ЕГЭ'   then 'ege'       when 'ОГЭ'      then 'oge'     end as exam
    into g
    from students s join groups gr on gr.id = s.group_id
   where s.id = NEW.student_id;
  if g.subj is null then
    return null;  -- не ХимБио
  end if;

  base := case when hard then left(NEW.lesson_ref, length(NEW.lesson_ref) - 5) else NEW.lesson_ref end;
  if base ~ '^hw-[0-9a-f-]{36}$' then
    hw := substring(base from 4)::uuid;
  else
    select h.id into hw from homework h
     where h.lesson_id::text = base and h.group_id = g.group_id
     order by h.created_at desc limit 1;
  end if;
  if not hard and not exists (select 1 from homework where id = hw) then
    return null;
  end if;

  insert into hw_ai_grades (progress_id, student_id, lesson_ref, homework_id, teacher_id,
                            kind, subject, exam, status, submitted_at)
  values (NEW.id, NEW.student_id, NEW.lesson_ref, hw, g.created_by,
          case when hard then 'hard' else 'basic' end, g.subj, g.exam,
          'pending', coalesce(NEW.updated_at, now()))
  on conflict (progress_id) do update
     set status = 'pending', submitted_at = excluded.submitted_at, kind = excluded.kind,
         homework_id = excluded.homework_id,
         subject = excluded.subject, exam = excluded.exam, teacher_id = excluded.teacher_id,
         claimed_at = null, result = null, primary_score = null, max_score = null,
         score = null, comment = null, model = null, graded_at = null, error = null,
         final_score = null, confirmed_by = null, confirmed_at = null, updated_at = now();
  return null;
end; $function$;

CREATE OR REPLACE FUNCTION public.notify_on_lesson_progress()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.notify_on_student_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_group text;
begin
  if NEW.created_by is null then return NEW; end if;
  select g.name into v_group from public.groups g where g.id = NEW.group_id;
  insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
  values (NEW.created_by, 'teacher', 'student_joined',
          'Новый ученик',
          coalesce(NEW.name,'Ученик') || coalesce(' · ' || v_group, '') || '.',
          jsonb_build_object('page','teacher/groups','studentId',NEW.id));
  return NEW;
end;
$function$;


alter table public.course_modules add primary key(id);
