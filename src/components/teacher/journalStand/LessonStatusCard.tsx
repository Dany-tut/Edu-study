import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import ScrollFade from '../../ScrollFade'
import { CalendarCheck, ClipboardList, Clock, Play, Wallet, X } from '../../icons/appIcons'
import { useLang, useT } from '../../../lib/i18n'
import { Z } from '../../../lib/layers'
import type { RosterPaymentInfo } from '../../../lib/rosterPayments'
import type { JournalCell } from '../../../lib/courseJournal'
import type { StudentWork } from './studentWorks'
import './lessonStatusCard.css'

export function LessonStatusCard({ anchor, name, work, payment, testPayment, canOpenFinances, renderInlineMarks, onAttendance, onHomework, onClose }: {
  anchor: HTMLButtonElement
  name: string
  work: StudentWork
  payment: RosterPaymentInfo | null
  testPayment?: 'paid' | 'due' | 'debt'
  canOpenFinances: boolean
  renderInlineMarks?: (cell: JournalCell) => ReactNode
  onAttendance?: () => void
  onHomework?: () => void
  onClose: (restoreFocus?: boolean) => void
}) {
  const t = useT()
  const locale = useLang(s => s.lang) === 'ru' ? 'ru-RU' : 'en-GB'
  const panel = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  useLayoutEffect(() => { closeRef.current = onClose }, [onClose])
  useLayoutEffect(() => {
    const element = panel.current
    if (!element) return
    const update = () => {
      if (!anchor.isConnected) { closeRef.current(); return }
      const rect = anchor.getBoundingClientRect()
      const { offsetWidth: width, offsetHeight: height } = element
      const x = rect.right + width + 18 <= innerWidth ? rect.right + 9 : rect.left - width - 9
      element.style.left = Math.max(8, Math.min(x, innerWidth - width - 8)) + 'px'
      element.style.top = Math.max(8, Math.min(rect.top, innerHeight - height - 8)) + 'px'
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.contains(event.target) && !anchor.contains(event.target)) closeRef.current()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      closeRef.current(true)
    }
    const scroll = (event: Event) => {
      if (!(event.target instanceof Node) || !element.contains(event.target)) closeRef.current()
    }
    update()
    element.querySelector('button')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(update)
    observer.observe(element)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', scroll, true)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', scroll, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [anchor])

  const debt = ['Просрочено', 'Ниже порога', 'На доработке', 'Пересдача'].includes(work.status)
  const hasHomework = work.slot.required || work.submitted || work.status !== 'Без ДЗ'
  const paymentStatus = testPayment === 'paid' ? 'Оплачено'
    : testPayment === 'due' ? 'К оплате'
    : testPayment === 'debt' || (payment?.debt ?? 0) > 0 ? 'Есть долг'
    : payment?.paymentDue && payment.paymentAmount ? 'К оплате'
    : typeof payment?.debt === 'number' ? 'Без долга' : 'Оплата не настроена'
  const amount = testPayment ? (testPayment === 'due' ? 1800 : 3600) : paymentStatus === 'К оплате' ? payment?.paymentAmount : payment?.debt
  const rubles = typeof amount === 'number' && amount > 0 ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(amount) : null
  const date = work.attendanceCell?.event?.date ?? work.slot.date
  const day = date ? new Date(date + 'T12:00:00') : null
  const dateLabel = day && Number.isFinite(day.getTime())
    ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(day) : null
  const marks = work.attendanceCell && renderInlineMarks?.(work.attendanceCell)

  return createPortal(<section className="jl-status-card" ref={panel} style={{ zIndex: Z.dropdown }}
    role="dialog" aria-label={t('Карточка занятия')}>
    <header>
      <div><strong>{name}</strong><div>{[work.slot.title, dateLabel].filter(Boolean).join(' · ')}</div></div>
      <button type="button" className="jl-status-close" data-hover="layer" aria-label={t('Закрыть')} onClick={() => onClose(true)}><X size={16}/></button>
    </header>
    <ScrollFade maxHeight="min(455px, calc(100dvh - 110px))" fadeHeight={12}>
    <div className="jl-status-grid">
      <StatusTile wide icon={CalendarCheck} tone={work.present === false ? 'rose' : 'violet'} label={t('Посещение и оценка')}>
        {marks || <>
          <strong>{t(work.present === true ? 'Был' : work.present === false ? 'Пропуск' : 'Нет отметки')} · {work.grade ?? t('Без оценки')}</strong>
          {onAttendance && <button type="button" data-hover="layer" onClick={onAttendance}>{t('Открыть отметки')}</button>}
        </>}
        {(work.transferred || work.attendanceReason) && <small>{work.transferred ? t('Перенесено, без списания') : work.attendanceReason}</small>}
      </StatusTile>
      <StatusTile icon={debt ? Clock : ClipboardList} tone={debt ? 'amber' : 'violet'} label={t('Домашняя работа')}>
        <strong>{t(work.status)}{work.score !== null && work.submitted && <span className="jl-status-score"> · {work.score}%</span>}</strong>
        {hasHomework && onHomework && <button className="jl-status-action" type="button" data-hover="layer" onClick={onHomework}>{t('Открыть домашку')}</button>}
      </StatusTile>
      <StatusTile icon={Play} tone="violet" label={t('Запись урока')}>
        <strong>{t(work.watched ? 'Просмотрена' : work.attendanceCell?.watchStarted ? 'Просмотр начат' : 'Нет отметки о просмотре')}</strong>
      </StatusTile>
      {canOpenFinances && <StatusTile wide icon={Wallet} tone={paymentStatus === 'Есть долг' ? 'rose' : paymentStatus === 'К оплате' ? 'amber' : 'mint'} label={t('Оплата')} aside={testPayment && t('Тестовый пример')}>
        <div className="jl-status-payment-line">
          <strong>{t(paymentStatus)}{rubles && <span className="jl-status-score">{rubles}</span>}</strong>
          {!testPayment && <a className="jl-status-action" href="#/teacher/finances" onClick={() => onClose()}>{t('К оплатам')}</a>}
        </div>
        {!testPayment && payment?.paymentDue && <small>{t('Срок оплаты')} · {payment.paymentDue}</small>}
        {!testPayment && payment?.lastPayment && <small>{t('Последняя оплата')} · {payment.lastPayment}</small>}
      </StatusTile>}
    </div>
    </ScrollFade>
  </section>, document.body)
}

function StatusTile({ icon: Icon, tone, label, wide, aside, children }: {
  icon: typeof Play; tone: string; label: string; wide?: boolean; aside?: string; children: ReactNode
}) {
  return <article className="jl-status-tile" data-tone={tone} data-wide={wide || undefined}>
    <div className="jl-status-label"><span aria-hidden="true"><Icon size={16}/></span>{label}{aside && <small className="jl-status-aside">{aside}</small>}</div>
    {children}
  </article>
}
