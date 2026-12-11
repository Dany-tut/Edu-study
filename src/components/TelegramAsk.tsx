// «Уведомления в Telegram» — один раз на главной ученика, у которого бот ещё
// не подключён (и не заблокирован). Поверхность — как у новогоднего окна
// (StickerSurface): ПК и iPad — окно с ×, iPhone и Android — лист с граббером.
// Если в этот заход уже показали новогоднее окно, ждём следующего захода —
// два окна подряд не показываем. «Не сейчас», ×, фон, свайп — больше не
// спрашиваем; подключить можно в «Профиль → Настройки».
import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import OpticalText from './OpticalText'
import StickerSurface, { useStickerSurface } from './season/stickers/StickerSurface'
import { MODAL_RADIUS } from './Modal'
import { useNewYearAskOpen } from './season/stickers/NewYearAsk'
import { TgPlane, nb } from './StudentTelegram'
import { tactile } from '../lib/feedback'
import { useT } from '../lib/i18n'
import { getViewAs } from '../lib/teacherView'
import { useStudentTelegram } from '../lib/studentTelegram'
import './studentTelegram.css'

const SEEN_KEY = 'iskra:tgAsk:v1'
const DELAY_MS = 2500
const INSET = 8
let shownInPage = false

function seen(): boolean {
  if (shownInPage) return true
  try { return localStorage.getItem(SEEN_KEY) === '1' } catch { return true }
}
function markSeen() {
  shownInPage = true
  try { localStorage.setItem(SEEN_KEY, '1') } catch { /* Держим решение в памяти страницы. */ }
}

export default function TelegramAsk() {
  // Решаем один раз за заход: после показа seen() станет true, а окно и опрос ссылки должны жить.
  const [skip] = useState(() => seen() || Boolean(getViewAs()))
  const t = useT()
  const kind = useStickerSurface()
  const m = useStudentTelegram(!skip)
  const s = m.status
  const nyOpen = useNewYearAskOpen()
  const nyShown = useRef(false)
  if (nyOpen) nyShown.current = true
  const [open, setOpen] = useState(false)

  const eligible = !skip && !!s && !s.linked && !s.blocked
  useEffect(() => {
    if (!eligible || seen()) return
    const timer = setTimeout(() => {
      if (nyShown.current || seen()) return
      markSeen()
      setOpen(true)
    }, DELAY_MS)
    return () => clearTimeout(timer)
  }, [eligible])

  // Подключился, пока окно открыто, — поздравили и закрыли.
  const done = open && Boolean(s?.linked)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => setOpen(false), 2200)
    return () => clearTimeout(timer)
  }, [done])

  if (skip) return null
  const close = () => setOpen(false)

  async function connect() {
    tactile()
    const l = m.link ?? await m.createLink()
    if (!l) return
    if (kind === 'window') window.open(l.url, '_blank', 'noopener')
    else window.location.href = l.url
  }

  const header = (
    <div className={kind === 'window' ? 'stg-ask-window-head' : undefined} style={{ padding: kind === 'window' ? `${INSET}px ${INSET}px 0` : 0 }}>
      <div className="stk-banner stg-ask-banner" style={{
        backgroundImage: 'url(/telegram/ask-banner.jpg)',
        ...(kind === 'window' ? { borderRadius: MODAL_RADIUS - 1 - INSET } : null),
      }}>
        <span className="stk-chip stg-ask-chip">{t('Новое в Искре')}</span>
      </div>
    </div>
  )

  const buttons = (
    <>
      <button type="button" data-hover="layer" className="stk-btn stk-btn--primary stg-ask-main" disabled={m.busy === 'link' || done} onClick={() => { void connect() }}>
        <TgPlane size={18} color="#fff" />
        <OpticalText as="iskra-button-label">{t(done ? 'Готово!' : kind === 'window' && m.link ? 'Открыть Telegram на компьютере' : 'Подключить Telegram')}</OpticalText>
      </button>
      <button type="button" data-hover="layer" className="stk-btn stk-btn--link" onClick={close}>
        <OpticalText as="iskra-button-label">{t(done ? 'Закрыть' : 'Не сейчас')}</OpticalText>
      </button>
    </>
  )

  return (
    <StickerSurface
      open={open} onClose={close} label={t('Уведомления в Telegram')} width={480}
      closeInset={INSET + 14}
      header={header}
      footer={<div className="stk-ask__foot stg-ask-foot">{buttons}</div>}
      sheetFooter={<div className="stk-sheet-foot stg-ask-sheet-foot">{buttons}</div>}
    >
      <div className={kind === 'window' ? 'stk-ask stg-ask-body' : 'stg-ask-body'} style={kind === 'window' ? { paddingTop: 0 } : undefined}>
        <h2 className="stk-ask__title">{done ? t('Telegram подключён') : t('Уведомления в Telegram')}</h2>
        <p className="stk-ask__text">{done
          ? nb(t('Теперь оценки и напоминания будут приходить в Telegram.'))
          : nb(t('Оценки, доработки и напоминания о домашке — прямо в Telegram. Одна карточка на задание, без спама, ночью тихо.'))}</p>
        {!done && <div className="stg-chips stg-ask-chips">{['Оценка сразу', 'Кнопка «К домашке»', 'Тихо ночью'].map(c => <span key={c}>{t(c)}</span>)}</div>}
        {!done && kind === 'window' && m.link && (
          <div className="stg-qr-row stg-ask-qr">
            <a className="stg-qr" href={m.link.url} target="_blank" rel="noreferrer" aria-label={t('Ссылка на бота')}>
              <QRCodeSVG value={m.link.url} size={112} level="M" marginSize={0} />
            </a>
            <div className="stg-qr-text"><strong>{nb(t('Наведи камеру телефона на код'))}</strong><span>{t('Код действует 15 минут')}</span></div>
          </div>
        )}
        {m.error && <p className="stg-error" role="status">{t(m.error)}</p>}
        {!done && <p className="stg-note stg-ask-note">{nb(t('Подключить позже можно в профиле: Настройки → Telegram.'))}</p>}
      </div>
    </StickerSurface>
  )
}
