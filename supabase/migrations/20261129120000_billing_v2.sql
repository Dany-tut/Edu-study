-- Финансы v2: тариф ученика-предмета (абонемент / разовые), ручные операции,
-- переносы «требуют решения», расчёт долга и трека на сервере.
-- Спека: docs/finance-billing-spec.md. Решения Дани от 29.11.2026.
--
-- Пользовательские строки здесь не удаляются и не перезаписываются: только новые
-- колонки (null = «оплата не настроена»), новые таблицы и функции. Старый
-- счётчик lesson_balance перестаёт меняться у учеников с настроенным тарифом.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ── 1. Тариф на строке ученика (одна строка = ученик в предмете) ─────────────
alter table public.students
  add column if not exists billing_kind text,
  add column if not exists billing_amount integer,
  add column if not exists billing_lessons integer,
  add column if not exists billing_period_weeks integer,
  add column if not exists billing_start date,
  add column if not exists billing_miss text not null default 'burn',
  add column if not exists billing_rec_counts boolean not null default true,
  add column if not exists billing_carry boolean not null default false,
  add column if not exists billing_extra text not null default 'free';
do $c$ begin
  if not exists(select 1 from pg_constraint where conname='students_billing_check') then
    alter table public.students add constraint students_billing_check check (
      (billing_kind is null or billing_kind in ('subscription','per_lesson'))
      and (billing_amount is null or billing_amount between 1 and 10000000)
      and (billing_lessons is null or billing_lessons between 1 and 200)
      and (billing_period_weeks is null or billing_period_weeks between 1 and 52)
      and billing_miss in ('burn','makeup','free')
      and billing_extra in ('free','charge')
      and (billing_kind is null or (billing_amount is not null and billing_start is not null))
      and (billing_kind is distinct from 'subscription' or billing_lessons is not null));
  end if;
end $c$;

-- ── 2. Ручные операции: долг в рублях и отработки в уроках ─────────────────
create table if not exists public.billing_adjustments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  kind text not null check (kind in ('debt','makeup')),
  amount integer not null default 0 check (abs(amount) <= 10000000),
  lessons integer not null default 0 check (abs(lessons) <= 200),
  note text check (note is null or length(note) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists billing_adjustments_student_idx on public.billing_adjustments(student_id);
alter table public.billing_adjustments enable row level security;
drop policy if exists billing_adjustments_owner on public.billing_adjustments;
create policy billing_adjustments_owner on public.billing_adjustments for select to authenticated
  using (exists(select 1 from public.students s where s.id = student_id
    and (s.created_by = (select auth.uid()) or (select public.is_admin()))));

-- ── 3. Переносы уроков, которые учитель должен разобрать ────────────────────
create table if not exists public.schedule_moves (
  id uuid primary key default gen_random_uuid(),
  schedule_lesson_id uuid not null references public.schedule_lessons(id) on delete cascade,
  old_date date not null,
  new_date date not null,
  decision text check (decision is null or decision in ('same','makeup','burn')),
  decided_at timestamptz,
  decided_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists schedule_moves_pending_uq on public.schedule_moves(schedule_lesson_id) where decision is null;
alter table public.schedule_moves enable row level security;
drop policy if exists schedule_moves_owner on public.schedule_moves;
create policy schedule_moves_owner on public.schedule_moves for select to authenticated
  using (exists(select 1 from public.schedule_lessons sl
    left join public.groups g on g.id = sl.group_id
    left join public.students s on s.id = sl.student_id
    where sl.id = schedule_lesson_id
      and (g.created_by = (select auth.uid()) or s.created_by = (select auth.uid()) or (select public.is_admin()))));

-- Ученики, которых касается строка расписания (индивидуальная или вся группа).
create or replace function iskra_private.schedule_row_students(p_row uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select s.id from public.schedule_lessons sl join public.students s
    on (sl.student_id is not null and s.id = sl.student_id)
    or (sl.student_id is null and sl.group_id is not null and s.group_id = sl.group_id)
  where sl.id = p_row;
$$;
revoke all on function iskra_private.schedule_row_students(uuid) from public, anon, authenticated;

-- Дата урока поменялась: отметка едет вместе с занятием, а настоящий перенос
-- (через schedule_move_tracked) попадает в «Требует решения».
create or replace function public.schedule_track_move()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_teacher uuid;
begin
  if new.date is not distinct from old.date then return new; end if;
  update public.lesson_attendance a set lesson_date = new.date
   where a.schedule_lesson_id = new.id and a.lesson_date = old.date
     and not exists(select 1 from public.lesson_attendance b
                    where b.student_id = a.student_id and b.lesson_date = new.date);
  update public.schedule_moves set new_date = new.date
   where schedule_lesson_id = new.id and decision is null;
  delete from public.schedule_moves
   where schedule_lesson_id = new.id and decision is null and old_date = new_date;
  if current_setting('iskra.schedule_move', true) = 'on'
     and new.status is distinct from 'cancelled'
     and not exists(select 1 from public.schedule_moves where schedule_lesson_id = new.id and decision is null)
     and exists(select 1 from iskra_private.schedule_row_students(new.id) x
                join public.students s on s.id = x where s.billing_kind is not null) then
    insert into public.schedule_moves(schedule_lesson_id, old_date, new_date) values (new.id, old.date, new.date);
    select coalesce(g.created_by, s.created_by) into v_teacher from public.schedule_lessons sl
      left join public.groups g on g.id = sl.group_id left join public.students s on s.id = sl.student_id
     where sl.id = new.id;
    if v_teacher is not null and not exists(select 1 from public.notifications n
         where n.recipient_id = v_teacher and n.type = 'payment_due' and n.link->>'moveLesson' = new.id::text
           and n.created_at > now() - interval '1 hour') then
      insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
      values (v_teacher, 'teacher', 'payment_due', 'Перенос урока — как считать?',
              coalesce(new.lesson_title, 'Урок') || ' · ' || to_char(old.date, 'DD.MM') || ' → ' || to_char(new.date, 'DD.MM') || '. Решите в «Финансах».',
              jsonb_build_object('page', 'teacher/finances', 'moveLesson', new.id));
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.schedule_track_move() from public, anon, authenticated;
drop trigger if exists trg_schedule_track_move on public.schedule_lessons;
create trigger trg_schedule_track_move after update of date on public.schedule_lessons
for each row execute function public.schedule_track_move();

-- Перенос из интерфейса: тот же schedule_move, но с пометкой «это перенос».
create or replace function public.schedule_move_tracked(p_id uuid, p_date date, p_time text default null, p_notify boolean default true)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform set_config('iskra.schedule_move', 'on', true);
  return public.schedule_move(p_id, p_date, p_time, p_notify);
end;
$$;
revoke all on function public.schedule_move_tracked(uuid, date, text, boolean) from public, anon;
grant execute on function public.schedule_move_tracked(uuid, date, text, boolean) to authenticated;

-- ── 4. Старый счётчик не трогает учеников с тарифом ────────────────────────
create or replace function public.sync_prepaid_lesson_balance()
returns trigger language plpgsql security invoker set search_path = '' as $function$
declare
  old_student uuid; new_student uuid;
  old_credit integer := 0; new_credit integer := 0;
begin
  if tg_op <> 'INSERT' then
    old_student := old.student_id;
    if tg_table_name='payments' then old_credit:=old.lessons_paid;
    else old_credit:=case when old.present and coalesce(old.source,'live')='live' then -1 else 0 end; end if;
  end if;
  if tg_op <> 'DELETE' then
    new_student := new.student_id;
    if tg_table_name='payments' then new_credit:=new.lessons_paid;
    else new_credit:=case when new.present and coalesce(new.source,'live')='live' then -1 else 0 end; end if;
  end if;
  perform 1 from public.students s where s.id in (old_student,new_student) order by s.id for update;
  update public.students s set lesson_balance=s.lesson_balance
    +case when s.id=new_student then new_credit else 0 end
    -case when s.id=old_student then old_credit else 0 end
  where s.id in (old_student,new_student)
    and s.billing_kind is null
    and (case when s.id=new_student then new_credit else 0 end
       -case when s.id=old_student then old_credit else 0 end) <> 0;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;
revoke all on function public.sync_prepaid_lesson_balance() from public,anon,authenticated;

create or replace function public.notify_on_lesson_balance_low()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_teacher uuid;
begin
  if new.billing_kind is not null then return new; end if;
  if new.lesson_balance is not distinct from old.lesson_balance then return new; end if;
  if not (old.lesson_balance > 1 and new.lesson_balance <= 1)
     and not (old.lesson_balance > 0 and new.lesson_balance <= 0) then return new; end if;
  if not exists (select 1 from public.payments p where p.student_id = new.id) then return new; end if;
  v_teacher := public.student_teacher_id(new.id);
  if v_teacher is null then return new; end if;
  insert into public.notifications(recipient_id, recipient_role, type, title, body, link)
  values (v_teacher, 'teacher', 'payment_due',
          case when new.lesson_balance <= 0 then 'Оплаченные занятия закончились' else 'Осталось одно оплаченное занятие' end,
          coalesce(new.name, 'Ученик')
            || case when new.lesson_balance < 0 then ' · в долг: ' || abs(new.lesson_balance) || ' зан.' else '' end
            || case when coalesce(new.payment_amount, 0) > 0 then ' · ' || new.payment_amount || ' ₽' else '' end || '.',
          jsonb_build_object('page', 'teacher/groups', 'studentId', new.id));
  return new;
end;
$function$;

-- Платёж ученика с тарифом не стирает дату: её ведёт billing_sync_due.
create or replace function public.clear_payment_due_on_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.students s where s.id = new.student_id and s.billing_kind is not null) then
    perform iskra_private.billing_sync_due(new.student_id);
    return new;
  end if;
  if coalesce(new.lessons_paid, 0) <= 0 and coalesce(new.amount, 0) <= 0 then return new; end if;
  update public.students s set payment_due = null
  where s.id = new.student_id and s.payment_due is not null
    and s.payment_due <= (now() at time zone 'Europe/Moscow')::date + 14;
  return new;
end;
$$;

-- ── 5. Расчёт: деньги, уроки периода, трек ─────────────────────────────────
create or replace function iskra_private.billing_period_start(p_start date, p_weeks integer, k integer)
returns date language sql immutable set search_path = '' as $$
  select case when p_weeks is null then (p_start + make_interval(months => k))::date
              else p_start + 7 * p_weeks * k end;
$$;

create or replace function iskra_private.billing_calc(p_student uuid, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.students;
  today date := (now() at time zone 'Europe/Moscow')::date;
  k integer := 0; last_k integer := 0;
  ps date; pe date; cur_start date; cur_end date;
  held_p integer; miss_p integer; extra_total integer := 0;
  held_total integer := 0; miss_total integer := 0;
  price integer; charged bigint := 0; paid bigint := 0; debt_adj bigint := 0;
  owed integer := 0; covered integer; balance bigint;
  paid_until date; next_due date;
  held_cur integer := 0; miss_cur integer := 0; carry_in integer := 0;
  track jsonb; moves jsonb;
begin
  select * into s from public.students where id = p_student;
  if not found then return null; end if;

  if s.billing_kind = 'subscription' then
    price := greatest(1, round(s.billing_amount::numeric / s.billing_lessons));
    loop
      ps := iskra_private.billing_period_start(s.billing_start, s.billing_period_weeks, k);
      exit when ps > today or k > 600;
      pe := iskra_private.billing_period_start(s.billing_start, s.billing_period_weeks, k + 1) - 1;
      select count(*) filter (where a.present and (a.source <> 'recording' or s.billing_rec_counts)),
             count(*) filter (where a.present = false)
        into held_p, miss_p
        from public.lesson_attendance a where a.student_id = s.id and a.lesson_date between ps and pe;
      held_total := held_total + held_p; miss_total := miss_total + miss_p;
      if s.billing_extra = 'charge' then
        extra_total := extra_total + greatest(0, held_p + case when s.billing_miss = 'burn' then miss_p else 0 end - s.billing_lessons - carry_in);
      end if;
      if s.billing_carry then
        carry_in := greatest(0, s.billing_lessons + carry_in - held_p - case when s.billing_miss = 'burn' then miss_p else 0 end);
      end if;
      last_k := k; k := k + 1;
    end loop;
    charged := (case when s.billing_start <= today then last_k + 1 else 0 end)::bigint * s.billing_amount + extra_total::bigint * price;
    cur_start := iskra_private.billing_period_start(s.billing_start, s.billing_period_weeks, greatest(0, last_k + p_offset));
    cur_end := iskra_private.billing_period_start(s.billing_start, s.billing_period_weeks, greatest(0, last_k + p_offset) + 1) - 1;
  elsif s.billing_kind = 'per_lesson' then
    price := s.billing_amount;
    select count(*) filter (where a.present and (a.source <> 'recording' or s.billing_rec_counts)),
           count(*) filter (where a.present = false)
      into held_total, miss_total
      from public.lesson_attendance a where a.student_id = s.id and a.lesson_date >= s.billing_start;
    charged := (held_total + case when s.billing_miss = 'burn' then miss_total else 0 end)::bigint * price;
  end if;

  if s.billing_kind is null or s.billing_kind = 'per_lesson' then
    cur_start := (date_trunc('month', today) + make_interval(months => p_offset))::date;
    cur_end := (cur_start + interval '1 month')::date - 1;
  end if;

  if s.billing_kind is not null then
    select coalesce(sum(p.amount), 0) into paid from public.payments p
     where p.student_id = s.id and (p.paid_at at time zone 'Europe/Moscow')::date >= s.billing_start;
    select coalesce(sum(b.amount) filter (where b.kind = 'debt'), 0),
           coalesce(sum(b.lessons) filter (where b.kind = 'makeup'), 0)
      into debt_adj, owed from public.billing_adjustments b where b.student_id = s.id;
    owed := owed + case when s.billing_miss = 'makeup' then miss_total else 0 end
      + (select count(*) from public.schedule_moves m
          where m.decision = 'makeup' and s.id in (select iskra_private.schedule_row_students(m.schedule_lesson_id)));
    balance := paid - charged - debt_adj;
    if s.billing_kind = 'subscription' then
      covered := floor(greatest(0, paid - debt_adj - extra_total::bigint * price)::numeric / s.billing_amount);
      next_due := iskra_private.billing_period_start(s.billing_start, s.billing_period_weeks, covered);
      paid_until := case when covered > 0 then next_due - 1 end;
    end if;
  end if;

  select count(*) filter (where a.present and (a.source <> 'recording' or coalesce(s.billing_rec_counts, true))),
         count(*) filter (where a.present = false)
    into held_cur, miss_cur
    from public.lesson_attendance a where a.student_id = s.id and a.lesson_date between cur_start and cur_end;

  select coalesce(jsonb_agg(jsonb_build_object(
      'scheduleId', x.id, 'date', x.date, 'time', x.time_start, 'title', x.lesson_title,
      'moveId', m.id, 'movedFrom', m.old_date,
      'state', case when m.id is not null then 'move'
                    when a.present and a.source = 'recording' then 'rec'
                    when a.present then 'done'
                    when a.present = false then 'miss'
                    when x.date > today then 'next'
                    else 'open' end) order by x.date, x.time_start), '[]'::jsonb)
    into track
    from (select distinct on (sl.date, sl.time_start) sl.id, sl.date, sl.time_start, sl.lesson_title
            from public.schedule_lessons sl
           where sl.status is distinct from 'cancelled' and sl.date between cur_start and cur_end
             and (sl.student_id = s.id or (sl.student_id is null and s.group_id is not null and sl.group_id = s.group_id))
           order by sl.date, sl.time_start, (sl.student_id is null)) x
    left join public.lesson_attendance a on a.student_id = s.id and a.lesson_date = x.date
    left join public.schedule_moves m on m.decision is null and m.new_date = x.date
      and m.schedule_lesson_id in (select sl2.id from public.schedule_lessons sl2
        where sl2.date = x.date and (sl2.student_id = s.id or (sl2.student_id is null and sl2.group_id = s.group_id)));

  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'oldDate', m.old_date, 'newDate', m.new_date,
           'title', sl.lesson_title) order by m.created_at), '[]'::jsonb)
    into moves
    from public.schedule_moves m join public.schedule_lessons sl on sl.id = m.schedule_lesson_id
   where m.decision is null and s.id in (select iskra_private.schedule_row_students(m.schedule_lesson_id));

  return jsonb_build_object(
    'studentId', s.id, 'kind', s.billing_kind, 'amount', s.billing_amount, 'lessons', s.billing_lessons,
    'periodWeeks', s.billing_period_weeks, 'start', s.billing_start, 'miss', s.billing_miss,
    'recCounts', s.billing_rec_counts, 'carry', s.billing_carry, 'extra', s.billing_extra,
    'price', price, 'charged', charged, 'paid', paid, 'debtAdjust', debt_adj,
    'balance', balance, 'debt', greatest(0, -coalesce(balance, 0)),
    'paidUntil', paid_until, 'nextDue', next_due, 'owedLessons', owed,
    'periodStart', cur_start, 'periodEnd', cur_end, 'heldInPeriod', held_cur, 'missedInPeriod', miss_cur,
    'carryIn', carry_in, 'extraLessons', extra_total,
    'track', track, 'pendingMoves', moves);
end;
$$;
revoke all on function iskra_private.billing_calc(uuid, integer) from public, anon, authenticated;

-- Доступ: учитель-владелец (или учитель группы), админ, сам ученик.
create or replace function iskra_private.billing_can(p_student uuid, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.students s left join public.groups g on g.id = s.group_id
    where s.id = p_student and (
      s.created_by = auth.uid() or g.created_by = auth.uid() or public.is_admin()
      or (not p_write and s.auth_user_id = auth.uid())));
$$;
revoke all on function iskra_private.billing_can(uuid, boolean) from public, anon, authenticated;

create or replace function public.billing_overview(p_student uuid default null, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'Нужно войти в кабинет'; end if;
  if p_offset not between -24 and 0 then raise exception 'Неверный период'; end if;
  if p_student is not null then
    if not iskra_private.billing_can(p_student, false) then raise exception 'Нет доступа к оплате ученика'; end if;
    return jsonb_build_array(iskra_private.billing_calc(p_student, p_offset));
  end if;
  select coalesce(jsonb_agg(iskra_private.billing_calc(s.id, 0)), '[]'::jsonb) into res
    from public.students s left join public.groups g on g.id = s.group_id
   where s.created_by = uid or g.created_by = uid;
  return res;
end;
$$;
revoke all on function public.billing_overview(uuid, integer) from public, anon;
grant execute on function public.billing_overview(uuid, integer) to authenticated;

-- Дата и сумма следующей оплаты абонемента — в старые поля, чтобы работали
-- напоминания «Скоро оплата / Сегодня оплата / просрочена» и виджеты.
create or replace function iskra_private.billing_sync_due(p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c jsonb; v_due date; v_amount integer;
begin
  c := iskra_private.billing_calc(p_student, 0);
  if c is null or c->>'kind' is null then return; end if;
  if c->>'kind' = 'subscription' then
    v_due := (c->>'nextDue')::date; v_amount := (c->>'amount')::integer;
  else
    v_due := null; v_amount := nullif((c->>'debt')::integer, 0);
  end if;
  update public.students set payment_due = v_due, payment_amount = v_amount
   where id = p_student and (payment_due is distinct from v_due or payment_amount is distinct from v_amount);
end;
$$;
revoke all on function iskra_private.billing_sync_due(uuid) from public, anon, authenticated;

create or replace function public.billing_set_plan(p_student uuid, p_plan jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_kind text := nullif(p_plan->>'kind', '');
begin
  if not iskra_private.billing_can(p_student, true) then raise exception 'Нет доступа к оплате ученика'; end if;
  update public.students set
    billing_kind = v_kind,
    billing_amount = case when v_kind is null then null else (p_plan->>'amount')::integer end,
    billing_lessons = case when v_kind = 'subscription' then (p_plan->>'lessons')::integer end,
    billing_period_weeks = case when v_kind = 'subscription' then nullif(p_plan->>'periodWeeks', '')::integer end,
    billing_start = case when v_kind is null then null else (p_plan->>'start')::date end,
    billing_miss = coalesce(p_plan->>'miss', billing_miss),
    billing_rec_counts = coalesce((p_plan->>'recCounts')::boolean, billing_rec_counts),
    billing_carry = coalesce((p_plan->>'carry')::boolean, billing_carry),
    billing_extra = coalesce(p_plan->>'extra', billing_extra),
    lesson_balance = case when v_kind is not null and lesson_balance < 0 then 0 else lesson_balance end
  where id = p_student;
  if v_kind is null then
    update public.students set payment_due = null where id = p_student;
  else
    perform iskra_private.billing_sync_due(p_student);
  end if;
  return iskra_private.billing_calc(p_student, 0);
end;
$$;
revoke all on function public.billing_set_plan(uuid, jsonb) from public, anon;
grant execute on function public.billing_set_plan(uuid, jsonb) to authenticated;

create or replace function public.billing_adjust(p_student uuid, p_kind text, p_amount integer default 0, p_lessons integer default 0, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not iskra_private.billing_can(p_student, true) then raise exception 'Нет доступа к оплате ученика'; end if;
  if p_kind not in ('debt','makeup') then raise exception 'Неизвестная операция'; end if;
  if coalesce(p_amount, 0) = 0 and coalesce(p_lessons, 0) = 0 then raise exception 'Укажите сумму или число уроков'; end if;
  insert into public.billing_adjustments(student_id, kind, amount, lessons, note)
  values (p_student, p_kind, coalesce(p_amount, 0), coalesce(p_lessons, 0), nullif(btrim(coalesce(p_note, '')), ''));
  perform iskra_private.billing_sync_due(p_student);
  return iskra_private.billing_calc(p_student, 0);
end;
$$;
revoke all on function public.billing_adjust(uuid, text, integer, integer, text) from public, anon;
grant execute on function public.billing_adjust(uuid, text, integer, integer, text) to authenticated;

create or replace function public.billing_decide_move(p_move uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_row uuid;
begin
  if p_decision not in ('same','makeup','burn') then raise exception 'Неизвестное решение'; end if;
  select schedule_lesson_id into v_row from public.schedule_moves where id = p_move and decision is null for update;
  if not found then return; end if;
  if not exists(select 1 from public.schedule_lessons sl
      left join public.groups g on g.id = sl.group_id left join public.students s on s.id = sl.student_id
      where sl.id = v_row and (g.created_by = auth.uid() or s.created_by = auth.uid() or public.is_admin())) then
    raise exception 'Нет доступа к уроку';
  end if;
  update public.schedule_moves set decision = p_decision, decided_at = now(), decided_by = auth.uid() where id = p_move;
end;
$$;
revoke all on function public.billing_decide_move(uuid, text) from public, anon;
grant execute on function public.billing_decide_move(uuid, text) to authenticated;

-- Каждый день: сроки абонементов сдвигаются на новый период до утренних напоминаний.
create or replace function iskra_private.billing_sync_all()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.students where billing_kind is not null loop
    perform iskra_private.billing_sync_due(r.id);
  end loop;
end;
$$;
revoke all on function iskra_private.billing_sync_all() from public, anon, authenticated;
do $cron$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'billing-sync-daily';
    perform cron.schedule('billing-sync-daily', '50 5 * * *', 'select iskra_private.billing_sync_all()');
  end if;
end $cron$;

-- ── 6. KPI «Финансов»: долг и ожидание из расчёта ──────────────────────────
create or replace function public.teacher_finance_summary(p_teacher_id uuid)
returns table (received bigint, expected bigint, debt bigint, forecast bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_received bigint; v_expected bigint := 0; v_debt bigint := 0; r record; c jsonb;
  month_end date := (date_trunc('month', now() at time zone 'Europe/Moscow') + interval '1 month')::date - 1;
  today date := (now() at time zone 'Europe/Moscow')::date;
begin
  if auth.uid() is null or not (p_teacher_id = auth.uid() or public.is_admin()) then return; end if;
  select coalesce(sum(p.amount), 0) into v_received from public.payments p
   where p.teacher_id = p_teacher_id and date_trunc('month', p.paid_at) = date_trunc('month', now());
  for r in select s.* from public.students s left join public.groups g on g.id = s.group_id
            where s.created_by = p_teacher_id or g.created_by = p_teacher_id loop
    if r.billing_kind is null then
      if r.payment_due >= today and r.payment_due <= month_end then v_expected := v_expected + coalesce(r.payment_amount, 0); end if;
      if r.payment_due < today then v_debt := v_debt + coalesce(r.payment_amount, 0); end if;
    else
      c := iskra_private.billing_calc(r.id, 0);
      v_debt := v_debt + (c->>'debt')::bigint;
      if r.billing_kind = 'subscription' and (c->>'nextDue')::date between today and month_end then
        v_expected := v_expected + r.billing_amount;
      end if;
    end if;
  end loop;
  return query select v_received, v_expected, v_debt, v_received + v_expected;
end;
$$;
revoke all on function public.teacher_finance_summary(uuid) from public, anon;
grant execute on function public.teacher_finance_summary(uuid) to authenticated;
