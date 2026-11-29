// Финансы v2 — клетки трека, настройка оплаты, журнал ученика в окне,
// решение по переносам. Концепт: Figma «Искра», стр. 35. Спека: docs/finance-billing-spec.md.
import { useEffect, useState, type CSSProperties } from 'react'
import Modal from '../../Modal'
import OpticalText from '../../OpticalText'
import { ArrowRight } from '../../icons/appIcons'
import Segmented from '../../Segmented'
import { Alert } from '../../Alert'
import { FIELD } from '../../../lib/fieldStyle'
import { useAsyncTask } from '../../../lib/useAsyncTask'
import {
  type Billing, type BillingPlan, type TrackCell, type TrackState, type PendingMove,
  fetchBilling, setBillingPlan, adjustBilling, decideMove, markLesson,
  rub, shortDate, planLine, trackSummary,
} from '../../../lib/billing'

// ── клетка трека ───────────────────────────────────────────────────────────
const CELL: Record<TrackState, { bg: string; border: string; ink: string; glyph: string; label: string; dashed?: boolean }> = {
  done: { bg: 'var(--color-green-soft)', border: 'var(--color-green-border)', ink: 'var(--color-green-text)', glyph: '✓', label: 'Был' },
  rec: { bg: 'var(--track-recording-bg)', border: 'var(--track-recording-border)', ink: 'var(--track-recording-icon)', glyph: '▶', label: 'Был в записи' },
  miss: { bg: 'var(--track-missed-bg)', border: 'var(--color-red-border)', ink: 'var(--track-missed-icon)', glyph: 'Н', label: 'Не был' },
  move: { bg: 'var(--color-amber-soft)', border: 'var(--color-amber-border)', ink: 'var(--color-amber-text)', glyph: '↻', label: 'Перенос — нужно решение' },
  open: { bg: 'transparent', border: 'var(--color-border-strong)', ink: 'var(--color-text-3)', glyph: '', label: 'Прошёл, без отметки', dashed: true },
  next: { bg: 'var(--color-bg-3)', border: 'var(--color-border)', ink: 'var(--color-text-3)', glyph: '', label: 'Впереди' },
}

export function TrackSquare({ state, size = 22 }: { state: TrackState; size?: number }) {
  const c = CELL[state]
  return <span aria-label={c.label} title={c.label} style={{
    width: size, height: size, borderRadius: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: c.bg, border: `1px ${c.dashed ? 'dashed' : 'solid'} ${c.border}`, color: c.ink, fontSize: 11, fontWeight: 700, lineHeight: 1,
  }}>{c.glyph}</span>
}

/** Трек периода: кнопка — по клику открывается журнал ученика. */
export function TrackStrip({ billing, onOpen, size }: { billing: Billing | undefined; onOpen: () => void; size?: number }) {
  const cells = billing?.track ?? []
  return <button type="button" data-hover="layer" onClick={e => { e.stopPropagation(); onOpen() }}
    aria-label="Открыть журнал ученика"
    style={{ display: 'grid', gap: 4, justifyItems: 'start', border: 0, background: 'transparent', padding: 6, margin: -6, borderRadius: 10, cursor: 'pointer', minWidth: 0, textAlign: 'left' }}>
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {cells.length === 0 ? <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>Уроков в периоде нет</span>
        : cells.map(c => <TrackSquare key={c.scheduleId} state={c.state} size={size} />)}
    </span>
    <span style={{ fontSize: 11, color: 'var(--color-text-3)' }}>{trackSummary(billing, cells)}</span>
  </button>
}

const TONE: Record<string, CSSProperties> = {
  ok: { background: 'var(--color-green-soft)', color: 'var(--color-green-text)' },
  warn: { background: 'var(--color-amber-soft)', color: 'var(--color-amber-text)' },
  danger: { background: 'var(--color-red-soft)', color: 'var(--color-red-text)' },
  muted: { background: 'var(--color-bg-3)', color: 'var(--color-text-3)' },
}
export function StatusChip({ label, tone }: { label: string; tone: string }) {
  return <span style={{ ...TONE[tone], padding: '3px 9px', borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
}

const btn = (primary?: boolean): CSSProperties => ({
  minHeight: 40, padding: '0 14px', borderRadius: 12, border: primary ? 0 : '1px solid var(--color-border)', cursor: 'pointer',
  background: primary ? 'var(--grad-purple, var(--color-accent))' : 'var(--color-bg-3)', color: primary ? '#fff' : 'var(--color-text)',
  fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
})

// ── «Требует решения»: переносы ────────────────────────────────────────────
export function MoveDecision({ move, who, onDone }: { move: PendingMove; who: string; onDone: () => void }) {
  const task = useAsyncTask()
  const [err, setErr] = useState('')
  const pick = (d: 'same' | 'makeup' | 'burn') => void task.run(() => decideMove(move.id, d), onDone, () => setErr('Не удалось сохранить решение. Попробуйте ещё раз.'))
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 16, background: 'var(--color-amber-soft)' }}>
    <TrackSquare state="move" />
    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-amber-text)' }}>Перенос урока — как считать?</div>
      <div style={{ fontSize: 12, color: 'var(--color-text-2)' }}>{who} · {move.title ?? 'урок'} · {shortDate(move.oldDate)} <ArrowRight size={12} aria-hidden style={{ display: 'inline-block', verticalAlign: 'middle' }} /> {shortDate(move.newDate)}</div>
    </div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button type="button" style={btn(true)} disabled={task.busy} onClick={() => pick('same')}><OpticalText as="iskra-button-label">Без изменений</OpticalText></button>
      <button type="button" style={btn()} disabled={task.busy} onClick={() => pick('makeup')}><OpticalText as="iskra-button-label">В отработку</OpticalText></button>
      <button type="button" style={btn()} disabled={task.busy} onClick={() => pick('burn')}><OpticalText as="iskra-button-label">Сгорел</OpticalText></button>
    </div>
    {err && <div style={{ flexBasis: '100%' }}><Alert tone="danger" text={err} /></div>}
  </div>
}

// ── настройка оплаты ───────────────────────────────────────────────────────
const field: CSSProperties = { ...FIELD, fontSize: 16, minHeight: 48 }
const todayIso = () => new Date().toISOString().slice(0, 10)
const int = (s: string) => { const n = Number(s.replace(/[\s ]/g, '')); return Number.isInteger(n) ? n : NaN }

export function BillingPlanModal({ studentName, subject, billing, studentId, onClose, onSaved }: {
  studentName: string; subject: string; billing: Billing | undefined; studentId: string; onClose: () => void; onSaved: () => void
}) {
  const [kind, setKind] = useState<'subscription' | 'per_lesson'>(billing?.kind ?? 'subscription')
  const [amount, setAmount] = useState(billing?.amount ? String(billing.amount) : '')
  const [lessons, setLessons] = useState(String(billing?.lessons ?? 8))
  const [period, setPeriod] = useState<'month' | '4' | '2' | '1'>(billing?.periodWeeks ? String(billing.periodWeeks) as '4' : 'month')
  const [start, setStart] = useState(billing?.start ?? todayIso())
  const [miss, setMiss] = useState<'burn' | 'makeup' | 'free'>(billing?.miss ?? 'burn')
  const [rec, setRec] = useState<'yes' | 'no'>(billing?.recCounts === false ? 'no' : 'yes')
  const [carry, setCarry] = useState<'burn' | 'carry'>(billing?.carry ? 'carry' : 'burn')
  const [extra, setExtra] = useState<'free' | 'charge'>(billing?.extra ?? 'free')
  const [debtMode, setDebtMode] = useState<'lessons' | 'sum'>('lessons')
  const [debt, setDebt] = useState('')
  const [err, setErr] = useState('')
  const task = useAsyncTask()
  const amt = int(amount), qty = int(lessons)
  const price = kind === 'subscription' && amt > 0 && qty > 0 ? Math.round(amt / qty) : amt > 0 ? amt : 0
  const debtRub = debt ? (debtMode === 'lessons' ? int(debt) * price : int(debt)) : 0
  const first = !billing?.kind

  function save() {
    if (!(amt > 0)) { setErr(kind === 'subscription' ? 'Укажите сумму абонемента в целых рублях.' : 'Укажите цену урока в целых рублях.'); return }
    if (kind === 'subscription' && !(qty > 0 && qty <= 200)) { setErr('Укажите, сколько уроков входит в период.'); return }
    if (!start) { setErr('Укажите дату первого платежа.'); return }
    if (debt && !(debtRub > 0)) { setErr('Долг на старте — целое положительное число.'); return }
    setErr('')
    const plan: BillingPlan = {
      kind, amount: amt, lessons: kind === 'subscription' ? qty : undefined,
      periodWeeks: kind === 'subscription' && period !== 'month' ? Number(period) : null,
      start, miss, recCounts: rec === 'yes', carry: carry === 'carry', extra,
    }
    void task.run(async () => {
      await setBillingPlan(studentId, plan)
      if (debtRub > 0) await adjustBilling(studentId, 'debt', debtRub, 0, debtMode === 'lessons' ? `Долг на старте: ${debt} ур.` : 'Долг на старте')
    }, () => { onSaved(); onClose() }, () => setErr('Не удалось сохранить настройку. Данные в форме остались — попробуйте ещё раз.'))
  }

  const row = (label: string, el: React.ReactNode) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
    <span style={{ fontSize: 13, color: 'var(--color-text-2)', fontWeight: 500 }}>{label}</span>{el}</div>

  return <Modal title={`Оплата · ${studentName}`} subtitle={`${subject} · у каждого предмета своя настройка`} width={560} onClose={() => { task.cancel(); onClose() }}
    footer={<>
      <span style={{ marginRight: 'auto', fontSize: 12, color: 'var(--color-text-3)' }}>{kind === 'subscription' && amt > 0 ? `Цена урока ${rub(price)} · сумма ÷ ${qty || '—'}` : ''}</span>
      <button type="button" className="cj-button" style={{ minHeight: 44 }} onClick={onClose}><OpticalText as="iskra-button-label">Отмена</OpticalText></button>
      <button type="button" className="cj-button cj-primary" style={{ minHeight: 44 }} disabled={task.busy} onClick={save}><OpticalText as="iskra-button-label">{task.busy ? 'Сохраняем…' : 'Сохранить'}</OpticalText></button>
    </>}>
    <div style={{ display: 'grid', gap: 14 }}>
      <Segmented variant="mode" value={kind} onChange={setKind} items={[{ id: 'subscription', label: 'Абонемент' }, { id: 'per_lesson', label: 'Разовые уроки' }]} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>{kind === 'subscription' ? 'Сумма абонемента, ₽' : 'Цена урока, ₽'}
          <input style={field} inputMode="numeric" placeholder={kind === 'subscription' ? '9 800' : '1 500'} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        {kind === 'subscription' && <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>Уроков за период
          <input style={field} inputMode="numeric" value={lessons} onChange={e => setLessons(e.target.value)} /></label>}
        <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>{kind === 'subscription' ? 'Первый платёж' : 'Считать с'}
          <input style={field} type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
      </div>
      {kind === 'subscription' && row('Платить', <Segmented variant="filter" value={period} onChange={setPeriod}
        items={[{ id: 'month', label: 'раз в месяц' }, { id: '4', label: '4 нед' }, { id: '2', label: '2 нед' }, { id: '1', label: 'неделя' }]} />)}
      {row('Пропуск ученика', <Segmented variant="filter" value={miss} onChange={setMiss}
        items={kind === 'subscription'
          ? [{ id: 'burn', label: 'Сгорает' }, { id: 'makeup', label: 'В отработку' }, { id: 'free', label: 'Не считать' }]
          : [{ id: 'burn', label: 'Платный' }, { id: 'free', label: 'Бесплатный' }, { id: 'makeup', label: 'В отработку' }]} />)}
      {row('Урок в записи', <Segmented variant="filter" value={rec} onChange={setRec} items={[{ id: 'yes', label: 'Засчитывать' }, { id: 'no', label: 'Нет' }]} />)}
      {kind === 'subscription' && row('Остаток в конце периода', <Segmented variant="filter" value={carry} onChange={setCarry} items={[{ id: 'burn', label: 'Сгорает' }, { id: 'carry', label: 'Переносится' }]} />)}
      {kind === 'subscription' && row('Сверх квоты', <Segmented variant="filter" value={extra} onChange={setExtra} items={[{ id: 'free', label: 'Бесплатно' }, { id: 'charge', label: price ? `Доплата ${rub(price)}` : 'Доплата' }]} />)}
      {first && <div style={{ display: 'grid', gap: 8, padding: '12px 14px', borderRadius: 14, background: 'var(--color-amber-soft)' }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-amber-text)' }}>Долг на старте</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Segmented variant="filter" value={debtMode} onChange={setDebtMode} items={[{ id: 'lessons', label: 'Уроками' }, { id: 'sum', label: 'Суммой' }]} />
          <input style={{ ...field, width: 110, minHeight: 40 }} inputMode="numeric" placeholder="0" value={debt} onChange={e => setDebt(e.target.value)} aria-label="Долг на старте" />
          {debt && debtMode === 'lessons' && price > 0 && <span style={{ fontSize: 13, color: 'var(--color-text-2)' }}>= {rub(debtRub)} ({debt} × {rub(price)})</span>}
        </div>
        <div style={{ fontSize: 11, color: 'var(--color-text-2)' }}>Старый счётчик «−N зан.» обнуляется. Укажите, что ученик реально должен, или оставьте пустым.</div>
      </div>}
      {err && <Alert tone="danger" text={err} />}
    </div>
  </Modal>
}

// ── журнал ученика в окне ──────────────────────────────────────────────────
const WEEKDAY = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const dayLabel = (iso: string) => `${WEEKDAY[new Date(iso + 'T00:00:00').getDay()]} ${shortDate(iso)}`
const STATE_TEXT: Record<TrackState, string> = { done: 'Был', rec: 'Был в записи', miss: 'Не был', move: 'Перенесён — как считать?', open: 'Нет отметки', next: 'Впереди' }

export function StudentJournalModal({ studentId, studentName, subject, onClose, onChanged, onPay, onSettings }: {
  studentId: string; studentName: string; subject: string
  onClose: () => void; onChanged: () => void; onPay: () => void; onSettings: () => void
}) {
  const [offset, setOffset] = useState(0)
  const [b, setB] = useState<Billing | null>(null)
  const [version, setVersion] = useState(0)
  const [err, setErr] = useState('')
  const [adjust, setAdjust] = useState<null | 'debt' | 'makeup'>(null)
  const [adjValue, setAdjValue] = useState('')
  const task = useAsyncTask()
  useEffect(() => {
    let alive = true
    void fetchBilling(studentId, offset).then(rows => { if (alive) setB(rows?.[0] ?? null) })
    return () => { alive = false }
  }, [studentId, offset, version])
  const refresh = () => { setVersion(v => v + 1); onChanged() }
  const mark = (c: TrackCell, present: boolean | null) => void task.run(() => markLesson(c.scheduleId, studentId, present), refresh,
    () => setErr('Отметка не сохранилась. Проверьте связь и попробуйте ещё раз.'))
  const saveAdjust = () => {
    const n = int(adjValue)
    if (!Number.isInteger(n) || n === 0) { setErr('Укажите целое число, можно со знаком минус.'); return }
    setErr('')
    void task.run(() => adjustBilling(studentId, adjust!, adjust === 'debt' ? n : 0, adjust === 'makeup' ? n : 0),
      () => { setAdjust(null); setAdjValue(''); refresh() }, () => setErr('Не удалось сохранить операцию.'))
  }
  const today = todayIso()
  const period = b ? `${shortDate(b.periodStart)}–${shortDate(b.periodEnd)}` : ''
  return <Modal title={`${studentName} · ${subject}`} subtitle={b ? `${planLine(b)} · период ${period}` : 'Загружаем…'} width={720} onClose={onClose}
    footer={<button type="button" className="cj-button cj-primary" style={{ minHeight: 44 }} onClick={onClose}><OpticalText as="iskra-button-label">Готово</OpticalText></button>}>
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Segmented variant="filter" value={String(offset)} onChange={v => setOffset(Number(v))}
          items={[{ id: '-2', label: 'Позапрошлый' }, { id: '-1', label: 'Прошлый' }, { id: '0', label: 'Текущий' }]} />
        {b && <StatusLine b={b} />}
      </div>
      <div style={{ border: '1px solid var(--color-border)', borderRadius: 16, overflow: 'hidden' }}>
        {!b ? <div style={{ padding: 20, fontSize: 13, color: 'var(--color-text-3)' }}>Загружаем уроки…</div>
          : b.track.length === 0 ? <div style={{ padding: 20, fontSize: 13, color: 'var(--color-text-3)' }}>В этом периоде уроков нет.</div>
          : b.track.map((c, i) => <div key={c.scheduleId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderTop: i ? '1px solid var(--color-border)' : 0, flexWrap: 'wrap' }}>
            <span style={{ width: 18, fontSize: 12, color: 'var(--color-text-3)', fontWeight: 600 }}>{i + 1}</span>
            <span style={{ width: 150, fontSize: 13, color: 'var(--color-text-2)', fontWeight: 500 }}>{c.movedFrom ? `${shortDate(c.movedFrom)} → ` : ''}{dayLabel(c.date)}</span>
            <span style={{ flex: '1 1 160px', minWidth: 0, fontSize: 13 }}>{c.title ?? 'Урок'}</span>
            <TrackSquare state={c.state} />
            <span style={{ fontSize: 12, color: c.state === 'move' ? 'var(--color-amber-text)' : 'var(--color-text-2)', minWidth: 96 }}>{STATE_TEXT[c.state]}</span>
            {c.date <= today && <span style={{ display: 'flex', gap: 4 }}>
              {([['Был', true], ['Н', false], ['—', null]] as const).map(([l, v]) => <button key={l} type="button" disabled={task.busy}
                aria-pressed={(v === true && (c.state === 'done' || c.state === 'rec')) || (v === false && c.state === 'miss') || (v === null && c.state === 'open')}
                onClick={() => mark(c, v)} style={{ minWidth: 40, minHeight: 32, borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg-3)', color: 'var(--color-text-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{l}</button>)}
            </span>}
          </div>)}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: 'var(--color-text-3)', fontWeight: 600 }}>Добавить:</span>
        <button type="button" style={btn()} onClick={() => setAdjust('makeup')}><OpticalText as="iskra-button-label">Отработка ±</OpticalText></button>
        <button type="button" style={btn()} onClick={onPay}><OpticalText as="iskra-button-label">Разовая оплата</OpticalText></button>
        <button type="button" style={btn()} onClick={() => setAdjust('debt')}><OpticalText as="iskra-button-label">Поправить долг</OpticalText></button>
        <button type="button" style={btn()} onClick={onSettings}><OpticalText as="iskra-button-label">Настройка оплаты</OpticalText></button>
      </div>
      {adjust && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderRadius: 14, background: 'var(--color-bg-3)' }}>
        <span style={{ fontSize: 13, color: 'var(--color-text-2)' }}>{adjust === 'debt' ? 'Долг, ₽ (минус — списать долг)' : 'Отработки, уроков (+ должны ученику, − отработано)'}</span>
        <input style={{ ...field, width: 120, minHeight: 40 }} inputMode="numeric" value={adjValue} onChange={e => setAdjValue(e.target.value)} autoFocus aria-label="Значение операции" />
        <button type="button" style={btn(true)} disabled={task.busy} onClick={saveAdjust}><OpticalText as="iskra-button-label">Записать</OpticalText></button>
        <button type="button" style={btn()} onClick={() => setAdjust(null)}><OpticalText as="iskra-button-label">Отмена</OpticalText></button>
      </div>}
      {err && <Alert tone="danger" text={err} />}
      <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>Отметки те же, что в журнале курса: «Был» засчитывает урок. Абонемент от «Был» сумму не меняет — только счёт уроков периода.</div>
    </div>
  </Modal>
}

function StatusLine({ b }: { b: Billing }) {
  const bits: [string, string][] = []
  if (b.kind === 'subscription') bits.push([`Проведено ${b.heldInPeriod} из ${b.lessons}`, 'ok'])
  if (b.pendingMoves.length) bits.push(['Перенос ждёт решения', 'warn'])
  if (b.debt > 0) bits.push([`Долг ${rub(b.debt)}`, 'danger'])
  else if (b.paidUntil) bits.push([`Оплачено до ${shortDate(b.paidUntil)}`, 'ok'])
  if (b.owedLessons > 0) bits.push([`Должны уроков: ${b.owedLessons}`, 'muted'])
  return <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{bits.map(([l, t]) => <StatusChip key={l} label={l} tone={t} />)}</span>
}
