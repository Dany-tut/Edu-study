// Страница записи на курс по закрытой ссылке: #/c/<token>.
//
// Открывается без входа. Обложка и программа курса, вход Яндекс / VK / почта —
// и сразу кабинет ученика с этим курсом (или «Заявка у автора», если учитель
// включил подтверждение). Концепт: Figma «Искра», стр. 40 (ПК, iPad, iPhone —
// стеклянный низ, Android — сплошные таблетки без стекла).
// Сервер: course_link_info / course_link_join (миграция 20261201120000).

import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { Capacitor } from '@capacitor/core'
import { supabase } from '../../lib/supabase'
import { PLATFORM } from '../../lib/platform'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { getStudentSession, setStudentSession } from '../../lib/studentSession'
import { rememberCabinet } from '../../lib/cabinetChoice'
import { authErrorRu } from '../../lib/authErrors'
import { coverBackground, lessonsLabel, modulesLabel, checkedOnLabel } from '../../lib/catalog'
import {
  fetchCourseLinkInfo, joinCourseByLink, courseLinkStateRu, COURSE_LINK_DEMO, type CourseLinkInfo, type CourseLinkJoinResult,
} from '../../lib/courseLink'
import { customProviderConfigured, setCourseLinkJoin, startSocialLoginCustom, type CustomProvider } from '../../lib/socialAuth'
import FloatField from '../../components/FloatField'
import Switch from '../../components/Switch'
import { WindowSoftEdges } from '../../components/SoftEdge'
import { YandexMark, VkMark } from '../../components/SocialLoginButtons'
import { Check } from '../../components/icons/appIcons'
import '../catalog/catalog.css'
import './courseLinkJoin.css'

function useAuthUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void supabase.auth.getSession().then(({ data }) => { if (alive) setUser(data.session?.user ?? null) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])
  if (user && user.is_anonymous) return null
  return user
}

/** Открыть курс в кабинете ученика — как после записи из Витрины: сессию
 *  ученика ставим, только если её нет или она чужого аккаунта. */
async function openCabinet(student: CourseLinkJoinResult['student']) {
  const current = getStudentSession()
  let keep = false
  if (current) {
    const { data } = await supabase.from('students').select('auth_user_id').eq('id', current.id).maybeSingle()
    const { data: { user } } = await supabase.auth.getUser()
    keep = !!user && data?.auth_user_id === user.id
  }
  if (!keep) setStudentSession({ id: student.id, name: student.name, groupId: student.groupId })
  try { localStorage.setItem(`student_consent_v1_${keep && current ? current.id : student.id}`, '1') } catch { /* no-op */ }
  rememberCabinet('student')
  window.location.hash = '#/'
  window.location.reload()
}

const SOCIAL: Array<{ id: CustomProvider; label: string }> = [
  { id: 'yandex', label: 'Войти через Яндекс' },
  { id: 'vk', label: 'Войти через VK' },
]

export default function CourseLinkJoinPage({ token }: { token: string }) {
  const isDesktop = useIsDesktop()
  const user = useAuthUser()
  const [info, setInfo] = useState<CourseLinkInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [pd, setPd] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [mailOpen, setMailOpen] = useState(false)
  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Перечитываем при смене входа: вошедший видит «Перейти к курсу» или статус заявки.
  // Не ждём сессию: гость видит карточку сразу, вошедший — после её прихода.
  useEffect(() => {
    let alive = true
    fetchCourseLinkInfo(token)
      .then(v => { if (alive) { setInfo(v); setLoadError('') } })
      .catch(e => { if (alive) setLoadError(e instanceof Error ? e.message : 'Страница не загрузилась.') })
    return () => { alive = false }
  }, [token, user?.id])

  const layout = isDesktop || PLATFORM === 'ipad' ? 'desktop' : 'mobile'
  const native = Capacitor.isNativePlatform()
  const socials = native ? [] : SOCIAL.filter(s => customProviderConfigured(s.id) || COURSE_LINK_DEMO)
  const viewer = info?.viewer
  const hasAccess = viewer?.access === 'full'
  const requested = viewer?.request_status === 'requested'
  const closed = !!info && info.state !== 'open' && !hasAccess && !requested

  // ФИО и телефон автор видит у пришедшего (решение Дани 01.12).
  const phoneDigits = phone.replace(/\D/g, '').length
  const personValid = name.trim().split(/\s+/).filter(Boolean).length >= 2 && phoneDigits >= 10 && phoneDigits <= 15
  const person = () => ({ name: name.trim(), phone: phone.trim() })

  async function join(withPerson = true) {
    const r = await joinCourseByLink(token, withPerson ? person() : {})
    if (r.access === 'full') { await openCabinet(r.student); return }
    setInfo(await fetchCourseLinkInfo(token))
  }

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : 'Не получилось. Попробуйте ещё раз.') } finally { setBusy(null) }
  }

  const social = (provider: CustomProvider) => run(provider, async () => {
    setCourseLinkJoin(token, person())
    try { await startSocialLoginCustom(provider, 'student') } catch (e) { setCourseLinkJoin(null); throw e }
  })

  const submitMail = () => run('mail', async () => {
    if (mode === 'signup') {
      const { data, error: e } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim() } } })
      if (e) {
        if (/registered|already/i.test(e.message)) { setMode('signin'); throw new Error('Этот email уже зарегистрирован.\nВойдите с паролем.') }
        throw new Error(authErrorRu(e, 'Не удалось зарегистрироваться.'))
      }
      if (!data.session) throw new Error('Аккаунт создан, но вход не выполнен.\nВойдите с паролем.')
    } else {
      const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (e) throw new Error(authErrorRu(e, 'Не удалось войти.'))
    }
    await join()
  })

  const mailValid = email.includes('@') && password.length >= 6

  const course = info && info.state !== 'not_found' && info.title ? (
    <div className="clj-course">
      <div className="clj-cover" style={{ background: coverBackground(info.cover_tone, info.category) }}>
        <span className="clj-cover-badge">Вас пригласили на курс</span>
      </div>
      <h1 className="cat-h1 clj-title">{info.title}</h1>
      <div className="clj-meta">
        {!!info.modules && <span className="clj-chip">{modulesLabel(info.modules)}</span>}
        {!!info.lessons && <span className="clj-chip">{lessonsLabel(info.lessons)}</span>}
        <span className="clj-chip">бесплатно</span>
      </div>
      <p className="cat-muted clj-author">
        Автор — {info.author}{info.content_checked_on ? ` · ${checkedOnLabel(info.content_checked_on)}` : ''}
      </p>
      {info.subtitle && <p className="cat-sub">{info.subtitle}</p>}
      {(info.outcomes ?? []).length > 0 && (
        <ul className="clj-outcomes">
          {(info.outcomes ?? []).slice(0, 4).map(o => <li key={o}><Check size={16} />{o}</li>)}
        </ul>
      )}
    </div>
  ) : null

  const ready = pd && personValid
  const showForm = !!info && info.state !== 'not_found' && !viewer?.is_owner && !hasAccess && !requested && !closed
  const personBlock = (
    <div className="clj-person">
      <FloatField label="Фамилия, имя и отчество" value={name} onChange={setName} autoComplete="name" maxLength={120} />
      <FloatField label="Телефон" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={setPhone} maxLength={20}
        placeholder="+7 900 123-45-67" error={phone && phoneDigits < 10 ? 'Проверьте номер' : undefined} />
      <label className="cat-consent"><Switch checked={pd} onChange={setPd} label="Согласие на обработку персональных данных" />
        <span>Даю <a href="/consent.html" target="_blank" rel="noopener">согласие на обработку персональных данных</a></span></label>
    </div>
  )

  let action: React.ReactNode
  if (!info) {
    action = loadError ? <p className="cat-error" style={{ whiteSpace: 'pre-line' }}>{loadError}</p> : <p className="cat-muted">Загружаем…</p>
  } else if (info.state === 'not_found') {
    action = <div className="cat-banner clj-banner">{courseLinkStateRu('not_found')} Попросите у автора свежую ссылку.</div>
  } else if (viewer?.is_owner) {
    action = <div className="cat-banner clj-banner">Это ваш курс. Ссылку раздаёте вы — ученики увидят эту страницу.</div>
  } else if (hasAccess) {
    action = <button type="button" className="cat-btn cat-btn-pri clj-main" disabled={!!busy} onClick={() => void run('open', () => join(false))}>{busy ? 'Секунду…' : 'Перейти к курсу'}</button>
  } else if (requested) {
    action = <div className="cat-banner clj-banner">Заявка у автора. Курс откроется, как только он её примет — зайдите по этой же ссылке.</div>
  } else if (closed) {
    action = <div className="cat-banner clj-banner">{courseLinkStateRu(info.state)} Напишите автору курса.</div>
  } else {
    action = (
      <div className="clj-auth">
        {layout === 'desktop' && <h2 className="cat-h2">{info.needs_approval ? 'Войдите — автор подтвердит запись' : 'Войдите — курс откроется сразу'}</h2>}
        {layout === 'desktop' && personBlock}
        {user ? (
          <button type="button" className="cat-btn cat-btn-pri clj-main" disabled={!ready || !!busy} onClick={() => void run('join', () => join())}>
            {busy ? 'Секунду…' : info.needs_approval ? 'Отправить заявку' : 'Начать учиться'}
          </button>
        ) : (
          <>
            {socials.map(s => (
              <button key={s.id} type="button" className={`cat-btn clj-main clj-${s.id}`} disabled={!ready || !!busy} onClick={() => void social(s.id)}>
                {s.id === 'yandex' ? <YandexMark size={20} /> : <VkMark size={20} />}
                {busy === s.id ? 'Открываем…' : s.label}
              </button>
            ))}
            {!mailOpen ? (
              socials.length > 0
                ? <button type="button" className="cat-linkbtn clj-mail-link" disabled={!!busy} onClick={() => setMailOpen(true)}>Почта и пароль</button>
                : <button type="button" className="cat-btn cat-btn-sec clj-main" disabled={!!busy} onClick={() => setMailOpen(true)}>Почта и пароль</button>
            ) : (
              <div className="clj-mail">
                <FloatField label="Почта" type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} />
                <FloatField label="Пароль" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={setPassword}
                  hint={mode === 'signup' ? 'Не короче 6 символов' : undefined} />
                <button type="button" className="cat-btn cat-btn-pri clj-main" disabled={!ready || !mailValid || !!busy} onClick={() => void submitMail()}>
                  {busy === 'mail' ? 'Секунду…' : mode === 'signup' ? 'Создать аккаунт и начать' : 'Войти и начать'}
                </button>
                <button type="button" className="cat-linkbtn" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError('') }}>
                  {mode === 'signup' ? 'У меня уже есть аккаунт' : 'Создать новый аккаунт'}
                </button>
              </div>
            )}
          </>
        )}
        {!ready && <p className="cat-muted clj-note">{layout === 'desktop' ? 'Заполните ФИО, телефон и отметьте согласие — кнопки станут активны.' : 'Заполните ФИО, телефон и согласие выше — кнопки станут активны.'}</p>}
        {error && <p className="cat-error" style={{ whiteSpace: 'pre-line', margin: 0 }}>{error}</p>}
        <p className="cat-muted clj-note">Уже учитесь в Искре? Войдите тем же способом — курс добавится к вашим.</p>
      </div>
    )
  }

  return (
    <div className="cat-root clj-root" data-layout={layout} data-shell={PLATFORM}>
      {(PLATFORM === 'iphone' || PLATFORM === 'ipad') && <WindowSoftEdges />}
      {layout === 'desktop' ? (
        <div className="clj-page">
          <a className="cat-brand clj-brand" href="#/landing"><span className="cat-brand-dot" />Искра</a>
          <div className="clj-card">
            {course}
            <div className="clj-side">{action}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="clj-mobile">{course ?? <div style={{ height: 24 }} />}{showForm && personBlock}</div>
          <div className={`clj-bar clj-bar-${PLATFORM === 'iphone' ? 'glass' : 'solid'}`}>{action}</div>
        </>
      )}
    </div>
  )
}
