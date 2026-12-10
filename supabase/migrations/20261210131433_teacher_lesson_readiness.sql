-- Teacher lesson readiness: one source for the schedule widget and both digests.
create index if not exists schedule_lessons_teacher_readiness_date_idx
  on public.schedule_lessons(date, lesson_id) where status <> 'cancelled' and lesson_id is not null;

create table public.teacher_lesson_optional (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  item text not null check (item in ('materials', 'recording')),
  primary key (teacher_id, lesson_id, item)
);
create table public.teacher_lesson_telegram (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null,
  linked_at timestamptz not null default now()
);
create index teacher_lesson_telegram_chat on public.teacher_lesson_telegram(chat_id);
create table iskra_private.teacher_lesson_telegram_codes (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);
create table iskra_private.teacher_lesson_digests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  lesson_date date not null,
  phase text not null check (phase in ('morning', 'evening')),
  title text not null,
  body text not null,
  state text not null check (state in ('queued','sending','sent','failed','in_app')),
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0,
  unique (teacher_id, lesson_date, phase)
);
create index teacher_lesson_digests_queued on iskra_private.teacher_lesson_digests(next_attempt_at) where state = 'queued';

alter table public.teacher_lesson_optional enable row level security;
alter table public.teacher_lesson_telegram enable row level security;
alter table iskra_private.teacher_lesson_telegram_codes enable row level security;
alter table iskra_private.teacher_lesson_digests enable row level security;
revoke all on public.teacher_lesson_optional, public.teacher_lesson_telegram,
  iskra_private.teacher_lesson_telegram_codes, iskra_private.teacher_lesson_digests from public, anon, authenticated, service_role;

create function iskra_private.teacher_readiness_timezone(p_timezone text)
returns text language sql stable set search_path = '' as $$
  select coalesce((select name from pg_catalog.pg_timezone_names where name = p_timezone), 'Europe/Moscow')
$$;

create function iskra_private.teacher_readiness_rows(p_teacher uuid, p_day date, p_timezone text, p_now timestamptz)
returns table (
  schedule_id uuid, lesson_id uuid, starts_at timestamptz, title text, recording_lesson boolean,
  workbook boolean, notebook boolean, materials boolean, recording boolean,
  materials_optional boolean, recording_optional boolean, recording_after boolean,
  materials_missing boolean, recording_missing boolean
)
language sql stable set search_path = '' as $$
  with scheduled as (
    select s.id, l.id as lesson, l.title, l.delivery_mode, l.rec_date, l.youtube_url, l.materials, l.content,
           s.group_id, s.student_id, s.node_type, s.status,
           (s.date + lpad(s.time_start, 5, '0')::time) at time zone 'Europe/Moscow' as starts,
           (s.date + coalesce(lpad(nullif(s.time_end,''), 5, '0')::time, lpad(s.time_start, 5, '0')::time))
             at time zone 'Europe/Moscow' as ends
    from public.courses c
    join public.lessons l on l.course_id = c.id
    join public.schedule_lessons s on s.lesson_id = l.id
    where c.created_by = p_teacher and c.status = 'published'
      and coalesce(l.kind,'lesson') <> 'test' and s.status <> 'cancelled'
      and s.date between p_day - 1 and p_day + 1
      and s.time_start ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$'
      and (nullif(s.time_end,'') is null or s.time_end ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9]$')
  ), rows as (
    select distinct on (lesson, starts, group_id, student_id) *,
      (coalesce(delivery_mode = 'recording', false) or coalesce(node_type = 'rec', false)) as is_recording,
      exists (select 1 from public.teacher_lesson_optional o
        where o.teacher_id=p_teacher and o.lesson_id=lesson and o.item='materials') as skip_material,
      exists (select 1 from public.teacher_lesson_optional o
        where o.teacher_id=p_teacher and o.lesson_id=lesson and o.item='recording') as skip_recording,
      coalesce(nullif(btrim(materials #>> '{workbook,path}'), '') is not null, false) as has_workbook,
      (nullif(btrim(materials #>> '{notebook,path}'), '') is not null
        or case when jsonb_typeof(content->'paragraphs')='array' then jsonb_array_length(content->'paragraphs') > 0 else false end) as has_notebook,
      exists (select 1 from jsonb_array_elements(
        case when jsonb_typeof(materials->'materials')='array' then materials->'materials' else '[]'::jsonb end
      ) m where nullif(btrim(m->>'path'), '') is not null) as has_materials,
      nullif(btrim(youtube_url), '') is not null as has_recording
    from scheduled
    where (starts at time zone p_timezone)::date = p_day
    order by lesson, starts, group_id, student_id, case when node_type='rec' then 1 else 0 end, id
  )
  select id, lesson, starts, coalesce(nullif(title,''),'Урок'), is_recording,
         has_workbook, has_notebook, has_materials, has_recording, skip_material, skip_recording and not is_recording,
         not is_recording and rec_date is not null and not skip_recording and not has_recording and ends > p_now and status <> 'completed',
         not skip_material and not (has_workbook or has_notebook or has_materials),
         not has_recording
           and (is_recording or (not skip_recording and rec_date is not null and (ends <= p_now or status = 'completed')))
    from rows
   order by starts, id
$$;

create function public.teacher_lesson_readiness(p_tomorrow boolean default false, p_timezone text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (select iskra_private.teacher_readiness_timezone(p_timezone) as tz)
  select coalesce(jsonb_agg(to_jsonb(r) order by r.starts_at, r.schedule_id), '[]'::jsonb)
  from k cross join lateral iskra_private.teacher_readiness_rows(
    auth.uid(), (now() at time zone k.tz)::date + case when p_tomorrow then 1 else 0 end, k.tz, now()
  ) r
$$;

create function public.teacher_lesson_readiness_optional(p_lesson uuid, p_item text, p_optional boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_item is null or p_item not in ('materials','recording') or p_optional is null
    or not exists (select 1 from public.lessons l join public.courses c on c.id=l.course_id
      where l.id=p_lesson and c.created_by=auth.uid()
        and (p_item <> 'recording' or coalesce(l.delivery_mode,'live') <> 'recording'))
  then raise exception 'lesson unavailable' using errcode='42501'; end if;
  if p_optional then
    insert into public.teacher_lesson_optional values (auth.uid(),p_lesson,p_item) on conflict do nothing;
  else
    delete from public.teacher_lesson_optional where teacher_id=auth.uid() and lesson_id=p_lesson and item=p_item;
  end if;
end;
$$;

create function public.teacher_lesson_telegram_status()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.teacher_lesson_telegram where teacher_id=auth.uid())
$$;

create function public.teacher_lesson_telegram_create()
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := replace(gen_random_uuid()::text,'-','');
begin
  if auth.uid() is null or not exists(select 1 from public.courses where created_by=auth.uid())
  then raise exception 'teacher unavailable' using errcode='42501'; end if;
  insert into iskra_private.teacher_lesson_telegram_codes values(auth.uid(),v_code,now()+interval '15 minutes')
  on conflict (teacher_id) do update set code=excluded.code, expires_at=excluded.expires_at;
  return 't_' || v_code;
end;
$$;

create function public.teacher_lesson_telegram_claim(p_code text,p_chat bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_teacher uuid;
begin
  if p_chat is null or p_chat <= 0 then return false; end if;
  delete from iskra_private.teacher_lesson_telegram_codes where code=p_code and expires_at>now() returning teacher_id into v_teacher;
  if v_teacher is null then return false; end if;
  insert into public.teacher_lesson_telegram values(v_teacher,p_chat,now())
  on conflict (teacher_id) do update set chat_id=excluded.chat_id, linked_at=excluded.linked_at;
  return true;
end;
$$;

create function public.teacher_lesson_telegram_stop(p_chat bigint default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_chat is null then
    delete from iskra_private.teacher_lesson_telegram_codes where teacher_id=auth.uid();
  end if;
  delete from public.teacher_lesson_telegram
  where (p_chat is null and teacher_id=auth.uid())
     or ((select auth.role())='service_role' and chat_id=p_chat);
  return found;
end;
$$;

create function iskra_private.teacher_lesson_plan(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  -- A crashed sender might already have delivered. Do not resend an ambiguous attempt.
  update iskra_private.teacher_lesson_digests set state='failed'
  where state in ('queued','sending') and next_attempt_at < p_now - interval '45 minutes';

  with owners as (
    select distinct c.created_by as id
    from public.schedule_lessons s
    join public.lessons l on l.id=s.lesson_id
    join public.courses c on c.id=l.course_id
    where s.date between (p_now at time zone 'Europe/Moscow')::date - 1 and (p_now at time zone 'Europe/Moscow')::date + 2
      and c.status='published' and s.status <> 'cancelled'
  ), preferences as (
    select o.id, iskra_private.teacher_readiness_timezone(u.raw_user_meta_data->>'timezone') as tz
    from owners o join auth.users u on u.id=o.id
  ), local_clock as (
    select *, p_now at time zone tz as local_now from preferences
  ), targets as (
    select id,tz,local_now::date + case when local_now::time>=time '19:00' then 1 else 0 end as target,
      case when local_now::time>=time '19:00' then 'evening' else 'morning' end as phase
    from local_clock
    where local_now::time between time '08:00' and time '08:44:59'
       or local_now::time between time '19:00' and time '19:44:59'
  ), inserted as (
    insert into iskra_private.teacher_lesson_digests (teacher_id,lesson_date,phase,title,body,state,next_attempt_at)
    select t.id,t.target,t.phase,
      case when t.phase='morning' then 'Уроки сегодня' else 'Уроки завтра' end,
      'Всего занятий: ' || count(*) || E'\n' || left(string_agg(to_char(r.starts_at at time zone t.tz,'HH24:MI') || ' · ' || left(r.title,110) || ' — ' ||
        concat_ws('; ',
          case when r.materials_missing then 'добавить материалы' end,
          case when r.recording_missing then 'добавить запись' end,
          case when r.recording_after then 'запись после урока' end,
          case when not (r.materials_missing or r.recording_missing or r.recording_after) then 'готово' end,
          case when not r.materials_missing and (r.workbook or r.notebook or r.materials) then concat_ws(', ',
            case when r.workbook then 'тетрадь' end,case when r.notebook then 'конспект' end,
            case when r.materials then 'материалы' end) end,
          case when r.recording then 'видео есть' end), E'\n' order by r.starts_at,r.schedule_id), 3100),
      case when tg.chat_id is null then 'in_app' else 'queued' end,p_now
    from targets t
    cross join lateral iskra_private.teacher_readiness_rows(t.id,t.target,t.tz,p_now) r
    left join public.teacher_lesson_telegram tg on tg.teacher_id=t.id
    group by t.id,t.target,t.phase,t.tz,tg.chat_id
    on conflict (teacher_id,lesson_date,phase) do nothing
    returning teacher_id,title,body,phase
  )
  insert into public.notifications(recipient_id,recipient_role,type,title,body,link)
  select teacher_id,'teacher','lesson_readiness',title,left(body,950),
    jsonb_build_object('page','teacher','tab',phase) from inserted;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.teacher_lesson_digest_claim(p_limit integer default 20)
returns table (id uuid,chat_id bigint,title text,body text,phase text)
language sql security definer set search_path = '' as $$
  with picked as (
    select d.id,t.chat_id from iskra_private.teacher_lesson_digests d
    join public.teacher_lesson_telegram t using (teacher_id)
    where d.state='queued' and d.next_attempt_at<=now() and d.created_at>now()-interval '45 minutes'
    order by d.next_attempt_at,d.id limit greatest(1,least(p_limit,50))
    for update of d skip locked
  )
  update iskra_private.teacher_lesson_digests d set state='sending',attempts=d.attempts+1,next_attempt_at=now()
  from picked p where d.id=p.id returning d.id,p.chat_id,d.title,d.body,d.phase
$$;

create function public.teacher_lesson_digest_mark(p_id uuid,p_chat bigint,p_ok boolean,p_rate_limited boolean,p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_blocked then
    delete from public.teacher_lesson_telegram t using iskra_private.teacher_lesson_digests d
    where d.id=p_id and d.state='sending' and t.teacher_id=d.teacher_id and t.chat_id=p_chat
      and t.linked_at<=d.next_attempt_at;
  end if;
  update iskra_private.teacher_lesson_digests set
    state=case when p_ok then 'sent' when p_rate_limited and attempts<3 then 'queued' else 'failed' end,
    next_attempt_at=case when p_rate_limited then now()+interval '5 minutes' else next_attempt_at end
  where id=p_id and state='sending';
end;
$$;

revoke all on function public.teacher_lesson_readiness(boolean,text),
  public.teacher_lesson_readiness_optional(uuid,text,boolean),public.teacher_lesson_telegram_status(),
  public.teacher_lesson_telegram_create(),public.teacher_lesson_telegram_stop(bigint),
  public.teacher_lesson_telegram_claim(text,bigint),public.teacher_lesson_digest_claim(integer),
  public.teacher_lesson_digest_mark(uuid,bigint,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.teacher_lesson_readiness(boolean,text),
  public.teacher_lesson_readiness_optional(uuid,text,boolean),public.teacher_lesson_telegram_status(),
  public.teacher_lesson_telegram_create(),public.teacher_lesson_telegram_stop(bigint) to authenticated;
grant execute on function public.teacher_lesson_telegram_claim(text,bigint),
  public.teacher_lesson_telegram_stop(bigint),public.teacher_lesson_digest_claim(integer),
  public.teacher_lesson_digest_mark(uuid,bigint,boolean,boolean,boolean) to service_role;
revoke all on function iskra_private.teacher_readiness_timezone(text),
  iskra_private.teacher_readiness_rows(uuid,date,text,timestamptz),
  iskra_private.teacher_lesson_plan(timestamptz) from public,anon,authenticated;

-- Reuse the current reminders HTTP sender, its secret and its dispatch schedule.
create or replace function public.reminders_dispatch()
returns void language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  if not exists (select 1 from public.reminder_outbox where status='queued' and send_at<=now())
    and not exists (select 1 from iskra_private.teacher_lesson_digests d
      join public.teacher_lesson_telegram t using (teacher_id)
      where d.state='queued' and d.next_attempt_at<=now() and d.created_at>now()-interval '45 minutes') then return;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='reminders_cron_secret' limit 1;
  if secret is null then return; end if;
  perform net.http_post(
    url := 'https://igsdwvwiqnozgwczzycx.supabase.co/functions/v1/reminders-send',
    headers := jsonb_build_object('Content-Type','application/json','x-reminders-secret',secret),
    body := '{}'::jsonb,timeout_milliseconds := 60000
  );
end;
$$;
select cron.schedule('teacher-lesson-digests','*/15 * * * *',$$select iskra_private.teacher_lesson_plan()$$);
