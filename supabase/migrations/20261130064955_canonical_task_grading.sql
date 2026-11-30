-- No user rows are rewritten. Existing diagnostics keep their marking and ownership rules.
begin;
create schema if not exists private;
-- Derived cache only: hashes and verdicts, no answers, identities or source tasks.
create table private.diag_task_checks (
  fingerprint bytea primary key,
  automatic boolean not null,
  correct boolean not null,
  checked_at timestamptz not null default now()
);
alter table private.diag_task_checks enable row level security;
revoke all on private.diag_task_checks from public, anon, authenticated;
-- Annotation is written by the owner RPC, never trusted from the client.
create or replace function private.diag_task_unannotated(a jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb;
begin
 if jsonb_typeof(a)='string' then
  begin v := (a #>> '{}')::jsonb; exception when others then return a; end;
  if v->>'v'='task-1' then return v-'_server'; end if;
 end if;
 return a;
end $$;
revoke all on function private.diag_task_unannotated(jsonb) from public,anon,authenticated;
create or replace function private.diag_task_annotation(a jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb;
begin
 if jsonb_typeof(a)<>'string' then return null; end if;
 begin v := (a #>> '{}')::jsonb; exception when others then return null; end;
 return v->'_server';
end $$;
revoke all on function private.diag_task_annotation(jsonb) from public,anon,authenticated;
create or replace function private.diag_task_fingerprint(t jsonb, a jsonb) returns bytea
language sql immutable set search_path = '' as $$
 select sha256(convert_to(jsonb_build_array(t,private.diag_task_unannotated(a))::text,'UTF8'));
$$;
revoke all on function private.diag_task_fingerprint(jsonb,jsonb) from public, anon, authenticated;

-- Only the service-role grader may attest an answer. The source task is compared
-- again inside this transaction, so a concurrent teacher edit cannot grade stale data.
create or replace function public.record_diag_task_checks(p_subject text, p_checks jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb; stored jsonb;
begin
 for r in select * from jsonb_array_elements(p_checks) loop
   select payload->'task' into stored from public.diag_questions
     where id=r->>'id' and subject=p_subject for share;
   if stored is null or stored is distinct from r->'task' then raise exception 'Task changed'; end if;
   insert into private.diag_task_checks(fingerprint,automatic,correct)
     values(private.diag_task_fingerprint(stored,r->'answer'),(r->>'auto')::boolean,(r->>'correct')::boolean)
     on conflict(fingerprint) do nothing;
 end loop;
end $$;
revoke all on function public.record_diag_task_checks(text,jsonb) from public, anon, authenticated;
grant execute on function public.record_diag_task_checks(text,jsonb) to service_role;

create or replace function public.diag_is_correct(q public.diag_questions, a jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare result boolean;
begin
 if a is null or jsonb_typeof(a)='null' then return false; end if;
 if q.payload->'task' is not null then
   select correct into result from private.diag_task_checks where fingerprint=private.diag_task_fingerprint(q.payload->'task',a);
   if not found then raise exception 'Answer has not been checked'; end if;
   return result;
 end if;
 if q.payload->>'kind'='term' then
   return jsonb_typeof(a)='string' and public.diag_norm_term(a #>> '{}')<>'' and exists(
     select 1 from jsonb_array_elements_text(coalesce(q.payload->'accepts','[]'::jsonb)) x
     where public.diag_norm_term(x)=public.diag_norm_term(a #>> '{}'));
 end if;
 return jsonb_typeof(a)='number' and (a #>> '{}')=q.correct::text;
end $$;
revoke all on function public.diag_is_correct(public.diag_questions,jsonb) from public, anon, authenticated;

create or replace function private.diag_task_review(q public.diag_questions,a jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
 select coalesce((select not automatic from private.diag_task_checks
 where fingerprint=private.diag_task_fingerprint(q.payload->'task',a)),false);
$$;
revoke all on function private.diag_task_review(public.diag_questions,jsonb) from public, anon, authenticated;

-- Public RPC only signals that a canonical task exists. Its presentation is
-- projected on the server, including key-free crossword layouts and opaque order IDs.
create or replace function public.get_diag_questions(p_subject text)
returns table (id text, section text, text text, options jsonb, payload jsonb)
language sql stable security definer set search_path = public as $$
 select q.id,q.section,q.text,q.options,
   case when q.payload->'task' is not null then (q.payload-'accepts'-'task') || jsonb_build_object('task',jsonb_build_object('publicView',true))
   else q.payload-'accepts' end
 from public.diag_questions q where q.subject=p_subject order by q.position;
$$;
revoke all on function public.get_diag_questions(text) from public;
grant execute on function public.get_diag_questions(text) to anon,authenticated;

-- Preserve the latest signed-in score protection and immutable submitted answers.
create or replace function public.save_diag_progress(
  p_token         text,
  p_name          text,
  p_subject       text,
  p_results       jsonb,     -- не используется: считает база
  p_answers       jsonb,
  p_student_id    uuid,
  p_assignment_id uuid,
  p_score_pct     int,       -- не используется
  p_answered      int,       -- не используется
  p_total         int,       -- не используется
  p_completed     boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row       public.diag_results;
  v_subject   text;
  v_student   uuid;
  v_assign    uuid;
  v_feedback  boolean;
  v_answers   jsonb;
  v_completed boolean;
  v_results   jsonb := '{}'::jsonb;
  v_fb        jsonb := '{}'::jsonb;
  v_answered  int := 0;
  v_correct   int := 0;
  v_total     int := 0;
  v_score     int;
  v_review boolean := false;
  v_type      text;
  q           public.diag_questions;
  a           jsonb;
  ok          boolean;
  sec         jsonb;
begin
  -- Токен короче 16 символов — это не uuid, а попытка перебора.
  if p_token is null or length(p_token) < 16 then
    raise exception 'save_diag_progress: bad owner token';
  end if;

  select * into v_row from public.diag_results where owner_token = p_token for update;
  -- A submitted canonical attempt keeps the verdict and prompt it was actually
  -- marked against, including a later teacher review. Never regrade it against edits.
  if coalesce(v_row.completed,false) and exists(select 1 from jsonb_each(v_row.answers) e where private.diag_task_annotation(e.value) is not null) then
    return jsonb_build_object('completed',true,'answered',v_row.answered,'total',v_row.total,'results',v_row.results,'score_pct',v_row.score_pct,
      'review_required',exists(select 1 from jsonb_each(v_row.answers) e where private.diag_task_annotation(e.value)->>'automatic'='false'),
      'feedback',case when v_row.assignment_id is not null then (select jsonb_object_agg(e.key,jsonb_build_object(
        'correct',case when private.diag_task_annotation(e.value)->>'automatic'='true' then (private.diag_task_annotation(e.value)->>'correct')::boolean end,
        'review',private.diag_task_annotation(e.value)->>'automatic'='false','label',''))
        from jsonb_each(v_row.answers) e where private.diag_task_annotation(e.value) is not null) end);
  end if;


  -- Предмет, ученик и назначение берутся при заведении строки и дальше не
  -- меняются: подменять их на ходу токен права не даёт.
  v_subject := coalesce(v_row.subject, p_subject);
  if v_row.owner_token is not null then
    v_student := v_row.student_id;
    v_assign  := v_row.assignment_id;
  else
    v_student := p_student_id;
    -- Назначение — только настоящее и на этот же тест: по нему открывается
    -- обратная связь с верными ответами.
    select ta.id into v_assign from public.test_assignments ta
    where ta.id = p_assignment_id and ta.subject = v_subject;
  end if;
  v_feedback := v_assign is not null;

  -- Записанный ответ не переписывается: старое значение побеждает при слиянии.
  -- У сданного прогона присланное не учитывается вовсе: иначе ответ функции
  -- (пересчитанный балл) выдавал бы верность новых ответов.
  if coalesce(v_row.completed, false) then
    v_answers := v_row.answers;
  else
    -- Only persisted answers may carry the server's annotation. Scrub it
    -- before merging even when a submitted key no longer matches a question.
    select coalesce(jsonb_object_agg(e.key, case
      when private.diag_task_annotation(e.value) is not null
        then to_jsonb(((e.value #>> '{}')::jsonb - '_server')::text)
      else e.value end), '{}'::jsonb) into v_answers
    from jsonb_each(case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end) e;
    v_answers := v_answers || coalesce(v_row.answers, '{}'::jsonb);
  end if;
  v_completed := coalesce(v_row.completed, false) or coalesce(p_completed, false);

  for q in select * from public.diag_questions where subject = v_subject order by position loop
    v_total := v_total + 1;
    a := v_answers -> q.id;
    if q.payload->'task' is not null and a is not null then
      -- Preserve the submitted prompt and trusted verdict in the already protected
      -- attempt row, without storing or exposing the teacher's marking key.
      a := to_jsonb((private.diag_task_unannotated(a) || jsonb_build_object('_server',jsonb_build_object(
        'correct',public.diag_is_correct(q,a),'automatic',not private.diag_task_review(q,a),
        'type',q.payload->'task'->>'type','section',q.section,'prompt',coalesce(q.payload->'task'->>'question',q.text))))::text);
      v_answers := jsonb_set(v_answers,array[q.id],a);
    end if;
    -- Брошенный на середине прогон считается только по отвеченным: иначе 3/36
    -- вместо 3/3 по первой системе читалось бы как провал.
    if a is null and not v_completed then continue; end if;
    if q.payload->>'type'='screening' and a is not null then
      a := to_jsonb(((a #>> '{}')::jsonb || jsonb_build_object('_server',jsonb_build_object('correct',false,'automatic',false,'type','screening','section',q.section,'prompt',q.text)))::text);
      v_answers := jsonb_set(v_answers,array[q.id],a);
    end if;
    if (q.payload->>'type'='screening' and a is not null) or private.diag_task_review(q,a) then
      v_review := true;
      if a is not null then v_answered := v_answered + 1; end if;
      v_fb := v_fb || jsonb_build_object(q.id,jsonb_build_object('correct',null,'label','','review',true));
      continue;
    end if;
    ok := public.diag_is_correct(q, a);
    if a is not null then v_answered := v_answered + 1; end if;
    if ok then v_correct := v_correct + 1; end if;
    sec := coalesce(v_results -> q.section, '{"correct":0,"total":0}'::jsonb);
    v_results := v_results || jsonb_build_object(q.section, jsonb_build_object(
      'correct', (sec->>'correct')::int + ok::int,
      'total',   (sec->>'total')::int + 1));
    if v_feedback and a is not null then
      v_fb := v_fb || jsonb_build_object(q.id, jsonb_build_object(
        'correct', ok,
        'label', coalesce(public.diag_correct_label(q), '')));
    end if;
  end loop;

  if v_total = 0 then
    raise exception 'save_diag_progress: unknown test %', v_subject;
  end if;

  v_score := case
    when v_review then null
    when v_completed then round(v_correct * 100.0 / v_total)
    when v_answered > 0 then round(v_correct * 100.0 / v_answered)
    else 0 end;

  -- Сданный прогон не переписывается — только отдаём его итог (повтор отправки).
  if not coalesce(v_row.completed, false) then
    insert into public.diag_results as d (
      owner_token, name, subject, results, answers,
      linked_student_id, student_id, assignment_id,
      score_pct, answered, total, completed
    ) values (
      p_token, p_name, v_subject, v_results, v_answers,
      v_student, v_student, v_assign,
      v_score, case when v_completed then v_total else v_answered end, v_total, v_completed
    )
    -- Условие индекса приходится повторить: под ЧАСТИЧНЫЙ уникальный индекс
    -- Postgres цель конфликта сам не подбирает и падает с 42P10.
    on conflict (owner_token) where owner_token is not null do update set
      name      = excluded.name,
      results   = excluded.results,
      answers   = excluded.answers || d.answers,
      score_pct = excluded.score_pct,
      answered  = excluded.answered,
      total     = excluded.total,
      completed = excluded.completed
    where d.completed = false;

    -- Балл в карточку ученика — только по назначению, где он и правда есть,
    -- и только когда тест сдаёт сам вошедший ученик: id из ссылки — не вход.
    if v_completed and v_assign is not null and v_student is not null and v_score is not null
       and v_student = any(public.my_student_ids()) then
      select ta.assign_type into v_type from public.test_assignments ta
      where ta.id = v_assign
        and (v_student = any(ta.student_ids) or exists (
          select 1 from public.students s where s.id = v_student and s.group_id = any(ta.group_ids)));
      if v_type = 'trial' then
        update public.students set trial_score = v_score where id = v_student;
      elsif v_type is not null then
        update public.students set test_score = v_score where id = v_student;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'review_required', v_review,
    'completed', v_completed,
    'answered',  v_answered,
    'total',     v_total,
    -- По общей ссылке разбивка — только после сдачи: на ходу она выдавала бы
    -- верность каждого ответа.
    'results',   case when v_completed or v_feedback then v_results end,
    'score_pct', case when v_completed or v_feedback then v_score end,
    'feedback',  case when v_feedback then v_fb end
  );
end
$$;

-- Staff already have UPDATE rights through diag_results_write_staff. Keep an
-- explicit role check here because the owner RPC needs to recompute private state.
create or replace function public.review_diag_task_answer(p_result uuid,p_question text,p_correct boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.diag_results; a jsonb; v jsonb; prior jsonb; section text; sec jsonb; was_pending boolean; pending boolean; total_count int; correct_count int;
begin
 if auth.uid() is null or not coalesce(public.is_staff(),false) or not coalesce(public.mfa_ok(),false) then raise exception 'Teacher access required'; end if;
 if p_correct is null then raise exception 'Review verdict required'; end if;
 select * into r from public.diag_results where id=p_result for update;
 if not found or not r.completed then raise exception 'Submitted attempt required'; end if;
 a := r.answers->p_question; prior := private.diag_task_annotation(a);
 if prior is null or (prior->>'automatic'='true' and not coalesce((prior->>'reviewed')::boolean,false)) then raise exception 'Manual answer required'; end if;
 v := (a #>> '{}')::jsonb;
 was_pending := prior->>'automatic'='false';
 section := coalesce(prior->>'section','Раздел');
 sec := coalesce(r.results->section,'{"correct":0,"total":0}'::jsonb);
 sec := jsonb_build_object('correct',(sec->>'correct')::int + p_correct::int - case when was_pending then 0 else coalesce((prior->>'correct')::boolean,false)::int end,
   'total',(sec->>'total')::int + was_pending::int);
 r.results := coalesce(r.results,'{}'::jsonb) || jsonb_build_object(section,sec);
 v := v || jsonb_build_object('_server',prior || jsonb_build_object('automatic',true,'correct',p_correct,'reviewed',true,'reviewed_by',auth.uid(),'reviewed_at',now(),
   'reviews',coalesce(prior->'reviews','[]'::jsonb) || jsonb_build_array(jsonb_build_object('automatic',prior->'automatic','correct',prior->'correct','by',auth.uid(),'at',now()))));
 r.answers := jsonb_set(r.answers,array[p_question],to_jsonb(v::text));
 select exists(select 1 from jsonb_each(r.answers) e where private.diag_task_annotation(e.value)->>'automatic'='false') into pending;
 select coalesce(sum((x.value->>'total')::int),0),coalesce(sum((x.value->>'correct')::int),0) into total_count,correct_count from jsonb_each(r.results) x;
 r.score_pct := case when pending then null when total_count>0 then round(correct_count*100.0/total_count)::int else 0 end;
 update public.diag_results set answers=r.answers,results=r.results,score_pct=r.score_pct where id=r.id returning * into r;
 return to_jsonb(r);
end $$;
revoke all on function public.review_diag_task_answer(uuid,text,boolean) from public,anon;
grant execute on function public.review_diag_task_answer(uuid,text,boolean) to authenticated;

-- Versioned authoring is atomic: questions and new-test metadata either all save
-- or all roll back. Protected row-history triggers remain enabled.
create or replace function public.load_diag_authoring(p_subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rows jsonb; metadata jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_staff(),false) or not coalesce(public.mfa_ok(),false) then raise exception 'Teacher access required'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.position,q.id),'[]'::jsonb) into rows from public.diag_questions q where q.subject=p_subject;
 select to_jsonb(t) into metadata from public.custom_diag_tests t where t.id=p_subject;
 return jsonb_build_object('version',encode(sha256(convert_to(jsonb_build_array(rows,metadata)::text,'UTF8')),'hex'),'questions',rows,'metadata',metadata);
end $$;
revoke all on function public.load_diag_authoring(text) from public,anon;
grant execute on function public.load_diag_authoring(text) to authenticated;

create or replace function public.save_diag_authoring(p_subject text,p_questions jsonb,p_version text default null,p_metadata jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare current jsonb; revision text; item jsonb; payload jsonb; ordinal int := 0;
begin
 if auth.uid() is null or not coalesce(public.is_staff(),false) or not coalesce(public.mfa_ok(),false) then raise exception 'Teacher access required'; end if;
 if p_subject is null or btrim(p_subject)='' or p_questions is null or jsonb_typeof(p_questions) is distinct from 'array' or length(p_subject)>200 then raise exception 'Invalid test'; end if;
 perform pg_advisory_xact_lock(hashtextextended('diag-authoring:'||p_subject,0));
 current := public.load_diag_authoring(p_subject);
 revision := current->>'version';
 if (p_version is not null and p_version<>revision) or (p_version is null and (jsonb_array_length(current->'questions')>0 or current->'metadata' <> 'null'::jsonb)) then raise exception 'Test changed; reopen the editor'; end if;
 if exists(select 1 from jsonb_array_elements(p_questions) e where jsonb_typeof(e) is distinct from 'object' or not (e ?& array['id','section','text','options','correct']) or jsonb_typeof(e->'options') is distinct from 'array' or jsonb_typeof(e->'text') is distinct from 'string' or jsonb_typeof(e->'section') is distinct from 'string' or jsonb_typeof(e->'correct') is distinct from 'number') then raise exception 'Incomplete question'; end if;
 if exists(select 1 from jsonb_array_elements(p_questions) e where coalesce(btrim(e->>'id'),'')='') then raise exception 'Missing question ID'; end if;
 if (select count(distinct value->>'id') from jsonb_array_elements(p_questions))<>jsonb_array_length(p_questions) then raise exception 'Duplicate question ID'; end if;
 if exists(select 1 from jsonb_array_elements(p_questions) e join public.diag_questions q on q.id=e->>'id' where q.subject<>p_subject) then raise exception 'Question belongs to another test'; end if;
 if p_metadata is not null then
   insert into public.custom_diag_tests as stored(id,label,accent,icon_key,subject)
     values(p_subject,p_metadata->>'label',p_metadata->>'accent',p_metadata->>'icon_key',p_metadata->>'subject')
     on conflict(id) do update set label=excluded.label,accent=excluded.accent,icon_key=excluded.icon_key,subject=excluded.subject
     where (stored.label,stored.accent,stored.icon_key,stored.subject) is distinct from
           (excluded.label,excluded.accent,excluded.icon_key,excluded.subject);
 end if;
 for item in select * from jsonb_array_elements(p_questions) loop
   payload := coalesce((select q.payload from public.diag_questions q where q.id=item->>'id' and q.subject=p_subject),'{}'::jsonb) || (item-'id'-'section'-'text'-'options'-'correct');
   insert into public.diag_questions as stored(id,subject,section,text,options,correct,payload,position)
     values(item->>'id',p_subject,coalesce(item->>'section',''),coalesce(item->>'text',''),coalesce(item->'options','[]'::jsonb),coalesce((item->>'correct')::int,0),payload,ordinal)
     on conflict(id) do update set section=excluded.section,text=excluded.text,options=excluded.options,correct=excluded.correct,payload=excluded.payload,position=excluded.position
     where stored.subject=excluded.subject and (stored.section,stored.text,stored.options,stored.correct,stored.payload,stored.position) is distinct from (excluded.section,excluded.text,excluded.options,excluded.correct,excluded.payload,excluded.position);
   -- Another authoring transaction may claim the same ID after the precheck.
   if exists(select 1 from public.diag_questions q where q.id=item->>'id' and q.subject<>p_subject) then
     raise exception 'Question belongs to another test';
   end if;
   ordinal := ordinal+1;
 end loop;
 delete from public.diag_questions q where q.subject=p_subject and not exists(select 1 from jsonb_array_elements(p_questions) e where e->>'id'=q.id);
 return public.load_diag_authoring(p_subject);
end $$;
revoke all on function public.save_diag_authoring(text,jsonb,text,jsonb) from public,anon;
grant execute on function public.save_diag_authoring(text,jsonb,text,jsonb) to authenticated;

commit;
