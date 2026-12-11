-- Keep the old message until the replacement is recorded, then delete only that entity.
-- Additive metadata preserves notification history; no pupil/work data is removed.
alter table public.tg_outbox
  add column retire_message_id bigint,
  add column retire_sent_at timestamptz,
  add column retire_status text check(retire_status in ('queued','sending','done','expired','failed')),
  add column retire_attempts integer not null default 0,
  add column retire_due_at timestamptz,
  add column retire_updated_at timestamptz,
  add column retire_error text;
create index tg_outbox_retirement_due on public.tg_outbox(retire_due_at)
  where retire_status in ('queued','sending');

create or replace function public.tg_notify_finish(p_id uuid,p_chat bigint,p_ok boolean,
  p_message_id bigint default null,p_has_photo boolean default true,p_sound boolean default true,
  p_error text default null,p_blocked boolean default false,p_retry boolean default false,p_retry_after integer default 120)
returns boolean language plpgsql security definer set search_path = public as $$
declare o public.tg_outbox; v_current bigint; v_id bigint:=p_message_id; k public.tg_cards;
begin
  select * into o from tg_outbox where id=p_id for update;
  if not found or o.status<>'sending' or o.delivery_chat_id is distinct from p_chat then return false; end if;
  select l.chat_id into v_current from student_tg_links l where l.student_id=o.student_id for update;
  if v_current is distinct from p_chat then
    update tg_outbox set status='cancelled',error='link_changed',updated_at=now() where id=p_id;
    return false;
  end if;
  select * into k from tg_cards c where c.chat_id=p_chat and c.entity_key=o.entity_key and c.student_id=o.student_id for update;
  if k.message_id=p_message_id then v_id:=null; end if;
  if p_ok and p_message_id is not null and k.message_id is not null and k.message_id<>p_message_id then
    update tg_outbox set retire_message_id=k.message_id,retire_sent_at=k.sent_at,
      retire_status='queued',retire_due_at=now(),retire_updated_at=now() where id=p_id;
  end if;
  perform public.tg_notify_mark(p_id,p_ok,v_id,p_has_photo,p_sound,p_error,p_blocked,p_retry,p_retry_after);
  return true;
end; $$;
revoke all on function public.tg_notify_finish(uuid,bigint,boolean,bigint,boolean,boolean,text,boolean,boolean,integer) from public,anon,authenticated;
grant execute on function public.tg_notify_finish(uuid,bigint,boolean,bigint,boolean,boolean,text,boolean,boolean,integer) to service_role;

create or replace function public.tg_notify_retire_claim(p_limit integer default 30)
returns table(id uuid,chat_id bigint,message_id bigint,attempt integer)
language plpgsql security definer set search_path = public as $$
begin
  update tg_outbox set retire_status='queued',retire_due_at=now(),retire_updated_at=now()
    where retire_status='sending' and retire_updated_at<now()-interval '5 minutes';
  update tg_outbox set retire_status='expired',retire_error='telegram_48h_limit',retire_updated_at=now()
    where retire_status='queued' and (retire_sent_at is null or retire_sent_at<=now()-interval '48 hours');
  return query with picked as (
    select o.id from tg_outbox o where o.retire_status='queued' and o.retire_due_at<=now()
      -- A current card must never be deleted, even if metadata is inconsistent.
      and not exists(select 1 from tg_cards c where c.chat_id=o.delivery_chat_id and c.message_id=o.retire_message_id)
    order by o.retire_due_at,o.id limit greatest(1,least(p_limit,30)) for update skip locked
  ), leased as (
    update tg_outbox o set retire_status='sending',retire_attempts=o.retire_attempts+1,retire_updated_at=now()
      from picked p where o.id=p.id returning o.*
  ) select l.id,l.delivery_chat_id,l.retire_message_id,l.retire_attempts from leased l;
end; $$;
revoke all on function public.tg_notify_retire_claim(integer) from public,anon,authenticated;
grant execute on function public.tg_notify_retire_claim(integer) to service_role;

create or replace function public.tg_notify_retire_mark(p_id uuid,p_attempt integer,p_ok boolean,
  p_error text default null,p_retry boolean default false,p_retry_after integer default 120)
returns void language plpgsql security definer set search_path = public as $$
begin
  update tg_outbox set retire_status=case when p_ok then 'done'
      when p_retry and retire_attempts<12 then 'queued' else 'failed' end,
    retire_due_at=now()+make_interval(secs=>greatest(5,least(p_retry_after,86400))),
    retire_error=case when p_ok then null else left(coalesce(p_error,'unknown'),300) end,retire_updated_at=now()
    where id=p_id and retire_status='sending' and retire_attempts=p_attempt;
end; $$;
revoke all on function public.tg_notify_retire_mark(uuid,integer,boolean,text,boolean,integer) from public,anon,authenticated;
grant execute on function public.tg_notify_retire_mark(uuid,integer,boolean,text,boolean,integer) to service_role;

create or replace function public.tg_notify_dispatch()
returns void language plpgsql security definer set search_path = public as $$
declare secret text;
begin
  if not exists(select 1 from tg_outbox where (status='queued' and due_at<=now())
    or (retire_status='queued' and retire_due_at<=now())
    or (retire_status='sending' and retire_updated_at<now()-interval '5 minutes')) then return; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='reminders_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(url:='https://igsdwvwiqnozgwczzycx.supabase.co/functions/v1/tg-notify',
    headers:=jsonb_build_object('Content-Type','application/json','x-reminders-secret',secret),
    body:='{}'::jsonb,timeout_milliseconds:=60000);
end; $$;
revoke all on function public.tg_notify_dispatch() from public,anon,authenticated;
