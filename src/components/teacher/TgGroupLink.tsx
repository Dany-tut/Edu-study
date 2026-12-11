// «Telegram для группы» — одна ссылка на группу (Figma «Искра», стр. 49).
// Учитель отправляет её в чат группы; ученик открывает бота, входит в Искру
// внутри Telegram (мини-апп, TelegramJoin) — и уведомления подключаются сами.
// ПК и iPad — окно, iPhone и Android — лист (StickerSurface). Ссылка
// многоразовая; «Сбросить» делает новую, старая перестаёт работать.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import OpticalText from '../OpticalText'
import FadeText from '../FadeText'
import ScrollFade from '../ScrollFade'
import { ChevronDown } from '../icons/appIcons'
import StickerSurface, { useStickerSurface } from '../season/stickers/StickerSurface'
import { TgBadge, TgPlane, nb } from '../StudentTelegram'
import { supabase } from '../../lib/supabase'
import { tactile } from '../../lib/feedback'
import { useT } from '../../lib/i18n'
import { confirmDialog } from '../ConfirmHost'
import '../studentTelegram.css'

type Row = { student_id: string; name: string; linked: boolean; username: string | null; linked_at: string | null }
export type TgGroupOption = { id: string; name: string }

/** Ссылка «Все мои ученики»: 1:1 и курс без группы подключаются по ней же. */
export const TG_ALL = 'all'

async function fetchLink(groupId: string, reset = false): Promise<string | null> {
  const body = groupId === TG_ALL ? { all_students: true, reset } : { group_id: groupId, reset }
  const { data, error } = await supabase.functions.invoke('tg-link', { body })
  return error || !data?.url ? null : String(data.url)
}

export default function TgGroupLink({ open, onClose, groups, initialGroupId }: {
  open: boolean; onClose: () => void; groups: TgGroupOption[]; initialGroupId?: string | null
}) {
  const t = useT()
  const kind = useStickerSurface()
  const options: TgGroupOption[] = [{ id: TG_ALL, name: t('Все мои ученики') }, ...groups]
  const [groupId, setGroupId] = useState<string>(initialGroupId || TG_ALL)
  const [groupsExpanded, setGroupsExpanded] = useState(false)
  const groupPickerId = useId()
  const groupPickerButton = useRef<HTMLButtonElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const generation = useRef(0)

  useEffect(() => {
    if (open) {
      setGroupsExpanded(false)
      setGroupId(initialGroupId || TG_ALL)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async (id: string) => {
    const request = ++generation.current
    setUrl(null); setRows(null); setError(''); setCopied(false)
    setBusy(false)
    const [link, status] = await Promise.all([fetchLink(id), supabase.rpc('tg_group_status', { p_group: id === TG_ALL ? null : id })])
    if (generation.current !== request) return
    if (!link) setError('Не удалось получить ссылку. Попробуйте ещё раз.')
    setUrl(link)
    setRows(status.error ? [] : (status.data as Row[]))
  }, [])
  useEffect(() => {
    if (open && groupId) void load(groupId)
    return () => { generation.current++ }
  }, [open, groupId, load])
  // Пока окно открыто, раз в 5 с обновляем, кто уже подключился.
  useEffect(() => {
    if (!open || !groupId) return
    let active = true
    const timer = setInterval(async () => {
      const { data, error } = await supabase.rpc('tg_group_status', { p_group: groupId === TG_ALL ? null : groupId })
      if (active && !error) setRows(data as Row[])
    }, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [open, groupId])

  const group = options.find(g => g.id === groupId)
  const total = rows?.length ?? 0
  const linked = rows?.filter(r => r.linked).length ?? 0
  const waiting = rows?.filter(r => !r.linked) ?? []
  const done = rows?.filter(r => r.linked) ?? []

  function collapseGroups() {
    setGroupsExpanded(false)
    groupPickerButton.current?.focus({ preventScroll: true })
  }

  function selectGroup(id: string) {
    tactile()
    collapseGroups()
    if (id === groupId) return
    generation.current++
    setUrl(null)
    setRows(null)
    setError('')
    setBusy(false)
    setCopied(false)
    setGroupId(id)
  }

  async function copy() {
    if (!url) return
    tactile()
    const text = `${t('Подключите уведомления Искры в Telegram')}: ${url}`
    if (kind === 'sheet' && navigator.share) { try { await navigator.share({ text }); return } catch { /* отмена — копируем */ } }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setError('Не удалось скопировать') }
  }
  async function reset() {
    if (!groupId) return
    const request = generation.current
    const ok = await confirmDialog({ title: t('Сбросить ссылку?'), message: t('Старая ссылка перестанет работать. Уже подключённые ученики останутся.'), confirmLabel: t('Сбросить') })
    if (!ok || generation.current !== request) return
    setBusy(true)
    const link = await fetchLink(groupId, true)
    if (generation.current !== request) return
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
        <p className="tgg-lead">{nb(t('Отправь ссылку ученикам или в чат группы. Ученик откроет её, войдёт в Искру прямо в Telegram — и уведомления подключатся сами.'))}</p>
        <div className="tgg-group-picker" onKeyDown={event => {
          if (event.key !== 'Escape' || !groupsExpanded) return
          event.preventDefault()
          event.stopPropagation()
          collapseGroups()
        }}>
          <button ref={groupPickerButton} type="button" data-hover="layer" className="tgg-group-trigger"
            aria-label={group ? `${t('Группа')}: ${group.name}` : t('Группа')}
            aria-expanded={groupsExpanded} aria-controls={groupPickerId}
            onClick={() => setGroupsExpanded(expanded => !expanded)}>
            <FadeText>{group?.name ?? t('Группа')}</FadeText>
            <ChevronDown size={16} aria-hidden />
          </button>
          <div id={groupPickerId} hidden={!groupsExpanded} role="group" aria-label={t('Группа')}>
            {groupsExpanded && <ScrollFade maxHeight="min(11rem, 26dvh)" fadeHeight={12} overlayScrollbar>
              <div className="tgg-chips">
                {options.map(g => <button key={g.id} type="button" data-hover="layer" aria-pressed={g.id === groupId}
                  className="tgg-chip" onClick={() => selectGroup(g.id)}>
                  <FadeText>{g.name}</FadeText>
                </button>)}
              </div>
            </ScrollFade>}
          </div>
        </div>
        {groupId === TG_ALL && <p className="tgg-lead">{nb(t('Одна ссылка для всех: и группы, и индивидуальные, и те, кто занимается только по курсу.'))}</p>}
        <div className="tgg-card">
          {qr || <span className="tgg-qr-ph" />}
          <div className="tgg-card-main">
            <strong>{groupId === TG_ALL ? t('Ссылка для всех учеников') : group ? `${t('Ссылка группы')} «${group.name}»` : t('Ссылка группы')}</strong>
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
        <p className="tgg-note">{nb(t('Чужой человек по ссылке не подключится: бот попросит войти в Искру, и подключится только твой ученик.'))}</p>
        {kind === 'sheet' && <button type="button" className="tgg-reset" disabled={!url || busy} onClick={() => { void reset() }}>{t('Сбросить ссылку')}</button>}
      </div>
    </StickerSurface>
  )
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '·'
}
