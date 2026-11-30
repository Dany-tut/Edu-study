import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { BLOCK_TEMPLATES, type BlockTemplate } from '../../lib/konspektBlocks'
import { useT } from '../../lib/i18n'
import { Z } from '../../lib/layers'
import { viewportDropdownPosition, watchDropdownViewport } from '../../lib/dropdownPosition'
import { textFadeLines } from '../../lib/textFades'
import FloatField from '../FloatField'
import ScrollFade from '../ScrollFade'
import { Atom, Calculator, Eye, FileText, Image, Layers, Lightbulb, ListPlus, Quote, Sparkles, Type, X } from '../icons/appIcons'
import BlockExamplePreview from './BlockExamplePreview'
import './blockInsertMenu.css'

export function blockIcon(id: string) {
  if (id === 'steps') return ListPlus
  if (id === 'formula') return Calculator
  if (id === 'image') return Image
  if (id === 'model') return Atom
  if (id === 'quote') return Quote
  if (id === 'tip' || id === 'warn') return Lightbulb
  if (id === 'after' || id === 'check') return Eye
  if (id === 'fast' || id === 'prompt') return Sparkles
  if (id === 'h2' || id === 'h3') return Layers
  return id === 'p' ? Type : FileText
}
type Group = 'Текст' | 'Структура' | 'Excel' | 'Медиа'
const GROUPS: Group[] = ['Текст', 'Структура', 'Excel', 'Медиа']
function groupOf(tpl: BlockTemplate): Group {
  return tpl.id === 'formula' ? 'Excel' : tpl.group === 'Медиа' ? 'Медиа'
    : tpl.group === 'Текст' && !['h2', 'h3'].includes(tpl.id) ? 'Текст' : 'Структура'
}

// Match ordinary dropdowns, with a fixed frame independent of filtered contents.
function menuPosition(anchor: { left: number; top: number }) {
  const p = viewportDropdownPosition({ left: anchor.left, top: anchor.top - 6, bottom: anchor.top - 6, width: 480 }, 420, 480)
  const height = Math.min(420, p.maxHeight)
  return { left: p.left, top: p.up ? window.innerHeight - p.bottom - height : p.top, width: p.width, height }
}

/** PC anchored picker; the existing mobile insert menu keeps its own layout. */
export default function BlockInsertMenu({ anchor, onPick, onClose }: {
  anchor: { left: number; top: number }
  onPick: (template: BlockTemplate) => void
  onClose: () => void
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Group | null>(null)
  const [position, setPosition] = useState(() => menuPosition(anchor))
  const shown = BLOCK_TEMPLATES.filter(tpl => (!category || groupOf(tpl) === category)
    && `${t(tpl.label)} ${t(tpl.hint)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  useLayoutEffect(() => {
    const place = () => setPosition(menuPosition(anchor))
    place()
    window.addEventListener('resize', place)
    const stop = watchDropdownViewport(place)
    return () => { window.removeEventListener('resize', place); stop() }
  }, [anchor.left, anchor.top])


  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose() }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
    }
    const parentScroll = (event: Event) => { if (event.target instanceof Node && !ref.current?.contains(event.target)) onClose() }
    window.addEventListener('scroll', parentScroll, { capture: true, passive: true })
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => { window.removeEventListener('scroll', parentScroll, true); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true) }
  }, [onClose])

  function navigate(event: KeyboardEvent) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[data-block-option]') ?? [])
    if (event.key === 'Tab') {
      const focusable = Array.from(ref.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled),[tabindex]:not([tabindex="-1"])') ?? [])
        .filter(element => element.getClientRects().length > 0 && !element.closest('[inert],[aria-hidden="true"]'))
      const active = focusable.indexOf(document.activeElement as HTMLElement)
      const next = active < 0 || (event.shiftKey ? active === 0 : active === focusable.length - 1)
      if (next && focusable.length) {
        event.preventDefault()
        focusable[event.shiftKey ? focusable.length - 1 : 0].focus()
      }
      return
    }
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    const grid = ref.current?.querySelector<HTMLElement>('.bim-options')
    const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1
    let next = -1
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : Math.min(items.length - 1, index + columns)
    if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : Math.max(0, index - columns)
    if (event.key === 'ArrowRight' && index >= 0) next = Math.min(items.length - 1, index + 1)
    if (event.key === 'ArrowLeft' && index >= 0) next = Math.max(0, index - 1)
    if (event.key === 'Home' && index >= 0) next = 0
    if (event.key === 'End' && index >= 0) next = items.length - 1
    if (next >= 0 && items[next]) { event.preventDefault(); items[next].focus() }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && shown[0]) {
      event.preventDefault(); onPick(shown[0])
    }
  }

  return createPortal(<>
    <div ref={ref} className="bim" role="dialog" aria-label={t('Добавить блок')}
    style={{ left: position.left, top: position.top, height: position.height, width: position.width, zIndex: Z.popover }} onKeyDown={navigate}>
    <div className="bim-heading"><strong>{t('Добавить блок')}</strong><button type="button" data-hover="layer" className="bim-close" aria-label={t('Закрыть')} onClick={onClose}><X size={16} /></button></div>
    <FloatField className="bim-search" autoFocus label={t('Поиск блока')} value={query} onChange={setQuery} />
    <div className="bim-groups" role="group" aria-label={t('Группа блоков')}>
      {[null, ...GROUPS].map(group => <button key={group ?? 'all'} type="button" data-hover="layer" aria-pressed={category === group}
        onClick={() => setCategory(group)}>{t(group ?? 'Все')}</button>)}
    </div>
    <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ height: '100%' }} overlayScrollbar>
      <div className="bim-options">
        {shown.map(tpl => <div key={tpl.id} className="bim-card">
          <div className="bim-card-preview" aria-hidden="true">
            <BlockExamplePreview template={tpl} sampleIndex={0} compact />
          </div>
          <button type="button" data-block-option={tpl.id} className="bim-option"
            aria-label={`${t('Добавить блок')}: ${t(tpl.label)} — ${t(tpl.hint)}`} onClick={() => onPick(tpl)}>
            <span className="bim-copy"><strong style={textFadeLines(2)}>{t(tpl.label)}</strong><small style={textFadeLines(2)}>{t(tpl.hint)}</small></span>
          </button>
        </div>)}
        {!shown.length && <p className="bim-empty" role="status">{t('Блоки не найдены')}</p>}
      </div>
    </ScrollFade>

    </div>
  </>, document.body)
}
