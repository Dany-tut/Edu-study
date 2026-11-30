CREATE OR REPLACE FUNCTION public.storage_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  result jsonb;
begin
  if auth.role() is distinct from 'service_role'
     and (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise insufficient_privilege using message = 'Administrator access required';
  end if;
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    -- Pro projects start with an 8 GB Postgres disk; the Free-plan 500 MB
    -- database-size cap is not the applicable capacity for this project.
    'db_limit_bytes', 8589934592,
    'storage_bytes', coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0),
    -- Supabase Pro includes 100 GB of file storage.
    'storage_limit_bytes', 107374182400,
    'storage_objects', (select count(*) from storage.objects),
    -- Base64 photos + whiteboards live inline in lesson_progress JSONB columns.
    'attachments_bytes', coalesce((
      select sum(coalesce(octet_length(attachments::text),0) + coalesce(octet_length(review_attachments::text),0))
      from public.lesson_progress), 0),
    'attachments_rows', (
      select count(*) from public.lesson_progress
      where attachments is not null or review_attachments is not null),
    'tables', (
      select jsonb_agg(t order by t->>'bytes' desc)
      from (
        select jsonb_build_object(
          'name', relname,
          'bytes', pg_total_relation_size(relid),
          'rows', n_live_tup
        ) as t
        from pg_stat_user_tables
        where schemaname = 'public'
        order by pg_total_relation_size(relid) desc
        limit 12
      ) s)
  ) into result;
  return result;
end;
$function$
;
