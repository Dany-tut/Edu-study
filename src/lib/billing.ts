// Финансы v2: тариф ученика-предмета, долг, трек периода, переносы.
// Расчёт — на сервере (billing_overview, миграция 20261129120000_billing_v2).
// Спека: docs/finance-billing-spec.md.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export type BillingKind = 'subscription' | 'per_lesson'
export type BillingMiss = 'burn' | 'makeup' | 'free'
export type TrackState = 'done' | 'rec' | 'miss' | 'move' | 'next' | 'open'

export type TrackCell = {
  scheduleId: string
  date: string
  time: string | null
  title: string | null
  state: TrackState
  moveId: string | null
  movedFrom: string | null
}

export type PendingMove = { id: string; oldDate: string; newDate: string; title: string | null }

export type Billing = {
  studentId: string
  kind: BillingKind | null
  amount: number | null
  lessons: number | null
  periodWeeks: number | null
  start: string | null
  miss: BillingMiss
  recCounts: boolean
  carry: boolean
  extra: 'free' | 'charge'
  price: number | null
  charged: number
  paid: number
  debtAdjust: number
  balance: number | null
  debt: number
  paidUntil: string | null
  nextDue: string | null
  owedLessons: number
  periodStart: string
  periodEnd: string
  heldInPeriod: number
  missedInPeriod: number
  carryIn: number
  extraLessons: number
  track: TrackCell[]
  pendingMoves: PendingMove[]
}

export type BillingPlan = {
  kind: BillingKind | null
  amount: number
  lessons?: number
  periodWeeks?: number | null
  start: string
  miss: BillingMiss
  recCounts: boolean
  carry: boolean
  extra: 'free' | 'charge'
}

/** null — миграция ещё не применена или нет доступа: экран работает по-старому. */
export async function fetchBilling(studentId?: string, offset = 0): Promise<Billing[] | null> {
  const { data, error } = await supabase.rpc('billing_overview', { p_student: studentId ?? null, p_offset: offset })
  if (error) return null
  return (data as Billing[] | null)?.filter(Boolean) ?? []
}

export function useBilling(version = 0) {
  const [state, setState] = useState<{ ready: boolean; rows: Map<string, Billing> | null }>({ ready: false, rows: null })
  useEffect(() => {
    let alive = true
    void fetchBilling().then(rows => {
      if (alive) setState({ ready: true, rows: rows ? new Map(rows.map(r => [r.studentId, r])) : null })
    })
    return () => { alive = false }
  }, [version])
  return state
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const setBillingPlan = (studentId: string, plan: BillingPlan) =>
  rpc<Billing>('billing_set_plan', { p_student: studentId, p_plan: plan })

export const adjustBilling = (studentId: string, kind: 'debt' | 'makeup', amount: number, lessons: number, note?: string) =>
  rpc<Billing>('billing_adjust', { p_student: studentId, p_kind: kind, p_amount: amount, p_lessons: lessons, p_note: note ?? null })

export const decideMove = (moveId: string, decision: 'same' | 'makeup' | 'burn') =>
  rpc<void>('billing_decide_move', { p_move: moveId, p_decision: decision })

/** «Был» / «Не был» / снять отметку — тем же путём, что журнал курса. */
export const markLesson = (scheduleId: string, studentId: string, present: boolean | null) =>
  rpc<void>('teacher_journal_save', { p_schedule: scheduleId, p_entries: [{ studentId, present }] })

// ── подписи ─────────────────────────────────────────────────────────────────
const ru = (n: number) => Math.round(n).toLocaleString('ru-RU')
export const rub = (n: number) => `${ru(n)} ₽`
export const shortDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })

export function periodLabel(b: Pick<Billing, 'periodWeeks'>) {
  if (!b.periodWeeks) return 'мес'
  return b.periodWeeks === 1 ? 'нед' : `${b.periodWeeks} нед`
}

export function planLine(b: Billing | undefined) {
  if (!b || !b.kind) return 'Оплата не настроена'
  if (b.kind === 'subscription') {
    const day = b.start ? new Date(b.start + 'T00:00:00').getDate() : null
    return `Абонемент · ${b.lessons} зан./${periodLabel(b)} · ${rub(b.amount ?? 0)}${day && !b.periodWeeks ? ` · с ${day}-го` : ''}`
  }
  return `Разовые · ${rub(b.amount ?? 0)} за урок · после занятия`
}

export type BillingStatus = { label: string; tone: 'ok' | 'warn' | 'danger' | 'muted' }

function daysTo(iso: string) {
  const d = new Date(iso + 'T00:00:00'); const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.round((d.getTime() - t.getTime()) / 86_400_000)
}

export function billingStatus(b: Billing | undefined): BillingStatus {
  if (!b || !b.kind) return { label: 'Не настроено', tone: 'muted' }
  if (b.debt > 0) return { label: `Долг ${rub(b.debt)}`, tone: 'danger' }
  if (b.kind === 'subscription' && b.nextDue) {
    const d = daysTo(b.nextDue)
    if (d <= 0) return { label: 'Оплата сегодня', tone: 'warn' }
    if (d <= 3) return { label: `Оплата через ${d} ${d === 1 ? 'день' : 'дня'}`, tone: 'warn' }
    if (b.paidUntil) return { label: `Оплачено до ${shortDate(b.paidUntil)}`, tone: 'ok' }
  }
  if (b.balance && b.balance > 0) return { label: `Аванс ${rub(b.balance)}`, tone: 'ok' }
  return { label: 'Оплачено', tone: 'ok' }
}

export function trackSummary(b: Billing | undefined, cells: TrackCell[]) {
  const held = cells.filter(c => c.state === 'done' || c.state === 'rec').length
  const parts: string[] = []
  if (b?.kind === 'subscription' && b.lessons) {
    parts.push(`${b.heldInPeriod} из ${b.lessons}${b.carryIn ? ` (+${b.carryIn} перенос)` : ''}`)
    if (b.heldInPeriod > b.lessons + b.carryIn) parts.push(`+${b.heldInPeriod - b.lessons - b.carryIn} сверх квоты`)
  } else if (b?.kind === 'per_lesson') {
    parts.push(`${held} ${held === 1 ? 'урок' : held < 5 && held > 1 ? 'урока' : 'уроков'} в месяце`)
  } else {
    parts.push(`${held} в этом месяце`)
  }
  if (cells.some(c => c.state === 'move')) parts.push('перенос ждёт решения')
  if (b && b.owedLessons > 0) parts.push(`должны ${b.owedLessons}`)
  return parts.join(' · ')
}
