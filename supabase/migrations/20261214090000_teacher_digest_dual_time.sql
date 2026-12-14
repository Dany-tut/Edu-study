create function iskra_private.teacher_digest_time(p_start timestamptz, p_timezone text)
returns text language sql stable strict set search_path = '' as $$
  with times as (
    select p_start at time zone p_timezone as local_time,
           p_start at time zone 'Europe/Moscow' as moscow_time
  )
  select to_char(local_time,'HH24:MI') || case
    when local_time=moscow_time then ' МСК'
    else ' (' || to_char(moscow_time,'HH24:MI') || ' МСК' ||
      case when local_time::date<>moscow_time::date then ', ' || to_char(moscow_time,'DD.MM') else '' end ||
      ')'
    end
  from times;
$$;

revoke all on function iskra_private.teacher_digest_time(timestamptz,text)
  from public, anon, authenticated, service_role;

-- Both planners already select the day and the delivery window using the teacher's
-- timezone. Replace only the lesson time label and keep the current planner bodies.
do $migration$
declare
  planner regprocedure;
  definition text;
  old_label constant text := 'to_char(r.starts_at at time zone t.tz,''HH24:MI'')';
begin
  foreach planner in array array[
    'iskra_private.teacher_lesson_plan(timestamptz)'::regprocedure,
    'iskra_private.teacher_prelesson_plan(timestamptz)'::regprocedure
  ] loop
    definition := pg_get_functiondef(planner);
    if length(definition)-length(replace(definition,old_label,'')) <> length(old_label) then
      raise exception 'Unexpected lesson time label in %', planner;
    end if;
    execute replace(definition,old_label,'iskra_private.teacher_digest_time(r.starts_at,t.tz)');
  end loop;
end;
$migration$;
