-- Сообщение учителя из Тестли: ученика Искры ищем по всем его карточкам. Карточка учителя
-- с почтой подключения Тестли — первой, но если её нет (почта в Искре другая, ученик в группе
-- другого учителя), берём любую карточку аккаунта, а не говорим «ученика нет».
-- Иначе Тестли решит, что связки с Искрой нет, и напишет своим ботом.
-- Только замена функции из 20261217150000, данные не меняются.
create or replace function iskra_private.tg_testly_student(p_auth uuid, p_email text, p_test text)
returns table(student_id uuid, lesson_ref text, chat_id bigint, blocked boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select s.id,
           (nullif(btrim(coalesce(p_email, '')), '') is not null and exists (
             select 1 from auth.users u
              where u.id = iskra_private.reminders_teacher_of(s.id) and lower(u.email) = lower(btrim(p_email)))) as own
      from students s
     where s.auth_user_id = p_auth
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
   order by (w.lesson_ref is not null) desc, m.own desc, (l.chat_id is not null and l.blocked_at is null) desc
   limit 1
$$;
revoke all on function iskra_private.tg_testly_student(uuid, text, text) from public, anon, authenticated;
