-- Return only the names and redirect hosts of the signed-in user's active OAuth connections.
begin;
create or replace function public.mcp_my_clients()
returns table (client_id uuid, client_name text, redirect_hosts text[])
language sql stable security definer set search_path = '' as $$
  select c.id, c.client_name,
         array(
           select distinct lower(trim(both '[]' from host[1]))
           from unnest(string_to_array(coalesce(c.redirect_uris, ''), ',')) as uri(value)
           cross join lateral regexp_match(
             trim(uri.value), '^[a-zA-Z][a-zA-Z0-9+.-]*://([a-zA-Z0-9.-]+|\[[[:xdigit:]:]+\])(?=[:/?#]|$)'
           ) as match(host)
           where host[1] is not null
           order by lower(trim(both '[]' from host[1]))
         )
    from auth.oauth_consents k
    join auth.oauth_clients c on c.id = k.client_id
   where k.user_id = auth.uid()
     and k.revoked_at is null
     and c.deleted_at is null
     and coalesce(auth.jwt() ->> 'client_id', '') = ''
$$;
revoke all on function public.mcp_my_clients() from public, anon, service_role;
grant execute on function public.mcp_my_clients() to authenticated;
commit;
