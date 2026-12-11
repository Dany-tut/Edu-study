-- Teacher-approved class chat. Personal notifications and grades never enter this path.
create table public.tg_class_chats (
 id uuid primary key default gen_random_uuid(),group_id uuid not null unique references public.groups(id),
 created_by uuid not null references auth.users(id),token text not null unique,
 expires_at timestamptz not null,chat_id bigint,chat_title text,
 confirmed_at timestamptz,revoked_at timestamptz,created_at timestamptz not null default now()
);
alter table public.tg_class_chats enable row level security;
create policy own_chat_read on public.tg_class_chats for select to authenticated using(created_by=(select auth.uid()));
revoke all on public.tg_class_chats from public,anon,authenticated;
grant select on public.tg_class_chats to authenticated;
grant all on public.tg_class_chats to service_role;
create table public.tg_class_posts (
 id uuid primary key,connection_id uuid not null references public.tg_class_chats(id),
 created_by uuid not null references auth.users(id),chat_id bigint not null,body text not null,
 status text not null check(status in ('sending','sent','failed','unknown')),
 message_id bigint,error text,created_at timestamptz not null default now(),sent_at timestamptz
);
alter table public.tg_class_posts enable row level security;
create policy own_post_read on public.tg_class_posts for select to authenticated using(created_by=(select auth.uid()));
revoke all on public.tg_class_posts from public,anon,authenticated;
grant select on public.tg_class_posts to authenticated;
grant all on public.tg_class_posts to service_role;

create function public.tg_class_connect(p_group uuid) returns public.tg_class_chats
language plpgsql security definer set search_path=public as $$
declare uid uuid:=auth.uid(); c public.tg_class_chats;
begin
 if uid is null or not iskra_private.tg_owns_group(uid,p_group) then raise exception 'not your group' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext('tgclass:'||p_group));
 select * into c from tg_class_chats where group_id=p_group for update;
 if found and c.revoked_at is null and (c.confirmed_at is not null or c.expires_at>now()) then return c; end if;
 insert into tg_class_chats as old(group_id,created_by,token,expires_at)
 values(p_group,uid,'c_'||replace(gen_random_uuid()::text,'-',''),now()+interval '15 minutes')
 on conflict(group_id) do update set created_by=uid,token=excluded.token,expires_at=excluded.expires_at,
   chat_id=null,chat_title=null,confirmed_at=null,revoked_at=null returning * into c;
 return c;
end; $$;
revoke all on function public.tg_class_connect(uuid) from public,anon;
grant execute on function public.tg_class_connect(uuid) to authenticated;

create function public.tg_class_capture(p_token text,p_chat bigint,p_title text) returns boolean
language plpgsql security definer set search_path=public as $$
begin
 if p_chat>=0 then return false; end if;
 update tg_class_chats set chat_id=p_chat,chat_title=left(p_title,200)
 where token=p_token and expires_at>now() and confirmed_at is null and revoked_at is null
   and (chat_id is null or chat_id=p_chat);
 return found;
end; $$;
revoke all on function public.tg_class_capture(text,bigint,text) from public,anon,authenticated;
grant execute on function public.tg_class_capture(text,bigint,text) to service_role;

create function public.tg_class_confirm(p_id uuid,p_chat bigint) returns boolean
language plpgsql security definer set search_path=public as $$
begin
 update tg_class_chats c set confirmed_at=now() where c.id=p_id and c.created_by=auth.uid()
   and iskra_private.tg_owns_group(auth.uid(),c.group_id) and c.chat_id=p_chat and p_chat<0
   and c.expires_at>now() and c.revoked_at is null;
 return found;
end; $$;
revoke all on function public.tg_class_confirm(uuid,bigint) from public,anon;
grant execute on function public.tg_class_confirm(uuid,bigint) to authenticated;

create function public.tg_class_disconnect(p_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
begin
 update tg_class_chats set revoked_at=now() where id=p_id and created_by=auth.uid();return found;
end; $$;
revoke all on function public.tg_class_disconnect(uuid) from public,anon;
grant execute on function public.tg_class_disconnect(uuid) to authenticated;

create function public.tg_class_post_claim(p_id uuid,p_connection uuid,p_chat bigint,p_text text)
returns table(mode text,chat_id bigint) language plpgsql security definer set search_path=public as $$
declare c public.tg_class_chats; post public.tg_class_posts; inserted uuid;
begin
 if length(btrim(p_text)) not between 1 and 850 then raise exception 'invalid message'; end if;
 select target.* into c from tg_class_chats target where target.id=p_connection and target.created_by=auth.uid()
   and target.confirmed_at is not null and target.revoked_at is null and target.chat_id=p_chat and target.chat_id<0 for update;
 if not found or not iskra_private.tg_owns_group(auth.uid(),c.group_id) then raise exception 'chat not connected' using errcode='42501';end if;
 insert into tg_class_posts(id,connection_id,created_by,chat_id,body,status)
 values(p_id,c.id,auth.uid(),c.chat_id,btrim(p_text),'sending') on conflict(id) do nothing returning id into inserted;
 if inserted is not null then return query select 'send'::text,c.chat_id;return;end if;
 select * into post from tg_class_posts where id=p_id and created_by=auth.uid() and connection_id=c.id and body=btrim(p_text);
 if not found then raise exception 'request conflict' using errcode='42501';end if;
 return query select post.status,c.chat_id;
end; $$;
revoke all on function public.tg_class_post_claim(uuid,uuid,bigint,text) from public,anon;
grant execute on function public.tg_class_post_claim(uuid,uuid,bigint,text) to authenticated;
