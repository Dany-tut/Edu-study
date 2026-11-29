import OpticalText from '../OpticalText'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { clearStudentSession } from '../../lib/studentSession'
import { useT } from '../../lib/i18n'
import { lockNativeMfaScroll } from '../../lib/nativeGlass'
import { IS_APP, PLATFORM } from '../../lib/platform'
import './mfaKeyboard.css'
import { currentLoginCodeRequest, mfaErrorRu, recoverWithBackupCode, secondStepNeeded, subscribeLoginCodeRequest, verifyCode } from '../../lib/mfa'
import { isPasskeyCancel, listPasskeys, passkeyConfirmLabel, passkeyErrorRu, signInWithPasskey, usePasskeyAvailable } from '../../lib/passkey'
import { KeyRound } from '../icons/appIcons'
import { Alert } from '../Alert'
import AuthHero from '../AuthHero'
import ScrollFade from '../ScrollFade'
import { CodeCells, CodeSubmitButton, IconButton, linkButton, primaryButton } from './MfaParts'

type GateState = 'checking' | 'open' | 'code'

/**
 * Сторож двухфакторной защиты — над всем приложением.
 * После любого входа (почта, Google, Apple), если у аккаунта есть фактор, а вход
 * ещё на уровне aal1, вместо кабинета — экран «Код подтверждения».
 * Вход ключом доступа (amr passkey) уже считается вторым шагом; на экране кода
 * ключом можно подтвердить и вход через Google/почту.
 * Включать защиту или нет — решает сам человек в «Способах входа».
 */
export default function MfaGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>('checking')

  const check = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session || session.user.is_anonymous) { setState('open'); return }
    setState(await secondStepNeeded() ? 'code' : 'open')
  }, [])

  useEffect(() => {
    void check()
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => { void check() }, 0)
    })
    const recheck = () => { void check() }
    window.addEventListener('iskra:mfa-changed', recheck)
    return () => { subscription.unsubscribe(); window.removeEventListener('iskra:mfa-changed', recheck) }
  }, [check])

  // Вход по паролю/коду из письма: код спрашиваем поверх формы, пока сессия
  // ещё во временном клиенте и форма ждёт ответа.
  const loginRequest = useSyncExternalStore(subscribeLoginCodeRequest, currentLoginCodeRequest)
  if (loginRequest) return <>{children}<MfaChallengeScreen key="login" client={loginRequest.client} onPassed={loginRequest.resolve}
    onCancel={() => loginRequest.reject(new DOMException('Cancelled', 'AbortError'))} /></>
  if (state === 'checking') return <div style={{ minHeight: '100dvh', background: 'var(--color-bg)' }} />
  if (state === 'code') return <MfaChallengeScreen onPassed={() => void check()} />
  return <>{children}</>
}

async function signOut() {
  clearStudentSession()
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  window.location.hash = '#/'
}

const isIphoneApp = IS_APP && PLATFORM === 'iphone'
const dockKeyboard = isIphoneApp || (IS_APP && PLATFORM === 'android')

function AuthShell({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = frame.current
    const viewport = window.visualViewport
    if (!element || !viewport) return
    const root = document.documentElement
    let mounted = true
    let nativeResize = false
    let restHeight = window.innerHeight
    if (isIphoneApp) {
      root.classList.add('mfa-iphone-open')
      void lockNativeMfaScroll(true).then(resized => {
        if (!mounted) return
        nativeResize = resized
        update()
      })
    }

    function update() {
      if (!element || !viewport || Math.abs(viewport.scale - 1) > 0.01) return
      const bounds = element.getBoundingClientRect()
      // WKWebView reports its focus pan in offsetTop. Applying that pan to the
      // form moves the scrollport down and clips the card while dragging.
      // Keep the iPhone scrollport at the screen origin and only use its height.
      const top = isIphoneApp ? 0 : Math.max(0, viewport.offsetTop - bounds.top)
      // UIKit has already fitted the WebView. VisualViewport can still report
      // keyboard occlusion for its previous frame during the same animation.
      const height = nativeResize ? bounds.height : isIphoneApp
        ? Math.min(bounds.height, viewport.height)
        : Math.max(0, Math.min(bounds.bottom, viewport.offsetTop + viewport.height) - bounds.top - top)
      restHeight = Math.max(restHeight, bounds.height)
      element.style.setProperty('--mfa-visible-top', `${top}px`)
      element.style.setProperty('--mfa-visible-height', `${height}px`)
      element.style.setProperty('--mfa-rest-height', `${restHeight}px`)
    }

    // A rotated window needs its own unoccluded height.
    function rotate() {
      restHeight = 0
      update()
    }

    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    screen.orientation?.addEventListener('change', rotate)
    return () => {
      mounted = false
      if (isIphoneApp) {
        void lockNativeMfaScroll(false)
        root.classList.remove('mfa-iphone-open')
      }
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      screen.orientation?.removeEventListener('change', rotate)
    }
  }, [])

  const card = <div className="auth-page-content"><div className="auth-page-card">{children}</div></div>
  if (dockKeyboard) {
    return <div ref={frame} className="mfa-keyboard-frame" onClick={event => {
      if (isIphoneApp && !(event.target as Element).closest('.auth-page-card')) {
        const input = document.activeElement
        if (input instanceof HTMLInputElement && frame.current?.contains(input)) input.blur()
      }
    }}>
      <ScrollFade maxHeight="var(--mfa-visible-height, 100dvh)" style={{ top: 'var(--mfa-visible-top, 0px)' }}>
        <div className="auth-page-layout mfa-keyboard-layout">{card}</div>
      </ScrollFade>
    </div>
  }
  return <ScrollFade maxHeight="100dvh" style={{ position: 'fixed', inset: 0, background: 'var(--color-bg)', zIndex: 2000 }}>
    <div className="auth-page-layout" style={{ minHeight: '100dvh' }}>{card}</div>
  </ScrollFade>
}

function focusBackupWithoutScroll(input: HTMLInputElement | null) {
  input?.focus({ preventScroll: true })
}

/** «Код подтверждения»: 6 цифр из приложения или запасной код. */
export function MfaChallengeScreen({ onPassed, client = supabase, onCancel }: { onPassed: () => void; client?: SupabaseClient; onCancel?: () => void }) {
  const t = useT()
  const [backup, setBackup] = useState(false)
  const [code, setCode] = useState('')
  const [backupCode, setBackupCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [factorId, setFactorId] = useState<string | null>(null)
  const passkeyOn = usePasskeyAvailable()
  const [hasPasskey, setHasPasskey] = useState(false)

  useEffect(() => {
    void client.auth.mfa.listFactors().then(({ data, error }) => {
      if (error) setError(mfaErrorRu(error))
      setFactorId(data?.totp?.[0]?.id ?? null)
    })
  }, [client])

  // Кнопка ключа — только если у аккаунта есть ключ (список не прочитался —
  // покажем: системное окно само скажет, что ключа нет).
  useEffect(() => {
    if (!passkeyOn) return
    let alive = true
    void listPasskeys(client).then(list => { if (alive) setHasPasskey(list.length > 0) }, () => { if (alive) setHasPasskey(true) })
    return () => { alive = false }
  }, [client, passkeyOn])

  /**
   * Подтверждение ключом: вход ключом в тот же клиент. Новая сессия (amr
   * passkey) уже считается прошедшей защиту. Ключ обязан быть от этого же
   * аккаунта — иначе возвращаем прежнюю сессию (временный клиент) или выходим.
   */
  const confirmWithPasskey = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    const { data: { session: before } } = await client.auth.getSession()
    try {
      try { await signInWithPasskey(client) }
      catch (e) {
        if (!isPasskeyCancel(e)) setError(passkeyErrorRu(e, 'Не получилось войти по ключу. Введите код из приложения.'))
        return
      }
      const { data: { session: after } } = await client.auth.getSession()
      if (!after || !before || after.user.id !== before.user.id) {
        if (client === supabase) { await signOut(); return }
        if (before) await client.auth.setSession({ access_token: before.access_token, refresh_token: before.refresh_token }).catch(() => {})
        setError('Этот ключ от другого аккаунта. Подтвердите вход кодом из приложения.')
        return
      }
      onPassed()
    } finally { setBusy(false) }
  }

  const submit = async (value = code) => {
    if (busy || value.length !== 6 || !factorId) return
    setBusy(true)
    setError('')
    try { await verifyCode(factorId, value, client); onPassed() }
    catch (e) { setError(mfaErrorRu(e)); setCode('') }
    finally { setBusy(false) }
  }
  const submitBackup = async () => {
    if (busy || backupCode.replace(/[^0-9a-z]/gi, '').length !== 10) return
    setBusy(true)
    setError('')
    try {
      await recoverWithBackupCode(backupCode, client)
      window.dispatchEvent(new Event('iskra:mfa-changed'))
      onPassed()
    }
    catch (e) { setError(mfaErrorRu(e)) }
    finally { setBusy(false) }
  }

  return <AuthShell>
    <AuthHero object="focus" title={t('Код подтверждения')}
      subtitle={t(backup ? 'Введите один из запасных кодов. После входа защита отключится — включите её заново в «Способах входа».' : 'Откройте приложение-аутентификатор и введите 6 цифр для «Искры».')} />
    {backup
      ? <form noValidate onSubmit={event => { event.preventDefault(); void submitBackup() }} style={{ display: 'grid', gap: 12, marginTop: 8 }}>
        <input className="auth-input" aria-label={t('Запасной код')} placeholder="XXXXX-XXXXX" value={backupCode}
          autoFocus={!dockKeyboard} ref={dockKeyboard ? focusBackupWithoutScroll : undefined}
          onChange={event => { setBackupCode(event.target.value.toUpperCase().slice(0, 11)); setError('') }}
          autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" aria-invalid={!!error}
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 52, padding: '0 16px', borderRadius: 14, border: '1px solid var(--color-border)', background: 'var(--color-bg-input)', color: 'var(--color-text)', fontSize: 18, letterSpacing: '.08em', textAlign: 'center', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }} />
        {error && <Alert tone="danger" text={t(error)} />}
        <button data-hover="layer" type="submit" disabled={busy} style={{ ...primaryButton, opacity: busy ? 0.6 : 1 }}><OpticalText as="iskra-button-label">{t(busy ? 'Проверяем…' : 'Войти')}</OpticalText></button>
        <button data-hover="layer" type="button" onClick={() => { setBackup(false); setError('') }} style={linkButton}><OpticalText as="iskra-button-label">{t('Ввести код из приложения')}</OpticalText></button>
      </form>
      : <form noValidate onSubmit={event => { event.preventDefault(); void submit() }} style={{ display: 'grid', gap: 12, marginTop: 8 }}>
        <CodeCells value={code} onChange={value => { setCode(value); setError('') }} onComplete={value => void submit(value)} disabled={busy} invalid={!!error} label={t('Код из приложения')} />
        {error && <Alert tone="danger" text={t(error)} />}
        <CodeSubmitButton code={code} busy={busy} ready={!!factorId} onPaste={value => { setCode(value); setError(''); void submit(value) }} />
        {hasPasskey && <IconButton icon={<KeyRound size={18} />} disabled={busy} onClick={() => void confirmWithPasskey()}
          style={{ width: '100%', minHeight: 48, fontSize: 15 }}>
          <OpticalText as="iskra-button-label">{t(passkeyConfirmLabel())}</OpticalText>
        </IconButton>}
        <button data-hover="layer" type="button" onClick={() => { setBackup(true); setError('') }} style={linkButton}><OpticalText as="iskra-button-label">{t('Использовать запасной код')}</OpticalText></button>
      </form>}
    <button data-hover="layer" type="button" onClick={() => { if (onCancel) onCancel(); else void signOut() }} style={{ ...linkButton, width: '100%', color: 'var(--color-muted)' }}><OpticalText as="iskra-button-label">{t(onCancel ? 'Отмена' : 'Выйти')}</OpticalText></button>
  </AuthShell>
}
