// #/tg-join — мини-апп Искры внутри Telegram по ссылке группы (Figma «Искра»,
// стр. 49, путь B). Ученик входит своим аккаунтом (обычный вход ученика, без
// выбора роли), видит «Это ты?» и подключает уведомления в этот чат.
// Сервер: tg_group_info (RPC) и Edge Function tg-group-join (проверка подписи
// Telegram + вход). Токен и initData кладёт lib/tgJoin до роутера.
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useT } from '../lib/i18n'
import { tactile } from '../lib/feedback'
import { clearTgJoin, closeTelegramApp, pendingTgJoin } from '../lib/tgJoin'
import { clearStudentSession } from '../lib/studentSession'
import OpticalText from '../components/OpticalText'
import { TgBadge, nb } from '../components/StudentTelegram'
import '../components/studentTelegram.css'

type Info = { group_name: string; teacher_name: string | null; student_name: string | null; valid: boolean }
type Step = 'loading' | 'confirm' | 'busy' | 'done' | 'error'

const ERRORS: Record<string, string> = {
  link: 'Ссылка устарела. Попроси у преподавателя новую.',
  not_in_group: 'Этого аккаунта нет в группе. Войди тем логином, который дал преподаватель.',
  telegram: 'Telegram не подтвердил, кто ты. Закрой окно и нажми «Войти в Искру» в чате ещё раз.',
  auth: 'Вход истёк. Войди ещё раз.',
  noapp: 'Эту ссылку нужно открыть в Telegram: нажми «Войти в Искру» в чате с ботом.',
}

export default function TelegramJoinPage({ session }: { session: Session | null | undefined }) {
  const t = useT()
  const [join] = useState(pendingTgJoin)
  const [info, setInfo] = useState<Info | null>(null)
  const [step, setStep] = useState<Step>('loading')
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const signedIn = !!session && !session.user.is_anonymous

  useEffect(() => {
    if (session === undefined) return
    if (!join) { setError('Не удалось восстановить подключение. Закрой окно и снова нажми «Войти в Искру» в чате с ботом.'); setStep('error'); return }
    if (!join.initData) { setError(ERRORS.noapp); setStep('error'); return }
    if (!signedIn) { window.location.hash = '#/login?next=' + encodeURIComponent('#/tg-join'); return }
    let alive = true
    void supabase.rpc('tg_group_info', { p_token: join.token }).then(({ data, error: e }) => {
      if (!alive) return
      const row = (Array.isArray(data) ? data[0] : data) as Info | null
      if (e) { setError('Не удалось проверить ссылку. Проверь интернет и попробуй ещё раз.'); setStep('error'); return }
      if (!row || !row.valid) { setError(ERRORS.link); setStep('error'); return }
      setInfo(row)
      setStep(row.student_name ? 'confirm' : 'error')
      if (!row.student_name) setError(`${t('Этого аккаунта нет в группе')} «${row.group_name}». ${t('Войди тем логином, который дал преподаватель.')}`)
    })
    return () => { alive = false }
  }, [session, signedIn, join]) // eslint-disable-line react-hooks/exhaustive-deps

  async function connect() {
    if (!join) return
    tactile()
    setStep('busy')
    const { data, error: e } = await supabase.functions.invoke('tg-group-join', { body: { token: join.token, initData: join.initData } })
    if (e || !data?.ok) {
      let code = 'server'
      try { code = (await (e as { context?: Response })?.context?.json())?.error ?? code } catch { /* тело не JSON */ }
      setError(ERRORS[code] ?? 'Не получилось подключить. Попробуй ещё раз.')
      setStep(code === 'server' ? 'confirm' : 'error')
      return
    }
    clearTgJoin()
    setName(String(data.name ?? ''))
    setStep('done')
  }

  async function otherAccount() {
    tactile()
    try { clearStudentSession() } catch { /* restricted Telegram WebView */ }
    await supabase.auth.signOut().catch(() => {})
    window.location.hash = '#/login?next=' + encodeURIComponent('#/tg-join')
  }

  function openIskra() {
    clearTgJoin()
    window.location.hash = '#/'
  }

  const initials = (info?.student_name ?? '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('')

  return (
    <div className="tgj">
      <div className="tgj-card">
        <div className="tgj-banner" style={{ backgroundImage: 'url(/telegram/ask-banner.jpg)' }} />
        {step === 'loading' && <p className="tgj-lead">{t('Загрузка...')}</p>}
        {(step === 'confirm' || step === 'busy') && info && <>
          <div className="tgj-head"><TgBadge size={28} /><h1>{t('Это ты?')}</h1></div>
          <div className="tgj-who">
            <span className="tgj-ava">{initials || '·'}</span>
            <div><strong>{info.student_name}</strong><span>{t('Группа')} «{info.group_name}»{info.teacher_name ? ` · ${info.teacher_name}` : ''}</span></div>
          </div>
          <p className="tgj-lead">{nb(t('Сюда, в этот чат с ботом, будут приходить задания, оценки и напоминания об уроках. Ночью тихо.'))}</p>
          {error && <p className="stg-error" role="status">{t(error)}</p>}
          <button type="button" className="tgj-btn is-accent" disabled={step === 'busy'} onClick={() => { void connect() }}>
            <OpticalText as="iskra-button-label">{t(step === 'busy' ? 'Подключаем…' : 'Подключить уведомления')}</OpticalText>
          </button>
          <button type="button" className="tgj-btn" disabled={step === 'busy'} onClick={() => { void otherAccount() }}>
            <OpticalText as="iskra-button-label">{t('Это не я — войти другим')}</OpticalText>
          </button>
        </>}
        {step === 'done' && <>
          <div className="tgj-head"><TgBadge size={28} /><h1>{name ? `${name}, ${t('готово!')}` : t('Готово!')}</h1></div>
          <p className="tgj-lead">{nb(t('Telegram подключён. Что присылать, можно настроить в Искре: Профиль → Настройки.'))}</p>
          <button type="button" className="tgj-btn is-accent" onClick={() => { if (!closeTelegramApp()) openIskra() }}>
            <OpticalText as="iskra-button-label">{t('Вернуться в чат')}</OpticalText>
          </button>
          <button type="button" className="tgj-btn" onClick={openIskra}>
            <OpticalText as="iskra-button-label">{t('Открыть Искру')}</OpticalText>
          </button>
        </>}
        {step === 'error' && <>
          <div className="tgj-head"><TgBadge size={28} /><h1>{t('Не получилось')}</h1></div>
          <p className="tgj-lead">{t(error)}</p>
          {error === 'Не удалось проверить ссылку. Проверь интернет и попробуй ещё раз.' && <button type="button" className="tgj-btn is-accent" onClick={() => window.location.reload()}><OpticalText as="iskra-button-label">{t('Попробовать ещё раз')}</OpticalText></button>}
          {signedIn && join?.initData && <button type="button" className="tgj-btn is-accent" onClick={() => { void otherAccount() }}>
            <OpticalText as="iskra-button-label">{t('Войти другим аккаунтом')}</OpticalText>
          </button>}
          <button type="button" className="tgj-btn" onClick={() => { if (!closeTelegramApp()) openIskra() }}>
            <OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText>
          </button>
        </>}
      </div>
    </div>
  )
}
