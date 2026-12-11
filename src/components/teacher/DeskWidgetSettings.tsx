import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../../lib/i18n'
import type { PreparationSide } from '../../lib/deskPreparationPlacement'
import type { LayoutItem } from '../../lib/useDeskLayouts'
import { ArrowUpRight, Pencil, X } from '../icons/appIcons'
import './deskWidgetSettings.css'

export type PreparationPlacement = {
  side: PreparationSide
  label: string
  items: LayoutItem[]
}

export function DeskWidgetContextMenu({ anchor, label, onEdit, onDetach, onClose }: {
  anchor: { x: number; y: number }
  label: string
  onEdit: () => void
  onDetach?: () => void
  onClose: () => void
}) {
  const t = useT()
  const menuRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<Element | null>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    if (!menu.matches(':popover-open')) {
      previousFocus.current = document.activeElement
      menu.showPopover()
    }
    const position = () => {
      const { width, height } = menu.getBoundingClientRect()
      menu.style.left = `${Math.max(8, Math.min(anchor.x, window.innerWidth - width - 8))}px`
      menu.style.top = `${Math.max(8, Math.min(anchor.y, window.innerHeight - height - 8))}px`
    }
    position()
    menu.querySelector('button')?.focus({ preventScroll: true })
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [anchor])

  useEffect(() => {
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) onClose()
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
      if (previousFocus.current instanceof HTMLElement) previousFocus.current.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('keydown', dismissOnEscape, true)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('keydown', dismissOnEscape, true)
    }
  }, [onClose])

  // WebKit may light-dismiss an auto popover on the same right-click that opened it.
  return <div ref={menuRef} popover="manual" className="desk-widget-context-menu"
    role="group" aria-label={t(label)}>
    <button type="button" data-hover="layer" onClick={onEdit}><Pencil size={16} aria-hidden />{t('Редактировать')}</button>
    {onDetach && <button type="button" data-hover="layer" onClick={onDetach}>
      <ArrowUpRight size={16} aria-hidden />{t('Отделить подготовку к урокам')}
    </button>}
  </div>
}

type Props = {
  calendarId: string
  columns: number
  placements: PreparationPlacement[]
  onClose: () => void
  onPlace: (items: LayoutItem[]) => void
}

export default function DeskWidgetSettings({ calendarId, columns, placements, onClose, onPlace }: Props) {
  const t = useT()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [side, setSide] = useState<PreparationSide>('below')
  const placement = placements.find(value => value.side === side) ?? placements[0]
  const choosingTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    choosingTitle.current?.focus()
    return () => element?.close()
  }, [])

  return <dialog
    className="desk-widget-settings"
    ref={dialog}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}
  >
    <div className="desk-widget-settings-body">
      <header>
        <h2 id={titleId} ref={choosingTitle} tabIndex={-1}>{t('Отделить от календаря')}</h2>
        <button type="button" className="desk-widget-settings-close" aria-label={t('Закрыть')} data-hover="layer" onClick={onClose}><X size={15} /></button>
      </header>
      <div className="desk-widget-settings-positions" role="group" aria-label={t('Положение виджета')}>
        {placements.map(option => <button key={option.side} type="button" data-hover="layer"
          aria-pressed={placement.side === option.side} onClick={() => setSide(option.side)}>{t(option.label)}</button>)}
      </div>
      <div className="desk-widget-settings-preview" aria-label={t('Предпросмотр раскладки')} role="img"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.max(...placement.items.map(item => item.y + item.h))}, minmax(0, 1fr))` }}>
        {placement.items.map(item => <span key={item.i} aria-hidden="true" data-kind={item.type === 'lesson-readiness' ? 'preparation' : item.i === calendarId ? 'calendar' : undefined}
          style={{ gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` }} />)}
      </div>
      <div className="desk-widget-settings-legend">
        <span>{t('Календарь')}</span>
        <span>{t('Подготовка к урокам')}</span>
      </div>
      <footer>
        <button type="button" data-hover="layer" onClick={onClose}>{t('Отмена')}</button>
        <button type="button" data-hover="layer" className="desk-widget-settings-primary" onClick={() => onPlace(placement.items)}>{t('Отделить')}</button>
      </footer>
    </div>
  </dialog>
}
