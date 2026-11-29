-- Private immutable screen templates. Inserting a template never changes a lesson.
-- No UPDATE/DELETE grants: each save is a new independent snapshot.
create table public.teacher_screen_templates (
  id uuid primary key,
  created_by uuid not null default auth.uid() references auth.users(id),
  title text not null check (length(btrim(title)) between 1 and 120),
  document jsonb not null check (
    jsonb_typeof(document) = 'object'
    and document ?& array['version', 'buttons', 'fields']
    and document->>'version' = '1'
    and jsonb_typeof(document->'buttons') = 'array'
    and jsonb_typeof(document->'fields') = 'array'
    and octet_length(document::text) <= 100000
  ),
  created_at timestamptz not null default now()
);
create index teacher_screen_templates_owner_created_idx
  on public.teacher_screen_templates (created_by, created_at desc, id desc);
alter table public.teacher_screen_templates enable row level security;
revoke all on public.teacher_screen_templates from public, anon, authenticated;
grant select, insert on public.teacher_screen_templates to authenticated;
create policy teacher_screen_templates_read on public.teacher_screen_templates
  for select to authenticated using (created_by = (select auth.uid()));
create policy teacher_screen_templates_create on public.teacher_screen_templates
  for insert to authenticated with check (created_by = (select auth.uid()));
comment on table public.teacher_screen_templates is
  'Private independent screen template snapshots; protected by automatic iskra_history registration and server backup discovery.';
