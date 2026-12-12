-- An imported mark may replace its own marker or an untouched progress shell.
create function public.can_replace_journal_homework(p_status text, p_score numeric, p_comment text, p_attachments jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p_attachments->'transfer') = 'object' and p_attachments - 'transfer' = '{}'::jsonb, false)
    or (p_status in ('current','locked') and p_score is null and coalesce(p_comment,'') = ''
        and coalesce(p_attachments,'null'::jsonb) in ('{}'::jsonb,'null'::jsonb))
$$;
revoke all on function public.can_replace_journal_homework(text,numeric,text,jsonb) from public;
grant execute on function public.can_replace_journal_homework(text,numeric,text,jsonb) to anon, authenticated, service_role;

-- Keep an old open tab's unconditional upsert from replacing a real submission.
create function public.guard_journal_homework_transfer()
returns trigger language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.attachments->'transfer') = 'object'
    and new.attachments is distinct from old.attachments
    and not public.can_replace_journal_homework(old.status, old.score, old.comment, old.attachments)
  then raise exception using errcode='PT409', message='ISKRA_JOURNAL_HOMEWORK_CHANGED'; end if;
  return new;
end;
$$;
revoke all on function public.guard_journal_homework_transfer() from public, anon, authenticated;
create trigger guard_journal_homework_transfer before update of attachments on public.lesson_progress
  for each row execute function public.guard_journal_homework_transfer();

create function public.save_journal_homework_transfer(
  p_student uuid, p_ref text, p_subject text, p_done boolean,
  p_score integer default null, p_grade integer default null, p_expected_id uuid default null
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not (public.is_admin() or exists (
    select 1 from public.students s left join public.groups g on g.id = s.group_id
    where s.id=p_student and (s.created_by=auth.uid() or g.created_by=auth.uid())
  )) then raise insufficient_privilege using message='Journal access denied'; end if;
  if p_done is null or nullif(p_ref,'') is null or
    (p_done and (nullif(p_subject,'') is null or p_score not between 0 and 100 or p_grade not between 2 and 5))
  then raise invalid_parameter_value using message='Invalid journal homework mark'; end if;

  if p_done then
    insert into public.lesson_progress as existing(student_id,lesson_ref,subject,status,score,attachments,updated_at)
    values(p_student,p_ref,p_subject,'completed',p_score,
      jsonb_build_object('transfer',jsonb_strip_nulls(jsonb_build_object('at',statement_timestamp(),'grade',p_grade))),statement_timestamp())
    on conflict (student_id,lesson_ref) do update set status=excluded.status, score=excluded.score,
      attachments=excluded.attachments, updated_at=excluded.updated_at
    where public.can_replace_journal_homework(existing.status,existing.score,existing.comment,existing.attachments);
    if not found then raise exception using errcode='PT409', message='ISKRA_JOURNAL_HOMEWORK_CHANGED'; end if;
  elsif p_expected_id is not null then
    delete from public.lesson_progress
    where id=p_expected_id and student_id=p_student and lesson_ref=p_ref
      and jsonb_typeof(attachments->'transfer')='object' and attachments-'transfer'='{}'::jsonb;
    if not found and exists(select 1 from public.lesson_progress where student_id=p_student and lesson_ref=p_ref)
      then raise exception using errcode='PT409', message='ISKRA_JOURNAL_HOMEWORK_CHANGED'; end if;
  end if;
end;
$$;
revoke all on function public.save_journal_homework_transfer(uuid,text,text,boolean,integer,integer,uuid) from public, anon;
grant execute on function public.save_journal_homework_transfer(uuid,text,text,boolean,integer,integer,uuid) to authenticated;
