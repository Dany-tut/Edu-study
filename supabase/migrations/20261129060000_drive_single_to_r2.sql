-- Одиночная ссылка Google Диска в уроке сама переезжает в R2.
-- Проект: design/recordings-import/README.md (раздел «Одиночная ссылка»).
--
-- Учитель вставляет в урок drive.google.com/file/d/<id> → триггер ставит урок в
-- очередь службы iskra-media-sync (recording_import_items, kind = 'single').
-- Служба на VPS копирует файл Диск → R2 (при необходимости перекодирует в
-- web-safe H.264) и ставит ссылку через media_sync_finish. Пока копия не готова,
-- ученик видит iframe Диска. Видео через Supabase не идёт.
--
-- Только добавление: новые колонки, индекс, триггеры. Пользовательские поля
-- урока меняет по-прежнему одна media_sync_finish — адресно, с проверкой, что в
-- уроке всё ещё тот же файл Диска; прежнее значение остаётся в строке очереди и
-- в iskra_history.row_versions.

-- 1. Очередь: одиночные файлы без папки.
alter table public.recording_import_items
  add column if not exists kind text not null default 'folder',
  add column if not exists provider text,
  add column if not exists media_meta jsonb;
alter table public.recording_import_items alter column source_id drop not null;
do $$ begin
  alter table public.recording_import_items add constraint recording_import_items_kind_check
    check (kind in ('folder', 'single'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.recording_import_items add constraint recording_import_items_kind_source
    check ((kind = 'folder') = (source_id is not null));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.recording_import_items add constraint recording_import_items_provider_check
    check (provider is null or provider in ('gdrive', 'yadisk'));
exception when duplicate_object then null; end $$;
create unique index if not exists recording_import_items_single_uniq
  on public.recording_import_items (lesson_id, provider_file_id) where kind = 'single';

-- Чтение: одиночные — тому, кто ведёт модуль урока.
drop policy if exists recording_items_owner_read on public.recording_import_items;
create policy recording_items_owner_read on public.recording_import_items
  for select to authenticated using (
    exists (select 1 from public.course_module_recording_sources s
      where s.id = source_id and (select public.recording_import_can_edit(s.module_id)))
    or (kind = 'single' and exists (select 1 from public.lessons l
      where l.id = lesson_id and (select public.recording_import_can_edit(l.module_id)))));

-- 2. id файла Google Диска из ссылки (file/d/<id>, open?id=, uc?id=). Папки — нет.
create or replace function public.drive_file_id(p_url text)
returns text language sql immutable set search_path = public as $$
  select coalesce(
    (regexp_match(coalesce(p_url, ''), '^https?://(?:drive|docs)\.google\.com/(?:a/[^/]+/)?file/d/([A-Za-z0-9_-]{10,})'))[1],
    (regexp_match(coalesce(p_url, ''), '^https?://drive\.google\.com/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,})'))[1])
$$;

-- 3. До записи: если этот файл Диска у урока уже скопирован, а редактор со старым
--    состоянием прислал ссылку Диска обратно, оставляем копию в R2 — это тот же ролик.
create or replace function public.lessons_drive_keep_r2()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id text; v_media text;
begin
  if tg_op = 'UPDATE' and new.youtube_url is not distinct from old.youtube_url then return new; end if;
  v_id := public.drive_file_id(new.youtube_url);
  if v_id is null then return new; end if;
  select i.media_url into v_media from public.recording_import_items i
  where i.kind = 'single' and i.lesson_id = new.id and i.provider_file_id = v_id
    and i.status = 'applied' and i.media_url is not null
  order by i.updated_at desc limit 1;
  if v_media is null then return new; end if;
  if new.chapter_variants is not null and jsonb_typeof(new.chapter_variants) = 'object'
     and public.drive_file_id(new.chapter_variants->>'source') = v_id then
    new.chapter_variants := jsonb_set(new.chapter_variants, '{source}', to_jsonb(v_media));
  end if;
  new.youtube_url := v_media;
  return new;
end $$;

-- 4. После записи: ссылка Диска → в очередь службы. Неудачную попытку повторяем,
--    когда ссылку поменяли или урок сохранили снова (не чаще раза в 10 минут) —
--    например, после того как учитель открыл доступ на Диске.
create or replace function public.lessons_drive_enqueue()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id text; v_changed boolean;
begin
  v_id := public.drive_file_id(new.youtube_url);
  if v_id is null then return null; end if;
  v_changed := tg_op = 'INSERT' or new.youtube_url is distinct from old.youtube_url;
  insert into public.recording_import_items as r
    (kind, provider, source_id, lesson_id, provider_file_id, file_name, match_kind, status,
     expected_old_url, old_chapter_source)
  values ('single', 'gdrive', null, new.id, v_id, 'Google Диск', 'manual', 'confirmed',
     new.youtube_url, new.chapter_variants->>'source')
  on conflict (lesson_id, provider_file_id) where kind = 'single' do update set
    status = 'confirmed', expected_old_url = excluded.expected_old_url,
    old_chapter_source = excluded.old_chapter_source,
    attempts = 0, next_try_at = null, error = null, updated_at = now()
  where r.status in ('conflict', 'skipped', 'failed')
    and (v_changed or r.updated_at < now() - interval '10 minutes');
  return null;
end $$;

revoke all on function public.lessons_drive_keep_r2() from public, anon, authenticated;
revoke all on function public.lessons_drive_enqueue() from public, anon, authenticated;

drop trigger if exists lessons_drive_keep_r2 on public.lessons;
create trigger lessons_drive_keep_r2 before insert or update of youtube_url on public.lessons
  for each row execute function public.lessons_drive_keep_r2();
drop trigger if exists lessons_drive_enqueue on public.lessons;
create trigger lessons_drive_enqueue after insert or update of youtube_url on public.lessons
  for each row execute function public.lessons_drive_enqueue();

-- 5. Служба: claim отдаёт и одиночные файлы (без папки).
create or replace function public.media_sync_claim(p_secret text, p_limit int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  perform media_sync.check_secret(p_secret);
  with picked as (
    select i.id from public.recording_import_items i
    where (i.status = 'confirmed' and (i.next_try_at is null or i.next_try_at <= now()))
       or (i.status = 'copying' and i.updated_at < now() - interval '2 hours')
    order by i.created_at
    limit greatest(1, least(coalesce(p_limit, 1), 5))
    for update skip locked
  ), upd as (
    update public.recording_import_items i set status = 'copying', attempts = i.attempts + 1, updated_at = now()
    from picked where i.id = picked.id returning i.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id, 'kind', u.kind, 'provider', coalesce(s.provider, u.provider, 'gdrive'), 'folder_ref', s.folder_ref,
    'provider_file_id', u.provider_file_id,
    'file_name', u.file_name, 'size_bytes', u.size_bytes, 'attempts', u.attempts,
    'lesson_short_id', l.short_id, 'course_id', l.course_id)), '[]'::jsonb) into v
  from upd u left join public.course_module_recording_sources s on s.id = u.source_id
  left join public.lessons l on l.id = u.lesson_id;
  return v;
end $$;

-- Итог копирования. Новое: p_meta (длительность, кодек, перекод) и для одиночных
-- файлов проверка версии по id файла Диска, а не по точной строке ссылки.
drop function if exists public.media_sync_finish(text, uuid, boolean, text, text, text);
create or replace function public.media_sync_finish(
  p_secret text, p_item_id uuid, p_ok boolean, p_r2_key text default null, p_media_url text default null,
  p_error text default null, p_meta jsonb default null)
returns text language plpgsql security definer set search_path = public as $$
declare r public.recording_import_items; v_cur text; v_cv jsonb; v_same boolean; v_meta jsonb;
begin
  perform media_sync.check_secret(p_secret);
  select * into r from public.recording_import_items where id = p_item_id for update;
  if not found or r.status <> 'copying' then return 'ignored'; end if;
  v_meta := case when p_meta is not null and jsonb_typeof(p_meta) = 'object' then p_meta - 'file_name' else null end;
  if not coalesce(p_ok, false) then
    update public.recording_import_items set
      status = case when r.attempts >= 3 then 'failed' else 'confirmed' end,
      next_try_at = now() + (interval '20 minutes' * r.attempts),
      error = left(coalesce(p_error, 'copy failed'), 500), updated_at = now()
    where id = r.id;
    return case when r.attempts >= 3 then 'failed' else 'retry' end;
  end if;
  if p_media_url is null or p_media_url !~ '^https://pub-7fc0bdb31ef8477cb024b613af34e1d8\.r2\.dev/rec/' then
    raise exception 'bad media url';
  end if;
  update public.recording_import_items set r2_key = p_r2_key, media_url = p_media_url,
    media_meta = coalesce(v_meta, media_meta),
    file_name = coalesce(nullif(left(p_meta->>'file_name', 500), ''), file_name)
  where id = r.id;
  if r.lesson_id is null then
    update public.recording_import_items set status = 'skipped', error = 'lesson removed', updated_at = now() where id = r.id;
    return 'skipped';
  end if;
  select youtube_url, chapter_variants into v_cur, v_cv from public.lessons where id = r.lesson_id for update;
  v_same := case when r.kind = 'single' then public.drive_file_id(v_cur) is not distinct from r.provider_file_id
                 else v_cur is not distinct from r.expected_old_url end;
  if not v_same then
    update public.recording_import_items set status = 'conflict',
      error = 'ссылка в уроке изменилась после подтверждения', updated_at = now() where id = r.id;
    return 'conflict';
  end if;
  update public.lessons set
    youtube_url = p_media_url,
    chapter_variants = case
      when v_cv is not null and jsonb_typeof(v_cv) = 'object' and v_cv ? 'source' and (
        (r.kind = 'single' and public.drive_file_id(v_cv->>'source') = r.provider_file_id)
        or (r.expected_old_url is not null and v_cv->>'source' = r.expected_old_url))
      then jsonb_set(v_cv, '{source}', to_jsonb(p_media_url)) else v_cv end
  where id = r.lesson_id;
  update public.recording_import_items set status = 'applied', error = null, expected_old_url = v_cur,
    updated_at = now() where id = r.id;
  return 'applied';
end $$;

revoke all on function public.media_sync_finish(text, uuid, boolean, text, text, text, jsonb) from public;
grant execute on function public.media_sync_finish(text, uuid, boolean, text, text, text, jsonb) to anon;
