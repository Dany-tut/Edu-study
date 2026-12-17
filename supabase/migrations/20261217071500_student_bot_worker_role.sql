-- The webhook role cannot resolve the private reminder preference helper.
-- Keep its schema private and elevate this single service-only RPC.
alter function public.tg_student_conversation(bigint,bigint,text,jsonb) security definer;
revoke all on function public.tg_student_conversation(bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.tg_student_conversation(bigint,bigint,text,jsonb) to service_role;
