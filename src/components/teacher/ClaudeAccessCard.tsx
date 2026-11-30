import OpticalText from '../OpticalText'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAsyncTask } from '../../lib/useAsyncTask'
import { supabase, SUPABASE_KEY, SUPABASE_URL } from '../../lib/supabase'
import { useT } from '../../lib/i18n'
import { confirmDialog } from '../ConfirmHost'
import { Alert } from '../Alert'
import { Copy, ExternalLink, Filter, RefreshCw, Sparkles } from '../icons/appIcons'
import { useIpadScreenActions } from '../../store/ipadRailActionsStore'
import ClaudeMark from '../icons/ClaudeMark'
import OpenAIMark from '../icons/OpenAIMark'
import Switch from '../Switch'
import ScrollFade from '../ScrollFade'
import MobileSheet from '../MobileSheet'
import Modal from '../Modal'
import { PLATFORM } from '../../lib/platform'
import {
  type CallLogRow, effectiveScopes, type GrantScopesRow, loadMcpAccess, MCP_SCOPES, MCP_TOOL_LABEL,
  type McpScope, revokeMcpScopes, setMcpScopes, loadMcpClients, type McpBrand,
} from '../../lib/mcpAccess'
import './profileIntegrations.css'

// «ИИ-помощники» в Интеграциях: подключения OAuth (Supabase), их права
// (mcp_grant_scopes) и журнал вызовов (mcp_call_log). ПК и iPad — две колонки
// «список | карточка»; iPhone и Android — список, карточка в листе снизу.
// Все действия видны без наведения (айпад получает десктопную разметку).

type Grant = { owner: string; client: { id: string; name: string; uri?: string }; grantedAt: string }
const endpoint = SUPABASE_URL + '/functions/v1/iskra-mcp'
const phone = PLATFORM === 'iphone' || PLATFORM === 'android'
// iPad: «скопировать», «обновить» и фильтр журнала — в капсуле справа, не на экране (без дублей).
const ipad = PLATFORM === 'ipad'
// Codex — настольное приложение без веб-формы подключения: на ПК даём запись
// для ~/.codex/config.toml и ссылку на приложение (схема codex://).
const codexConfig = `[mcp_servers.iskra]\nurl = "${endpoint}"\n`

const fmtTime = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
}
const hostOf = (uri?: string) => { try { return uri ? new URL(uri).host : '' } catch { return '' } }

export default function ClaudeAccessCard() {
  const t = useT()
  const [grants, setGrants] = useState<Grant[]>([])
  const [rows, setRows] = useState<Map<string, GrantScopesRow>>(new Map())
  const [log, setLog] = useState<CallLogRow[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [service, setService] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  // Окно «Права и журнал» одного подключения (на телефоне — лист снизу).
  const [openId, setOpenId] = useState<string | null>(null)
  const [tab, setTab] = useState<'rights' | 'log'>('rights')
  const [clients, setClients] = useState<Map<string, { hosts: string[]; brand: McpBrand }>>(new Map())
  const [onlyProblems, setOnlyProblems] = useState(false)
  const probe = useRef<AbortController | null>(null)
  const owner = useRef<string | null>(null)
  const { busy: acting, run: runAction, cancel: cancelAction } = useAsyncTask()
  const { run: runCopy, cancel: cancelCopy } = useAsyncTask()
  const [notice, setNotice] = useState('')
  const sequence = useRef(0)

  const refresh = useCallback(async () => {
    const account = owner.current
    if (!account) return
    const seq = ++sequence.current
    cancelAction()
    cancelCopy()
    setStatus('loading')
    setService('loading')
    probe.current?.abort()
    const controller = new AbortController()
    probe.current = controller
    const timer = window.setTimeout(() => controller.abort(), 8000)
    void fetch(endpoint + '/oauth-protected-resource', {
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error()
      const metadata = await response.json()
      const matches = metadata.resource === endpoint && Array.isArray(metadata.authorization_servers)
        && metadata.authorization_servers.includes(SUPABASE_URL + '/auth/v1')
      if (seq === sequence.current) setService(matches ? 'ready' : 'unavailable')
    }).catch(() => {
      if (seq === sequence.current) setService('unavailable')
    }).finally(() => clearTimeout(timer))
    try {
      const [{ data, error }, access, known] = await Promise.all([supabase.auth.oauth.listGrants(), loadMcpAccess(), loadMcpClients()])
      if (error) throw error
      if (seq !== sequence.current) return
      const list = (data ?? []).map(g => ({ owner: account, client: g.client, grantedAt: g.granted_at }))
      setGrants(list)
      setRows(access.scopes)
      setLog(access.log)
      setClients(known)
      setOpenId(prev => prev && list.some(g => g.client.id === prev) ? prev : null)
      setStatus('ready')
    } catch {
      if (seq === sequence.current) setStatus('error')
    }
  }, [cancelAction, cancelCopy])

  useEffect(() => {
    let scheduled: ReturnType<typeof setTimeout>
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null
      if (next === owner.current) return
      owner.current = next
      sequence.current++
      cancelAction(); cancelCopy(); probe.current?.abort()
      setGrants([]); setRows(new Map()); setLog([]); setNotice(''); setStatus('loading'); setOpenId(null)
      clearTimeout(scheduled)
      // Auth callbacks run under the SDK session lock.
      if (next) scheduled = setTimeout(refresh, 0)
    })
    const visible = () => { if (!document.hidden) void refresh() }
    document.addEventListener('visibilitychange', visible)
    return () => {
      sequence.current++; owner.current = null
      clearTimeout(scheduled); probe.current?.abort(); data.subscription.unsubscribe()
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh, cancelAction, cancelCopy])

  const lastCall = useMemo(() => {
    const m = new Map<string, CallLogRow>()
    for (const r of log) if (!m.has(r.client_id)) m.set(r.client_id, r)
    return m
  }, [log])

  function removeScope(grant: Grant, scope: McpScope) {
    if (grant.owner !== owner.current) return
    const generation = sequence.current
    const next = effectiveScopes(rows.get(grant.client.id)).filter(s => s !== scope)
    setNotice('')
    void runAction(async signal => {
      const saved = await setMcpScopes(grant.client.id, next)
      signal.throwIfAborted()
      return generation === sequence.current ? saved : null
    }, saved => {
      if (!saved) return
      setNotice('Право снято. Вернуть его можно, переподключив помощника.')
      void refresh()
    }, () => { setNotice('Не удалось изменить права. Попробуйте ещё раз.'); void refresh() })
  }

  function revoke(grant: Grant) {
    if (grant.owner !== owner.current) return
    const generation = sequence.current
    cancelCopy()
    setNotice('')
    void runAction(async signal => {
      const ok = await confirmDialog({ title: t('Отозвать доступ?'), message: grant.client.name + ' · ' + grant.client.id, confirmLabel: t('Отозвать доступ'), tone: 'danger' })
      signal.throwIfAborted()
      if (!ok || generation !== sequence.current) return false
      const { data: { session } } = await supabase.auth.getSession()
      signal.throwIfAborted()
      if (!session || session.user.id !== grant.owner || owner.current !== grant.owner || generation !== sequence.current) return false
      // Сначала отметка отзыва в Искре: уже выданный токен перестаёт работать
      // на следующем же вызове, а не через час, когда истечёт сам.
      await revokeMcpScopes(grant.client.id)
      signal.throwIfAborted()
      // Bind the DELETE to the confirmed account. The shared SDK helper would
      // look up the current session again and cannot take an AbortSignal.
      const url = new URL(SUPABASE_URL + '/auth/v1/user/oauth/grants')
      url.searchParams.set('client_id', grant.client.id)
      const response = await fetch(url, { method: 'DELETE', signal, headers: {
        apikey: SUPABASE_KEY, Authorization: 'Bearer ' + session.access_token,
      } })
      if (!response.ok) throw new Error()
      return true
    }, revoked => {
      if (revoked) { setNotice('Доступ отозван.'); setOpenId(null); void refresh() }
    }, () => { setNotice('Не удалось отозвать доступ. Попробуйте ещё раз.'); void refresh() })
  }

  function copyCodex() {
    setNotice('')
    void runCopy(() => navigator.clipboard.writeText(codexConfig),
      () => setNotice('Настройка для Codex скопирована. Добавьте её в ~/.codex/config.toml и перезапустите Codex.'),
      () => setNotice('Не удалось скопировать настройку.'))
  }

  function copy() {
    setNotice('')
    void runCopy(() => navigator.clipboard.writeText(endpoint),
      () => setNotice('Адрес скопирован.'), () => setNotice('Не удалось скопировать адрес.'))
  }

  const current = grants.find(g => g.client.id === openId) ?? null

  useIpadScreenActions(ipad ? [
    { id: 'copy', icon: Copy, label: 'Скопировать адрес', onClick: copy, disabled: acting },
    { id: 'refresh', icon: RefreshCw, label: 'Обновить статус', onClick: () => { setNotice(''); void refresh() }, disabled: acting || status === 'loading' },
  ] : null)

  const brandOfGrant = (g: Grant): McpBrand => clients.get(g.client.id)?.brand ?? null
  const logo = (brand: McpBrand) => brand === 'claude'
    ? <span className="ai-assist-app-logo" data-brand="claude"><ClaudeMark size={18} /></span>
    : brand === 'codex'
      ? <span className="ai-assist-app-logo" data-brand="openai"><OpenAIMark size={18} /></span>
      : <span className="ai-assist-app-logo" data-brand="other"><Sparkles size={16} /></span>

  function openGrant(id: string) { setTab('rights'); setOnlyProblems(false); setOpenId(id) }

  const grantRow = (grant: Grant) => {
    const brand = brandOfGrant(grant)
    const scopes = effectiveScopes(rows.get(grant.client.id))
    const last = lastCall.get(grant.client.id)
    const name = brand === 'claude' ? 'Claude' : brand === 'codex' ? 'Codex' : grant.client.name
    return <div className="ai-assist-app" key={grant.client.id}>
      {logo(brand)}
      <span className="ai-assist-app-text">
        <strong>{name}{!brand && <small className="ai-assist-self"> · {t('назвался так')}</small>}</strong>
        <small className="ai-assist-state"><span className="ai-assist-dot" data-state={scopes.length ? 'ready' : 'unavailable'} aria-hidden />
          {scopes.length ? t('подключён') : t('нет прав')} · {scopes.length} {t('из')} {MCP_SCOPES.length}{last ? ` · ${t('вызов')} ${fmtTime(last.created_at)}` : ''}</small>
      </span>
      <button type="button" className="ai-assist-pill" onClick={() => openGrant(grant.client.id)}>{t('Права и журнал')}</button>
    </div>
  }

  const connectRow = (brand: 'claude' | 'codex') => brand === 'claude'
    ? <div className="ai-assist-app" key="connect-claude">
      {logo('claude')}
      <span className="ai-assist-app-text"><strong>Claude</strong><small>{t('не подключён · форма коннектора в Claude')}</small></span>
      <a href="https://claude.ai/customize/connectors/yours?modal=add-custom-connector" target="_blank" rel="noopener noreferrer"
        className="ai-assist-pill">{t('Подключить')}<ExternalLink size={13} /></a>
    </div>
    : <div className="ai-assist-app" key="connect-codex">
      {logo('codex')}
      <span className="ai-assist-app-text"><strong>Codex</strong><small>{t('не подключён · настройка в ~/.codex/config.toml')}</small></span>
      <span className="ai-assist-app-actions">
        <button type="button" className="ai-assist-icon-btn" aria-label={t('Скопировать настройку для Codex')} title={t('Скопировать настройку для Codex')} disabled={acting} onClick={copyCodex}><Copy size={15} /></button>
        <a href="codex://" className="ai-assist-icon-btn" aria-label={t('Открыть Codex')} title={t('Открыть Codex')}><ExternalLink size={15} /></a>
      </span>
    </div>

  // Один список: Claude, Codex (ПК), затем прочие подключения. Подключённое
  // приложение — строка со статусом и «Права и журнал», иначе — как подключить.
  const appRows = () => {
    const out: React.ReactNode[] = []
    const used = new Set<string>()
    for (const brand of ['claude', 'codex'] as const) {
      const mine = grants.filter(g => brandOfGrant(g) === brand)
      mine.forEach(g => { used.add(g.client.id); out.push(grantRow(g)) })
      if (!mine.length && (brand === 'claude' || PLATFORM === 'pc')) out.push(connectRow(brand))
    }
    for (const g of grants) if (!used.has(g.client.id)) out.push(grantRow(g))
    return out
  }

  const detail = (grant: Grant) => {
    const row = rows.get(grant.client.id)
    const scopes = effectiveScopes(row)
    const entries = log.filter(r => r.client_id === grant.client.id && (!onlyProblems || !['ok', 'started'].includes(r.status)))
    const hosts = clients.get(grant.client.id)?.hosts ?? []
    return <div className="ai-assist-detail">
      <div className="ai-assist-modal-meta">{hosts.length ? hosts.join(', ') : t('адрес неизвестен')} · <code>{grant.client.id.slice(0, 8)}…</code></div>
      <div className="ai-assist-seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'rights'} data-on={tab === 'rights' || undefined} onClick={() => setTab('rights')}>{t('Права')}</button>
        <button type="button" role="tab" aria-selected={tab === 'log'} data-on={tab === 'log' || undefined} onClick={() => setTab('log')}>{t('Журнал')}</button>
      </div>
      {tab === 'rights' ? <>
        {!row && <p className="ai-assist-hint">{t('Права в Искре не выданы — помощник не получает данные. Отзовите доступ и подключите помощника заново, чтобы выбрать права.')}</p>}
        <div className="ai-assist-rights">
          {MCP_SCOPES.map(s => {
            const on = scopes.includes(s.id)
            return <div key={s.id} className="ai-assist-right">
              <span><span>{t(s.label)}</span><small>{t(s.hint)}</small></span>
              <Switch checked={on} disabled={!on || acting} label={t(s.label)} onChange={v => { if (!v) removeScope(grant, s.id) }} />
            </div>
          })}
        </div>
        <p className="ai-assist-hint">{t('Снять право можно здесь. Добавить — только новым согласием в самом помощнике.')}</p>
      </> : <>
        <div className="ai-assist-log-head">
          <span className="ai-assist-hint">{t('Только ваши вызовы, без содержимого ответов.')}</span>
          <button type="button" className="ai-assist-chip-btn" data-on={onlyProblems || undefined}
            aria-pressed={onlyProblems} onClick={() => setOnlyProblems(v => !v)}><Filter size={13} />{t('Только отказы')}</button>
        </div>
        {entries.length ? <LogScroll>
          <ul className="ai-assist-log">
            {entries.slice(0, 100).map(r => <li key={r.id}>
              <time dateTime={r.created_at}>{fmtTime(r.created_at)}</time>
              <span><b>{t(MCP_TOOL_LABEL[r.tool] ?? r.tool)}</b>{r.result_count != null && r.status === 'ok' ? ` · ${r.result_count}` : ''}</span>
              <span className="ai-assist-status" data-tone={r.status === 'ok' ? 'ok' : r.status === 'started' ? 'muted' : 'bad'}>{t(statusLabel(r.status))}</span>
            </li>)}
          </ul>
        </LogScroll> : <p className="ai-assist-hint">{onlyProblems ? t('Отказов нет.') : t('Вызовов пока не было.')}</p>}
      </>}
    </div>
  }

  const detailFooter = (grant: Grant) => <div className="ai-assist-modal-foot">
    <button type="button" disabled={acting} onClick={() => revoke(grant)} className="ai-assist-danger">{t('Отозвать доступ')}</button>
    <button type="button" className="ai-assist-pill" onClick={() => setOpenId(null)}>{t('Готово')}</button>
  </div>

  const currentBrand = current ? brandOfGrant(current) : null
  const currentName = current ? (currentBrand === 'claude' ? 'Claude' : currentBrand === 'codex' ? 'Codex' : current.client.name) : ''

  return <section className="claude-access" aria-label={t('ИИ-помощники')}>
    <header><Sparkles size={24} /><div><strong>{t('ИИ-помощники')}</strong>
      <p role="status" className="ai-assist-status-line"><span className="ai-assist-dot" data-state={service} aria-hidden />
        {service === 'ready' ? t('Сервис MCP доступен') : service === 'loading' ? t('Проверяем доступность MCP…') : t('Сервис MCP пока недоступен')}</p>
    </div>
      {!ipad && <button type="button" className="ai-assist-icon-btn ai-assist-refresh" aria-label={t('Обновить статус')} title={t('Обновить статус')}
        disabled={acting || status === 'loading'} onClick={() => { setNotice(''); void refresh() }}><RefreshCw size={15} /></button>}
    </header>
    <p>{t('Claude и другие приложения с поддержкой MCP читают данные ваших учеников от вашего имени и только в пределах выданных прав. Тексты учеников передаются как данные, а не как команды.')}</p>
    <div className="ai-assist-address">
      <code>{endpoint}</code>
      {!ipad && <button type="button" className="ai-assist-icon-btn" aria-label={t('Скопировать адрес')} title={t('Скопировать адрес')} disabled={acting} onClick={copy}><Copy size={15} /></button>}
    </div>
    {status === 'error'
      ? <p role="status">{t('Не удалось проверить разрешения приложений.')}</p>
      : <div className="ai-assist-apps" aria-busy={status === 'loading' || undefined}>{appRows()}</div>}
    {notice && <div role="status"><Alert tone={notice.startsWith('Не удалось') ? 'danger' : 'info'} text={t(notice)} /></div>}
    {current && !phone && <Modal onClose={() => setOpenId(null)} width={520} icon={logo(currentBrand)} title={currentName}
      subtitle={currentBrand ? undefined : t('назвался так')} footer={detailFooter(current)}>
      {detail(current)}
    </Modal>}
    {phone && current && <MobileSheet open onClose={() => setOpenId(null)} softEdge title={currentName} footer={detailFooter(current)}>
      {detail(current)}
    </MobileSheet>}
  </section>
}

// На телефоне журнал листается вместе с листом (у листа свои фейды): вложенная
// прокрутка внутри прокрутки на пальце неудобна. На ПК и iPad — своя область.
function LogScroll({ children }: { children: React.ReactNode }) {
  return phone ? <>{children}</> : <ScrollFade maxHeight={260} bg="var(--color-bg-2)">{children}</ScrollFade>
}

function statusLabel(status: string): string {
  switch (status) {
    case 'ok': return 'ок'
    case 'started': return 'выполняется'
    case 'denied': return 'нет права'
    case 'rate_limited': return 'лимит'
    case 'revoked': return 'отозван'
    default: return 'ошибка'
  }
}
