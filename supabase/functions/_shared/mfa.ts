// Двухфакторная защита для Edge Functions.
//
// Функции узнают человека по токену, а работают сервисным ключом — правила
// базы (mfa_enforce) их не касаются. Поэтому та же проверка здесь: у аккаунта
// есть подтверждённый фактор, а токен ещё без второго шага — отказ.
//
// Второй шаг пройден, если токен aal2 (код из приложения) или вход был ключом
// доступа (amr: passkey): ключ сам двухфакторный — устройство плюс Face ID,
// Touch ID, отпечаток или код устройства. То же правило — в public.mfa_ok()
// и в src/lib/mfa.ts (sessionPassed).

type FactorLike = { status?: string }
type UserLike = { factors?: FactorLike[] | null } | null | undefined
type Claims = { aal?: string; amr?: Array<{ method?: string }> }

function tokenClaims(authHeader: string): Claims {
  const token = authHeader.replace(/^Bearer\s+/i, '')
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as Claims }
  catch { return {} }
}

/** Второй шаг пройден: код из приложения (aal2) или вход ключом доступа. */
export function secondStepPassed(authHeader: string) {
  const claims = tokenClaims(authHeader)
  return claims.aal === 'aal2' || (Array.isArray(claims.amr) && claims.amr.some(entry => entry?.method === 'passkey'))
}

/** true — вход ещё не подтверждён вторым шагом, действие делать нельзя. */
export function mfaPending(user: UserLike, authHeader: string) {
  const enrolled = (user?.factors ?? []).some(f => f.status === 'verified')
  return enrolled && !secondStepPassed(authHeader)
}

export const MFA_REQUIRED = { error: 'Подтвердите вход кодом из приложения или ключом доступа', code: 'mfa_required' }
