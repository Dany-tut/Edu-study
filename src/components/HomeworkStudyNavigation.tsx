import { useEffect, useState, type RefObject, type ReactNode } from 'react'
import ScrollFade from './ScrollFade'
import { Check, ArrowRight, Send } from './icons/appIcons'
import { useT } from '../lib/i18n'
import { textFadeLines } from '../lib/textFades'
import './homeworkStudyNavigation.css'

export type HomeworkNavigationItem = { id: string; label: string; answered: boolean; verdict?: 'correct' | 'wrong' }
export type HomeworkNavigationGroup = { id: string; title?: string; items: HomeworkNavigationItem[] }

/** Reuses the actual homework part boundaries, never invents subject headings. */
export function homeworkNavigationGroups(items: HomeworkNavigationItem[], starts: number[], partLabel: (number: number) => string): HomeworkNavigationGroup[] {
  const boundaries = [...new Set([0, ...starts])].filter(index => index >= 0 && index < items.length).sort((a, b) => a - b)
  return boundaries.map((from, index) => ({
    id: items[from].id,
    title: boundaries.length > 1 ? partLabel(index + 1) : undefined,
    items: items.slice(from, boundaries[index + 1] ?? items.length),
  }))
}

export function HomeworkStudyOutline({ groups, activeId, onJump }: {
  groups: HomeworkNavigationGroup[]; activeId: string | null; onJump: (id: string) => void
}) {
  const t = useT()
  return <aside className="hw-study-outline" aria-label={t('Оглавление домашки')}>
    <ScrollFade maxHeight="100%" style={{ minHeight: 0, flex: 1 }} overlayScrollbar>
      <nav className="hw-study-tree" aria-label={t('Оглавление домашки')}>
        {groups.filter(group => group.items.length).map(group => <div className="hw-study-group" key={group.id}>
          {group.title && <button type="button" data-hover="layer" className="hw-study-group-title" onClick={() => onJump(group.items[0].id)}><span style={textFadeLines(2)} title={group.title}>{group.title}</span></button>}
          {group.items.map(item => <button type="button" data-hover="layer" key={item.id} className="hw-study-link" data-question-id={item.id} aria-current={activeId === item.id ? 'location' : undefined} onClick={() => onJump(item.id)}>
            <span style={textFadeLines(2)} title={item.label}>{item.label}</span>
          </button>)}
        </div>)}
      </nav>
    </ScrollFade>
  </aside>
}

export function HomeworkStudyTasks({ items, activeId, submitted, onJump, onSubmit, onSummary, facts }: {
  items: HomeworkNavigationItem[]; activeId: string | null; submitted: boolean; onJump: (id: string) => void
  onSubmit?: () => void; onSummary: () => void; facts?: ReactNode
}) {
  const t = useT()
  const answered = items.filter(item => item.answered).length
  const missing = items.find(item => !item.answered)
  return <aside className="hw-study-tasks" aria-label={t('Задания и прогресс')}>
    <div className="hw-study-task-head"><strong>{t('Задания')}</strong><span>{answered} / {items.length}</span></div>
    <ScrollFade maxHeight="100%" style={{ minHeight: 0, flex: '0 1 auto' }} overlayScrollbar>
      <nav className="hw-study-numbers" aria-label={t('Номера заданий')}>
        {items.map((item, index) => <button type="button" key={item.id} data-hover="layer" data-answered={item.answered || undefined} data-verdict={item.verdict} data-question-id={item.id} aria-current={activeId === item.id ? 'step' : undefined}
          aria-label={`${t('Задание')} ${index + 1}: ${item.label}. ${t(item.answered ? 'Есть ответ' : 'Без ответа')}`}
          title={item.label} onClick={() => onJump(item.id)}>
          <span>{index + 1}</span>{item.answered && <Check size={10} aria-hidden="true" />}
        </button>)}
      </nav>
    </ScrollFade>
    <div className="hw-study-progress"><span>{t('Отвечено')}: {answered} / {items.length}</span><progress max={Math.max(1, items.length)} value={answered} aria-label={t('Прогресс домашней работы')} /></div>
    {facts && <ScrollFade maxHeight={120} style={{ flex: '0 1 auto', minHeight: 0 }} overlayScrollbar><div className="hw-study-facts">{facts}</div></ScrollFade>}
    {submitted ? <button type="button" data-hover="layer" className="hw-study-action" onClick={onSummary}>{t('К результату')}<ArrowRight size={14} /></button>
      : missing ? <button type="button" data-hover="layer" className="hw-study-action" onClick={() => onJump(missing.id)}>{t('Продолжить')}<ArrowRight size={14} /></button>
      : onSubmit && items.length > 0 && <button type="button" data-hover="layer" className="hw-study-action" onClick={onSubmit}>{t('Сдать домашку')}<Send size={14} /></button>}
  </aside>
}

/** Tracks the visible question in the existing scroller; never touches answer state. */
export function useHomeworkReadingQuestion(column: RefObject<HTMLElement | null>, refs: RefObject<Record<string, HTMLElement | null>>,
  ids: string[], enabled: boolean, flowId?: string) {
  const [active, setActive] = useState<string | null>(null)
  const signature = ids.join('\u001f')
  useEffect(() => {
    if (!enabled) return
    const element = column.current
    if (!element) return
    let parent = element.parentElement
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement
    const target = parent ?? window
    const host = element.closest<HTMLElement>('.hw-study-host')
    let frame = 0
    const measure = () => {
      frame = 0
      const padding = parent ? parseFloat(getComputedStyle(parent).paddingTop) || 0 : 0
      host?.style.setProperty('--hw-study-rail-height', `${Math.max(120, (parent?.clientHeight ?? window.innerHeight) - padding - 112)}px`)
      if (flowId) return
      const top = parent ? parent.getBoundingClientRect().top + 100 : 100
      const visible = ids.map(id => ({ id, node: refs.current[id] })).filter(item => item.node && item.node.getBoundingClientRect().height > 0)
      const next = visible.find(item => item.node!.getBoundingClientRect().bottom > top)
      setActive(next?.id ?? visible[visible.length - 1]?.id ?? null)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    schedule()
    target.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const observer = new ResizeObserver(schedule); observer.observe(element)
    return () => { cancelAnimationFrame(frame); target.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); observer.disconnect() }
    // IDs are stable entity keys; array identity changes on answers, not navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [column, refs, signature, enabled, flowId])
  // Rail geometry belongs to the layout, not the individual question step.
  useEffect(() => {
    if (!enabled) return
    const host = column.current?.closest<HTMLElement>('.hw-study-host')
    return () => { host?.style.removeProperty('--hw-study-rail-height') }
  }, [column, enabled])
  return flowId ?? (ids.includes(active ?? '') ? active : ids[0] ?? null)
}
