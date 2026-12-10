-- «Пользователи» в админке: роль брали из истории событий (max(role) за период),
-- поэтому переведённый в ученики аккаунт ещё 30 дней значился «Учителем».
-- Теперь текущий ученический профиль (profiles.role='student') важнее истории.
CREATE OR REPLACE FUNCTION public.admin_user_activity(p_days integer DEFAULT 30)
 RETURNS TABLE(actor_kind text, actor_id uuid, name text, email text, sessions bigint, active_min bigint, events bigint, logins bigint, last_seen timestamp with time zone, first_seen timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET work_mem TO '64MB'
AS $function$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  with agg as (
    select coalesce(ae.user_id, ae.student_id) as aid,
           max(ae.role) as role,
           count(distinct ae.session_id) as sessions,
           count(*) filter (where ae.event = 'heartbeat') as active_min,
           count(*) as events,
           count(*) filter (where ae.event = 'login') as logins,
           max(ae.created_at) as last_seen,
           min(ae.created_at) as first_seen
    from analytics_events ae
    where ae.created_at > now() - make_interval(days => p_days)
      and ae.event not in ('api_request', 'api_slow', 'db_error')
      and coalesce(ae.user_id, ae.student_id) is not null
    group by 1
  )
  select
    case when p.role = 'student' then 'student' else agg.role end,
    agg.aid, coalesce(p.name, s.name, '—'),
    coalesce(u.email::text, s.email),
    agg.sessions, agg.active_min, agg.events, agg.logins,
    agg.last_seen, agg.first_seen
  from agg
  left join profiles p on p.id = agg.aid
  left join students s on s.id = agg.aid
  left join auth.users u on u.id = agg.aid
  where p.id is not null or s.id is not null or u.id is not null
  order by agg.last_seen desc;
end $function$;
