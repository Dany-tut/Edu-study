// «Уведомления в Telegram» у ученика. Концепт: Figma «Искра», стр. 47, блок D.
//  · ПК и iPad — карточка в «Профиль → Настройки»: QR-код и кнопка, после
//    подключения — переключатели, «Прислать пробное», «Отключить».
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

type Model = ReturnType<typeof useStudentTelegram>

function since(iso: string | null, _t: (s: string) => string): string {
  if (!iso) return ''
  const en = useLang.getState().lang === 'en'
  return (en ? 'since ' : 'с ') + new Date(iso).toLocaleDateString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' })
}

/** Короткие слова и последнее слово не остаются одни в конце/начале строки. */
export function nb(s: string): string {
  return s.replace(/(?<=^|[\s(«])([а-яёА-ЯЁ]{1,2})\s+/g, '$1 ').replace(/\s+(\S+)$/, ' $1')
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

/** ПК и iPad: карточка в правой колонке настроек профиля. */
export function StudentTelegramCard() {
  const t = useT()
  const m = useStudentTelegram()
  const s = m.status
  const linked = Boolean(s?.linked && !s.blocked)
  return (
    <section className="profile-card stg-card" aria-label={t('Уведомления в Telegram')}>
      <div className="stg-head"><TgBadge /><h3>{t('Уведомления в Telegram')}</h3>{linked && CHECK}</div>
      {!s ? <p className="stg-text">{t('Проверяем подключение…')}</p> : linked ? <>
        <p className="stg-text">{[s.username ? '@' + s.username : s.firstName, since(s.linkedAt, t)].filter(Boolean).join(' · ')}</p>
        <LinkedControls m={m} compact />
      </> : <>
        <p className="stg-text">{s.blocked
          ? nb(t('Бот заблокирован в Telegram, поэтому уведомления не приходят. Подключи заново.'))
          : nb(t('Пока нет приложения — Искра пришлёт в Telegram оценки, доработки и напоминания. Одна карточка на задание, без спама.'))}</p>
        {m.link ? <div className="stg-qr-row">
          <a className="stg-qr" href={m.link.url} target="_blank" rel="noreferrer" aria-label={t('Ссылка на бота')}>
            <QRCodeSVG value={m.link.url} size={112} level="M" marginSize={0} />
          </a>
          <div className="stg-qr-text"><strong>{nb(t('Наведи камеру телефона на код'))}</strong><span>{t('Код действует 15 минут')}</span></div>
        </div> : null}
        <button type="button" data-hover="layer" className="stg-btn is-accent" disabled={m.busy === 'link'} onClick={async () => {
          tactile()
          const l = m.link ?? await m.createLink()
          if (l) window.open(l.url, '_blank', 'noopener')
        }}><TgPlane />{t(m.link ? 'Открыть Telegram на компьютере' : 'Подключить Telegram')}</button>
      </>}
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
