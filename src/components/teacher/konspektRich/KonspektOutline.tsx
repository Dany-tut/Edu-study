import ScrollFade from '../../ScrollFade'
import { ChevronDown, ChevronRight, X } from '../../icons/appIcons'
import { useT } from '../../../lib/i18n'
import { textFadeLines } from '../../../lib/textFades'
import type { StructureSnapshot } from './konspektStructure'

export default function KonspektOutline({ snapshot, active, onJump, onToggle, onAll, onClose }: {
  snapshot: StructureSnapshot; active: string | null; onJump: (id: string) => void
  onToggle: (id: string) => void; onAll: (collapsed: boolean) => void; onClose: () => void
}) {
  const t = useT()
  const byId = new Map(snapshot.headings.map(h => [h.id, h]))
  const visible = snapshot.headings.filter(h => !h.parent || !snapshot.collapsed.has(h.parent))
  return <aside className="kx-outline" aria-label={t('Структура конспекта')}>
    <div className="kx-outline-header"><strong>{t('Структура')}</strong><small>{snapshot.headings.length}</small><button type="button" data-hover="layer" aria-label={t('Закрыть структуру')} onClick={onClose}><X size={14} /></button></div>
    <div className="kx-outline-actions"><button type="button" data-hover="layer" disabled={!snapshot.headings.length} onClick={() => onAll(true)}>{t('Свернуть все')}</button><button type="button" data-hover="layer" disabled={!snapshot.collapsed.size} onClick={() => onAll(false)}>{t('Развернуть все')}</button></div>
    <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ height: '100%' }} overlayScrollbar>
      <nav className="kx-outline-list" aria-label={t('Оглавление')}>
        {visible.map(h => <div className="kx-outline-row" key={h.id} data-level={h.parent && byId.has(h.parent) ? 'nested' : 'root'} data-active={active === h.id || undefined}>
          <button type="button" className="kx-outline-fold" data-hover="layer" aria-expanded={!snapshot.collapsed.has(h.id)} aria-label={`${t(snapshot.collapsed.has(h.id) ? 'Развернуть раздел' : 'Свернуть раздел')}: ${h.title || t('Раздел')}`} onClick={() => onToggle(h.id)}>{snapshot.collapsed.has(h.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button>
          <button type="button" className="kx-outline-link" data-hover="layer" aria-current={active === h.id ? 'location' : undefined} title={h.title || t('Раздел')} onClick={() => onJump(h.id)}><span style={textFadeLines(3)}>{h.title || t('Раздел')}</span></button>
        </div>)}
        {!visible.length && <p className="kx-outline-empty">{t('Добавьте заголовок «Раздел» или «Подраздел» — здесь появится оглавление.')}</p>}
      </nav>
    </ScrollFade>
    <small className="kx-outline-note">{t('Только в редакторе')}</small>
  </aside>
}
