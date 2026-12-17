// «Отчёты в Taskly» в профиле ученика и учителя — тот же блок и та же шторка, что
// у «Уведомлений в Telegram» (StudentTelegram.tsx, Figma «Искра», стр. 47, блок D):
//  · ПК и iPad — блок строк в настройках: кнопка и QR-код, после подключения —
//    переключатели видов событий, пробное, отключить;
//  · iPhone и Android — строка в настройках и шторка (MobileSheet).
// Контракт канала — Taskly/server/HUB.md.
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import Switch from './Switch'
import MobileSheet from './MobileSheet'
import FadeText from './FadeText'
import { ChevronRight } from './icons/appIcons'
import { tactile } from '../lib/feedback'
import { useLang, useT } from '../lib/i18n'
import { TASKLY_PREFS, useTasklyHub, type TasklyRole } from '../lib/tasklyHub'
import { nb } from './StudentTelegram'
import './studentTelegram.css'

/** Круглый значок: акцентный круг Искры и белая галочка дела. */
export function TasklyBadge({ size = 24 }: { size?: number }) {
  const s = Math.round(size * 0.62)
  return (
    <span className="stg-badge" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={s} height={s} viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  )
}

const CHECK = <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#34C759"/><path d="M5.5 10.2l3 3 6-6.4" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
const CHECK_SMALL = <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>

function since(iso: string | null): string {
  if (!iso) return ''
  const en = useLang.getState().lang === 'en'
  return (en ? 'since ' : 'с ') + new Date(iso).toLocaleDateString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' })
}

const LEAD: Record<TasklyRole, string> = {
  student: 'Задания, оценки и уроки из Искры — в ленте дня в приложении Taskly.',
  teacher: 'Сданные работы, журнал и новые ученики — в ленте дня в приложении Taskly.',
}
const QUIET = 'С 21:30 до 8:00 события приходят без звука.'

/** ПК и iPad: блок строк в настройках профиля — та же рамка, строки и таблетки, что у Telegram. */
export function TasklySection({ role }: { role: TasklyRole }) {
  const t = useT()
  const m = useTasklyHub(role)
  const s = m.status
  const linked = Boolean(s?.linked)
  const open = async () => {
    tactile()
    const l = m.link ?? await m.createLink()
    if (l) window.open(l.url, '_blank', 'noopener')
  }
  return (
    <section className="stg-sec" aria-label={t('Отчёты в Taskly')}>
      <div>
        <h2>{t('Отчёты в Taskly')}</h2>
        <p>{nb(t(LEAD[role]))}</p>
      </div>
      <div>
        <div className="stg-sec-row">
          <span className="stg-sec-ico"><TasklyBadge size={24} /></span>
          <div className="stg-sec-main"><strong>Taskly</strong>
            <FadeText className="stg-sec-sub">{!s ? t('Проверяем подключение…') : linked ? since(s.linkedAt) : t('Не подключён')}</FadeText></div>
          {linked
            ? <span className="stg-sec-pill is-on">{CHECK_SMALL}{t('Подключено')}</span>
            : <button type="button" data-hover="layer" className="stg-sec-pill" disabled={!s || m.busy === 'link'} onClick={() => { void open() }}>{t(m.link ? 'Открыть' : 'Подключить')}</button>}
        </div>
        {!linked && m.link && <div className="stg-sec-row is-qr">
          <span />
          <div className="stg-qr-row">
            <a className="stg-qr" href={m.link.url} target="_blank" rel="noreferrer" aria-label={t('Ссылка для Taskly')}>
              <QRCodeSVG value={m.link.url} size={96} level="M" marginSize={0} />
            </a>
            <div className="stg-qr-text"><strong>{nb(t('Наведите камеру телефона с Taskly на код'))}</strong><span>{t('Код действует 15 минут')}</span></div>
          </div>
        </div>}
        {linked && s && TASKLY_PREFS[role].map(p => (
          <div key={p.key} className="stg-sec-row">
            <span />
            <div className="stg-sec-main"><strong>{t(p.title)}</strong><span>{t(p.hint)}</span></div>
            <Switch checked={s.prefs[p.key]} onChange={v => { tactile(); void m.setPref(p.key, v) }} label={t(p.title)} />
          </div>
        ))}
      </div>
      {linked && <div className="stg-sec-foot">
        <span>{nb(t(QUIET))}</span>
        <button type="button" data-hover="layer" className="stg-sec-link" disabled={m.busy === 'test'} onClick={() => { tactile(); void m.sendTest() }}>
          {m.testSent ? t('Отправлено') : t('Прислать пробное')}</button>
        <button type="button" data-hover="layer" className="stg-sec-link is-danger" disabled={m.busy === 'unlink'} onClick={() => { tactile(); void m.unlink() }}>
          {t('Отключить')}</button>
      </div>}
      {m.error && <p className="stg-error" role="status">{t(m.error)}</p>}
    </section>
  )
}

type Model = ReturnType<typeof useTasklyHub>

function SheetBody({ m, role }: { m: Model; role: TasklyRole }) {
  const t = useT()
  const s = m.status
  const linked = Boolean(s?.linked)
  return (
  <div className="stg-sheet">
    {linked && s ? <>
      <div className="stg-sheet-head">
        <TasklyBadge size={48} />
        <div className="stg-sheet-who"><strong>{t('Taskly подключён')}</strong><FadeText>{since(s.linkedAt)}</FadeText></div>
        {CHECK}
      </div>
      <p className="stg-label">{t('Что присылать')}</p>
      <div className="stg-prefs">
        {TASKLY_PREFS[role].map(p => (
          <div key={p.key} className="stg-pref">
            <div className="stg-pref-text"><strong>{t(p.title)}</strong><span>{nb(t(p.hint))}</span></div>
            <Switch checked={s.prefs[p.key]} onChange={v => { tactile(); void m.setPref(p.key, v) }} label={t(p.title)} />
          </div>
        ))}
      </div>
      <p className="stg-note">{nb(t(QUIET))}</p>
      <button type="button" data-hover="layer" className="stg-btn is-soft" disabled={m.busy === 'test'} onClick={() => { tactile(); void m.sendTest() }}>
        {m.testSent ? t('Отправлено — загляните в Taskly') : t('Прислать пробное событие')}
      </button>
      <button type="button" data-hover="layer" className="stg-btn is-danger" disabled={m.busy === 'unlink'} onClick={() => { tactile(); void m.unlink() }}>
        {t('Отключить Taskly')}
      </button>
    </> : <>
      <div className="stg-sheet-head" style={{ justifyContent: 'center' }}><TasklyBadge size={64} /></div>
      <h3 className="stg-title">{t('Отчёты в Taskly')}</h3>
      <p className="stg-text is-center">{nb(t(LEAD[role]))}</p>
      <button type="button" className="stg-btn is-accent is-big" disabled={m.busy === 'link'} onClick={async () => {
        tactile()
        const l = m.link ?? await m.createLink()
        if (l) window.location.href = l.url
      }}>{t('Открыть Taskly')}</button>
      <p className="stg-note is-center">{nb(t('Подтвердите подключение в приложении — и готово.'))}<br />{t('Ссылка действует 15 минут.')}</p>
    </>}
    {m.error && <p className="stg-error" role="status">{t(m.error)}</p>}
  </div>
  )
}

/** Содержимое шторки отдельно — для списков со своей строкой (мобильный профиль учителя). */
export function TasklySheetBody({ role }: { role: TasklyRole }) {
  return <SheetBody m={useTasklyHub(role)} role={role} />
}

/** iPhone и Android: строка в настройках + шторка. */
export function TasklyRow({ role, rowHeight }: { role: TasklyRole; rowHeight: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const m = useTasklyHub(role)
  const s = m.status
  const linked = Boolean(s?.linked)
  return <>
    <button type="button" data-hover="layer" className="stg-row" style={{ height: rowHeight }} onClick={() => { tactile(); setOpen(true) }}>
      <span className="stg-row-label"><TasklyBadge size={26} />Taskly</span>
      {linked ? <span className="stg-row-state">{t('Подключён')}<ChevronRight size={18} /></span>
        : <span className="stg-pill">{t('Подключить')}</span>}
    </button>
    <MobileSheet open={open} onClose={() => setOpen(false)} softEdge>
      <SheetBody m={m} role={role} />
    </MobileSheet>
  </>
}
