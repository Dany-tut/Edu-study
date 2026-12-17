-- Additive storage on the existing student link and private support transcript.
alter table public.student_tg_links add column if not exists conversation jsonb not null default '{}'::jsonb;
alter table public.tg_messages
  add column if not exists telegram_image_id text,
  add column if not exists lesson_context jsonb;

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
  if o.event='reminder' and o.homework_id is null and v_status is distinct from 'returned'
    and not (o.dedupe_key like 'sm:%' and o.lesson_ref is not null and exists (
      select 1 from tg_cards c where c.student_id=o.student_id and c.entity_key=o.entity_key
        and c.chat_id=l.chat_id and c.state in ('assigned','reminder')
    )) then return 'homework_done'; end if;
  if o.event='reminder' and o.dedupe_key not like 'sm:%' and exists (
    select 1 from tg_outbox m where m.student_id=o.student_id and m.entity_key=o.entity_key
      and m.dedupe_key like 'sm:%' and m.status in ('queued','sending','sent') and m.due_at>=o.due_at
      and m.created_at>=o.created_at-interval '24 hours'
  ) then return 'snoozed'; end if;
  return null;
end; $$;
revoke all on function iskra_private.tg_stale(public.tg_outbox) from public,anon,authenticated;

create or replace function public.tg_snooze(p_chat bigint,p_entity text,p_mode text)
returns text language plpgsql security definer set search_path = public as $$
declare k record; v_at timestamptz; v_local timestamp:=now() at time zone 'Europe/Moscow'; v_key text:=p_entity; v_manual boolean:=p_mode in ('hour','tomorrow');
begin
  if p_chat <= 0 or p_mode not in ('18','later','hour','tomorrow') then return 'Это задание уже не актуально'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tg-student:'||p_chat,0));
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
  elsif p_mode='hour' then v_at:=iskra_private.tg_quiet(date_trunc('minute',now())+interval '1 hour');
  elsif p_mode='tomorrow' then v_at:=((v_local::date+1)+time '18:00') at time zone 'Europe/Moscow';
  else v_at:=iskra_private.tg_quiet(now()+interval '3 hours'); end if;
  if v_manual then
    update tg_outbox set due_at=v_at, updated_at=now()
     where student_id=k.student_id and entity_key=k.entity_key and status='queued' and event='reminder'
       and dedupe_key like 'sm:%';
    if found then
      return 'Напомню '||case when (v_at at time zone 'Europe/Moscow')::date=v_local::date then 'сегодня' else 'завтра' end
        ||' в '||to_char(v_at at time zone 'Europe/Moscow','HH24:MI')||' МСК';
    end if;
  end if;
  insert into tg_outbox(student_id,event,entity_key,homework_id,lesson_ref,title,body,link,dedupe_key,due_at)
  values(k.student_id,'reminder',k.entity_key,k.homework_id,k.lesson_ref,k.title,k.body,k.link,
    (case when v_manual then 'sm:' else 's:' end)||k.student_id||':'||k.entity_key||':'||to_char(v_at at time zone 'Europe/Moscow','YYYYMMDDHH24MI'),v_at)
  on conflict(dedupe_key) do nothing;
  return 'Напомню '||case when (v_at at time zone 'Europe/Moscow')::date=v_local::date then 'сегодня' else 'завтра' end
    ||' в '||to_char(v_at at time zone 'Europe/Moscow','HH24:MI')||case when v_manual then ' МСК' else '' end;
end; $$;
revoke all on function public.tg_snooze(bigint,text,text) from public,anon,authenticated;
grant execute on function public.tg_snooze(bigint,text,text) to service_role;

-- Only the webhook calls this RPC. Resolve every card against this chat's current links.
create or replace function public.tg_student_conversation(p_chat bigint,p_update bigint,p_action text,p_message jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_link public.student_tg_links%rowtype;
  v_card public.tg_cards%rowtype;
  v_state jsonb; v_event text; v_thread uuid;
  v_key text:=p_message->>'target'; v_reply bigint:=(p_message->>'reply')::bigint;
  v_picture text:=nullif(left(p_message->>'image',512),'');
  v_text text:=left(coalesce(p_message->>'text',''),4000);
  v_context jsonb; v_title text;
begin
  if p_chat<=0 or p_update is null or p_action not in
    ('help','issue_lesson','issue_homework','issue_other','report','other','tired','pause','resume','thanks','okay','later','hour','tomorrow') then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('tg-student:'||p_chat,0));
  select l.* into v_link from student_tg_links l
    where l.chat_id=p_chat and l.blocked_at is null order by l.student_id limit 1 for update;
  if not found then return null; end if;
  v_state:=v_link.conversation;
  if coalesce(v_state->'seen','[]'::jsonb) @> jsonb_build_array(p_update) then
    return jsonb_build_object('kind','duplicate');
  end if;
  select jsonb_set(v_state,'{seen}',coalesce(jsonb_agg(n order by rn),'[]'::jsonb)) into v_state
  from (
    select n,rn from jsonb_array_elements(coalesce(v_state->'seen','[]')||jsonb_build_array(p_update))
    with ordinality e(n,rn) order by rn desc limit 32
  ) recent;

  if v_key is not null or v_reply is not null then
    select c.* into v_card from tg_cards c join student_tg_links l
      on l.student_id=c.student_id and l.chat_id=c.chat_id and l.blocked_at is null
    where c.chat_id=p_chat and (
      (v_key is not null and exists (
        select 1 from tg_outbox o where o.id::text=substr(v_key,3) and o.status='sent'
          and o.student_id=c.student_id and o.entity_key=c.entity_key and o.delivery_chat_id=p_chat
      )) or (v_key is null and c.message_id=v_reply)
    ) limit 1;
  elsif p_action in ('later','tired','hour','tomorrow') then
    select c.* into v_card from tg_cards c join student_tg_links l
      on l.student_id=c.student_id and l.chat_id=c.chat_id and l.blocked_at is null
    where c.chat_id=p_chat and c.state in ('assigned','reminder','returned')
      and iskra_private.tg_pref_on(l.prefs,'reminders')
      and 1=(select count(*) from tg_cards a join student_tg_links x
        on x.student_id=a.student_id and x.chat_id=a.chat_id and x.blocked_at is null
        where a.chat_id=p_chat and a.state in ('assigned','reminder','returned')
          and iskra_private.tg_pref_on(x.prefs,'reminders'));
  end if;

  if v_card.entity_key is not null then
    select 'q:'||o.id into v_key from tg_outbox o where o.student_id=v_card.student_id
      and o.entity_key=v_card.entity_key and o.status='sent' and o.delivery_chat_id=p_chat
      order by o.sent_at desc nulls last limit 1;
    if v_card.homework_id is not null then
      select h.title into v_title from homework h where h.id=v_card.homework_id;
    elsif v_card.lesson_ref is not null then
      select l.title into v_title from lessons l
        where l.short_id=split_part(regexp_replace(v_card.lesson_ref,'-hard$',''),'~',1) limit 1;
    end if;
    v_context:=jsonb_build_object('title',coalesce(nullif(v_title,''), v_card.title),
      'lessonRef',v_card.lesson_ref,'studentId',v_card.student_id);
  else
    v_key:=null;
  end if;
  if p_action in ('help','later','hour','tomorrow') and p_message ? 'target' and v_key is null then
    v_event:='expired';
  elsif p_action in ('pause','resume') then
    update student_tg_links set prefs=coalesce(prefs,'{}'::jsonb)
      ||jsonb_build_object('reminders',p_action='resume') where chat_id=p_chat and blocked_at is null;
    if p_action='pause' then
      update tg_outbox o set status='cancelled', error='pref_off', updated_at=now()
        where o.status='queued' and o.event='reminder' and exists (
          select 1 from student_tg_links l where l.student_id=o.student_id and l.chat_id=p_chat and l.blocked_at is null
        );
    end if;
  elsif p_action in ('help','issue_lesson','issue_homework','issue_other') then
    v_state:=v_state || jsonb_build_object('helpUntil',now()+interval '30 minutes','context',coalesce(v_context,case when (v_state->>'helpUntil')::timestamptz>now() then nullif(v_state->'context','null'::jsonb) end));
  elsif p_action in ('hour','tomorrow') then
    if v_key is not null then v_event:=tg_snooze(p_chat,v_key,p_action); end if;
  elsif p_action='report' or (p_action='other' and ((v_state->>'helpUntil')::timestamptz>now() or v_context is not null)) then
    v_event:=case when p_action='other' and not coalesce((v_state->>'helpUntil')::timestamptz>now(),false)
      then 'clarify' else 'logged' end;
    v_context:=coalesce(v_context,case when (v_state->>'helpUntil')::timestamptz>now() then nullif(v_state->'context','null'::jsonb) end);
    v_state:=v_state-'helpUntil'-'context';
    insert into tg_threads(chat_id,username,first_name,last_name,last_message_text,last_message_at,last_in_at)
    values(p_chat,p_message->>'username',p_message->>'first',p_message->>'last',left(v_text,200),now(),now())
    on conflict(chat_id) do update set
      username=excluded.username,first_name=excluded.first_name,last_name=excluded.last_name,
      last_message_text=excluded.last_message_text,last_message_at=excluded.last_message_at,last_in_at=excluded.last_in_at,
      status=case when tg_threads.status='done' then 'new' else tg_threads.status end
    returning id into v_thread;
    insert into tg_messages(thread_id,direction,text,tg_message_id,telegram_image_id,lesson_context)
    values(v_thread,'in',v_text,(p_message->>'id')::bigint,v_picture,v_context);
  end if;
  update student_tg_links set conversation=v_state where student_id=v_link.student_id and chat_id=p_chat;
  return jsonb_build_object('kind',coalesce(v_event,p_action),'target',v_key);
end;
$$;
revoke all on function public.tg_student_conversation(bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.tg_student_conversation(bigint,bigint,text,jsonb) to service_role;
