// Вкладка «По ссылке» в «Кому дать доступ» редактора курса (решение Дани
// 01.12: рядом с «Группе / Ученику», без отдельной плашки сверху).
//
// У курса несколько ссылок с названием («для коллеги Натали», «пост в VK»):
// у каждой свой срок, лимит мест, уровень доступа и подтверждение. Ниже —
// пришедшие: ФИО, телефон, почта и «от кого» — название ссылки.
// Сервер — RPC course_link_* / course_links_overview (миграции 20261201120000,
// 20261201150000). Пришедшие — ученики автора без группы (как покупатели
// площадки): в «Группах» и в лимите тарифа их нет, поэтому список живёт здесь.

import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../../lib/supabase'
import {
  fetchCourseLinkOverview, createCourseLink, updateCourseLink, archiveCourseLink,
  decideCourseLinkRequest, setCourseLinkLearnerMode, revokeCourseLinkLearner,
  courseLinkUrl, type CourseJoinLink, type CourseLinkOverview, type CourseLinkSettings, type LinkAccessMode,
} from '../../lib/courseLink'
import { confirmDialog, alertDialog } from '../ConfirmHost'
import { btn } from '../../lib/pillStyles'
import { textFadeStyle } from '../../lib/textFades'
import Switch from '../Switch'
import FloatField from '../FloatField'
import TeacherSelect from './TeacherSelect'
import OpticalText from '../OpticalText'
import { Link2 as LinkIcon, Plus, X } from '../icons/appIcons'

/** Редактор знает курс по short_id (course.dbCourseId) — RPC нужен uuid. */
export function useCourseLink(courseShortId: string | null | undefined) {
  const [courseId, setCourseId] = useState<string | null>(null)
  const [data, setData] = useState<CourseLinkOverview | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setCourseId(null); setData(null); setError('')
    if (!courseShortId) return
    void supabase.from('courses').select('id').eq('short_id', courseShortId).maybeSingle().then(({ data: row, error: e }) => {
      if (!alive) return
      if (e) setError('Не удалось загрузить ссылки.')
      else setCourseId((row?.id as string | undefined) ?? null)
    })
    return () => { alive = false }
  }, [courseShortId])
  const reload = useCallback(async () => {
    if (!courseId) return
    try { setData(await fetchCourseLinkOverview(courseId)); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить ссылки.') }
  }, [courseId])
  useEffect(() => { void reload() }, [reload])
  return { data, error, reload, courseId, saved: !!courseShortId }
}
export type CourseLinkHandle = ReturnType<typeof useCourseLink>

/** Сколько человек во вкладке: пришедшие + ждущие подтверждения. */
export function courseLinkCount(handle: CourseLinkHandle): number {
  return (handle.data?.learners.length ?? 0) + (handle.data?.requests.length ?? 0)
}

const oneLine: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--color-muted)' }

const MODE_LABEL: Record<LinkAccessMode, string> = { full: 'все уроки сразу', by_date: 'уроки по датам' }
const dateRu = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })

function linkSummary(l: CourseJoinLink): string {
  const seats = l.max_seats ? `${l.learners ?? 0} из ${l.max_seats} мест` : `${l.learners ?? 0} пришли`
  const term = l.expires_at ? `до ${dateRu(l.expires_at)}` : 'бессрочно'
  return [MODE_LABEL[l.access_mode], seats, term, l.needs_approval ? 'с подтверждением' : ''].filter(Boolean).join(' · ')
}

function stateNote(l: CourseJoinLink, published: boolean): string {
  if (!published) return 'Курс не опубликован — по ссылке пока не записаться'
  if (!l.enabled) return 'Выключена'
  if (l.state === 'full') return 'Места закончились'
  if (l.state === 'expired') return 'Срок вышел'
  return ''
}

// ── Редактор ссылки ────────────────────────────────────────────────────────

const SEATS = ['5', '10', '20', '30', '50', '100', '500']
const TERMS: Array<{ value: string; label: string }> = [
  { value: 'none', label: 'бессрочно' }, { value: '1', label: '1 день' }, { value: '7', label: '7 дней' },
  { value: '14', label: '14 дней' }, { value: '30', label: '30 дней' }, { value: '90', label: '90 дней' },
]

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 150, flex: '1 1 150px' }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-muted)' }}>{label}</span>
      {children}
    </div>
  )
}

function LinkEditor({ link, onSave, onCancel, onArchive }: {
  link: CourseJoinLink | null
  onSave: (s: CourseLinkSettings) => Promise<void>
  onCancel: () => void
  onArchive?: () => void
}) {
  const [label, setLabel] = useState(link?.label ?? '')
  const [mode, setMode] = useState<LinkAccessMode>(link?.access_mode ?? 'full')
  const [seats, setSeats] = useState(link?.max_seats ? String(link.max_seats) : 'none')
  const [term, setTerm] = useState(link?.expires_at ? 'keep' : 'none')
  const [approval, setApproval] = useState(link?.needs_approval ? 'yes' : 'no')
  const [busy, setBusy] = useState(false)

  const seatOptions = [{ value: 'none', label: 'без лимита' }, ...[...new Set([...SEATS, ...(link?.max_seats ? [String(link.max_seats)] : [])])]
    .sort((a, b) => Number(a) - Number(b)).map(v => ({ value: v, label: v }))]
  const termOptions = link?.expires_at ? [{ value: 'keep', label: `до ${dateRu(link.expires_at)}` }, ...TERMS] : TERMS

  async function save() {
    setBusy(true)
    try {
      await onSave({
        label: label.trim(), enabled: link?.enabled ?? true, access_mode: mode,
        max_seats: seats === 'none' ? null : Number(seats),
        expires_at: term === 'keep' ? link?.expires_at ?? null : term === 'none' ? null : new Date(Date.now() + Number(term) * 86_400_000).toISOString(),
        needs_approval: approval === 'yes',
      })
    } finally { setBusy(false) }
  }

  const select = (value: string, options: Array<{ value: string; label: string }>, onChange: (v: string) => void) => (
    <TeacherSelect small clearable={false} search={false} value={value} options={options} onChange={onChange} disabled={busy} />
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, borderRadius: 14, background: 'var(--color-bg-3)' }}>
      <FloatField label="Название — видно только вам" value={label} onChange={setLabel} maxLength={80}
        placeholder="Например: для коллеги Натали" hint="У пришедших будет пометка «от …» с этим названием" />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Field label="Уроки">{select(mode, [{ value: 'full', label: 'все сразу' }, { value: 'by_date', label: 'по датам' }], v => setMode(v as LinkAccessMode))}</Field>
        <Field label="Мест">{select(seats, seatOptions, setSeats)}</Field>
        <Field label="Ссылка действует">{select(term, termOptions, setTerm)}</Field>
        <Field label="Подтверждать вручную">{select(approval, [{ value: 'no', label: 'нет' }, { value: 'yes', label: 'да' }], setApproval)}</Field>
      </div>
      {mode === 'by_date' && <span style={muted}>«По датам» открывает урок в день, указанный у урока. Уроки без даты не откроются.</span>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button data-hover="layer" type="button" disabled={busy} onClick={() => void save()} style={btn('S', 'primary')}>
          <OpticalText as="iskra-button-label">{busy ? 'Сохраняю…' : link ? 'Сохранить' : 'Создать ссылку'}</OpticalText>
        </button>
        <button data-hover="layer" type="button" disabled={busy} onClick={onCancel} style={btn('S', 'secondary')}>
          <OpticalText as="iskra-button-label">Отмена</OpticalText>
        </button>
        <span style={{ flex: 1 }} />
        {onArchive && (
          <button data-hover="layer" type="button" disabled={busy} onClick={onArchive} style={btn('S', 'quiet', { color: 'var(--color-red-text)' })}>
            <OpticalText as="iskra-button-label">Удалить ссылку</OpticalText>
          </button>
        )}
      </div>
    </div>
  )
}

// ── Строка ссылки ──────────────────────────────────────────────────────────

function LinkRow({ link, published, onChanged }: { link: CourseJoinLink; published: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const url = courseLinkUrl(link.token)
  const note = stateNote(link, published)

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    try { await fn(); await onChanged() }
    catch (e) { void alertDialog({ title: 'Не получилось', message: e instanceof Error ? e.message : String(e), tone: 'danger' }) }
    finally { setBusy(false) }
  }
  const settingsOf = (patch: Partial<CourseLinkSettings> = {}): CourseLinkSettings => ({
    label: link.label, enabled: link.enabled, access_mode: link.access_mode, max_seats: link.max_seats,
    expires_at: link.expires_at, needs_approval: link.needs_approval, ...patch,
  })
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600) }
    catch { void alertDialog({ title: 'Скопируйте вручную', message: url }) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 10px 10px 14px', borderRadius: 14, border: '1px solid var(--color-border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, display: 'grid', placeItems: 'center',
          background: link.enabled ? 'var(--color-purple-soft)' : 'var(--color-bg-3)', color: link.enabled ? 'var(--color-purple-text)' : 'var(--color-muted)' }}>
          <LinkIcon size={16} />
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 220px', minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', ...oneLine }} title={link.label || 'Ссылка без названия'}>
            {link.label || 'Ссылка без названия'}
          </span>
          <span style={{ ...muted, ...oneLine }} title={linkSummary(link)}>
            {linkSummary(link)}{link.waiting ? ` · ждут: ${link.waiting}` : ''}
          </span>
          {note && <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-yellow-text)' }}>{note}</span>}
        </span>
        <Switch checked={link.enabled} disabled={busy} onChange={v => void run(() => updateCourseLink(link.id, settingsOf({ enabled: v })))} label="Ссылка работает" />
        <button data-hover="layer" type="button" onClick={() => void copy()} disabled={!link.enabled} style={btn('S', 'primary')} title={url}>
          <OpticalText as="iskra-button-label">{copied ? 'Скопировано' : 'Копировать'}</OpticalText>
        </button>
        <button data-hover="layer" type="button" onClick={() => setQr(v => !v)} aria-expanded={qr} style={btn('S', 'secondary')}>
          <OpticalText as="iskra-button-label">QR</OpticalText>
        </button>
        <button data-hover="layer" type="button" onClick={() => setEditing(v => !v)} aria-expanded={editing} style={btn('S', 'secondary')}>
          <OpticalText as="iskra-button-label">Настроить</OpticalText>
        </button>
      </div>
      {qr && (
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <div style={{ padding: 10, borderRadius: 14, background: '#fff', lineHeight: 0 }}><QRCodeSVG value={url} size={128} /></div>
          <span style={{ ...muted, lineHeight: 1.45, wordBreak: 'break-all' }}>{url}<br />Покажите на экране или распечатайте — по камере откроется страница записи.</span>
        </div>
      )}
      {editing && (
        <LinkEditor link={link} onCancel={() => setEditing(false)}
          onSave={async s => { await run(() => updateCourseLink(link.id, s)); setEditing(false) }}
          onArchive={async () => {
            const ok = await confirmDialog({
              title: `Удалить ссылку «${link.label || 'без названия'}»?`,
              message: 'Ссылка перестанет работать. Те, кто уже пришёл по ней, сохранят доступ.',
              confirmLabel: 'Удалить ссылку', tone: 'danger',
            })
            if (ok) await run(() => archiveCourseLink(link.id))
          }} />
      )}
    </div>
  )
}

// ── Вкладка ────────────────────────────────────────────────────────────────

export function CourseLinkTab({ handle, published }: { handle: CourseLinkHandle; published: boolean }) {
  const { data, error, reload, courseId } = handle
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  if (!handle.saved) return <div style={{ ...muted, padding: '12px 0' }}>Сохраните курс — после этого можно сделать ссылку для записи.</div>
  if (!data) return <div style={{ ...muted, padding: '12px 0' }}>{error || 'Загружаем…'}</div>

  async function act(id: string, fn: () => Promise<void>) {
    setBusyId(id)
    try { await fn(); await reload() }
    catch (e) { void alertDialog({ title: 'Не получилось', message: e instanceof Error ? e.message : String(e), tone: 'danger' }) }
    finally { setBusyId(null) }
  }

  const avatar = (name: string, on: boolean) => (
    <div style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700,
      background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)', color: on ? '#fff' : 'var(--color-muted)' }}>{name.slice(0, 1).toUpperCase()}</div>
  )
  const fromBadge = (label: string | null) => (
    <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--color-purple-soft)', color: 'var(--color-purple-text)', ...oneLine, maxWidth: 200 }}
      title={label ? `от «${label}»` : 'по ссылке'}>{label ? `от «${label}»` : 'по ссылке'}</span>
  )
  const contacts = (p: { phone: string | null; email: string | null }, tail: string) =>
    [p.phone, p.email, tail].filter(Boolean).join(' · ')
  const rowStyle: React.CSSProperties = { position: 'relative', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 8px 8px 14px', borderRadius: 12 }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ ...muted, flex: '1 1 260px' }}>Кто откроет ссылку и войдёт (Яндекс, VK или почта) — получит курс. Ссылок может быть несколько: под каждого, кто зовёт людей.</span>
        {!creating && (
          <button data-hover="layer" type="button" onClick={() => setCreating(true)} style={btn('S', 'primary')}>
            <Plus size={14} /><OpticalText as="iskra-button-label">Новая ссылка</OpticalText>
          </button>
        )}
      </div>

      {creating && courseId && (
        <LinkEditor link={null} onCancel={() => setCreating(false)}
          onSave={async s => {
            try { await createCourseLink(courseId, s); setCreating(false); await reload() }
            catch (e) { void alertDialog({ title: 'Ссылка не создалась', message: e instanceof Error ? e.message : String(e), tone: 'danger' }) }
          }} />
      )}

      {data.links.map(l => <LinkRow key={l.id} link={l} published={published} onChanged={reload} />)}
      {data.links.length === 0 && !creating && <div style={{ ...muted, padding: '4px 0' }}>Ссылок пока нет.</div>}

      {(data.requests.length > 0 || data.learners.length > 0) && (
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-2)', marginTop: 8 }}>
          Пришли по ссылкам · {data.learners.length}{data.requests.length ? ` · ждут подтверждения: ${data.requests.length}` : ''}
        </div>
      )}

      {data.requests.map(r => (
        <div key={r.id} style={{ ...rowStyle, border: '1px solid var(--color-border)' }}>
          {avatar(r.name, false)}
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', ...oneLine }} title={r.name}>{r.name}</span>
              {fromBadge(r.link_label)}
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', ...oneLine }}>{contacts(r, `ждёт с ${shortDate(r.created_at)}`)}</span>
          </span>
          <button data-hover="layer" type="button" disabled={busyId === r.id} onClick={() => void act(r.id, () => decideCourseLinkRequest(r.id, 'accepted'))}
            style={{ ...btn('S', 'secondary'), background: 'var(--color-green-soft)', color: 'var(--color-green-text)' }}>
            <OpticalText as="iskra-button-label">Принять</OpticalText>
          </button>
          <button data-hover="layer" type="button" disabled={busyId === r.id} onClick={() => void act(r.id, () => decideCourseLinkRequest(r.id, 'declined'))} style={btn('S', 'secondary')}>
            <OpticalText as="iskra-button-label">Отклонить</OpticalText>
          </button>
        </div>
      ))}

      {data.learners.map(l => (
        <div key={l.entitlement_id} style={{ ...rowStyle, background: 'var(--color-green-soft)' }}>
          {avatar(l.name, true)}
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-green-text)', ...oneLine }} title={l.name}>{l.name}</span>
              {fromBadge(l.link_label)}
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-green-text)', opacity: 0.75, ...oneLine }}>{contacts(l, `с ${shortDate(l.granted_at)}`)}</span>
          </span>
          <div style={{ width: 138, flexShrink: 0 }}>
            <TeacherSelect small clearable={false} search={false} value={l.access_mode === 'by_date' ? 'by_date' : 'full'}
              options={[{ value: 'full', label: 'Всё открыто' }, { value: 'by_date', label: 'По датам' }]}
              accent="var(--color-green-text)" accentBg="var(--color-green-soft)"
              onChange={v => void act(l.entitlement_id, () => setCourseLinkLearnerMode(l.entitlement_id, v as LinkAccessMode))} disabled={busyId === l.entitlement_id} />
          </div>
          <button data-hover="layer" type="button" aria-label="Снять доступ" title="Снять доступ" disabled={busyId === l.entitlement_id}
            onClick={async () => {
              const ok = await confirmDialog({ title: `Снять доступ у «${l.name}»?`, message: 'Курс пропадёт у ученика. Прогресс и ответы сохранятся. По ссылке заново он не запишется.', confirmLabel: 'Снять доступ', tone: 'danger' })
              if (ok) await act(l.entitlement_id, () => revokeCourseLinkLearner(l.entitlement_id))
            }}
            style={{ width: 30, height: 30, borderRadius: 8, border: 0, background: 'transparent', display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'var(--color-green-text)' }}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
