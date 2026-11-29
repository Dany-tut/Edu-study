import OpticalText from '../../components/OpticalText'
import { useEffect, useRef, useState } from 'react'
import { Lock, Sparkles, X } from '../../components/icons/appIcons'
import IskraMark from '../../components/landing/IskraMark'
import TeacherLoginPage from './TeacherLoginPage'
import { supabase } from '../../lib/supabase'
import { useT } from '../../lib/i18n'
import { useAsyncTask } from '../../lib/useAsyncTask'
import { decideOAuthConsent } from '../../lib/oauthConsent'
import ScrollFade from '../../components/ScrollFade'
import ClaudeMark from '../../components/icons/ClaudeMark'
import Switch from '../../components/Switch'
import { MCP_SCOPES, type McpScope, setMcpScopes } from '../../lib/mcpAccess'

type ConsentDetails = {
  authorization_id: string
  redirect_uri?: string
  client: { id: string; name: string; uri?: string }
  scope: string
}

// Куда уйдёт доступ: хост адреса возврата. Имя приложения оно сообщает о себе
// само при регистрации, поэтому учитель сверяет именно адрес.
const KNOWN_HOSTS = ['claude.ai', 'claude.com', 'chatgpt.com']
function redirectInfo(uri?: string): { host: string; known: boolean; local: boolean } {
  try {
    const u = new URL(uri ?? '')
    const host = u.hostname
    const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
    return { host, known: KNOWN_HOSTS.some(h => host === h || host.endsWith('.' + h)), local }
  } catch { return { host: '—', known: false, local: false } }
}

export default function OAuthConsentPage() {
  const t = useT()
  const action = useAsyncTask()
  const busy = action.busy
  const owner = useRef<string | null>(null)
  const [account, setAccount] = useState('')
  const authorizationId = new URLSearchParams(window.location.search).get('authorization_id') ?? ''
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [details, setDetails] = useState<ConsentDetails | null>(null)
  const [problem, setProblem] = useState('')
  // Разделители у шапки и кнопок: появляются, когда за краем есть содержимое,
  // и плавно гаснут, когда прокрутка у этого края закончилась.
  const cardRef = useRef<HTMLElement | null>(null)
  const [edges, setEdges] = useState({ top: false, bottom: false })
  // Права выбирает учитель; по умолчанию — чтение без фото и без записи.
  const [chosen, setChosen] = useState<Set<McpScope>>(() => new Set(MCP_SCOPES.filter(s => s.byDefault).map(s => s.id)))

  useEffect(() => {
    let alive = true
    const check = async () => {
      const { data: auth } = await supabase.auth.getUser()
      if (!alive) return
      if (!auth.user) { setSignedIn(false); return }
      owner.current = auth.user.id
      const { data: staff, error: roleError } = await supabase.rpc('is_staff')
      if (!alive) return
      if (roleError || staff !== true) {
        setSignedIn(true)
        setProblem(t('Подключение доступно только преподавателям Искры.'))
        return
      }
      setSignedIn(true)
      setAccount(auth.user.email ?? t('Текущий преподаватель'))
      if (!authorizationId) {
        setProblem(t('В ссылке подключения нет запроса авторизации. Вернитесь в приложение и начните подключение ещё раз.'))
        return
      }
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
      if (!alive) return
      const current = await supabase.auth.getUser()
      if (!alive) return
      if (current.data.user?.id !== auth.user.id) { setProblem(t('Аккаунт изменился. Обновите страницу подключения.')); return }
      if (error || !data) {
        setProblem(t('Запрос подключения истёк или уже закрыт. Начните подключение Искры в приложении ещё раз.'))
        return
      }
      if ('redirect_url' in data) {
        window.location.assign(data.redirect_url)
        return
      }
      setDetails(data)
    }
    void check().catch(() => { if (alive) { setSignedIn(true); setProblem(t('Не удалось проверить подключение. Обновите страницу и попробуйте ещё раз.')) } })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (owner.current && session?.user.id !== owner.current) {
        action.cancel(); setDetails(null); setProblem(t('Аккаунт изменился. Обновите страницу подключения.'))
      }
    })
    return () => { alive = false; owner.current = null; listener.subscription.unsubscribe() }
  }, [authorizationId])

  useEffect(() => {
    const el = cardRef.current?.querySelector<HTMLElement>('.oauth-consent-scroll')
    if (!el) return
    const update = () => {
      const top = el.scrollTop > 1
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1
      setEdges(prev => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => { el.removeEventListener('scroll', update); ro.disconnect() }
  }, [details, problem, signedIn])

  if (signedIn === false) return <TeacherLoginPage onLogin={() => window.location.reload()} />

  function decide(allow: boolean) {
    if (!authorizationId || busy) return
    setProblem('')
    const clientId = details?.client.id
    void action.run(async signal => {
      // Сначала права в Искре, потом согласие: помощник не получит токен
      // раньше, чем у него появятся выбранные (а не прежние) права.
      if (allow) {
        if (!clientId || !chosen.size) throw new Error('no_scopes')
        await setMcpScopes(clientId, [...chosen])
        signal.throwIfAborted()
      }
      return decideOAuthConsent(authorizationId, allow, owner.current ?? '', signal)
    },
      redirectUrl => window.location.assign(redirectUrl), error => {
        setProblem(t(error instanceof Error && error.message === 'account_changed'
          ? 'Аккаунт изменился. Обновите страницу подключения.'
          : 'Не удалось завершить подключение. Вернитесь в приложение и попробуйте ещё раз.'))
      })
  }

  const appStyle: React.CSSProperties = {
    height: '100dvh', display: 'grid', placeItems: 'center', padding: 16, overflow: 'hidden',
    background: 'var(--color-bg)', color: 'var(--color-text)',
  }
  const cardStyle: React.CSSProperties = {
    height: details && !problem ? 'min(780px, calc(100dvh - 32px))' : undefined, width: '100%', maxWidth: 460, maxHeight: 'calc(100dvh - 32px)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'hidden',
    borderRadius: 24, background: 'var(--color-bg-2)', border: '1px solid var(--color-border-medium)',
    boxShadow: 'var(--shadow-3)',
  }

  return (
    <main style={appStyle}>
      <section ref={cardRef} style={cardStyle}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, padding: '22px 24px', flexShrink: 0 }}>
          <IskraMark size={40} />
          <div style={{ fontSize: 14, fontWeight: 700 }}>{t("Искра · подключение приложения")}</div>
          {/* Разделитель виден, только пока над ним есть прокрученное содержимое. */}
          <span aria-hidden style={{ ...edgeLine, bottom: 0, opacity: edges.top ? 1 : 0 }} />
        </div>
        <ScrollFade maxHeight="100%" style={{ minHeight: 0, flex: 1 }} scrollClassName="oauth-consent-scroll" scrollStyle={{ padding: '0 24px 16px' }}>
        {problem ? (
          <>
            <h1 style={{ fontSize: 22, lineHeight: 1.2, margin: '0 0 10px' }}>{t("Не получилось подключить приложение")}</h1>
            <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-3)', margin: '0 0 20px' }}>{problem}</p>
          </>
        ) : signedIn === null || !details ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--color-text-3)', fontSize: 14 }}>{t("Проверяем подключение…")}</div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
              {(() => { const claude = /^(?:.+\.)?claude\.(?:ai|com)$/.test(redirectInfo(details.redirect_uri).host); return (
                <div style={{ width: 44, height: 44, borderRadius: 15, display: 'grid', placeItems: 'center', background: claude ? 'var(--color-bg-3)' : 'var(--color-purple-soft)', color: 'var(--color-purple-text)' }}>{claude ? <ClaudeMark size={26} /> : <Sparkles size={22} />}</div>) })()}
              <div>
                <div style={{ fontWeight: 750, fontSize: 18, overflowWrap: 'anywhere' }}>{details.client.name}</div>
                <div style={{ marginTop: 2, fontSize: 12, color: 'var(--color-text-3)' }}>{t("Запрашивает доступ к Искре")}</div>
              </div>
            </div>
            {(() => { const r = redirectInfo(details.redirect_uri); return (
              <div style={{ display: 'grid', gap: 4, margin: '0 0 14px', padding: '10px 12px', borderRadius: 14, background: r.known || r.local ? 'var(--color-bg-3)' : 'var(--color-red-soft)', color: r.known || r.local ? 'var(--color-text)' : 'var(--color-red-text)', fontSize: 12, lineHeight: 1.45 }}>
                <span>{t('Доступ получит адрес')}: <strong style={{ overflowWrap: 'anywhere' }}>{r.host}{r.local ? ` (${t('приложение на этом компьютере')})` : ''}</strong></span>
                <span style={{ color: r.known || r.local ? 'var(--color-text-3)' : undefined, overflowWrap: 'anywhere' }}>id {details.client.id}{details.client.uri ? ` · ${details.client.uri}` : ''}</span>
                {!r.known && !r.local && <span>{t('Незнакомый адрес. Разрешайте, только если вы сами начали подключение в этом приложении, а не перешли по присланной ссылке.')}</span>}
              </div>) })()}
            <p style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{t('Вы вошли как')}: <strong>{account}</strong></p>
            <h1 style={{ fontSize: 23, lineHeight: 1.22, margin: '0 0 8px' }}>{t("Разрешить приложению работать в вашем кабинете?")}</h1>
            <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-3)' }}>{t("Приложение получит доступ от вашего имени.")}</p>
            <div style={{ padding: '6px 16px', display: 'grid', borderRadius: 18, background: 'var(--color-bg-3)' }}>
              {MCP_SCOPES.map((s, i) => <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? '1px solid var(--color-border-medium)' : 0 }}>
                <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{t(s.label)}</span>
                  <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--color-text-3)' }}>{t(s.hint)}</span>
                </span>
                <Switch checked={chosen.has(s.id)} disabled={busy} label={t(s.label)} onChange={v => setChosen(prev => {
                  const next = new Set(prev); if (v) next.add(s.id); else next.delete(s.id); return next
                })} />
              </div>)}
            </div>
            {!chosen.size && <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--color-text-3)' }}>{t('Выберите хотя бы одно право.')}</p>}
            <div className="oauth-consent-note" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, margin: '14px 0 18px', padding: 14, borderRadius: 16, background: 'var(--color-purple-soft)', color: 'var(--color-purple-text)' }}>
              <Lock size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span style={{ fontSize: 12, lineHeight: 1.45 }}>{t("Помощник — стороннее приложение: выбранные данные учеников (имя и учебные данные, без контактов и оплат) уйдут его поставщику. Черновики проверяйте в Искре перед публикацией. Права и журнал вызовов — в разделе «Интеграции», там же доступ отзывается сразу.")}</span>
            </div>

          </>
        )}
        </ScrollFade>
        {(problem || (signedIn && details)) && <footer style={{ position: 'relative', padding: '14px 24px 20px', flexShrink: 0 }}>
          <span aria-hidden style={{ ...edgeLine, top: 0, opacity: edges.bottom ? 1 : 0 }} />
          {problem ? <>
            <button data-hover="layer" type="button" onClick={() => window.location.reload()} style={primaryButton}><OpticalText as="iskra-button-label">{t('Попробовать ещё раз')}</OpticalText></button>
            <button data-hover="layer" type="button" onClick={() => { window.location.href = '/#/teacher' }} style={{ ...primaryButton, marginTop: 6, background: 'var(--color-bg-3)', color: 'var(--color-text)' }}><OpticalText as="iskra-button-label">{t('Перейти в Искру')}</OpticalText></button>
          </> : <>
            <button data-hover="layer" type="button" disabled={busy || !chosen.size} onClick={() => decide(true)} style={{ ...primaryButton, opacity: busy || !chosen.size ? 0.65 : 1 }}><OpticalText as="iskra-button-label">{busy ? t('Подключаем…') : t('Разрешить доступ')}</OpticalText></button>
            <button data-hover="layer" type="button" disabled={busy} onClick={() => decide(false)} style={{ width: '100%', minHeight: 44, marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, border: 0, background: 'transparent', color: 'var(--color-text-3)', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}><X size={14} /><OpticalText as="iskra-button-label">{t('Не сейчас')}</OpticalText></button>
          </>}
        </footer>}
      </section>
    </main>
  )
}

const edgeLine: React.CSSProperties = {
  position: 'absolute', left: 0, right: 0, height: 1, background: 'var(--color-border-medium)',
  transition: 'opacity .2s ease', pointerEvents: 'none',
}

const primaryButton: React.CSSProperties = {
  width: '100%', minHeight: 48, border: 0, borderRadius: 14,
  background: 'var(--color-purple-text)', color: 'var(--color-bg)', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer',
}
