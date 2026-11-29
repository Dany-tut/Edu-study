-- Вход ключом доступа засчитывается как пройденная двухфакторная защита.
--
-- Ключ доступа (passkey) сам двухфакторный: устройство, на котором он лежит,
-- плюс Face ID, Touch ID, отпечаток или код устройства; фишингом его не
-- выманить. Supabase выдаёт такому входу aal1 с amr = passkey, а подтверждение
-- ключом как MFA-фактор на облачных проектах не включается («Enabling of MFA
-- with WebAuthn not currently supported»). Поэтому правило — здесь: сессия,
-- открытая ключом, проходит так же, как aal2.
--
-- Меняется только mfa_ok(); ветка ИИ-помощников (client_id) — без изменений.
-- То же правило: supabase/functions/_shared/mfa.ts и src/lib/mfa.ts.

create or replace function public.mfa_ok()
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select case
    when nullif(auth.jwt() ->> 'client_id', '') is not null
      then private.mcp_via_function()
    else auth.uid() is null
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or (jsonb_typeof(auth.jwt() -> 'amr') = 'array'
          and (auth.jwt() -> 'amr') @> '[{"method": "passkey"}]'::jsonb)
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      )
  end
$function$;
