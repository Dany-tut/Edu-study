// «Запись по ссылке» во вкладке «Ученики» редактора курса (вариант A,
// Figma «Искра» стр. 40). Учитель включает ссылку, копирует её или QR,
// задаёт уроки (все сразу / по датам), лимит мест, срок и подтверждение.
// Пришедшие — во вкладке «По ссылке · N» списка «Кому дать доступ»: уровень
// доступа, снять доступ, принять/отклонить заявку.
// Сервер — RPC course_link_* (миграция 20261201120000). Пришедшие — ученики
// автора без группы (как покупатели площадки): в «Группах» и лимите тарифа
// их нет, поэтому список живёт здесь.

import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../../lib/supabase'
import {
  fetchCourseLinkOverview, saveCourseLink, decideCourseLinkRequest, setCourseLinkLearnerMode, revokeCourseLinkLearner,
  courseLinkUrl, courseLinkLabel, type CourseLinkOverview, type CourseLinkSettings, type LinkAccessMode,
} from '../../lib/courseLink'
import { confirmDialog, alertDialog } from '../ConfirmHost'
import { btn } from '../../lib/pillStyles'
import { textFadeStyle } from '../../lib/textFades'
import Switch from '../Switch'
import TeacherSelect from './TeacherSelect'
import OpticalText from '../OpticalText'
import { Link2 as LinkIcon, X } from '../icons/appIcons'

const DEFAULTS: CourseLinkSettings = { enabled: true, access_mode: 'full', max_seats: null, expires_at: null, needs_approval: false }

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
      if (e) setError('Не удалось загрузить ссылку.')
      else setCourseId((row?.id as string | undefined) ?? null)
    })
    return () => { alive = false }
  }, [courseShortId])
  const reload = useCallback(async () => {
    if (!courseId) return
    try { setData(await fetchCourseLinkOverview(courseId)); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось загрузить ссылку.') }
  }, [courseId])
  useEffect(() => { void reload() }, [reload])
  return { data, error, reload, courseId, saved: !!courseShortId }
}
export type CourseLinkHandle = ReturnType<typeof useCourseLink>

const oneLine: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }

const SEAT_OPTIONS = [
  { value: '', label: 'без лимита' }, { value: '10', label: '10' }, { value: '30', label: '30' },
  { value: '50', label: '50' }, { value: '100', label: '100' }, { value: '500', label: '500' },
]
const TERM_OPTIONS = [
  { value: '', label: 'бессрочно' }, { value: '7', label: '7 дней' }, { value: '30', label: '30 дней' }, { value: '90', label: '90 дней' },
]
const MODE_OPTIONS: Array<{ value: LinkAccessMode; label: string }> = [
  { value: 'full', label: 'все сразу' }, { value: 'by_date', label: 'по датам' },
]

function Chip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px 2px 12px', borderRadius: 999, background: 'var(--color-bg-2, var(--color-bg))' }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', whiteSpace: 'nowrap' }}>{label}</span>
      <div style={{ width: 138 }}>{children}</div>
    </div>
  )
}

function expiryValue(expiresAt: string | null): string {
  if (!expiresAt) return ''
  const days = Math.round((new Date(expiresAt).getTime() - Date.now()) / 86_400_000)
  return days <= 0 ? '' : String(TERM_OPTIONS.find(o => o.value && Number(o.value) >= days)?.value ?? '90')
}

export function CourseLinkCard({ handle, published }: { handle: CourseLinkHandle; published: boolean }) {
  const { data, error, reload, courseId } = handle
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)
  const link = data?.link ?? null
  // Срок: показываем выбранный учителем срок, а не остаток в днях.
  const [term, setTerm] = useState('')
  useEffect(() => { setTerm(expiryValue(link?.expires_at ?? null)) }, [link?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!handle.saved) {
    return <CardShell><span style={{ fontSize: 12, color: 'var(--color-muted)' }}>Сохраните курс — после этого можно включить запись по ссылке.</span></CardShell>
  }
  if (!courseId || (error && !data)) {
    if (!error) return null

    return <CardShell><span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{error}</span></CardShell>
  }

  const settings: CourseLinkSettings = link
    ? { enabled: link.enabled, access_mode: link.access_mode, max_seats: link.max_seats, expires_at: link.expires_at, needs_approval: link.needs_approval }
    : { ...DEFAULTS, enabled: false }

  async function save(patch: Partial<CourseLinkSettings>, rotate = false) {
    if (!courseId) return
    setBusy(true)
    try { await saveCourseLink(courseId, { ...settings, ...patch }, rotate); await reload() }
    catch (e) { void alertDialog({ title: 'Ссылка не сохранилась', message: e instanceof Error ? e.message : String(e), tone: 'danger' }) }
    finally { setBusy(false) }
  }

  async function copy() {
    if (!link) return
    try { await navigator.clipboard.writeText(courseLinkUrl(link.token)); setCopied(true); setTimeout(() => setCopied(false), 1600) }
    catch { void alertDialog({ title: 'Скопируйте вручную', message: courseLinkUrl(link.token) }) }
  }

  async function rotate() {
    const ok = await confirmDialog({
      title: 'Сделать новую ссылку?',
      message: 'Старая ссылка перестанет работать. Те, кто уже записался, сохранят доступ.',
      confirmLabel: 'Новая ссылка',
    })
    if (ok) await save({}, true)
  }

  const on = !!link?.enabled
  const learners = data?.learners.length ?? 0
  const waiting = data?.requests.length ?? 0
  const stateNote = !published ? 'Курс не опубликован — по ссылке пока не записаться.'
    : data?.state === 'full' ? 'Места закончились — новые не запишутся.'
    : data?.state === 'expired' ? 'Срок ссылки вышел — новые не запишутся.'
    : ''

  return (
    <CardShell>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--color-purple, #7C6CF0)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <LinkIcon size={18} style={{ color: '#fff' }} />
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>Запись по ссылке</span>
          <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>
            {settings.needs_approval ? 'Кто откроет ссылку и войдёт — оставит заявку, вы подтвердите' : 'Кто откроет ссылку и войдёт — сразу получит курс'}
          </span>
        </span>
        <Switch checked={on} disabled={busy || !data} onChange={v => void save({ enabled: v })} label="Запись по ссылке" />
      </div>

      {link && on && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 12, background: 'var(--color-bg-2, var(--color-bg))', display: 'flex', alignItems: 'center', padding: '0 14px' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-purple-text)', ...oneLine }} title={courseLinkUrl(link.token)}>{courseLinkLabel(link.token)}</span>
            </div>
            <button data-hover="layer" type="button" onClick={() => void copy()} style={{ ...btn('M', 'primary'), height: 40 }}>
              <OpticalText as="iskra-button-label">{copied ? 'Скопировано' : 'Копировать'}</OpticalText>
            </button>
            <button data-hover="layer" type="button" onClick={() => setQr(v => !v)} aria-expanded={qr} style={{ ...btn('M', 'secondary'), height: 40 }}>
              <OpticalText as="iskra-button-label">QR</OpticalText>
            </button>
          </div>
          {qr && (
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ padding: 10, borderRadius: 14, background: '#fff', lineHeight: 0 }}>
                <QRCodeSVG value={courseLinkUrl(link.token)} size={132} />
              </div>
              <span style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.45 }}>Покажите на экране или распечатайте — ученик наведёт камеру и попадёт на страницу записи.</span>
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Уроки">
              <TeacherSelect small clearable={false} search={false} value={settings.access_mode} options={MODE_OPTIONS}
                onChange={v => void save({ access_mode: v as LinkAccessMode })} disabled={busy} />
            </Chip>
            <Chip label="Мест">
              <TeacherSelect small clearable={false} search={false} value={settings.max_seats ? String(settings.max_seats) : ''} options={SEAT_OPTIONS}
                onChange={v => void save({ max_seats: v ? Number(v) : null })} disabled={busy} />
            </Chip>
            <Chip label="Ссылка до">
              <TeacherSelect small clearable={false} search={false} value={term} options={TERM_OPTIONS} disabled={busy}
                onChange={v => { setTerm(v); void save({ expires_at: v ? new Date(Date.now() + Number(v) * 86_400_000).toISOString() : null }) }} />
            </Chip>
            <Chip label="Подтверждать">
              <TeacherSelect small clearable={false} search={false} value={settings.needs_approval ? 'yes' : 'no'}
                options={[{ value: 'no', label: 'нет' }, { value: 'yes', label: 'да' }]}
                onChange={v => void save({ needs_approval: v === 'yes' })} disabled={busy} />
            </Chip>
          </div>
          {settings.access_mode === 'by_date' && (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>«По датам» открывает урок в день, указанный у урока. Уроки без даты не откроются.</span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>Пришли по ссылке: {learners}{waiting ? ` · ждут подтверждения: ${waiting}` : ''}</span>
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>·</span>
            <button type="button" onClick={() => void rotate()} disabled={busy} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: 'var(--color-purple-text)' }}>
              Сделать новую ссылку
            </button>
          </div>
          {stateNote && <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-yellow-text)' }}>{stateNote}</span>}
        </>
      )}
    </CardShell>
  )
}

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 18px', borderRadius: 18,
      background: 'var(--color-purple-soft)', border: '1px solid color-mix(in srgb, var(--color-purple, #7C6CF0) 28%, transparent)',
    }}>{children}</div>
  )
}

/** Вкладка «По ссылке · N»: заявки и пришедшие. */
export function CourseLinkLearners({ handle }: { handle: CourseLinkHandle }) {
  const { data, reload } = handle
  const [busyId, setBusyId] = useState<string | null>(null)
  if (!data) return <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '12px 0' }}>Загружаем…</div>

  async function act(id: string, fn: () => Promise<void>) {
    setBusyId(id)
    try { await fn(); await reload() }
    catch (e) { void alertDialog({ title: 'Не получилось', message: e instanceof Error ? e.message : String(e), tone: 'danger' }) }
    finally { setBusyId(null) }
  }

  const rowStyle: React.CSSProperties = {
    position: 'relative', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 8px 8px 14px', borderRadius: 12,
  }
  const avatar = (name: string, on: boolean) => (
    <div style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700,
      background: on ? 'var(--btn-green-bg)' : 'var(--color-bg-3)', color: on ? '#fff' : 'var(--color-muted)' }}>{name.slice(0, 1).toUpperCase()}</div>
  )
  const when = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {data.requests.map(r => (
        <div key={r.id} style={{ ...rowStyle, border: '1px solid var(--color-border)' }}>
          {avatar(r.name, false)}
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1, flex: 1, minWidth: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', ...oneLine }} title={r.name}>{r.name}</span>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--color-yellow-soft)', color: 'var(--color-yellow-text)', whiteSpace: 'nowrap' }}>ждёт подтверждения</span>
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', ...oneLine }}>{r.email ? `${r.email} · ` : ''}пришёл(-ла) {when(r.created_at)}</span>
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
              <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--color-purple-soft)', color: 'var(--color-purple-text)', whiteSpace: 'nowrap' }}>по ссылке</span>
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-green-text)', opacity: 0.75, ...oneLine }}>{l.email ? `${l.email} · ` : ''}с {when(l.granted_at)}</span>
          </span>
          <div style={{ width: 138, flexShrink: 0 }}>
            <TeacherSelect small clearable={false} search={false} value={l.access_mode === 'by_date' ? 'by_date' : 'full'}
              options={MODE_OPTIONS.map(o => ({ ...o, label: o.value === 'full' ? 'Всё открыто' : 'По датам' }))}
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
      {data.requests.length === 0 && data.learners.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '12px 0' }}>
          {data.link?.enabled ? 'Пока никто не пришёл. Отправьте ссылку ученикам.' : 'Включите запись по ссылке выше — пришедшие появятся здесь.'}
        </div>
      )}
    </div>
  )
}
