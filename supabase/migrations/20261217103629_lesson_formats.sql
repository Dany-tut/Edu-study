-- Форматы занятий: групповые / 1 на 1 / поток (docs/analysis/lesson-formats-2026-12-17.md,
-- Figma «Искра», стр. 51, вариант A — согласован Даней 17.12.2026).
--
-- ТОЛЬКО АДДИТИВНО (AGENTS.md, docs/data-preservation.md):
--   * две новые nullable-колонки у courses; существующие строки не заполняются —
--     формат старых курсов интерфейс выводит сам (group_ids → групповой и т. д.);
--   * две новые функции. Они только ДОБАВЛЯЮТ: курс-папку, модуль, урок, строку
--     календаря и запись ученика на курс. Ничего не удаляют и не переименовывают;
--     в существующей строке расписания меняется лишь пустой lesson_id
--     («Собрать урок»), и только если он пустой.
-- Функции security invoker: каждая запись идёт под RLS учителя, как у
-- save_course_schedule / save_course_access_changes.

alter table public.courses add column if not exists format text;
alter table public.courses add column if not exists stream_mode text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'courses_format_check') then
    alter table public.courses add constraint courses_format_check
      check (format is null or format in ('group', 'individual', 'stream'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'courses_stream_mode_check') then
    alter table public.courses add constraint courses_stream_mode_check
      check (stream_mode is null or stream_mode in ('live', 'recorded'));
  end if;
end $$;
comment on column public.courses.format is
  'Формат: group | individual (папка 1 на 1: один ученик, один предмет) | stream. NULL — старый курс, формат выводит интерфейс.';
comment on column public.courses.stream_mode is 'Для format=stream: live | recorded.';

-- ── Новый урок: «для кого» → «когда» → урок с содержимым ────────────────────
-- Цель — ровно одно из p_group / p_student, либо p_schedule (пустой слот
-- календаря, «Собрать урок»: цель и время берутся из него).
-- Курс: p_course, иначе
--   * 1 на 1 — папка ученика по предмету его карточки; нет папки — создаётся
--     «Предмет уровень» (ученик видит «Биология ЕГЭ», а не своё имя);
--   * группа — последний курс, выданный группе; нет — создаётся.
-- Урок дописывается в конец последнего модуля курса. Название пустое — номер
-- рисует интерфейс («Урок 6»), как у уроков Конструктора (plainTitle).
create or replace function public.lesson_quick_add(
  p_group uuid default null,
  p_student uuid default null,
  p_date date default null,
  p_time_start text default null,
  p_time_end text default null,
  p_title text default null,
  p_course uuid default null,
  p_schedule uuid default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  slot public.schedule_lessons%rowtype;
  c public.courses%rowtype;
  v_subject text := '';
  v_level text := '';
  v_color text;
  v_bg text;
  v_group_name text;
  v_title text := btrim(coalesce(p_title, ''));
  v_start text;
  v_end text;
  v_minutes integer;
  v_module uuid;
  v_number integer;
  v_position integer;
  v_suffix integer;
  v_short text;
  v_lesson uuid;
  v_schedule uuid;
  v_created_course boolean := false;
  previous_flag text := current_setting('iskra.course_access_edit', true);
begin
  if uid is null then raise insufficient_privilege using message = 'forbidden'; end if;

  -- 1. Цель и время.
  if p_schedule is not null then
    select * into slot from public.schedule_lessons where id = p_schedule for update;
    if not found then raise insufficient_privilege using message = 'ISKRA_SLOT_NOT_FOUND'; end if;
    if slot.lesson_id is not null then raise invalid_parameter_value using message = 'ISKRA_SLOT_HAS_LESSON'; end if;
    if slot.status = 'cancelled' then raise invalid_parameter_value using message = 'ISKRA_SLOT_CANCELLED'; end if;
    -- Строка «на ученика» бывает и с его карточкой 1 на 1 в group_id: решает ученик.
    if slot.student_id is not null then p_student := slot.student_id; p_group := null;
    else p_group := slot.group_id; p_student := null; end if;
    p_date := slot.date; p_time_start := slot.time_start; p_time_end := slot.time_end;
    if v_title = '' then
      v_title := btrim(regexp_replace(coalesce(slot.lesson_title, ''), '^\s*(?:[№#]\s*)?\d+[.)]\s*', ''));
    end if;
  end if;
  if (p_group is null) = (p_student is null) then
    raise invalid_parameter_value using message = 'ISKRA_TARGET_REQUIRED';
  end if;
  if p_date is not null and (p_time_start is null or p_time_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$') then
    raise invalid_parameter_value using message = 'ISKRA_TIME_REQUIRED';
  end if;
  if p_time_end is not null and p_time_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
    raise invalid_parameter_value using message = 'ISKRA_TIME_REQUIRED';
  end if;
  if length(v_title) > 300 then raise invalid_parameter_value using message = 'ISKRA_TITLE_TOO_LONG'; end if;

  if p_student is not null then
    select coalesce(g.subject, ''), coalesce(g.level, ''), g.color, g.color_soft
      into v_subject, v_level, v_color, v_bg
      from public.students s left join public.groups g on g.id = s.group_id
      where s.id = p_student and (s.created_by = uid or g.created_by = uid);
    if not found then raise insufficient_privilege using message = 'ISKRA_TARGET_NOT_OWNED'; end if;
  else
    select g.subject, g.level, g.color, g.color_soft, g.name
      into v_subject, v_level, v_color, v_bg, v_group_name
      from public.groups g where g.id = p_group and g.created_by = uid;
    if not found then raise insufficient_privilege using message = 'ISKRA_TARGET_NOT_OWNED'; end if;
  end if;

  -- Двойной клик и две вкладки не должны завести две папки одному ученику.
  perform pg_advisory_xact_lock(hashtextextended('lesson_quick_add:' || uid::text || ':' || coalesce(p_student, p_group)::text, 0));

  -- 2. Курс.
  if p_course is not null then
    select * into c from public.courses
      where id = p_course and created_by = uid and status is distinct from 'archived' for update;
    if not found then raise insufficient_privilege using message = 'ISKRA_COURSE_NOT_OWNED'; end if;
    if not ((p_student is not null and p_student = any(c.student_ids))
         or (p_group is not null and p_group = any(c.group_ids))
         or (p_student is not null and exists (
              select 1 from public.students s where s.id = p_student and s.group_id = any(c.group_ids)))) then
      raise insufficient_privilege using message = 'ISKRA_COURSE_NOT_FOR_TARGET';
    end if;
  elsif p_student is not null then
    -- Папка 1 на 1: сначала явная (format), затем прежний курс ровно на этого
    -- ученика по тому же предмету. Прежний курс не меняем — только пишем в него.
    select * into c from public.courses
      where created_by = uid and status is distinct from 'archived'
        and student_ids = array[p_student] and coalesce(cardinality(group_ids), 0) = 0
        and subject = v_subject
        and (format = 'individual' or format is null)
      order by (format = 'individual') desc nulls last, updated_at desc
      limit 1 for update;
  else
    select * into c from public.courses
      where created_by = uid and status is distinct from 'archived' and p_group = any(group_ids)
      order by (status = 'published') desc, updated_at desc
      limit 1 for update;
  end if;

  if c.id is null then
    v_created_course := true;
    perform set_config('iskra.course_access_edit', 'on', true);
    insert into public.courses (short_id, kind, title, subject, level, description, status, color, bg,
                                created_by, group_ids, student_ids, format)
    values (
      substr(md5(gen_random_uuid()::text), 1, 10), 'course',
      coalesce(nullif(btrim(v_subject || ' ' || v_level), ''), v_group_name, 'Уроки'),
      coalesce(v_subject, ''), coalesce(v_level, ''), '', 'published',
      coalesce(nullif(v_color, ''), '#B98FFF'), coalesce(nullif(v_bg, ''), '#EFE0FF'),
      uid,
      case when p_group is not null then array[p_group] else '{}'::uuid[] end,
      case when p_student is not null then array[p_student] else '{}'::uuid[] end,
      case when p_student is not null then 'individual' else 'group' end)
    returning * into c;
    -- «Открываются по дате»: урок виден ученику в день занятия (db.ts, by_date).
    insert into public.course_enrollments (course_id, student_id, access_mode, created_by)
      select c.id, s.id::text, 'by_date', uid from public.students s
      where s.id = p_student or (p_group is not null and s.group_id = p_group)
      on conflict (course_id, student_id) do nothing;
    perform set_config('iskra.course_access_edit', coalesce(previous_flag, ''), true);
  end if;

  -- 3. Модуль: последний; у пустого курса — безымянный («Уроки» у ученика).
  select id into v_module from public.course_modules where course_id = c.id
    order by position desc limit 1;
  if v_module is null then
    insert into public.course_modules (course_id, label, position) values (c.id, '', 0)
      returning id into v_module;
  end if;

  -- 4. Урок.
  select coalesce(max(lesson_number) + 1, 0), coalesce(max(position) + 1, 0)
    into v_number, v_position from public.lessons where course_id = c.id;
  select coalesce(max(substr(short_id, length(c.short_id) + 2)::integer) + 1, 0) into v_suffix
    from public.lessons
    where course_id = c.id and short_id like c.short_id || '-%'
      and substr(short_id, length(c.short_id) + 2) ~ '^[0-9]{1,6}$';
  v_short := c.short_id || '-' || v_suffix;
  while exists (select 1 from public.lessons where short_id = v_short) loop
    v_suffix := v_suffix + 1;
    v_short := c.short_id || '-' || v_suffix;
  end loop;

  v_start := case when p_time_start is null then null else substr(p_time_start, 1, 5) end;
  v_end := case
    when p_date is null then null
    when p_time_end is not null and substr(p_time_end, 1, 5) > v_start then substr(p_time_end, 1, 5)
    else to_char(v_start::time + interval '60 minutes', 'HH24:MI') end;
  v_minutes := case when v_end is null then null
    else (((extract(epoch from (v_end::time - v_start::time)) / 60)::integer + 1440) % 1440) end;

  insert into public.lessons (course_id, module_id, short_id, title, position, lesson_number, kind,
                              scheduled_date, scheduled_time, scheduled_duration, lesson_sched_manual)
  values (c.id, v_module, v_short, v_title, v_position, v_number, 'lesson',
          case when p_date is null then null else to_char(p_date, 'DD.MM.YYYY') end,
          v_start, v_minutes, p_date is not null)
  returning id into v_lesson;

  -- 5. Календарь.
  if p_schedule is not null then
    update public.schedule_lessons
      set lesson_id = v_lesson, lesson_number = v_number,
          lesson_title = case when v_title <> '' then v_title else lesson_title end
      where id = p_schedule and lesson_id is null
      returning id into v_schedule;
    if v_schedule is null then raise invalid_parameter_value using message = 'ISKRA_SLOT_HAS_LESSON'; end if;
  elsif p_date is not null then
    -- Тот же час у той же цели: пустой слот собираем, занятый — отказ.
    select s.id into v_schedule from public.schedule_lessons s
      where s.date = p_date and substr(s.time_start, 1, 5) = v_start
        and s.status is distinct from 'cancelled'
        and ((p_group is not null and s.group_id = p_group and s.student_id is null)
          or (p_student is not null and s.student_id = p_student))
      order by (s.lesson_id is null) desc
      limit 1 for update;
    if v_schedule is not null then
      update public.schedule_lessons
        set lesson_id = v_lesson, lesson_number = v_number,
            lesson_title = case when v_title <> '' then v_title else lesson_title end
        where id = v_schedule and lesson_id is null
        returning id into v_schedule;
      if v_schedule is null then raise unique_violation using message = 'ISKRA_SLOT_TAKEN'; end if;
    else
      insert into public.schedule_lessons (lesson_id, group_id, student_id, node_type, date, time_start,
                                           time_end, subject, lesson_title, lesson_number, status)
      values (v_lesson, p_group, p_student, 'lesson', p_date, v_start, v_end,
              coalesce(nullif(c.subject, ''), v_subject, ''), v_title, v_number, 'upcoming')
      returning id into v_schedule;
    end if;
  end if;

  return jsonb_build_object(
    'course_id', c.id, 'course_short_id', c.short_id, 'course_title', c.title,
    'created_course', v_created_course,
    'lesson_id', v_lesson, 'lesson_short_id', v_short, 'lesson_number', v_number,
    'schedule_id', v_schedule, 'date', p_date, 'time_start', v_start);
end;
$$;
revoke all on function public.lesson_quick_add(uuid, uuid, date, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.lesson_quick_add(uuid, uuid, date, text, text, text, uuid, uuid) to authenticated;

-- ── «Расписать до…»: серия уроков по дням недели ─────────────────────────────
-- p_weekdays — ISO-дни (1 = пн … 7 = вс). Слот, где у цели уже есть урок в это
-- время, пропускается; пустой слот собирается. Всё одной транзакцией: либо вся
-- серия, либо ничего. Не больше 60 уроков и 200 дней за раз.
create or replace function public.lesson_series_add(
  p_group uuid default null,
  p_student uuid default null,
  p_weekdays integer[] default null,
  p_time_start text default null,
  p_time_end text default null,
  p_from date default null,
  p_until date default null,
  p_course uuid default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d date;
  v_course uuid := p_course;
  v_start text := substr(coalesce(p_time_start, ''), 1, 5);
  r jsonb;
  items jsonb := '[]'::jsonb;
  skipped integer := 0;
  first_result jsonb;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'forbidden'; end if;
  if p_weekdays is null or cardinality(p_weekdays) = 0
     or exists (select 1 from unnest(p_weekdays) w where w not between 1 and 7) then
    raise invalid_parameter_value using message = 'ISKRA_WEEKDAYS_REQUIRED';
  end if;
  if p_from is null or p_until is null or p_until < p_from or p_until - p_from > 200 then
    raise invalid_parameter_value using message = 'ISKRA_RANGE_INVALID';
  end if;
  d := p_from;
  while d <= p_until loop
    if extract(isodow from d)::integer = any(p_weekdays) then
      if exists (
        select 1 from public.schedule_lessons s
        where s.date = d and substr(s.time_start, 1, 5) = v_start and s.lesson_id is not null
          and s.status is distinct from 'cancelled'
          and ((p_group is not null and s.group_id = p_group and s.student_id is null)
            or (p_student is not null and s.student_id = p_student))
      ) then
        skipped := skipped + 1;
      else
        r := public.lesson_quick_add(p_group, p_student, d, p_time_start, p_time_end, null, v_course, null);
        v_course := (r->>'course_id')::uuid;
        if first_result is null then first_result := r; end if;
        items := items || jsonb_build_array(r);
        if jsonb_array_length(items) > 60 then
          raise invalid_parameter_value using message = 'ISKRA_SERIES_TOO_LONG';
        end if;
      end if;
    end if;
    d := d + 1;
  end loop;
  return jsonb_build_object(
    'created', jsonb_array_length(items), 'skipped', skipped,
    'course_id', coalesce(first_result->'course_id', to_jsonb(v_course)),
    'course_title', first_result->'course_title',
    'created_course', coalesce((first_result->>'created_course')::boolean, false),
    'first_schedule_id', first_result->'schedule_id',
    'items', items);
end;
$$;
revoke all on function public.lesson_series_add(uuid, uuid, integer[], text, text, date, date, uuid) from public, anon;
grant execute on function public.lesson_series_add(uuid, uuid, integer[], text, text, date, date, uuid) to authenticated;
