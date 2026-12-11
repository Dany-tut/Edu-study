import OpticalText from '../OpticalText'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { checkStaffAccess } from '../../lib/staffAccess'
import { useAsyncTask } from '../../lib/useAsyncTask'
import { useNativeOverlay } from '../../lib/nativeGlass'
import { useT } from '../../lib/i18n'
import TeacherLoginPage from '../../pages/teacher/TeacherLoginPage'
import ScrollFade from '../ScrollFade'
import IskraMark from '../landing/IskraMark'
import { likelyStaff, rememberCabinet, writeStaffHint } from '../../lib/cabinetChoice'
import { linkedStudentProfile } from '../../lib/authActions'
import { setStudentSession } from '../../lib/studentSession'

// Не сотрудник, но к аккаунту привязан ученик (пришёл на курс, учеником стал
// после регистрации не с той вкладки) — сразу в его кабинет, а не на вход препода.
async function studentFallback(signal: AbortSignal, user: string) {
  if (!user) return false
  const row = await linkedStudentProfile(supabase, user, signal).catch(() => null)
  if (!row || signal.aborted) return false
  setStudentSession({ id: row.id, name: row.name, groupId: row.group_id ?? '' })
  rememberCabinet('student')
  window.location.hash = '#/'
  window.location.reload()
  return true
}

function accessScope(session: Session | null | undefined) {
  if (!session) return ''
  let sessionId: unknown
  try {
    const payload = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    sessionId = JSON.parse(atob(payload)).session_id
  } catch { /* A legacy/opaque token is fenced on every rotation. */ }
  return JSON.stringify([session.user.id, typeof sessionId === 'string' && sessionId ? sessionId : session.access_token, session.user.app_metadata?.role ?? null])
}

export default function TeacherRouteGate({ session, children, allowStudentFallback = true }: { session: Session | null | undefined; children: ReactNode; allowStudentFallback?: boolean }) {
  const t = useT()
  const scope = accessScope(session)
  const token = session?.access_token ?? ''
  const [granted, setGranted] = useState<string | null>(null)
  const [suspended, setSuspended] = useState<string | null>(null)
  const [result, setResult] = useState<{ scope: string; token: string; status: 'loading' | 'allowed' | 'denied' | 'error' } | null>(null)
  const [retry, setRetry] = useState(0)
  const { run, cancel } = useAsyncTask()
  const current = result?.scope === scope && result.token === token ? result : null
  const user = session?.user.id ?? ''
  // A likely teacher sees the cabinet during the check; a "no" still closes it.
  const optimistic = !!scope && likelyStaff(session) && current?.status !== 'denied'
  const allowed = !!scope && (granted === scope || optimistic)
  const blockedDraft = allowed && suspended === scope
  const recovery = useRef<HTMLDivElement>(null)
  useNativeOverlay(blockedDraft)

  useEffect(() => {
    setGranted(previous => previous === scope ? previous : null)
    setSuspended(previous => previous === scope ? previous : null)
    if (!scope) { setResult(null); return }
    setResult({ scope, token, status: 'loading' })
    void run(async signal => {
      const staff = await checkStaffAccess(supabase, signal)
      if (!staff && allowStudentFallback && await studentFallback(signal, user)) return null
      return staff
    }, staff => {
      if (staff === null) return
      writeStaffHint(user, staff)
      setGranted(staff ? scope : null)
      setSuspended(null)
      setResult({ scope, token, status: staff ? 'allowed' : 'denied' })
    }, () => { setSuspended(scope); setResult({ scope, token, status: 'error' }) })
    return cancel
  }, [scope, token, user, retry, run, cancel, allowStudentFallback])

  // Portalled dialogs are outside the hidden workspace DOM. Block those roots
  // too while keeping their React state, then restore their original inertness.
  useLayoutEffect(() => {
    if (!blockedDraft || !recovery.current) return
    const appRoot = [...document.body.children].find(node => node.contains(recovery.current))
    const originals = new Map<HTMLElement, { inert: boolean; display: string; priority: string }>()
    const block = () => {
      for (const node of document.body.children) {
        if (!(node instanceof HTMLElement) || node === appRoot) continue
        if (!originals.has(node)) {
          originals.set(node, { inert: node.inert, display: node.style.getPropertyValue('display'), priority: node.style.getPropertyPriority('display') })
          observer.observe(node, { attributes: true, attributeFilter: ['style', 'inert'] })
        }
        if (!node.inert) node.inert = true
        if (node.style.getPropertyValue('display') !== 'none' || node.style.getPropertyPriority('display') !== 'important') node.style.setProperty('display', 'none', 'important')
      }
    }
    const observer = new MutationObserver(block)
    block()
    observer.observe(document.body, { childList: true })
    return () => { observer.disconnect(); originals.forEach((original, node) => {
      node.inert = original.inert
      if (original.display) node.style.setProperty('display', original.display, original.priority)
      else node.style.removeProperty('display')
    }) }
  }, [blockedDraft])

  const login = (accessNotice?: 'denied' | 'error') => <TeacherLoginPage accessNotice={accessNotice}
    onRetryAccess={() => setRetry(value => value + 1)} onLogin={() => setRetry(value => value + 1)} />
  // Общая бренд-шапка gate-экранов: логотип «Искра» для контекста (не голая карточка),
  // всё на токенах темы (в тёмной — тёмный фон/карточка, как на остальных auth-экранах).
  const brand = <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
    <IskraMark size={30} tone="deep" />
    <span style={{ fontSize: 18, fontWeight: 750, color: 'var(--color-text)' }}>{t('Искра')}</span>
  </div>
  if (session === null) return login()
  // A changed user/session/role is fenced during render, before effects run.
  if (!allowed && (session === undefined || !current || current.status === 'loading')) {
    return <ScrollFade maxHeight="100dvh" style={{ position: 'fixed', inset: 0, background: 'var(--color-bg)' }}>
      <div className="auth-page-layout" style={{ minHeight: '100dvh' }}><div className="auth-page-content auth-page-card">
        {brand}
        <p role="status" style={{ margin: 0, color: 'var(--color-muted)', fontSize: 15 }}>{t('Проверяем доступ…')}</p>
      </div></div>
    </ScrollFade>
  }
  return <>
    {allowed && <div key={user} inert={blockedDraft} style={{ display: blockedDraft ? 'none' : 'contents' }}>{children}</div>}
    {blockedDraft && <div ref={recovery}>
      <ScrollFade maxHeight="100dvh" style={{ position: 'fixed', inset: 0, background: 'var(--color-bg)' }}>
        <div className="auth-page-layout" style={{ minHeight: '100dvh' }}><div className="auth-page-content auth-page-card">
          {brand}
          <h1 role="status" style={{ margin: '0 0 6px', color: 'var(--color-text)', fontSize: 22, lineHeight: 1.15, letterSpacing: '-.02em', fontWeight: 740 }}>{t(current?.status === 'loading' ? 'Проверяем доступ…' : 'Не удалось проверить доступ')}</h1>
          <p style={{ margin: '0 0 18px', color: 'var(--color-muted)', fontSize: 14, lineHeight: 1.4 }}>{t('Повторите проверку доступа, чтобы продолжить работу.')}</p>
          <button data-hover="layer" type="button" disabled={current?.status === 'loading'} aria-busy={current?.status === 'loading'}
            onClick={() => setRetry(value => value + 1)}
            style={{ width: '100%', minHeight: 48, padding: 12, border: 0, borderRadius: 14, background: 'var(--grad-purple)', color: '#fff', fontSize: 15, fontWeight: 650, cursor: 'pointer' }}>
            <OpticalText as="iskra-button-label">{t('Проверить доступ ещё раз')}</OpticalText>
          </button>
        </div></div>
      </ScrollFade>
    </div>}
    {!allowed && <div ref={recovery}>{login(current?.status === 'denied' ? 'denied' : 'error')}</div>}
  </>
}
