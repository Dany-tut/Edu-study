-- Сообщение учителя из Тестли ученику Искры — ботом Искры, живой карточкой Искры.
--
-- Учитель в Тестли жмёт «Написать» в работе ученика. Если работа пришла из Искры
-- (личная ссылка, ключ 'iskra:<auth id ученика>'), Тестли не пишет своим ботом, а
-- зовёт функцию testly-tg: та кладёт строку в tg_outbox (event 'teacher'), и её
-- доставляет tg-notify, как любое уведомление Искры. Карточка — та же, что у этой
-- домашки: новое сообщение заменяет «Домашку проверили», дублей в чате нет.
--
-- «👍 Прочитано» в карточке: callback tl|rd|<id сообщения Тестли> → tg-webhook →
-- tg_testly_read (чат действительно получил это сообщение) → функция iskra в Тестли.
--
-- Только добавления: новые функции, таблицы не меняются.

-- Карточка ученика для учителя: auth id ученика + почта учителя в Искре (почта
-- подключения Тестли). Без почты — любая карточка этого аккаунта. Сначала та,
-- в чьей домашке стоит этот тест, потом с живой привязкой бота.
create or replace function iskra_private.tg_testly_student(p_auth uuid, p_email text, p_test text)
returns table(student_id uuid, lesson_ref text, chat_id bigint, blocked boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select s.id from students s
     where s.auth_user_id = p_auth
       and (nullif(btrim(coalesce(p_email, '')), '') is null or exists (
         select 1 from auth.users u
          where u.id = iskra_private.reminders_teacher_of(s.id) and lower(u.email) = lower(btrim(p_email))))
  ), work as (
    select lp.student_id, lp.lesson_ref, lp.updated_at
      from lesson_progress lp
     where lp.student_id in (select id from mine)
       and coalesce(p_test, '') <> ''
       and lp.attachments -> 'rows' @> jsonb_build_array(jsonb_build_object('testly', jsonb_build_object('testId', p_test)))
  )
  select m.id, w.lesson_ref, l.chat_id, l.blocked_at is not null
    from mine m
    left join lateral (select w.lesson_ref from work w where w.student_id = m.id
                        order by w.updated_at desc nulls last limit 1) w on true
    left join student_tg_links l on l.student_id = m.id
   order by (w.lesson_ref is not null) desc, (l.chat_id is not null and l.blocked_at is null) desc
   limit 1
$$;
revoke all on function iskra_private.tg_testly_student(uuid, text, text) from public, anon, authenticated;

-- Подключён ли ученик к боту Искры.
create or replace function public.tg_testly_state(p_auth uuid, p_email text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select * into r from iskra_private.tg_testly_student(p_auth, p_email, null);
  if not found then return jsonb_build_object('student', false, 'linked', false, 'blocked', false); end if;
  return jsonb_build_object('student', true,
    'linked', r.chat_id is not null and not r.blocked,
    'blocked', r.chat_id is not null and r.blocked);
end; $$;
revoke all on function public.tg_testly_state(uuid, text) from public, anon, authenticated;
grant execute on function public.tg_testly_state(uuid, text) to service_role;

-- Сообщение в очередь бота Искры. Повтор с тем же p_msg ничего не добавляет.
-- Ответ: queued · unlinked (ждём, пока ученик подключит бота) · blocked · no_student.
create or replace function public.tg_testly_message(p_auth uuid, p_email text, p_test text, p_msg uuid,
  p_kind text, p_title text, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; e record; v_link jsonb; v_id uuid; v_key text; v_hw uuid;
begin
  if p_kind not in ('result', 'progress', 'question') then raise exception 'bad kind'; end if;
  select o.id into v_id from tg_outbox o where o.dedupe_key = 'tl:' || p_msg;
  if v_id is not null then return jsonb_build_object('state', 'queued', 'id', v_id); end if;
  select * into r from iskra_private.tg_testly_student(p_auth, p_email, p_test);
  if not found then return jsonb_build_object('state', 'no_student'); end if;
  if r.chat_id is null then return jsonb_build_object('state', 'unlinked'); end if;
  if r.blocked then return jsonb_build_object('state', 'blocked'); end if;
  v_link := jsonb_build_object('page', 'home', 'testlyMessageId', p_msg, 'kind', p_kind);
  -- Прогресс — про все работы, это не карточка одной домашки.
  if p_kind <> 'progress' and r.lesson_ref is not null then
    v_link := v_link || jsonb_build_object('lessonRef', r.lesson_ref);
    select * into e from iskra_private.tg_card_entity(r.student_id, v_link, 'teacher');
    v_key := e.entity_key; v_hw := e.homework_id;
  end if;
  insert into tg_outbox (student_id, event, entity_key, homework_id, lesson_ref, title, body, link, dedupe_key, due_at)
  values (r.student_id, 'teacher', v_key, v_hw,
          case when p_kind <> 'progress' then r.lesson_ref end,
          left(coalesce(p_title, ''), 200), left(coalesce(p_body, ''), 900), v_link, 'tl:' || p_msg, now())
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return jsonb_build_object('state', 'queued', 'id', v_id);
end; $$;
revoke all on function public.tg_testly_message(uuid, text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.tg_testly_message(uuid, text, text, uuid, text, text, text) to service_role;

-- Приглашение в бот Искры для ученика, который ещё не подключён: код self=true
-- связывает все карточки его аккаунта, как ссылка из «Профиль → Настройки».
create or replace function public.tg_testly_invite(p_auth uuid, p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; v_code text; v_exp timestamptz := now() + interval '14 days';
begin
  select * into r from iskra_private.tg_testly_student(p_auth, p_email, null);
  if not found then return jsonb_build_object('error', 'no_student'); end if;
  delete from tg_link_codes c where c.student_id = r.student_id and c.used_at is null and c.self;
  v_code := replace(gen_random_uuid()::text, '-', '');
  insert into tg_link_codes (code, student_id, created_by, expires_at, self)
  values (v_code, r.student_id, iskra_private.reminders_teacher_of(r.student_id), v_exp, true);
  return jsonb_build_object('code', v_code, 'expires', v_exp);
end; $$;
revoke all on function public.tg_testly_invite(uuid, text) from public, anon, authenticated;
grant execute on function public.tg_testly_invite(uuid, text) to service_role;

-- «👍 Прочитано»: нажал тот, кому ушло это сообщение.
create or replace function public.tg_testly_read(p_chat bigint, p_msg uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from tg_outbox o join student_tg_links l on l.student_id = o.student_id
                  where o.dedupe_key = 'tl:' || p_msg and o.status = 'sent' and l.chat_id = p_chat) then
    return false;
  end if;
  update student_tg_links set last_tap_at = now() where chat_id = p_chat;
  return true;
end; $$;
revoke all on function public.tg_testly_read(bigint, uuid) from public, anon, authenticated;
grant execute on function public.tg_testly_read(bigint, uuid) to service_role;
