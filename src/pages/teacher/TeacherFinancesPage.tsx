import OpticalText from '../../components/OpticalText'
import TeacherPageScroll from '../../components/teacher/TeacherPageScroll'
import HScrollFade from '../../components/HScrollFade'
import './teacherFinances.css'
import { useState, useMemo } from 'react'
import FadeText from '../../components/FadeText'
import { useIsDesktop } from '../../lib/useIsDesktop'
import Modal from '../../components/Modal'
import TeacherSelect from '../../components/teacher/TeacherSelect'
import { Alert } from '../../components/Alert'
import { useAsyncTask } from '../../lib/useAsyncTask'
import { paymentAmount, paymentLessons } from '../../lib/paymentInput'
import Segmented from '../../components/Segmented'
import { FIELD } from '../../lib/fieldStyle'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, X, Check, ChevronDown, ChevronUp,
  TrendingUp, AlertCircle, Clock, CheckCircle2, Trash2,
} from '../../components/icons/appIcons'
import { useAllStudents, useGroups, reloadAllStudents } from '../../lib/useGroups'
import { usePayments, useFinanceSummary, addPayment, deletePayment } from '../../lib/useFinances'
import { useT, useTc } from '../../lib/i18n'
import type { Student } from '../../data/teacherMockData'
import { DEMO_GROUPS, isDemoId } from '../../data/teacherDevDemo'
import { DEMO_FINANCE_STUDENTS, DEMO_FINANCE_SUMMARY, demoPaymentsFor } from '../../data/teacherFinanceDemo'
import { type Billing, useBilling, planLine, billingStatus } from '../../lib/billing'
import { TrackStrip, StatusChip, MoveDecision, BillingPlanModal, StudentJournalModal } from '../../components/teacher/finance/BillingParts'

// ── helpers ────────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return n.toLocaleString('ru-RU')
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

function diffDays(iso: string) {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const due   = new Date(iso); due.setHours(0, 0, 0, 0)
  return Math.round((due.getTime() - today.getTime()) / 86_400_000)
}

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

type PaymentStatus = 'overdue' | 'soon' | 'pending' | 'ok'

function getStatus(s: Student): PaymentStatus {
  if (!s.paymentDue) return 'ok'
  const d = diffDays(s.paymentDue)
  if (d < 0)  return 'overdue'
  if (d <= 3) return 'soon'
  if (d <= 14) return 'pending'
  return 'ok'
}

type FilterTab = 'all' | 'overdue' | 'soon' | 'paid' | 'decide' | 'debt' | 'unset'

// ── AddPaymentModal ────────────────────────────────────────────────────────────

export function AddPaymentModal({ student, students, onClose, onSaved, v2 = false }: {
  student: Student | null; students: Student[]; onClose: () => void; onSaved: () => void
  /** Финансы v2: платёж — это деньги; занятия не вводятся. */
  v2?: boolean
}) {
  const t = useT()
  const { tn } = useTc()
  const [studentId, setStudentId] = useState(student?.id ?? '')
  const [amount, setAmount] = useState(student?.paymentAmount ? String(student.paymentAmount) : '')
  const [lessons, setLessons] = useState(v2 ? '0' : '4')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const action = useAsyncTask()
  function close() { action.cancel(); onClose() }
  function save() {
    const selected = students.find(s => s.id === studentId)
    const amt = paymentAmount(amount), count = paymentLessons(lessons)
    if (!selected) { setError(t('Выберите ученика для оплаты.')); return }
    if (amt === null) { setError(t('Укажите положительную сумму в целых рублях, не больше 2 147 483 647.')); return }
    if (count === null) { setError(t('Укажите целое неотрицательное количество занятий.')); return }
    setError('')
    // DEV-демо: платёж демо-ученика в базу не уходит.
    if (isDemoId(selected.id)) { onSaved(); onClose(); return }
    void action.run(signal => addPayment({ studentId: selected.id, amount: amt, lessonsPaid: count, note }, signal),
      () => { onSaved(); onClose() },
      () => setError(t('Не удалось подтвердить сохранение платежа.\nПроверьте список оплат перед повтором. Введённые данные сохранены.')))
  }
  const field = { ...FIELD, fontSize: 16, minHeight: 48 }
  return <Modal title={t('Отметить оплату')} width={420} onClose={close}
    footer={<><button type="button" className="cj-button" style={{ minHeight: 44 }} onClick={close}><OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText></button><button type="button" className="cj-button cj-primary" style={{ minHeight: 44 }} disabled={action.busy || !studentId || !amount} onClick={save}><OpticalText as="iskra-button-label">{action.busy ? t('Сохраняем...') : t('Сохранить платёж')}</OpticalText></button></>}>
    <div style={{ display: 'grid', gap: 14 }}>
      <label style={{ display: 'grid', gap: 6 }}>{t('Ученик')}
        <TeacherSelect disabled={action.busy} clearable={!action.busy} value={studentId} options={students.map(s => ({ value: s.id, label: tn(s.name) }))} onChange={setStudentId} placeholder={t('Выберите ученика')} triggerStyle={field} />
      </label>
      <label style={{ display: 'grid', gap: 6 }}>{t('Сумма, ₽')}
        <input style={field} type="text" inputMode="numeric" placeholder="4 500" value={amount} onChange={e => setAmount(e.target.value)} disabled={action.busy} />
      </label>
      {!v2 && <label style={{ display: 'grid', gap: 6 }}>{t('Занятий оплачено')}
        <input style={field} type="text" inputMode="numeric" placeholder="4" value={lessons} onChange={e => setLessons(e.target.value)} disabled={action.busy} />
      </label>}
      <label style={{ display: 'grid', gap: 6 }}>{t('Заметка (необязательно)')}
        <input style={field} placeholder={t('Перевод на карту...')} value={note} onChange={e => setNote(e.target.value)} disabled={action.busy} />
      </label>
      {error && <Alert tone="danger" text={error} />}
    </div>
  </Modal>
}

// ── StudentRow ─────────────────────────────────────────────────────────────────

function StudentRow({
  student,
  groupName,
  compact = false,
  onPay,
  expanded,
  onToggle,
  onChanged,
  v2 = false,
  billing,
  onTrack,
  onSetup,
}: {
  student: Student
  groupName: string
  compact?: boolean
  onPay: (s: Student) => void
  expanded: boolean
  onToggle: () => void
  onChanged: () => void
  /** Финансы v2: тариф, трек и статус из billing_overview. */
  v2?: boolean
  billing?: Billing
  onTrack?: () => void
  onSetup?: () => void
}) {
  const t = useT()
  const { tn } = useTc()
  const status = getStatus(student)
  const live = usePayments(student.id)
  const payments = isDemoId(student.id) ? demoPaymentsFor(student.id) : live.payments
  const deletion = useAsyncTask()
  const [deleteError, setDeleteError] = useState('')

  const statusColor = status === 'overdue' ? 'var(--color-red-text)'
    : status === 'soon' ? '#D07020'
    : status === 'pending' ? 'var(--color-text-2)'
    : 'var(--color-green-text)'

  const avatarBg = status === 'overdue' ? 'var(--color-red-soft)'
    : status === 'soon' ? 'var(--color-peach-soft)'
    : 'var(--color-purple-soft)'

  const balance = student.lessonBalance ?? 0

  function handleDelete(id: string) {
    if (isDemoId(id)) return
    setDeleteError('')
    void deletion.run(signal => deletePayment(id, signal),
      () => { onChanged() },
      () => setDeleteError(t('Не удалось удалить платёж. Попробуйте ещё раз.')))
  }

  return (
    <div style={{
      borderBottom: '1px solid var(--color-border)',
    }}>
      {/* Main row */}
      <div
        style={{
          display: compact ? 'grid' : 'flex', gridTemplateColumns: compact ? '34px minmax(0, 1fr) auto' : undefined, alignItems: 'center', gap: 10,
          padding: '12px 16px', cursor: 'pointer',
        }}
        onClick={onToggle}
      >
        {/* Avatar */}
        <div style={{
          width: 34, height: 34, borderRadius: '50%', flexShrink: 0, gridColumn: compact ? 1 : undefined, gridRow: compact ? '1 / span 2' : undefined,
          background: avatarBg,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 11, fontWeight: 700, color: statusColor,
        }}>
          {initials(tn(student.name))}
        </div>

        {/* Name + status */}
        <div style={{ flex: 1, minWidth: 0, gridColumn: compact ? 2 : undefined, gridRow: compact ? 1 : undefined }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', display: 'flex', flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'stretch' : 'baseline', gap: compact ? 2 : 6, minWidth: 0 }}>
            <FadeText>{tn(student.name).split(' ').slice(0, 2).join(' ')}</FadeText>
            <FadeText style={{ fontSize: 11, color: 'var(--color-text-3)', fontWeight: 400 }}>{groupName}</FadeText>
          </div>
          {v2 ? <div style={{ fontSize: 12, marginTop: 1, color: billing?.kind ? 'var(--color-text-2)' : 'var(--color-amber-text)' }}><FadeText>{planLine(billing)}</FadeText></div> :
          <div style={{ fontSize: 11, color: statusColor, marginTop: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
            {status === 'overdue' && <><AlertCircle size={12} /> {t('просрочено')} {Math.abs(diffDays(student.paymentDue!))} {t('дн.')}</>}
            {status === 'soon'    && <><Clock size={12} /> {t('через')} {diffDays(student.paymentDue!)} {t('дн.')}</>}
            {status === 'pending' && <><Clock size={12} /> {t('до')} {fmtDate(student.paymentDue!)}</>}
            {status === 'ok'     && balance > 0 && <><CheckCircle2 size={12} /> {t('баланс')} {balance} {t('зан.')}</>}
            {status === 'ok'     && balance <= 0 && '—'}
          </div>}
        </div>

        {v2 ? <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: compact ? 'wrap' : 'nowrap', minWidth: 0, gridColumn: compact ? 2 : undefined, gridRow: compact ? 2 : undefined, flex: compact ? undefined : '0 1 auto' }}>
          <TrackStrip billing={billing} onOpen={() => onTrack?.()} />
          <span style={{ marginLeft: compact ? 'auto' : 12 }}><StatusChip {...billingStatus(billing)} /></span>
        </div> :
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: compact ? 'wrap' : 'nowrap', minWidth: 0, gridColumn: compact ? 2 : undefined, gridRow: compact ? 2 : undefined }}>
        {/* Balance chip */}
        <div style={{
          padding: '4px 8px', borderRadius: 8,
          background: balance < 0 ? 'var(--color-red-soft)' : balance === 0 ? 'var(--color-bg-3)' : 'var(--color-green-soft)',
          fontSize: 11, fontWeight: 700,
          color: balance < 0 ? 'var(--color-red-text)' : balance === 0 ? 'var(--color-text-3)' : 'var(--color-green-text)',
          flexShrink: 0, maxWidth: '100%',
        }}>
          <FadeText>{`${balance > 0 ? '+' : ''}${balance} ${t('зан.')}`}</FadeText>
        </div>

        {/* Amount */}
        {student.paymentAmount ? (
          <div style={{ textAlign: 'right', flexShrink: compact ? 1 : 0, minWidth: 0, maxWidth: '100%', marginRight: compact ? 0 : 4 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: statusColor }}>
              <FadeText>{`${fmt(student.paymentAmount)} ₽`}</FadeText>
            </div>
          </div>
        ) : null}

        </div>}
        {/* Pay button */}
        <motion.button data-hover="layer"
          whileTap={{ scale: 0.95 }}
          onClick={e => { e.stopPropagation(); if (v2 && !billing?.kind) onSetup?.(); else onPay(student) }}
          style={{
            padding: '6px 12px', borderRadius: 9, minHeight: 44, gridColumn: compact ? 3 : undefined, gridRow: compact ? 2 : undefined,
            background: (v2 ? !billing?.kind || (billing?.debt ?? 0) > 0 : status === 'overdue' || status === 'soon')
              ? 'var(--grad-purple)'
              : 'var(--color-bg-3)',
            border: (v2 ? !billing?.kind || (billing?.debt ?? 0) > 0 : status === 'overdue' || status === 'soon')
              ? 'none'
              : '1px solid var(--color-border)',
            color: (v2 ? !billing?.kind || (billing?.debt ?? 0) > 0 : status === 'overdue' || status === 'soon')
              ? '#fff'
              : 'var(--color-text-2)',
            fontSize: 12, fontWeight: 600,
            cursor: 'pointer', flexShrink: 0,
          } as React.CSSProperties}
        >
          <OpticalText as="iskra-button-label">{v2 ? (billing?.kind ? t('Платёж') : t('Настроить')) : t('Оплачено')}</OpticalText>
        </motion.button>

        {/* Expand toggle */}
        <button data-hover="layer" type="button" aria-label={t('История платежей') + ': ' + tn(student.name)} aria-expanded={expanded} onClick={e => { e.stopPropagation(); onToggle() }} style={{ color: 'var(--color-text-3)', flexShrink: 0, border: 0, borderRadius: 9, background: 'transparent', cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gridColumn: compact ? 3 : undefined, gridRow: compact ? 1 : undefined, justifySelf: 'end' }}>
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {deleteError && <Alert tone="danger" text={deleteError} />}
      {/* Payment history */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{
              margin: '0 16px 12px',
              background: 'var(--color-bg-3)',
              borderRadius: 10, overflow: 'hidden',
            }}>
              {payments.length === 0 ? (
                <div style={{ padding: '14px 14px', fontSize: 12, color: 'var(--color-text-3)', textAlign: 'center' }}>
                  {t('История платежей пуста')}
                </div>
              ) : payments.map((p, i) => (
                <div key={p.id} style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 12px',
                  borderBottom: i < payments.length - 1 ? '1px solid var(--color-border)' : 'none',
                }}>
                  <CheckCircle2 size={14} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                  <div style={{ flex: 1, fontSize: 12, color: 'var(--color-text-2)' }}>
                    {fmtDate(p.paidAt)}
                    {p.lessonsPaid > 0 && <span style={{ color: 'var(--color-text-3)' }}> · {p.lessonsPaid} {t('зан.')}</span>}
                    {p.note && <span style={{ color: 'var(--color-text-3)' }}> · {p.note}</span>}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-green-text)' }}>
                    +{fmt(p.amount)} ₽
                  </div>
                  <button data-hover="layer"
                    aria-label={t('Удалить платёж')}
                    disabled={deletion.busy}
                    onClick={() => handleDelete(p.id)}
                    style={{
                      background: 'none', border: 'none', borderRadius: 6, cursor: 'pointer',
                      color: 'var(--color-text-3)', padding: 2, display: 'flex',
                      minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function TeacherFinancesPage() {
  const t = useT()
  const desktop = useIsDesktop()
  const realStudents = useAllStudents()
  const { groups: realGroups } = useGroups()
  // DEV-only: без входа учителя показываем демо-кабинет Дарьи (teacherFinanceDemo.ts).
  const demo = import.meta.env.DEV && realStudents.length === 0
  const students = demo ? DEMO_FINANCE_STUDENTS : realStudents
  const groups = demo && realGroups.length === 0 ? DEMO_GROUPS : realGroups
  const [filter, setFilter]       = useState<FilterTab>('all')
  const [paying, setPaying]       = useState<Student | null | undefined>(undefined)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const liveSummary = useFinanceSummary(reloadKey)
  const billing = useBilling(reloadKey)
  const v2 = !demo && billing.rows !== null && billing.ready
  const [journalFor, setJournalFor] = useState<Student | null>(null)
  const [setupFor, setSetupFor] = useState<Student | null>(null)
  const subjectOf = (s: Student) => groups.find(g => g.id === s.groupId)?.name || s.subject || ''
  const bill = (s: Student) => billing.rows?.get(s.id)
  const moves = useMemo(() => {
    const seen = new Map<string, { move: NonNullable<ReturnType<typeof bill>>['pendingMoves'][number]; names: string[] }>()
    for (const s of students) for (const m of bill(s)?.pendingMoves ?? []) {
      const e = seen.get(m.id) ?? { move: m, names: [] }
      e.names.push(s.name.split(' ').slice(0, 2).join(' ')); seen.set(m.id, e)
    }
    return [...seen.values()]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, billing.rows])
  const owedTotal = useMemo(() => students.reduce((n, s) => n + (bill(s)?.owedLessons ?? 0), 0),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [students, billing.rows])
  const summary = demo ? DEMO_FINANCE_SUMMARY : liveSummary
  function handlePaid() {
    setReloadKey(k => k + 1)
    void reloadAllStudents()
  }

  const studentsWithDue = useMemo(() =>
    students.filter(s => s.paymentDue || (s.lessonBalance ?? 0) < 0)
  , [students])

  const filtered = useMemo(() => {
    if (v2) {
      if (filter === 'decide') return students.filter(x => (bill(x)?.pendingMoves.length ?? 0) > 0 || bill(x)?.track.some(c => c.state === 'move'))
      if (filter === 'debt') return students.filter(x => (bill(x)?.debt ?? 0) > 0)
      if (filter === 'paid') return students.filter(x => bill(x)?.kind && !(bill(x)?.debt))
      if (filter === 'unset') return students.filter(x => !bill(x)?.kind)
      // «Все» — у кого настроена оплата, есть уроки в периоде или старый долг;
      // пустые карточки без уроков остаются во вкладке «Не настроено».
      return students.filter(x => bill(x)?.kind || (bill(x)?.track.length ?? 0) > 0 || (x.lessonBalance ?? 0) < 0)
    }
    const s = studentsWithDue
    if (filter === 'all')     return s
    if (filter === 'overdue') return s.filter(x => getStatus(x) === 'overdue')
    if (filter === 'soon')    return s.filter(x => getStatus(x) === 'soon' || getStatus(x) === 'pending')
    if (filter === 'paid')    return students.filter(x => !x.paymentDue && (x.lessonBalance ?? 0) >= 0)
    return s
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentsWithDue, students, filter, v2, billing.rows])

  const overdueCount = useMemo(() => studentsWithDue.filter(s => getStatus(s) === 'overdue').length, [studentsWithDue])
  const soonCount    = useMemo(() => studentsWithDue.filter(s => getStatus(s) === 'soon' || getStatus(s) === 'pending').length, [studentsWithDue])

  const tabs: { id: FilterTab; label: string; count?: number }[] = v2 ? [
    { id: 'all', label: t('Все'), count: students.filter(x => bill(x)?.kind || (bill(x)?.track.length ?? 0) > 0 || (x.lessonBalance ?? 0) < 0).length },
    { id: 'decide', label: t('Требует решения'), count: moves.length || undefined },
    { id: 'debt', label: t('Долги'), count: students.filter(x => (bill(x)?.debt ?? 0) > 0).length || undefined },
    { id: 'paid', label: t('Оплачено') },
    { id: 'unset', label: t('Не настроено'), count: students.filter(x => !bill(x)?.kind).length || undefined },
  ] : [
    { id: 'all',     label: t('Все') },
    { id: 'overdue', label: t('Просрочено'), count: overdueCount },
    { id: 'soon',    label: t('На подходе'),  count: soonCount },
    { id: 'paid',    label: t('Оплачено') },
  ]

  // Lifted under the topbar so content melts into the progressive-blur strip
  // instead of hard-clipping (shared scroll-under-topbar recipe).
  return (
    <>
      <TeacherPageScroll>
      <div className="finance-page">

        <header className="finance-header">
          <div className="finance-identity">
            <h1>{t('Финансы')}</h1>
            <p>{new Date().toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</p>
          </div>
          <HScrollFade padX={2} padTop={3} padBottom={3} fadeWidth={22} style={{ minWidth: 0, maxWidth: '100%', justifySelf: 'center' }}>
            <Segmented
              variant="filter" value={filter} onChange={setFilter}
              items={tabs.map(tab => ({
                id: tab.id, title: tab.label,
                label: tab.label, count: tab.count, countTone: tab.id === 'overdue' || tab.id === 'debt' ? 'danger' as const : 'accent' as const,
              }))}
            />
          </HScrollFade>
          <motion.button data-hover="layer" type="button" className="finance-add" whileTap={{ scale: 0.96 }} onClick={() => setPaying(null)}>
            <Plus size={16} /> <OpticalText as="iskra-button-label">{t('Платёж')}</OpticalText>
          </motion.button>
        </header>

        {/* KPI strip */}
        <div className="finance-card finance-summary">
          {[
            { label: t('Получено'),  value: fmt(summary.received),  color: 'var(--color-green-text)', icon: <CheckCircle2 size={14} /> },
            { label: t('Ожидается'), value: fmt(summary.expected),  color: 'var(--color-text)',        icon: <Clock size={14} /> },
            { label: t('Долг'),      value: fmt(summary.debt),      color: 'var(--color-red-text)',    icon: <AlertCircle size={14} /> },
            v2 ? { label: t('Должны уроков'), value: String(owedTotal), color: 'var(--color-purple-text)', icon: <Clock size={14} />, unit: '' }
              : { label: t('Прогноз'),   value: fmt(summary.forecast),  color: 'var(--color-text)',        icon: <TrendingUp size={14} /> },
          ].map((item: { label: string; value: string; color: string; icon: React.ReactNode; unit?: string }) => (
            <div key={item.label}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                {item.icon} <FadeText>{item.label}</FadeText>
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: item.color, marginTop: 4, letterSpacing: '-0.5px' }}>
                <FadeText>{`${item.value}${item.unit ?? ' ₽'}`}</FadeText>
              </div>
            </div>
          ))}
        </div>

        {v2 && moves.length > 0 && <div style={{ display: 'grid', gap: 8 }}>
          {moves.map(m => <MoveDecision key={m.move.id} move={m.move} who={m.names.join(', ')} onDone={handlePaid} />)}
        </div>}

        {/* Student list */}
        <div className="finance-card">
          {filtered.length === 0 ? (
            <div style={{
              padding: '40px 20px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
            }}>
              <CheckCircle2 size={32} strokeWidth={1.5} style={{ color: 'var(--color-text-3)' }} />
              <div style={{ fontSize: 13, color: 'var(--color-text-3)' }}>
                {filter === 'overdue' ? t('Просрочек нет') : t('Ничего не найдено')}
              </div>
            </div>
          ) : (
            filtered.map(s => {
              const group = groups.find(g => g.id === s.groupId)
              return (
                <StudentRow
                  key={s.id + reloadKey}
                  student={s}
                  groupName={group?.name ?? ''}
                  compact={!desktop}
                  onPay={setPaying}
                  onChanged={handlePaid}
                  v2={v2}
                  billing={bill(s)}
                  onTrack={() => setJournalFor(s)}
                  onSetup={() => setSetupFor(s)}
                  expanded={expandedId === s.id}
                  onToggle={() => setExpandedId(expandedId === s.id ? null : s.id)}
                />
              )
            })
          )}
        </div>

      </div>

      </TeacherPageScroll>

      {/* Add payment modal */}
      <AnimatePresence>
        {paying !== undefined && (
          <AddPaymentModal
            v2={v2}
            student={paying}
            students={students}
            onClose={() => setPaying(undefined)}
            onSaved={handlePaid}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {journalFor && <StudentJournalModal key="j" studentId={journalFor.id} studentName={journalFor.name} subject={subjectOf(journalFor)}
          onClose={() => setJournalFor(null)} onChanged={handlePaid}
          onPay={() => { setPaying(journalFor); setJournalFor(null) }}
          onSettings={() => { setSetupFor(journalFor); setJournalFor(null) }} />}
      </AnimatePresence>
      <AnimatePresence>
        {setupFor && <BillingPlanModal key="p" studentId={setupFor.id} studentName={setupFor.name} subject={subjectOf(setupFor)}
          billing={bill(setupFor)} onClose={() => setSetupFor(null)} onSaved={handlePaid} />}
      </AnimatePresence>
    </>
  )
}
