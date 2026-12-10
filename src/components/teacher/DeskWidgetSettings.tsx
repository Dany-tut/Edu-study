import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../../lib/i18n'
import type { PreparationSide } from '../../lib/deskPreparationPlacement'
import type { LayoutItem } from '../../lib/useDeskLayouts'
import { ArrowUpRight, Settings, X } from '../icons/appIcons'
import './deskWidgetSettings.css'

export type PreparationPlacement = {
  side: PreparationSide
  label: string
  items: LayoutItem[]
}

type Props = {
  label: string
  calendarId: string
  columns: number
  placements: PreparationPlacement[]
  startWithPlacement: boolean
  onClose: () => void
  onEdit: () => void
  onPlace: (items: LayoutItem[]) => void
}

export default function DeskWidgetSettings({ label, calendarId, columns, placements, startWithPlacement, onClose, onEdit, onPlace }: Props) {
  const t = useT()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [placing, setPlacing] = useState(startWithPlacement)
  const [side, setSide] = useState<PreparationSide>('below')
  const placement = placements.find(value => value.side === side) ?? placements[0]
  const showPlacement = placing && !!placement
  const choosingTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    if (showPlacement) choosingTitle.current?.focus()
  }, [showPlacement])

  return <dialog
    className="desk-widget-settings"
    ref={dialog}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}
  >
    <div className="desk-widget-settings-body">
      <header>
        <h2 id={titleId} ref={choosingTitle} tabIndex={-1}>{t(showPlacement ? 'Отделить от календаря' : 'Настроить виджет')}</h2>
        <button type="button" className="desk-widget-settings-close" aria-label={t('Закрыть')} data-hover="layer" onClick={onClose}><X size={15} /></button>
      </header>
      {showPlacement ? <>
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
      </> : <>
        <p>{t(label)}</p>
        <button type="button" className="desk-widget-settings-action" data-hover="layer" onClick={onEdit}><Settings size={15} aria-hidden />{t('Переместить или изменить размер')}</button>
        {placements.length > 0 && <button type="button" className="desk-widget-settings-action" data-hover="layer" onClick={() => setPlacing(true)}>
          <ArrowUpRight size={15} aria-hidden />{t('Отделить подготовку к урокам')}
        </button>}
      </>}
    </div>
  </dialog>
}
