-- Variant A: stable cards per student and work; submissions edit silently.
-- Additive schema only. Existing student links/preferences/progress stay intact.
alter table public.tg_outbox add column if not exists delivery_chat_id bigint;
create index if not exists tg_outbox_sending_student_idx on public.tg_outbox(student_id) where status = 'sending';
create index if not exists tg_cards_student_ref_idx on public.tg_cards(student_id, lesson_ref);

-- A homework and its lesson are different cards. Every work state shares one key.
create or replace function iskra_private.tg_card_entity(p_student uuid, p_link jsonb, p_event text)
returns table(entity_key text, homework_id uuid, lesson_ref text)
language plpgsql stable security definer set search_path = public as $$
declare e record; v_ref text; v_hw uuid; v_key text;
begin
  select * into e from iskra_private.tg_entity(p_link);
  v_hw := e.homework_id; v_ref := e.lesson_ref;
  if v_hw is not null and v_ref is null then
    select coalesce(l.short_id, 'hw-' || h.id::text) into v_ref
      from homework h left join lessons l on l.id = h.lesson_id where h.id = v_hw;
  end if;
  if v_ref is not null and p_event not in ('lesson', 'moved') then
    -- Preserve a previously delivered key on upgrades, including teacher-issued homework.
    select k.entity_key, coalesce(v_hw,k.homework_id) into v_key,v_hw
      from tg_cards k where k.student_id=p_student and k.lesson_ref=v_ref
        and k.state in ('assigned','submitted','graded','returned','reminder')
      order by k.updated_at desc limit 1;
    if v_key is null then
      v_hw := e.homework_id;
      v_key := 'work:' || p_student || ':' || v_ref;
    end if;
  elsif v_ref is not null then v_key := 'lesson:' || p_student || ':' || v_ref;
  elsif e.entity_key is not null then v_key := p_student || ':' || e.entity_key;
  end if;
  return query select v_key, v_hw, v_ref;
end; $$;
revoke all on function iskra_private.tg_card_entity(uuid,jsonb,text) from public,anon,authenticated;

create or replace function iskra_private.tg_from_notification()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_event text; v_pref text; l record; e record; v_due timestamptz := now();
begin
  if new.recipient_role is distinct from 'student' then return new; end if;
  -- Progress itself supplies submitted/graded/returned, preserving extra/hard refs.
  v_event := case new.type when 'homework_assigned' then 'assigned'
    when 'lesson_unlocked' then 'lesson' when 'lesson_moved' then 'moved'
    when 'lesson_cancelled' then 'moved' when 'course_nudge' then 'nudge' end;
  if v_event is null then return new; end if;
  v_pref := case when v_event in ('lesson','moved') then 'lessons' when v_event='nudge' then 'reminders' else 'homework' end;
  select * into l from student_tg_links where student_id=new.recipient_id and blocked_at is null;
  if not found or not iskra_private.tg_pref_on(l.prefs,v_pref) then return new; end if;
  select * into e from iskra_private.tg_card_entity(new.recipient_id,coalesce(new.link,'{}'::jsonb),v_event);
  if v_event='assigned' then v_due:=now()+interval '2 minutes'; end if;
  insert into tg_outbox(student_id,event,entity_key,homework_id,lesson_ref,title,body,link,dedupe_key,due_at,notification_id)
  values(new.recipient_id,v_event,case when v_event='nudge' then null else e.entity_key end,
    e.homework_id,e.lesson_ref,coalesce(new.title,''),coalesce(new.body,''),coalesce(new.link,'{}'::jsonb),
    'n:'||new.id,iskra_private.tg_quiet(v_due),new.id)
  on conflict(dedupe_key) do nothing;
  return new;
end; $$;
revoke all on function iskra_private.tg_from_notification() from public,anon,authenticated;

create or replace function iskra_private.tg_from_progress()
returns trigger language plpgsql security definer set search_path = public as $$
declare l record; e record; v_event text; v_title text; v_body text; v_name text; v_link jsonb;
begin
  if new.status not in ('submitted','completed','returned') then return new; end if;
  if tg_op='UPDATE' and new.status is not distinct from old.status
    and (new.status<>'completed' or new.score is not distinct from old.score) then return new; end if;
  select * into l from student_tg_links where student_id=new.student_id and blocked_at is null;
  if not found or not iskra_private.tg_pref_on(l.prefs,'homework') then return new; end if;
  v_event:=case new.status when 'submitted' then 'submitted' when 'completed' then 'graded' else 'returned' end;
  v_link:=jsonb_build_object('page','home','lessonRef',new.lesson_ref);
  select * into e from iskra_private.tg_card_entity(new.student_id,v_link,v_event);
  select lesson.title into v_name from lessons lesson
    where lesson.short_id=split_part(regexp_replace(new.lesson_ref,'-hard$',''),'~',1) limit 1;
  if v_name is null and new.lesson_ref ~ '^hw-[0-9a-f-]{36}(-hard)?$' then
    select h.title into v_name from homework h where h.id::text=substr(regexp_replace(new.lesson_ref,'-hard$',''),4);
  end if;
  v_title:=coalesce(nullif(v_name,''),'Домашняя работа');
  v_body:=v_title || E'\n' || case v_event
    when 'submitted' then 'Работа сдана. Преподаватель проверит её и оставит комментарий.'
    when 'graded' then case when coalesce(new.score,0)>0 then 'Оценка: '||new.score||'.' else 'Работа принята.' end
    else 'Исправь работу и отправь снова. Комментарий преподавателя — в Искре.' end;
  insert into tg_outbox(student_id,event,entity_key,homework_id,lesson_ref,title,body,link,due_at,sound)
  values(new.student_id,v_event,e.entity_key,e.homework_id,new.lesson_ref,v_title,v_body,v_link,
    iskra_private.tg_quiet(now()),v_event<>'submitted');
  -- Cancel outstanding reminders in the same transaction as submission/review.
  if v_event in ('submitted','graded') then
    update tg_outbox o set status='cancelled',error='homework_done',updated_at=now()
      where o.student_id=new.student_id and o.lesson_ref=new.lesson_ref and o.event='reminder' and o.status='queued';
  end if;
  return new;
end; $$;
revoke all on function iskra_private.tg_from_progress() from public,anon,authenticated;
create trigger tg_live_card_progress after insert or update of status,score on public.lesson_progress
  for each row execute function iskra_private.tg_from_progress();

create or replace function iskra_private.tg_stale(o public.tg_outbox)
returns text language plpgsql stable security definer set search_path = public as $$
declare l record; v_status text; v_pref text;
begin
  select * into l from student_tg_links where student_id=o.student_id;
  if not found then return 'unlinked'; end if;
  if l.blocked_at is not null then return 'blocked'; end if;
  if o.delivery_chat_id is not null and o.delivery_chat_id<>l.chat_id then return 'link_changed'; end if;
  v_pref:=case when o.event in ('lesson','moved') then 'lessons'
    when o.event in ('reminder','nudge') then 'reminders' else 'homework' end;
  if o.event<>'test' and not iskra_private.tg_pref_on(l.prefs,v_pref) then return 'pref_off'; end if;
  if o.lesson_ref is not null then
    select lp.status into v_status from lesson_progress lp where lp.student_id=o.student_id and lp.lesson_ref=o.lesson_ref;
    if o.event in ('assigned','reminder') and v_status in ('submitted','completed') then return 'homework_done'; end if;
    if (o.event='submitted' and v_status is distinct from 'submitted')
      or (o.event='graded' and v_status is distinct from 'completed')
      or (o.event='returned' and v_status is distinct from 'returned') then return 'state_changed'; end if;
  end if;
  if o.event='reminder' and o.homework_id is not null
    and not iskra_private.tg_hw_open(o.student_id,o.homework_id) then return 'homework_done'; end if;
  if o.event='reminder' and o.homework_id is null and v_status is distinct from 'returned' then return 'homework_done'; end if;
  return null;
end; $$;
revoke all on function iskra_private.tg_stale(public.tg_outbox) from public,anon,authenticated;

create or replace function public.tg_notify_claim(p_limit integer default 50)
returns table(id uuid,student_id uuid,chat_id bigint,event text,entity_key text,
  homework_id uuid,lesson_ref text,title text,body text,link jsonb,
  card_message_id bigint,card_sent_at timestamptz,card_has_photo boolean,card_state text,sounds_today integer)
language plpgsql security definer set search_path = public as $$
begin
  -- Serialize claim transactions. Durable 'sending' leases protect the network phase.
  if not pg_try_advisory_xact_lock(hashtext('iskra.tg_notify_claim')) then return; end if;
  update tg_outbox o set status='cancelled',error=iskra_private.tg_stale(o),updated_at=now()
    where o.status='queued' and o.due_at<=now() and iskra_private.tg_stale(o) is not null;
  update tg_outbox o set due_at=iskra_private.tg_quiet(now())
    where o.status='queued' and o.due_at<=now() and iskra_private.tg_quiet(now())>now();
  return query
  with c as (
    select o.id,l.chat_id from tg_outbox o join student_tg_links l on l.student_id=o.student_id
    where o.status='queued' and o.due_at<=now()
      and not exists(select 1 from tg_outbox busy join student_tg_links bl on bl.student_id=busy.student_id
        where bl.chat_id=l.chat_id and busy.status='sending')
      and not exists(select 1 from tg_outbox earlier join student_tg_links el on el.student_id=earlier.student_id
        where el.chat_id=l.chat_id and earlier.status='queued' and earlier.due_at<=now()
          and (earlier.due_at,earlier.created_at,earlier.id)<(o.due_at,o.created_at,o.id))
    order by o.due_at,o.created_at,o.id limit greatest(1,least(p_limit,30)) for update of o skip locked
  ), u as (
    update tg_outbox o set status='sending',attempts=o.attempts+1,updated_at=now(),delivery_chat_id=c.chat_id
      from c where o.id=c.id returning o.*
  )
  select u.id,u.student_id,l.chat_id,u.event,u.entity_key,u.homework_id,u.lesson_ref,u.title,u.body,u.link,
    k.message_id,k.sent_at,k.has_photo,k.state,
    (select count(*)::integer from tg_outbox x where x.status='sent' and x.sound
      and coalesce(x.delivery_chat_id,(select y.chat_id from student_tg_links y where y.student_id=x.student_id))=l.chat_id
      and x.sent_at>(date_trunc('day',now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow'))
  from u join student_tg_links l on l.student_id=u.student_id
    left join tg_cards k on k.chat_id=l.chat_id and k.entity_key=u.entity_key and k.student_id=u.student_id;
end; $$;
revoke all on function public.tg_notify_claim(integer) from public,anon,authenticated;
grant execute on function public.tg_notify_claim(integer) to service_role;

create or replace function public.tg_notify_ready(p_id uuid,p_chat bigint)
returns boolean language plpgsql security definer set search_path = public as $$
declare o public.tg_outbox; reason text;
begin
  select * into o from tg_outbox where id=p_id for update;
  if not found or o.status<>'sending' or o.delivery_chat_id is distinct from p_chat then return false; end if;
  reason:=iskra_private.tg_stale(o);
  if reason is not null then
    update tg_outbox set status='cancelled',error=reason,updated_at=now() where id=p_id;
    return false;
  end if;
  return true;
end; $$;
revoke all on function public.tg_notify_ready(uuid,bigint) from public,anon,authenticated;
grant execute on function public.tg_notify_ready(uuid,bigint) to service_role;

create or replace function public.tg_notify_finish(p_id uuid,p_chat bigint,p_ok boolean,
  p_message_id bigint default null,p_has_photo boolean default true,p_sound boolean default true,
  p_error text default null,p_blocked boolean default false,p_retry boolean default false,p_retry_after integer default 120)
returns boolean language plpgsql security definer set search_path = public as $$
declare o public.tg_outbox; v_current bigint; v_id bigint:=p_message_id;
begin
  select * into o from tg_outbox where id=p_id for update;
  if not found or o.status<>'sending' or o.delivery_chat_id is distinct from p_chat then return false; end if;
  select l.chat_id into v_current from student_tg_links l where l.student_id=o.student_id for update;
  if v_current is distinct from p_chat then
    update tg_outbox set status='cancelled',error='link_changed',updated_at=now() where id=p_id;
    return false;
  end if;
  -- Editing does not reset the original Telegram send date (48-hour delete limit).
  if exists(select 1 from tg_cards k where k.chat_id=p_chat and k.entity_key=o.entity_key and k.message_id=p_message_id) then v_id:=null; end if;
  perform public.tg_notify_mark(p_id,p_ok,v_id,p_has_photo,p_sound,p_error,p_blocked,p_retry,p_retry_after);
  return true;
end; $$;
revoke all on function public.tg_notify_finish(uuid,bigint,boolean,bigint,boolean,boolean,text,boolean,boolean,integer) from public,anon,authenticated;
grant execute on function public.tg_notify_finish(uuid,bigint,boolean,bigint,boolean,boolean,text,boolean,boolean,integer) to service_role;

-- Short callbacks reference an outbox UUID; long lesson/extra refs never exceed Telegram's 64-byte limit.
create or replace function public.tg_snooze(p_chat bigint,p_entity text,p_mode text)
returns text language plpgsql security definer set search_path = public as $$
declare k record; v_at timestamptz; v_local timestamp:=now() at time zone 'Europe/Moscow'; v_key text:=p_entity;
begin
  if p_entity like 'q:%' then
    select o.entity_key into v_key from tg_outbox o join student_tg_links l on l.student_id=o.student_id
      where o.id::text=substr(p_entity,3) and l.chat_id=p_chat and l.blocked_at is null and o.status='sent';
  end if;
  select c.* into k from tg_cards c join student_tg_links l on l.student_id=c.student_id and l.chat_id=c.chat_id
    where c.chat_id=p_chat and c.entity_key=v_key and l.blocked_at is null
      and iskra_private.tg_pref_on(l.prefs,'reminders') and c.state in ('assigned','reminder','returned');
  if not found then return 'Это задание уже не актуально'; end if;
  if exists(select 1 from lesson_progress lp where lp.student_id=k.student_id and lp.lesson_ref=k.lesson_ref
    and lp.status in ('submitted','completed')) then return 'Работа уже сдана'; end if;
  update student_tg_links set last_tap_at=now() where chat_id=p_chat;
  if p_mode='18' then
    v_at:=case when v_local::time<time '17:55' then (v_local::date+time '18:00') at time zone 'Europe/Moscow'
      else ((v_local::date+1)+time '18:00') at time zone 'Europe/Moscow' end;
  else v_at:=iskra_private.tg_quiet(now()+interval '3 hours'); end if;
  insert into tg_outbox(student_id,event,entity_key,homework_id,lesson_ref,title,body,link,dedupe_key,due_at)
  values(k.student_id,'reminder',k.entity_key,k.homework_id,k.lesson_ref,k.title,k.body,k.link,
    's:'||k.student_id||':'||k.entity_key||':'||to_char(v_at at time zone 'Europe/Moscow','YYYYMMDDHH24MI'),v_at)
  on conflict(dedupe_key) do nothing;
  return 'Напомню '||case when (v_at at time zone 'Europe/Moscow')::date=v_local::date then 'сегодня' else 'завтра' end
    ||' в '||to_char(v_at at time zone 'Europe/Moscow','HH24:MI');
end; $$;
revoke all on function public.tg_snooze(bigint,text,text) from public,anon,authenticated;
grant execute on function public.tg_snooze(bigint,text,text) to service_role;
