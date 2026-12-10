// «Telegram для группы» — одна ссылка на группу (Figma «Искра», стр. 49).
// Учитель отправляет её в чат группы; ученик открывает бота, входит в Искру
// внутри Telegram (мини-апп, TelegramJoin) — и уведомления подключаются сами.
// ПК и iPad — окно, iPhone и Android — лист (StickerSurface). Ссылка
// многоразовая; «Сбросить» делает новую, старая перестаёт работать.
import { useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import OpticalText from '../OpticalText'
import FadeText from '../FadeText'
import StickerSurface, { useStickerSurface } from '../season/stickers/StickerSurface'
import { TgBadge, TgPlane, nb } from '../StudentTelegram'
import { supabase } from '../../lib/supabase'
import { tactile } from '../../lib/feedback'
import { useT } from '../../lib/i18n'
import { confirmDialog } from '../ConfirmHost'
import '../studentTelegram.css'

type Row = { student_id: string; name: string; linked: boolean; username: string | null; linked_at: string | null }
export type TgGroupOption = { id: string; name: string }

async function fetchLink(groupId: string, reset = false): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('tg-link', { body: { group_id: groupId, reset } })
  return error || !data?.url ? null : String(data.url)
}

export default function TgGroupLink({ open, onClose, groups, initialGroupId }: {
  open: boolean; onClose: () => void; groups: TgGroupOption[]; initialGroupId?: string | null
}) {
  const t = useT()
  const kind = useStickerSurface()
  const [groupId, setGroupId] = useState<string>(initialGroupId || groups[0]?.id || '')
  const [url, setUrl] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => { if (open) setGroupId(initialGroupId || groups[0]?.id || '') }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (id: string) => {
    setUrl(null); setRows(null); setError('')
    const [link, status] = await Promise.all([fetchLink(id), supabase.rpc('tg_group_status', { p_group: id })])
    if (!link) setError('Не удалось получить ссылку. Попробуйте ещё раз.')
    setUrl(link)
    setRows(status.error ? [] : (status.data as Row[]))
  }, [])
  useEffect(() => { if (open && groupId) void load(groupId) }, [open, groupId, load])
  // Пока окно открыто, раз в 5 с обновляем, кто уже подключился.
  useEffect(() => {
    if (!open || !groupId) return
    const timer = setInterval(async () => {
      const { data, error } = await supabase.rpc('tg_group_status', { p_group: groupId })
      if (!error) setRows(data as Row[])
    }, 5000)
    return () => clearInterval(timer)
  }, [open, groupId])

  const group = groups.find(g => g.id === groupId)
  const total = rows?.length ?? 0
  const linked = rows?.filter(r => r.linked).length ?? 0
  const waiting = rows?.filter(r => !r.linked) ?? []
  const done = rows?.filter(r => r.linked) ?? []

  async function copy() {
    if (!url) return
    tactile()
    const text = `${t('Подключите уведомления Искры в Telegram')}: ${url}`
    if (kind === 'sheet' && navigator.share) { try { await navigator.share({ text }); return } catch { /* отмена — копируем */ } }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setError('Не удалось скопировать') }
  }
  async function reset() {
    if (!groupId) return
    const ok = await confirmDialog({ title: t('Сбросить ссылку?'), message: t('Старая ссылка перестанет работать. Уже подключённые ученики останутся.'), confirmLabel: t('Сбросить') })
    if (!ok) return
    setBusy(true)
    const link = await fetchLink(groupId, true)
    setBusy(false)
    if (link) setUrl(link); else setError('Не удалось сбросить ссылку')
  }

  const qr = url && (
    <a className="stg-qr" href={url} target="_blank" rel="noreferrer" aria-label={t('Ссылка на бота')}>
      <QRCodeSVG value={url} size={kind === 'window' ? 96 : 88} level="M" marginSize={0} />
    </a>
  )

  return (
    <StickerSurface open={open} onClose={onClose} label={t('Telegram для группы')} width={520}>
      <div className={'tgg' + (kind === 'window' ? ' is-window' : '')}>
        <div className="tgg-head"><TgBadge size={28} /><h2>{t('Telegram для группы')}</h2></div>
        <p className="tgg-lead">{nb(t('Отправь ссылку в чат группы. Ученик откроет её, войдёт в Искру прямо в Telegram — и уведомления подключатся сами.'))}</p>
        {groups.length > 1 && <div className="tgg-chips" role="radiogroup" aria-label={t('Группа')}>
          {groups.map(g => (
            <button key={g.id} type="button" data-hover="layer" role="radio" aria-checked={g.id === groupId}
              className={'tgg-chip' + (g.id === groupId ? ' is-on' : '')} onClick={() => { tactile(); setGroupId(g.id) }}>
              <FadeText>{g.name}</FadeText>
            </button>
          ))}
        </div>}
        <div className="tgg-card">
          {qr || <span className="tgg-qr-ph" />}
          <div className="tgg-card-main">
            <strong>{group ? `${t('Ссылка группы')} «${group.name}»` : t('Ссылка группы')}</strong>
            <span className="tgg-url">{url ?? t('Загрузка...')}</span>
            <div className="tgg-btns">
              <button type="button" data-hover="layer" className="tgg-btn is-accent" disabled={!url} onClick={() => { void copy() }}>
                <TgPlane size={16} color="#fff" /><OpticalText as="iskra-button-label">{t(copied ? 'Скопировано' : kind === 'sheet' ? 'Отправить' : 'Копировать')}</OpticalText>
              </button>
              {kind === 'window' && <button type="button" data-hover="layer" className="tgg-btn" disabled={!url || busy} onClick={() => { void reset() }}>
                <OpticalText as="iskra-button-label">{t('Сбросить')}</OpticalText>
              </button>}
            </div>
          </div>
        </div>
        {rows && total > 0 && <div className="tgg-progress">
          <div className="tgg-progress-row"><span>{t('Подключились')}</span><strong>{linked} {t('из')} {total}</strong></div>
          <div className="tgg-bar"><i style={{ width: `${Math.round(linked / total * 100)}%` }} /></div>
        </div>}
        {rows && total === 0 && <p className="tgg-lead">{t('В группе пока нет учеников.')}</p>}
        {waiting.length > 0 && <div className="tgg-list">
          <p className="tgg-label">{t('Ещё не подключились')} · {waiting.length}</p>
          {waiting.map(r => <div key={r.student_id} className="tgg-row"><span className="tgg-ava">{initials(r.name)}</span><div className="tgg-row-main"><FadeText>{r.name}</FadeText><span>{t('Не подключён')}</span></div></div>)}
        </div>}
        {done.length > 0 && <div className="tgg-list">
          <p className="tgg-label">{t('Подключены')} · {done.length}</p>
          {done.map(r => <div key={r.student_id} className="tgg-row"><span className="tgg-ava">{initials(r.name)}</span><div className="tgg-row-main"><FadeText>{r.name}</FadeText><span>{r.username ? '@' + r.username : t('Подключён')}</span></div><span className="tgg-ok">{t('Подключён')}</span></div>)}
        </div>}
        {error && <p className="stg-error" role="status">{t(error)}</p>}
        <p className="tgg-note">{nb(t('Чужой человек по ссылке не подключится: бот попросит войти в Искру, и подключится только ученик этой группы.'))}</p>
        {kind === 'sheet' && <button type="button" className="tgg-reset" disabled={!url || busy} onClick={() => { void reset() }}>{t('Сбросить ссылку')}</button>}
      </div>
    </StickerSurface>
  )
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '·'
}
