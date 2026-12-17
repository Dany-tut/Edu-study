// «Сводка из Тестли» в карточке ученика (концепт Figma «Искра», стр. 50, 17.12.2026).
// Тестли — отдельный продукт: цифры считает он (action summary), Искра только показывает.
//  A — TestlySummaryCard: блок в карточке ученика на ПК и iPad (журнал → ученик).
//  B — TestlySummaryEntry: строка в листе ученика на телефонах, полная сводка — в листе поверх.
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import Segmented from '../Segmented'
import MobileSheet from '../MobileSheet'
import { TestlyTile } from '../TestlyMark'
import OpticalText from '../OpticalText'
import { btn } from '../../lib/pillStyles'
import { textFadeStyle } from '../../lib/textFades'
import { useT } from '../../lib/i18n'
import { useTeacher } from '../../store/teacherStore'
import {
  fetchTestlyStudentSummary, plural, testlyReviewUrl, TestlyBridgeError, useTestlyModule,
  type TestlySummary, type TestlySummaryGroup,
} from '../../lib/testlyModule'
import {
  AlertCircle, ArrowRight, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, ExternalLink, Layers, Link2, Repeat, RotateCcw, Sparkles,
} from '../icons/appIcons'

type Period = '1' | '2' | '3' | 'all'
type Load =
  | { status: 'loading' }
  | { status: 'off' }
  | { status: 'error' }
  | { status: 'ok'; data: TestlySummary }

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
function periodStart(p: Period): Date | null {
  if (p === 'all') return null
  const d = new Date()
  d.setMonth(d.getMonth() - Number(p))
  return d
}
const dayMonth = (d: Date, long = true) => d.toLocaleDateString('ru-RU', { day: 'numeric', month: long ? 'long' : 'short' }).replace('.', '')

/** Сводка ученика за выбранный период; не подключённый модуль не дёргает сервер. */
export function useTestlySummary(studentId: string | undefined, period: Period) {
  const { loaded, connected, load } = useTestlyModule()
  const [state, setState] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => { if (!loaded) void load() }, [loaded, load])
  useEffect(() => {
    if (!studentId || !loaded) return
    if (!connected) { setState({ status: 'off' }); return }
    let live = true
    setState({ status: 'loading' })
    const start = periodStart(period)
    fetchTestlyStudentSummary(studentId, start ? ymd(start) : undefined)
      .then(data => { if (live) setState({ status: 'ok', data }) })
      .catch(error => {
        if (!live) return
        const off = error instanceof TestlyBridgeError && (error.code === 'not_connected' || error.code === 'revoked')
        setState({ status: off ? 'off' : 'error' })
      })
    return () => { live = false }
  }, [studentId, loaded, connected, period, attempt])
  const retry = useCallback(() => setAttempt(a => a + 1), [])
  return { state, retry }
}

// ── Части ────────────────────────────────────────────────────────────────────
const tone = (p: number) => p >= 75 ? 'var(--color-green-text)' : p >= 50 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
const soft = (p: number) => p >= 75 ? 'var(--color-green-soft)' : p >= 50 ? 'rgba(245,166,35,0.12)' : 'var(--color-red-soft)'
const barTone = (p: number) => p >= 75 ? 'var(--color-green-text)' : p >= 50 ? '#F5B544' : '#F09595'
const sub: CSSProperties = { fontSize: 12, color: 'var(--color-text-3)', lineHeight: 1.45 }
const h3: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 10px', fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }
const chip = (bg: string, color: string): CSSProperties => ({ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: bg, color, flexShrink: 0, whiteSpace: 'nowrap' })

function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const t = useT()
  return <Segmented variant="filter" value={value} onChange={onChange} style={{ flexShrink: 0 }}
    items={[{ id: '1', label: t('Месяц') }, { id: '2', label: t('2 мес') }, { id: '3', label: t('3 мес') }, { id: 'all', label: t('Всё время') }]} />
}

function rangeLabel(period: Period, t: (s: string) => string) {
  const start = periodStart(period)
  return start ? `${dayMonth(start)} — ${dayMonth(new Date())}` : t('За всё время')
}

function Tiles({ data, compact }: { data: TestlySummary; compact?: boolean }) {
  const t = useT()
  const total = data.works.length
  const pending = data.works.filter(w => w.pending).length
  const items = [
    data.avg != null
      ? { v: `${Math.round(data.avg)}%`, l: `${t('Средний по')} ${data.checked} ${t(plural(data.checked, 'проверенному', 'проверенным', 'проверенным'))}`, c: tone(data.avg), b: soft(data.avg) }
      : { v: '—', l: t('Средний появится после проверки'), c: 'var(--color-text-3)', b: 'var(--color-bg-5)' },
    { v: `${data.checked} ${t('из')} ${total}`, l: pending ? `${t('Проверено')} · ${pending} ${t('на проверке')}` : t('Проверено'), c: 'var(--color-purple)', b: 'rgba(185,143,255,0.14)' },
    data.trend
      ? { v: `${Math.round(data.trend.from)} → ${Math.round(data.trend.to)}%`, l: t('Первый → последний'), c: tone(data.trend.to), b: soft(data.trend.to) }
      : { v: '—', l: t('Динамика — от двух работ'), c: 'var(--color-text-3)', b: 'var(--color-bg-5)' },
  ]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: compact ? 6 : 10 }}>
      {items.map(x => (
        <div key={x.l} style={{ padding: compact ? '10px' : '14px 16px', borderRadius: 16, background: x.b, minWidth: 0 }}>
          <div style={{ fontSize: compact ? 18 : 24, fontWeight: 800, color: x.c, lineHeight: 1, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{x.v}</div>
          <div style={{ fontSize: 11, color: x.c, opacity: .85, fontWeight: 600, marginTop: 6, lineHeight: 1.3 }}>{x.l}</div>
        </div>
      ))}
    </div>
  )
}

function Advice({ data }: { data: TestlySummary }) {
  const t = useT()
  if (!data.advice.length) return null
  const icon = (kind: string) => kind === 'repeat' ? Repeat : kind === 'line' ? ClipboardCheck : Layers
  return (
    <div>
      <div style={h3}><Sparkles size={15} style={{ color: 'var(--color-accent)' }} />{t('Что разобрать на ближайшем занятии')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data.advice.slice(0, 3).map((a, i) => {
          const I = icon(a.kind)
          return (
            <div key={i} style={{ display: 'flex', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--color-bg)' }}>
              <span style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--color-purple-soft)', color: 'var(--color-accent)' }}><I size={14} /></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{a.title}</div>
                <div style={{ ...sub, marginTop: 2 }}>{a.why}</div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function GroupRows({ rows }: { rows: TestlySummaryGroup[] }) {
  const t = useT()
  // Слабые сверху; где меньше трёх заданий — вниз, серым, без вывода.
  const sorted = rows.slice().sort((a, b) => Number(a.tasks < 3) - Number(b.tasks < 3) || (a.max ? a.got / a.max : 0) - (b.max ? b.got / b.max : 0))
  if (!sorted.length) return <div style={sub}>{t('В тестах периода нет заданий с такими метками.')}</div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {sorted.map(r => {
        const few = r.tasks < 3
        const pct = r.max ? Math.round(r.got / r.max * 100) : 0
        const bar = few ? 'var(--color-text-3)' : barTone(pct)
        return (
          <div key={r.key} style={{ opacity: few ? .7 : 1 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 5 }}>
              <span style={{ fontSize: 13, color: 'var(--color-text)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }} title={r.label}>{r.label}</span>
              {few
                ? <span style={chip('var(--color-bg-5)', 'var(--color-text-3)')}>{t('мало данных')}</span>
                : <span style={{ fontSize: 12, fontWeight: 700, color: tone(pct), flexShrink: 0 }}>{pct}%</span>}
            </div>
            <div style={{ height: 6, borderRadius: 999, background: 'var(--color-bg-5)', overflow: 'hidden', display: 'flex' }}>
              <div style={{ width: `${r.tasks ? r.full / r.tasks * 100 : 0}%`, background: bar }} />
              <div style={{ width: `${r.tasks ? r.part / r.tasks * 100 : 0}%`, background: bar, opacity: .4 }} />
            </div>
            <div style={{ ...sub, fontSize: 11, marginTop: 4 }}>
              {t('Полный балл за')} {r.full} {t('из')} {r.tasks}{r.part ? ` · ${t('частично')} ${r.part}` : ''} · {r.tests} {t(plural(r.tests, 'тест', 'теста', 'тестов'))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Groups({ data }: { data: TestlySummary }) {
  const t = useT()
  const hasLines = data.lines.length > 0
  const [tab, setTab] = useState<'topics' | 'lines'>(data.topics.length || !hasLines ? 'topics' : 'lines')
  if (!data.topics.length && !hasLines) return null
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ ...h3, margin: 0 }}><Layers size={15} style={{ color: 'var(--color-text-3)' }} />{t('Темы и линии · слабые сверху')}</div>
        {hasLines && data.topics.length > 0 && <Segmented variant="filter" value={tab} onChange={setTab}
          items={[{ id: 'topics', label: t('Темы') }, { id: 'lines', label: t('Линии ЕГЭ/ОГЭ') }]} />}
      </div>
      <GroupRows rows={tab === 'lines' ? data.lines : data.topics} />
    </div>
  )
}

function Repeats({ data }: { data: TestlySummary }) {
  const t = useT()
  if (!data.repeats.length) return null
  return (
    <div>
      <div style={h3}><Repeat size={15} style={{ color: 'var(--color-red-text)' }} />{t('Повторяющиеся ошибки')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {data.repeats.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--color-bg)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: 'var(--color-text)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{r.prompt}</div>
              <div style={{ ...sub, fontSize: 11, marginTop: 3 }}>
                {r.misses} {t(plural(r.misses, 'ошибка', 'ошибки', 'ошибок'))} {t('за')} {r.tries} {t(plural(r.tries, 'попытку', 'попытки', 'попыток'))}
                {r.tests > 1 ? ` · ${r.tests} ${t(plural(r.tests, 'тест', 'теста', 'тестов'))}` : ''}
              </div>
            </div>
            <span style={r.fixedLast ? chip('var(--color-green-soft)', 'var(--color-green-text)') : chip('var(--color-red-soft)', 'var(--color-red-text)')}>
              {t(r.fixedLast ? 'последняя верная' : 'снова ошибка')}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Works({ data, touch }: { data: TestlySummary; touch: boolean }) {
  const t = useT()
  if (!data.works.length) return null
  const rowH = touch ? 44 : 36
  return (
    <div>
      <div style={h3}><ClipboardCheck size={15} style={{ color: 'var(--color-text-3)' }} />{t('Работы за период')} · {data.works.length}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {data.works.map(w => {
          const date = w.submittedAt ? dayMonth(new Date(w.submittedAt), false) : '—'
          const body = <>
            <span style={{ fontSize: 11, color: 'var(--color-text-3)', width: 48, flexShrink: 0 }}>{date}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }} title={w.title}>{w.title}</span>
            {w.attempts > 1 && <span style={{ fontSize: 11, color: 'var(--color-text-3)', flexShrink: 0 }}>{w.attempts} {t(plural(w.attempts, 'попытка', 'попытки', 'попыток'))}</span>}
            {w.pending || w.percent == null
              ? <span style={chip('rgba(245,166,35,0.12)', 'var(--color-yellow-text)')}>{t('На проверке')}</span>
              : <span style={{ ...chip(soft(w.percent), tone(w.percent)), fontSize: 12, minWidth: 42, textAlign: 'center' }}>{Math.round(w.percent)}%</span>}
            {w.review && <ExternalLink size={14} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />}
          </>
          const style: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', minHeight: rowH, borderRadius: 12, background: 'var(--color-bg)', textDecoration: 'none', color: 'inherit' }
          return w.review
            ? <a key={w.testId} data-hover="layer" href={testlyReviewUrl(w.review)} target="_blank" rel="noreferrer" style={style} aria-label={`${w.title} — ${t('разбор в Тестли')}`}>{body}</a>
            : <div key={w.testId} style={style}>{body}</div>
        })}
      </div>
    </div>
  )
}

function Details({ data, columns, touch }: { data: TestlySummary; columns: boolean; touch: boolean }) {
  const t = useT()
  const hasGroups = data.topics.length > 0 || data.lines.length > 0
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {(hasGroups || data.repeats.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: columns && hasGroups && data.repeats.length ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)', gap: 18 }}>
          <Groups data={data} />
          <Repeats data={data} />
        </div>
      )}
      <Works data={data} touch={touch} />
      <div style={{ ...sub, fontSize: 11 }}>{t('Цифры считает Тестли так же, как на своём сайте. Работы на проверке учтены в сдачах, балл по ним появится после проверки.')}</div>
    </div>
  )
}

function Notice({ state, retry, connectable }: { state: Load; retry: () => void; connectable: boolean }) {
  const t = useT()
  const setActivePage = useTeacher(s => s.setActivePage)
  if (state.status === 'loading') return (
    <div aria-busy="true" role="status" aria-label={t('Загружаем сводку из Тестли')}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
        {[0, 1, 2].map(i => <div key={i} style={{ height: 62, borderRadius: 16, background: 'var(--color-bg-5)' }} />)}
      </div>
      {[0, 1].map(i => <div key={i} style={{ height: 52, borderRadius: 12, background: 'var(--color-bg-5)', opacity: .7 - i * .2, marginBottom: 6 }} />)}
    </div>
  )
  const box = (I: typeof AlertCircle, color: string, title: string, text: string, action?: ReactNode) => (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', borderRadius: 14, background: 'var(--color-bg)' }}>
      <span style={{ width: 32, height: 32, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--color-bg-5)', color, flexShrink: 0 }}><I size={16} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{title}</div>
        <div style={{ ...sub, marginTop: 3 }}>{text}</div>
        {action && <div style={{ marginTop: 10 }}>{action}</div>}
      </div>
    </div>
  )
  if (state.status === 'off') return box(Link2, 'var(--color-text-3)', t('Модуль Тестли не подключён'),
    t('Подключите Тестли в Профиль → Интеграции — здесь появятся средний балл, слабые темы и работы ученика.'),
    connectable ? <button type="button" data-hover="layer" style={btn('S', 'secondary')} onClick={() => {
      try { sessionStorage.setItem('profile_section', 'integrations') } catch { /* откроется последний раздел */ }
      setActivePage('profile-settings')
      window.dispatchEvent(new CustomEvent('iskra:profile-section', { detail: 'integrations' }))
    }}><OpticalText as="iskra-button-label">{t('Подключить Тестли')}</OpticalText></button> : undefined)
  if (state.status === 'error') return box(AlertCircle, 'var(--color-red-text)', t('Не удалось загрузить сводку'),
    t('Тестли не ответил. Остальная карточка работает как обычно.'),
    <button type="button" data-hover="layer" style={btn('S', 'secondary')} onClick={retry}><RotateCcw size={14} /> <OpticalText as="iskra-button-label">{t('Повторить')}</OpticalText></button>)
  return null
}

const empty = (data: TestlySummary) => data.works.length === 0

// ── A: блок в карточке ученика (ПК и iPad) ───────────────────────────────────
export function TestlySummaryCard({ studentId, touch = false, narrow = false }: { studentId: string; touch?: boolean; narrow?: boolean }) {
  const t = useT()
  const [period, setPeriod] = useState<Period>('1')
  const [open, setOpen] = useState(false)
  const { state, retry } = useTestlySummary(studentId, period)
  const data = state.status === 'ok' ? state.data : null
  return (
    <section aria-label={t('Сводка из Тестли')} style={{
      minWidth: 0, padding: narrow ? 14 : 22, borderRadius: 20, marginBottom: 20,
      background: 'var(--color-bg-card, rgba(var(--glass-rgb), 0.96))', border: '1px solid var(--color-border-soft)', boxShadow: 'var(--shadow-1)',
    }}>
      <div style={{ display: 'flex', alignItems: narrow ? 'flex-start' : 'center', flexDirection: narrow ? 'column' : 'row', gap: 12, marginBottom: state.status === 'off' ? 12 : 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <TestlyTile size={32} tone="brand" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{t('Сводка из Тестли')}</div>
            {state.status !== 'off' && <div style={sub}>{rangeLabel(period, t)}</div>}
          </div>
        </div>
        {state.status !== 'off' && <PeriodPicker value={period} onChange={setPeriod} />}
      </div>
      {!data ? <Notice state={state} retry={retry} connectable /> : empty(data)
        ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 14, background: 'var(--color-bg)', ...sub }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
            {period === 'all' ? t('Ученик ещё не сдавал тесты Тестли.') : t('За этот период работ в Тестли нет. Выберите период длиннее.')}
          </div>
        : <>
          <Tiles data={data} compact={narrow} />
          {data.advice.length > 0 && <div style={{ marginTop: 16 }}><Advice data={data} /></div>}
          <button type="button" data-hover="layer" aria-expanded={open} onClick={() => setOpen(v => !v)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: touch ? 44 : 36, padding: '8px 0', marginTop: 10, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
            <span style={{ flex: 1, height: 1, background: 'var(--color-border-soft)' }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 999, background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-3)', whiteSpace: 'nowrap' }}>{t('Темы, повторы и работы')} · {data.works.length}</span>
              <ChevronDown size={14} style={{ color: 'var(--color-text-3)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .22s' }} />
            </span>
            <span style={{ flex: 1, height: 1, background: 'var(--color-border-soft)' }} />
          </button>
          {open && <div style={{ paddingTop: 12 }}><Details data={data} columns={!narrow && !touch} touch={touch} /></div>}
        </>}
    </section>
  )
}

// ── B: строка в листе ученика (телефоны) + полная сводка в листе ─────────────
export function TestlySummaryEntry({ studentId, studentName }: { studentId: string; studentName: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [period, setPeriod] = useState<Period>('1')
  const { state, retry } = useTestlySummary(studentId, period)
  const data = state.status === 'ok' ? state.data : null
  // Строка всегда показывает месяц; период выбирается внутри листа.
  const line: ReactNode =
    state.status === 'loading' ? <span style={sub}>{t('Загружаем…')}</span>
    : state.status === 'off' ? <span style={sub}>{t('Модуль не подключён · Профиль → Интеграции')}</span>
    : state.status === 'error' ? <span style={{ ...sub, color: 'var(--color-red-text)' }}>{t('Не загрузилось · нажмите, чтобы повторить')}</span>
    : data && empty(data) ? <span style={sub}>{t('Работ за период нет')}</span>
    : data ? <span style={sub}>
        {data.avg != null && <><b style={{ color: tone(data.avg) }}>{Math.round(data.avg)}%</b> {t('средний')} · </>}
        {t('проверено')} {data.checked} {t('из')} {data.works.length}
        {data.trend && <> · <b style={{ color: tone(data.trend.to) }}>{Math.round(data.trend.from)}<ArrowRight size={11} style={{ verticalAlign: '-1px', margin: '0 2px' }} />{Math.round(data.trend.to)}%</b></>}
      </span> : null
  const clickable = state.status === 'ok' || state.status === 'error'
  return <>
    <button type="button" disabled={!clickable}
      onClick={() => { if (state.status === 'error') retry(); else setOpen(true) }}
      style={{ width: '100%', minHeight: 60, display: 'flex', alignItems: 'center', gap: 12, padding: 12, marginBottom: 14, borderRadius: 16,
        background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)', cursor: clickable ? 'pointer' : 'default', fontFamily: 'inherit', textAlign: 'left', color: 'inherit' }}>
      <TestlyTile size={36} tone="brand" />
      <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Тестли')} · {period === 'all' ? t('за всё время') : period === '1' ? t('за месяц') : `${t('за')} ${period} ${t('мес')}`}</span>
        <span style={{ display: 'block', marginTop: 2 }}>{line}</span>
        {data && data.advice.length > 0 && <span style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--color-accent)', fontSize: 12, fontWeight: 700 }}>
          <Sparkles size={12} /> {data.advice.length} {t(plural(data.advice.length, 'пункт', 'пункта', 'пунктов'))} {t('к занятию')}</span>}
      </span>
      {state.status === 'ok' && <ChevronRight size={18} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />}
      {state.status === 'error' && <RotateCcw size={16} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />}
    </button>
    <MobileSheet open={open} onClose={() => setOpen(false)} title={t('Сводка из Тестли')} softEdge>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 12 }}>
        <div style={sub}>{studentName} · {rangeLabel(period, t)}</div>
        <PeriodPicker value={period} onChange={setPeriod} />
        {!data ? <Notice state={state} retry={retry} connectable={false} /> : empty(data)
          ? <div style={sub}>{t('За этот период работ в Тестли нет. Выберите период длиннее.')}</div>
          : <>
            <Tiles data={data} compact />
            <Advice data={data} />
            <Details data={data} columns={false} touch />
          </>}
      </div>
    </MobileSheet>
  </>
}
