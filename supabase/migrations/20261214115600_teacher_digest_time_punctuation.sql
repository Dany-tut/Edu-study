create or replace function iskra_private.teacher_digest_time(p_start timestamptz, p_timezone text)
returns text language sql stable strict set search_path = '' as $$
  with times as (
    select p_start at time zone p_timezone as local_time,
           p_start at time zone 'Europe/Moscow' as moscow_time
  )
  select to_char(local_time,'FMHH12:MI AM') || ' | ' || to_char(local_time,'HH24:MI') || case
    when local_time=moscow_time then ' МСК'
    else ' · (' || to_char(moscow_time,'HH24:MI') || ' МСК' ||
      case when local_time::date<>moscow_time::date then ', ' || to_char(moscow_time,'DD.MM') else '' end ||
      ')'
    end
  from times;
$$;
