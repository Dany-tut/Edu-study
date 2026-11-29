import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ScrollFade from '../../ScrollFade'
import { CalendarCheck, ClipboardList, Clock, Pencil, Play, Wallet, X } from '../../icons/appIcons'
import { t } from '../../../lib/i18n'
import { Z } from '../../../lib/layers'
import type { RosterPaymentInfo } from '../../../lib/rosterPayments'
import type { StudentWork } from './studentWorks'
import './lessonStatusCard.css'

export function LessonStatusCard({ anchor, name, work, payment, canOpenFinances, onAttendance, onHomework, onClose }: {
  anchor: HTMLButtonElement
  name: string
  work: StudentWork
  payment: RosterPaymentInfo | null
  canOpenFinances: boolean
  onAttendance?: () => void
  onHomework?: () => void
  onClose: (restoreFocus?: boolean) => void
}) {
  const panel = useRef<HTMLElement>(null)
  const [showPayment, setShowPayment] = useState(false)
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
  const paymentDebt = payment?.debt
  const paymentStatus = typeof paymentDebt !== 'number' ? t('Нет данных об оплате')
    : paymentDebt > 0 ? t('Есть долг по оплате') : t('Долга по оплате нет')
  const cash = typeof paymentDebt === 'number' && paymentDebt > 0 ? paymentDebt.toLocaleString() + ' ₽' : null

  return createPortal(<section className="jl-status-card" ref={panel} style={{ zIndex: Z.dropdown }}
    role="dialog" aria-label={t('Карточка занятия')}>
    <header>
      <div><strong>{name}</strong><div>{work.slot.title}</div></div>
      <button type="button" className="jl-status-close" data-hover="layer" aria-label={t('Закрыть')} onClick={() => onClose(true)}><X size={16}/></button>
    </header>
    <ScrollFade maxHeight="min(455px, calc(100dvh - 110px))" fadeHeight={12}>
    <div className="jl-status-grid">
      <StatusTile icon={CalendarCheck} tone={work.present === false ? 'rose' : 'violet'} label={t('Посещение')}
        value={t(work.present === true ? 'Был' : work.present === false ? 'Пропуск' : 'Нет отметки')}
        note={work.transferred ? t('Перенесено, без списания') : work.attendanceReason}
        action={onAttendance && { label: t('Отметить посещение'), run: onAttendance }}/>
      <StatusTile icon={Play} tone="violet" label={t('Запись урока')}
        value={t(work.watched ? 'Запись просмотрена' : work.attendanceCell?.watchStarted ? 'Просмотр начат' : 'Нет отметки о просмотре')}/>
      <StatusTile wide icon={debt ? Clock : ClipboardList} tone={debt ? 'amber' : 'violet'} label={t('Домашняя работа')}
        value={t(work.status)} note={hasHomework ? t(debt ? 'Долг по ДЗ' : 'Долга по ДЗ нет') : undefined}
        action={hasHomework && onHomework ? { label: t('Открыть домашку'), run: onHomework } : undefined}/>
      <StatusTile icon={Wallet} tone={cash ? 'rose' : 'mint'} label={t('Оплата')} value={paymentStatus} note={cash ?? undefined}
        action={(payment || canOpenFinances) ? { label: t('Открыть оплату'), run: () => setShowPayment(v => !v), expanded: showPayment } : undefined}/>
      <StatusTile icon={Pencil} tone="violet" label={t('Оценка за занятие')} value={work.grade ?? t('Без оценки')}
        action={onAttendance && { label: t('Изменить оценку'), run: onAttendance }}/>
    </div>
    {showPayment && <div className="jl-status-payment">
      <strong>{paymentStatus}{cash && ' · ' + cash}</strong>
      {payment?.lastPayment && <div>{t('Последняя оплата')} · {payment.lastPayment}</div>}
      {canOpenFinances && <a href="#/teacher/finances" onClick={() => onClose()}>{t('Перейти в финансы')}</a>}
    </div>}
    </ScrollFade>
  </section>, document.body)
}

function StatusTile({ icon: Icon, tone, label, value, note, wide, action }: {
  icon: typeof Play; tone: string; label: string; value: string | number; note?: string; wide?: boolean
  action?: { label: string; run: () => void; expanded?: boolean }
}) {
  return <article className="jl-status-tile" data-tone={tone} data-wide={wide || undefined}>
    <div className="jl-status-label"><span aria-hidden="true"><Icon size={16}/></span>{label}</div>
    <strong>{value}</strong>
    {note && <small>{note}</small>}
    {action && <button type="button" data-hover="layer" aria-expanded={action.expanded} onClick={action.run}>{action.label}</button>}
  </article>
}
