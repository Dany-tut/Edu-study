import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { JournalCell } from '../../../lib/courseJournal'
import { useT } from '../../../lib/i18n'
import { Z } from '../../../lib/layers'
import { textFadeLines } from '../../../lib/textFades'
import { useScrollFades } from '../../../lib/useScrollFades'
import Segmented from '../../Segmented'
import { ChevronLeft, ChevronRight, LayoutGrid, Users, X } from '../../icons/appIcons'
import './attendanceRoster.css'

type View = 'single' | 'board'
type Mark = { present: boolean | null; grade: number | null }
const VIEW_KEY = 'iskra:attendance-view:v1'
const cellKey = (cell: JournalCell) => `${cell.event?.id}:${cell.student.id}`
function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase() }
function lessonDay(cell: JournalCell) {
  const day = cell.event?.date ?? cell.column.date
  return day ? String(Number(day.slice(8, 10))) : '—'
}
function shortName(name: string) {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : name
}

/** Controlled marks stay in AttendanceEditor; changing the view never recreates a draft. */
export default function AttendanceRoster({ cells, marks, busy, renderEditor }: {
  cells: JournalCell[]; marks: Mark[]; busy: boolean
  renderEditor: (cell: JournalCell, index: number) => ReactNode
}) {
  const t = useT()
  const id = useId()
  const host = useRef<HTMLDivElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const anchors = useRef(new Map<string, HTMLButtonElement>())
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressFocus = useRef(false)
  const [view, setView] = useState<View>(() => { try { return localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'single' } catch { return 'single' } })
  const [active, setActive] = useState(() => cells[0] ? cellKey(cells[0]) : '')
  const [opened, setOpened] = useState<string | null>(null)
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 320 })
  const selected = Math.max(0, cells.findIndex(cell => cellKey(cell) === active))
  const openedIndex = opened ? cells.findIndex(cell => cellKey(cell) === opened) : -1
  const selectedKey = cells[selected] ? cellKey(cells[selected]) : ''
  // Строка одного ученика: чипы различаются уроком, а не именем.
  const byLesson = new Set(cells.map(cell => cell.student.id)).size === 1
  const chipLabel = (cell: JournalCell) => byLesson ? cell.column.title : shortName(cell.student.name)
  const chipBadge = (cell: JournalCell) => byLesson ? lessonDay(cell) : initials(cell.student.name)
  const heading = (cell: JournalCell) => byLesson ? cell.column.title : cell.student.name
  useScrollFades(host, true, '.ar-strip, .ar-board')

  function cancelClose() { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = null }
  function scheduleClose() { cancelClose(); closeTimer.current = setTimeout(() => setOpened(null), 180) }
  function open(key: string) { cancelClose(); setActive(key); setOpened(key) }
  function close(restoreFocus = false) {
    cancelClose(); setOpened(null)
    if (restoreFocus && opened) {
      suppressFocus.current = true
      anchors.current.get(opened)?.focus()
      requestAnimationFrame(() => { suppressFocus.current = false })
    }
  }

  useEffect(() => () => cancelClose(), [])
  useEffect(() => {
    if (!opened) return
    const outside = (event: PointerEvent) => {
      if (!host.current?.contains(event.target as Node) && !popover.current?.contains(event.target as Node)) close()
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true) }
  }, [opened])

  useLayoutEffect(() => {
    if (!opened) return
    const place = () => {
      const anchor = anchors.current.get(opened)?.getBoundingClientRect()
      if (!anchor) return
      const width = popover.current?.offsetWidth || Math.min(370, window.innerWidth - 24)
      const maxHeight = Math.min(320, window.innerHeight - 24)
      const height = Math.min(popover.current?.offsetHeight ?? 240, maxHeight)
      const left = Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12))
      const below = anchor.bottom + 8
      const top = Math.max(12, Math.min(below + height <= window.innerHeight - 12 ? below : anchor.top - height - 8, window.innerHeight - height - 12))
      setPosition(previous => previous.left === left && previous.top === top && previous.maxHeight === maxHeight ? previous : { left, top, maxHeight })
    }
    place()
    const observer = new ResizeObserver(place)
    if (popover.current) observer.observe(popover.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { observer.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [opened])

  useEffect(() => {
    if (view !== 'single') return
    const node = anchors.current.get(selectedKey), strip = node?.parentElement
    if (!node || !strip) return
    const a = node.getBoundingClientRect(), r = strip.getBoundingClientRect()
    if (a.left < r.left || a.right > r.right) strip.scrollLeft += a.left - r.left - (strip.clientWidth - a.width) / 2
  }, [selectedKey, view])

  const status = (mark: Mark) => t(mark.present === true ? 'Был' : mark.present === false ? 'Не был' : 'Нет отметки') + (mark.grade == null ? '' : ` · ${mark.grade}`)
  const select = (index: number, focus = false) => {
    if (!cells[index]) return
    const key = cellKey(cells[index]); setActive(key)
    if (focus) anchors.current.get(key)?.focus()
  }
  const changeView = (next: View) => { close(); setView(next); try { localStorage.setItem(VIEW_KEY, next) } catch { /* optional preference */ } }

  return <div ref={host} className="ar" data-view={view} aria-owns={opened ? id : undefined}>
    <div className="ar-toolbar"><div role="group" aria-label={t('Вид отметок')}><Segmented variant="filter" items={[{ id: 'single', label: t('По одному'), icon: Users }, { id: 'board', label: t('Доска'), icon: LayoutGrid }]} value={view} onChange={changeView} /></div><span className="ar-counter">{selected + 1} / {cells.length}</span></div>
    <div className={view === 'single' ? 'ar-strip' : 'ar-board'} role="group" aria-label={t('Ученики')}>
      {cells.map((cell, index) => {
        const key = cellKey(cell), mark = marks[index]
        return <button key={key} ref={node => { if (node) anchors.current.set(key, node); else anchors.current.delete(key) }}
          type="button" data-hover="layer" className="ar-student" data-current={selected === index || undefined}
          aria-label={`${heading(cell)} · ${status(mark)}`} aria-pressed={selected === index}
          aria-expanded={view === 'board' ? opened === key : undefined} aria-controls={view === 'board' && opened === key ? id : undefined}
          onClick={event => {
            if (view === 'board') {
              open(key)
              if (event.detail === 0) requestAnimationFrame(() => popover.current?.querySelector<HTMLButtonElement>('.ja-row button:not(:disabled)')?.focus())
            } else select(index)
          }}
          onPointerEnter={event => { if (view === 'board' && event.pointerType === 'mouse') open(key) }}
          onPointerLeave={event => { if (view === 'board' && event.pointerType === 'mouse') scheduleClose() }}
          onFocus={() => { if (view === 'board' && !suppressFocus.current) open(key) }}
          onBlur={event => { if (view === 'board' && !popover.current?.contains(event.relatedTarget as Node)) scheduleClose() }}
          onKeyDown={event => {
            const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
            if (direction) { event.preventDefault(); select((index + direction + cells.length) % cells.length, true) }
          }}>
          <span className="ar-avatar" aria-hidden="true">{chipBadge(cell)}</span>
          <span className="ar-name" style={textFadeLines(1)} title={heading(cell)}>{chipLabel(cell)}</span>
          <span className="ar-status" data-presence={mark.present === null ? 'empty' : mark.present ? 'present' : 'absent'}>{status(mark)}</span>
        </button>
      })}
    </div>
    {view === 'single' && cells[selected] && <div className="ar-inspector">
      <div className="ar-inspector-heading"><strong style={textFadeLines(2)}>{heading(cells[selected])}</strong><div className="ar-navigation">
        <button type="button" data-hover="layer" aria-label={t('Предыдущий ученик')} disabled={selected === 0} onClick={() => select(selected - 1)}><ChevronLeft size={16} /></button>
        <button type="button" data-hover="layer" aria-label={t('Следующий ученик')} disabled={selected === cells.length - 1} onClick={() => select(selected + 1)}><ChevronRight size={16} /></button>
      </div></div>
      {renderEditor(cells[selected], selected)}
    </div>}
    {view === 'board' && openedIndex >= 0 && createPortal(<div ref={popover} id={id} className="course-journal ar-popover" role="dialog" aria-label={heading(cells[openedIndex])}
      style={{ left: position.left, top: position.top, maxHeight: position.maxHeight, zIndex: Z.popover }} onPointerEnter={cancelClose} onPointerLeave={event => { if (event.pointerType === 'mouse') scheduleClose() }}
      onFocus={cancelClose} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) scheduleClose() }}>
      <div className="ar-inspector-heading"><strong style={textFadeLines(2)}>{heading(cells[openedIndex])}</strong><button type="button" data-hover="layer" className="ar-dismiss" aria-label={t('Закрыть быстрые отметки')} onClick={() => close(true)}><X size={14} /></button></div>
      {renderEditor(cells[openedIndex], openedIndex)}
      {busy && <span className="ar-saving" role="status">{t('Сохранение…')}</span>}
    </div>, document.body)}
  </div>
}
