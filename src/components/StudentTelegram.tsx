// «Уведомления в Telegram» у ученика. Концепт: Figma «Искра», стр. 47, блок D.
//  · ПК и iPad — блок строк в «Профиль → Настройки» под «Способами входа»:
//    кнопка и QR-код, после подключения — переключатели, пробное, отключить.
//  · iPhone и Android — строка в настройках и шторка (MobileSheet).
// Значок Telegram — в цветах Искры: на акцентной кнопке белый самолётик.
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import Switch from './Switch'
import MobileSheet from './MobileSheet'
import FadeText from './FadeText'
import { ChevronRight } from './icons/appIcons'
import { tactile } from '../lib/feedback'
import { useLang, useT } from '../lib/i18n'
import { TG_PREFS, useStudentTelegram } from '../lib/studentTelegram'
import './studentTelegram.css'

const PLANE = 'M3.2 11.3l16.3-6.3c.8-.3 1.5.2 1.2 1.4l-2.8 13.1c-.2.9-.8 1.2-1.5.7l-4.1-3-2 1.9c-.2.2-.4.4-.9.4l.3-4.2 7.6-6.9c.3-.3-.1-.5-.5-.2l-9.4 5.9-4-1.3c-.9-.3-.9-.9.2-1.3z'

/** Самолётик Telegram одним цветом (по умолчанию — цвет текста кнопки). */
export function TgPlane({ size = 18, color = 'currentColor' }: { size?: number; color?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={PLANE} fill={color} /></svg>
}
/** Круглый значок: акцентный круг Искры и белый самолётик. */
export function TgBadge({ size = 24 }: { size?: number }) {
  return (
    <span className="stg-badge" style={{ width: size, height: size }} aria-hidden="true">
      <TgPlane size={Math.round(size * 0.62)} color="#fff" />
    </span>
  )
}

const CHECK = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#34C759"/><path d="M5.5 10.2l3 3 6-6.4" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>

const CHECK_SMALL = <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>

type Model = ReturnType<typeof useStudentTelegram>

function since(iso: string | null, _t: (s: string) => string): string {
  if (!iso) return ''
  const en = useLang.getState().lang === 'en'
  return (en ? 'since ' : 'с ') + new Date(iso).toLocaleDateString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' })
}

/** Короткие слова и последнее слово не остаются одни в конце/начале строки. */
export function nb(s: string): string {
  // Check the left boundary in the callback because older WebKit cannot parse lookbehind.
  return s.replace(/([а-яёА-ЯЁ]{1,2})\s+/g, (match, word: string, start: number) =>
    start === 0 || /[\s(«]/.test(s[start - 1]) ? `${word}\u00a0` : match,
  ).replace(/\s+(\S+)$/, ' $1')
}

/** Переключатели «что присылать» + пробное + отключить (общие для карточки и шторки). */
function LinkedControls({ m, compact }: { m: Model; compact?: boolean }) {
  const t = useT()
  const s = m.status!
  return <>
    <div className={'stg-prefs' + (compact ? ' is-compact' : '')}>
      {TG_PREFS.map(p => (
        <div key={p.key} className="stg-pref">
          <div className="stg-pref-text"><strong>{t(p.title)}</strong>{!compact && <span>{nb(t(p.hint))}</span>}</div>
          <Switch checked={s.prefs[p.key]} onChange={v => { tactile(); void m.setPref(p.key, v) }} label={t(p.title)} />
        </div>
      ))}
    </div>
    <p className="stg-note">{nb(t('Тихие часы: с 21:30 до 8:00 ничего не приходит.'))}</p>
    <button type="button" data-hover="layer" className="stg-btn is-soft" disabled={m.busy === 'test'} onClick={() => { tactile(); void m.sendTest() }}>
      {m.testSent ? t('Отправлено — загляни в Telegram') : t('Прислать пробное сообщение')}
    </button>
    <button type="button" data-hover="layer" className="stg-btn is-danger" disabled={m.busy === 'unlink'} onClick={() => { tactile(); void m.unlink() }}>
      {t('Отключить Telegram')}
    </button>
  </>
}

/** ПК и iPad: блок строк в левой колонке настроек, под «Способами входа» — та же
 *  рамка, строки и таблетки, что у способов входа. */
export function StudentTelegramSection() {
  const t = useT()
  const m = useStudentTelegram()
  const s = m.status
  const linked = Boolean(s?.linked && !s.blocked)
  const who = s && linked ? [s.username ? '@' + s.username : s.firstName, since(s.linkedAt, t)].filter(Boolean).join(' · ') : ''
  const open = async () => {
    tactile()
    const l = m.link ?? await m.createLink()
    if (l) window.open(l.url, '_blank', 'noopener')
  }
  return (
    <section className="stg-sec" aria-label={t('Уведомления в Telegram')}>
      <div>
        <h2>{t('Уведомления в Telegram')}</h2>
        <p>{nb(t('Оценки, доработки и напоминания о домашке. Одна карточка на задание, ночью тихо.'))}</p>
      </div>
      <div>
        <div className="stg-sec-row">
          <span className="stg-sec-ico"><TgBadge size={24} /></span>
          <div className="stg-sec-main"><strong>Telegram</strong>
            <FadeText className="stg-sec-sub">{!s ? t('Проверяем подключение…') : linked ? who : s.blocked ? t('Бот заблокирован — подключи заново') : t('Не подключён')}</FadeText></div>
          {linked
            ? <span className="stg-sec-pill is-on">{CHECK_SMALL}{t('Подключено')}</span>
            : <button type="button" data-hover="layer" className="stg-sec-pill" disabled={!s || m.busy === 'link'} onClick={() => { void open() }}>{t(m.link ? 'Открыть' : 'Подключить')}</button>}
        </div>
        {!linked && m.link && <div className="stg-sec-row is-qr">
          <span />
          <div className="stg-qr-row">
            <a className="stg-qr" href={m.link.url} target="_blank" rel="noreferrer" aria-label={t('Ссылка на бота')}>
              <QRCodeSVG value={m.link.url} size={96} level="M" marginSize={0} />
            </a>
            <div className="stg-qr-text"><strong>{nb(t('Наведи камеру телефона на код'))}</strong><span>{t('Код действует 15 минут')}</span></div>
          </div>
        </div>}
        {linked && s && TG_PREFS.map(p => (
          <div key={p.key} className="stg-sec-row">
            <span />
            <div className="stg-sec-main"><strong>{t(p.title)}</strong><span>{t(p.hint)}</span></div>
            <Switch checked={s.prefs[p.key]} onChange={v => { tactile(); void m.setPref(p.key, v) }} label={t(p.title)} />
          </div>
        ))}
      </div>
      {linked && <div className="stg-sec-foot">
        <span>{nb(t('Тихие часы: с 21:30 до 8:00 ничего не приходит.'))}</span>
        <button type="button" data-hover="layer" className="stg-sec-link" disabled={m.busy === 'test'} onClick={() => { tactile(); void m.sendTest() }}>
          {m.testSent ? t('Отправлено') : t('Прислать пробное')}</button>
        <button type="button" data-hover="layer" className="stg-sec-link is-danger" disabled={m.busy === 'unlink'} onClick={() => { tactile(); void m.unlink() }}>
          {t('Отключить')}</button>
      </div>}
      {m.error && <p className="stg-error" role="status">{t(m.error)}</p>}
    </section>
  )
}

/** iPhone и Android: строка в настройках + шторка. */
export function StudentTelegramRow({ rowHeight }: { rowHeight: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const m = useStudentTelegram()
  const s = m.status
  const linked = Boolean(s?.linked && !s.blocked)
  return <>
    <button type="button" data-hover="layer" className="stg-row" style={{ height: rowHeight }} onClick={() => { tactile(); setOpen(true) }}>
      <span className="stg-row-label"><TgBadge size={26} />{t('Telegram')}</span>
      {linked ? <span className="stg-row-state">{t('Подключён')}<ChevronRight size={18} /></span>
        : <span className="stg-pill">{t('Подключить')}</span>}
    </button>
    <MobileSheet open={open} onClose={() => setOpen(false)} softEdge>
      <div className="stg-sheet">
        {linked && s ? <>
          <div className="stg-sheet-head">
            <TgBadge size={48} />
            <div className="stg-sheet-who"><strong>{t('Telegram подключён')}</strong>
              <FadeText>{[s.username ? '@' + s.username : s.firstName, since(s.linkedAt, t)].filter(Boolean).join(' · ')}</FadeText></div>
            {CHECK}
          </div>
          <p className="stg-label">{t('Что присылать')}</p>
          <LinkedControls m={m} />
        </> : <>
          <img className="stg-art" src="/telegram/ogonek-tg.jpg" alt="" width={124} height={124} />
          <h3 className="stg-title">{t('Уведомления в Telegram')}</h3>
          <p className="stg-text is-center">{s?.blocked
            ? nb(t('Бот заблокирован в Telegram, поэтому уведомления не приходят. Подключи заново.'))
            : nb(t('Пока нет приложения — Искра пришлёт в Telegram оценки, доработки и напоминания. Одна карточка на задание, без спама.'))}</p>
          <div className="stg-chips">{['Оценка сразу', 'Кнопка «К домашке»', 'Тихо ночью'].map(c => <span key={c}>{t(c)}</span>)}</div>
          <button type="button" className="stg-btn is-accent is-big" disabled={m.busy === 'link'} onClick={async () => {
            tactile()
            const l = m.link ?? await m.createLink()
            if (l) window.location.href = l.url
          }}><TgPlane size={20} />{t('Открыть Telegram')}</button>
          <p className="stg-note is-center">{nb(t('Нажми «Запустить» в чате с ботом — и готово.'))}<br />{t('Ссылка действует 15 минут.')}</p>
        </>}
        {m.error && <p className="stg-error" role="status">{t(m.error)}</p>}
      </div>
    </MobileSheet>
  </>
}
