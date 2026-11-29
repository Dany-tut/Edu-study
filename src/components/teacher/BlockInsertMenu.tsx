import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { BLOCK_TEMPLATES, type BlockTemplate } from '../../lib/konspektBlocks'
import { useT } from '../../lib/i18n'
import { Z } from '../../lib/layers'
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

// Geometry depends only on the opening anchor and viewport, never on filtered content.
function menuPosition(anchor: { left: number; top: number }) {
  const width = Math.min(360, window.innerWidth - 24)
  const height = Math.min(560, window.innerHeight - 24)
  let left = Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12))
  const top = Math.max(12, Math.min(anchor.top, window.innerHeight - height - 12))
  let side = 'inline'
  if (window.innerWidth >= width + 300 + 34) {
    if (left + width + 310 <= window.innerWidth - 12) side = 'right'
    else if (left >= 322) side = 'left'
    else { left = 12; side = 'right' }
  }
  return { left, top, height, side }
}

/** PC popover; the existing mobile insert menu keeps its own layout. */
export default function BlockInsertMenu({ anchor, onPick, onClose }: {
  anchor: { left: number; top: number }
  onPick: (template: BlockTemplate) => void
  onClose: () => void
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Group | null>(null)
  const [preview, setPreview] = useState<BlockTemplate | null>(null)
  const [position, setPosition] = useState(() => menuPosition(anchor))
  const shown = BLOCK_TEMPLATES.filter(tpl => (!category || groupOf(tpl) === category)
    && `${t(tpl.label)} ${t(tpl.hint)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  useLayoutEffect(() => {
    const place = () => setPosition(menuPosition(anchor))
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor.left, anchor.top])

  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose() }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true) }
  }, [onClose])

  function navigate(event: KeyboardEvent) {
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[data-block-option]') ?? [])
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    let next = -1
    if (event.key === 'ArrowDown') next = (index + 1) % items.length
    if (event.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1
    if (event.key === 'Home' && index >= 0) next = 0
    if (event.key === 'End' && index >= 0) next = items.length - 1
    if (next >= 0 && items[next]) { event.preventDefault(); items[next].focus() }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && shown[0]) {
      event.preventDefault(); onPick(shown[0])
    }
  }

  return createPortal(<div ref={ref} className="bim" role="dialog" aria-label={t('Добавить блок')}
    style={{ left: position.left, top: position.top, height: position.height, zIndex: Z.popover }} onKeyDown={navigate}>
    <div className="bim-heading"><strong>{t('Добавить блок')}</strong><button type="button" data-hover="layer" className="bim-close" aria-label={t('Закрыть')} onClick={onClose}><X size={16} /></button></div>
    <FloatField autoFocus label={t('Поиск блока')} value={query} onChange={value => { setQuery(value); setPreview(null) }} />
    <div className="bim-groups" role="group" aria-label={t('Группа блоков')}>
      {[null, ...GROUPS].map(group => <button key={group ?? 'all'} type="button" data-hover="layer" aria-pressed={category === group}
        onClick={() => { setCategory(group); setPreview(null) }}>{t(group ?? 'Все')}</button>)}
    </div>
    <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ height: '100%' }} overlayScrollbar>
      <div className="bim-options">
        {GROUPS.map(group => {
          const items = shown.filter(tpl => groupOf(tpl) === group)
          return items.length > 0 && <div key={group} className="bim-group"><span className="bim-group-label">{t(group)}</span>
            {items.map(tpl => { const Icon = blockIcon(tpl.id); return <button key={tpl.id} type="button" data-block-option={tpl.id} data-hover="layer" className="bim-option"
              onPointerEnter={event => { if (event.pointerType === 'mouse') setPreview(tpl) }} onFocus={() => setPreview(tpl)}
              onClick={() => onPick(tpl)}>
              <span className="bim-icon"><Icon size={18} /></span><span className="bim-copy"><strong style={textFadeLines(1)}>{t(tpl.label)}</strong><small style={textFadeLines(2)}>{t(tpl.hint)}</small></span>
            </button> })}
          </div>
        })}
        {!shown.length && <p className="bim-empty" role="status">{t('Блоки не найдены')}</p>}
      </div>
    </ScrollFade>
    <div className="bim-preview" data-side={position.side} aria-hidden="true"
      style={{ height: position.side === 'inline' ? Math.min(170, position.height * .34) : position.height }}>
      <span>{t('Так увидит ученик')}</span>
      <ScrollFade maxHeight="100%" style={{ flex: 1, minHeight: 0 }} scrollStyle={{ height: '100%' }} overlayScrollbar>
        {shown.length > 0 && <BlockExamplePreview key={(preview && shown.includes(preview) ? preview : shown[0]).id}
          template={preview && shown.includes(preview) ? preview : shown[0]} />}
      </ScrollFade>
    </div>
  </div>, document.body)
}
