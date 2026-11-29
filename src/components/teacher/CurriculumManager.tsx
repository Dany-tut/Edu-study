import OpticalText from '../OpticalText'
import { useState, useMemo, useRef, useEffect } from 'react'
import { confirmDialog } from '../ConfirmHost'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronDown, Plus, Trash2, X, Check, RotateCcw, Database, Hash, BookOpen, GripVertical,
  Cloud, CloudOff, Loader2,
} from '../icons/appIcons'
import { useCurriculum } from '../../store/curriculumStore'
import { getContrastColor } from '../../lib/utils'
import type { Subject } from '../../data/taskBankData'
import { useTeacherAccess } from '../../lib/teacherAccess'
import { bankSubjectOptionsFor, subjectIcon } from '../../lib/subjects'
import SubjectPicker from './SubjectPicker'
import { useT } from '../../lib/i18n'
import { PAGE_WIDTH } from '../../lib/pageWidth'

// ── Reveal-on-right-hover ─────────────────────────────────────────────────────
// The delete button stays hidden until the cursor enters the right quarter of
// the row (the trash sits there, so hovering it keeps it visible).
function useRightHover() {
  const [visible, setVisible] = useState(false)
  const bind = {
    onMouseMove: (e: React.MouseEvent) => {
      const r = e.currentTarget.getBoundingClientRect()
      const inRight = e.clientX - r.left > r.width * 0.75
      setVisible(v => (v === inRight ? v : inRight))
    },
    onMouseLeave: () => setVisible(false),
  }
  return { visible, bind }
}

// When hidden the trash collapses to zero width (and eats the preceding flex
// gap) so the pills sit flush right; revealing it pushes the pills left.
function revealStyle(visible: boolean, size: number, gap: number): React.CSSProperties {
  return {
    opacity: visible ? 1 : 0,
    width: visible ? size : 0,
    marginLeft: visible ? 0 : -gap,
    overflow: 'hidden',
    pointerEvents: visible ? 'auto' : 'none',
    transition: 'opacity 0.15s, width 0.15s, margin 0.15s',
  }
}

// ── Inline-editable text ──────────────────────────────────────────────────────
// Click to edit; commit on Enter/blur, cancel on Escape.
function InlineText({ value, onCommit, placeholder, style, inputStyle, bubbleClick, autoSize }: {
  value: string; onCommit: (v: string) => void; placeholder?: string
  style?: React.CSSProperties; inputStyle?: React.CSSProperties
  // When true, a single click on the text bubbles up (so a parent — e.g. the
  // topic chip — can handle it). Default: swallow it (so the section header
  // doesn't toggle when its name is clicked).
  bubbleClick?: boolean
  // When true, the edit input hugs its text (grows/shrinks as you type) instead
  // of a fixed width — so a long topic name isn't clipped inside its pill.
  autoSize?: boolean
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) { setDraft(value); setTimeout(() => ref.current?.select(), 10) } }, [editing]) // eslint-disable-line
  if (editing) {
    return (
      <input
        ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
        size={autoSize ? Math.max(2, draft.length) : undefined}
        onClick={e => e.stopPropagation()}
        onBlur={() => { setEditing(false); if (draft.trim() && draft !== value) onCommit(draft.trim()) }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); setEditing(false); if (draft.trim() && draft !== value) onCommit(draft.trim()) }
          if (e.key === 'Escape') { e.preventDefault(); setEditing(false) }
        }}
        // Spread the display `style` first so the input keeps the same layout
        // слот (flex:1 и т.п.) — иначе инпут раздела схлопывается и сдвигает
        // бейджи # / 📖 влево.
        //
        // Правка-на-месте = подчёркивание, а не коробка. Рамка по периметру с
        // паддингом раздувала строку по высоте и упиралась в соседей (шеврон
        // слева, бейджи справа), а текст прыгал на ширину паддинга. Линия снизу
        // занимает ровно место текста: ничего не двигается.
        style={{ ...style, border: 'none', borderBottom: '1.5px solid var(--color-accent)', borderRadius: 0, padding: 0, outline: 'none', background: 'transparent', color: 'var(--color-text)', fontFamily: 'inherit', boxSizing: 'border-box', ...inputStyle }}
      />
    )
  }
  return (
    <span
      onClick={bubbleClick ? undefined : (e => e.stopPropagation())}
      onDoubleClick={e => { e.stopPropagation(); setEditing(true) }}
      title={t('Двойной клик, чтобы переименовать')}
      style={{ cursor: 'pointer', borderRadius: 6, userSelect: 'none', ...style }}>
      {value || <span style={{ color: 'var(--color-text-4)' }}>{placeholder ?? '—'}</span>}
    </span>
  )
}

// ── Add-input row (reveals an input + confirm) ────────────────────────────────
function AddInline({ onAdd, placeholder, accent }: { onAdd: (v: string) => void; placeholder: string; accent: string }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const commit = () => { if (draft.trim()) onAdd(draft.trim()); setDraft(''); setOpen(false) }
  if (!open) {
    return (
      <button data-hover="layer" onClick={() => { setOpen(true); setTimeout(() => ref.current?.focus(), 20) }}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid transparent', background: 'var(--color-bg-3)', color: accent, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
        <Plus size={14} strokeWidth={2.5} /> <OpticalText as="iskra-button-label">{placeholder}</OpticalText>
      </button>
    )
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <input ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
        onBlur={() => { if (draft.trim()) commit(); else setOpen(false) }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Escape') { setDraft(''); setOpen(false) } }}
        placeholder={placeholder}
        style={{ border: `1.5px solid ${accent}`, borderRadius: 999, padding: '6px 12px', outline: 'none', background: 'var(--color-bg-input)', color: 'var(--color-text)', fontSize: 12, fontFamily: 'inherit', minWidth: 160 }} />
      <button data-hover="layer" onMouseDown={e => { e.preventDefault(); commit() }}
        style={{ display: 'flex', background: accent, color: getContrastColor(accent), border: 'none', borderRadius: 999, padding: 6, cursor: 'pointer' }}>
        <Check size={14} strokeWidth={2.5} />
      </button>
    </span>
  )
}

// ── Topic chip (two-step delete) ──────────────────────────────────────────────
// No cross by default. First click arms the chip (slight red). While armed, the
// cross appears on hover; clicking it deletes. No arm → no cross on hover.
function TopicChip({ subject, section, topic, accent, renameTopic, removeTopic }: {
  subject: Subject; section: string; topic: string; accent: string
  renameTopic: (subject: Subject, section: string, from: string, to: string) => void
  removeTopic: (subject: Subject, section: string, topic: string) => void
}) {
  const [armed, setArmed] = useState(false)
  const [hover, setHover] = useState(false)
  const showCross = armed && hover
  return (
    <span
      onClick={() => setArmed(a => !a)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, padding: showCross ? '6px 6px 6px 12px' : '6px 12px',
        borderRadius: 999, cursor: 'pointer', transition: 'background 0.15s, border-color 0.15s',
        background: armed ? 'var(--color-red-soft)' : 'var(--color-bg-3)',
        border: `1px solid ${armed ? 'var(--color-red-text)' : 'var(--color-border-soft)'}`,
      }}>
      <InlineText value={topic} onCommit={v => renameTopic(subject, section, topic, v)}
        bubbleClick autoSize
        style={{ fontSize: 13, color: armed ? 'var(--color-red-text)' : 'var(--color-text)', fontWeight: 500 }}
        // Кольцо вокруг текста внутри пилюли давало вторую рамку в 3–4px от
        // первой. Оставляем базовое подчёркивание — правится только размер шрифта.
        inputStyle={{ fontSize: 13 }} />
      {showCross && (
        <button data-hover="layer" onClick={e => { e.stopPropagation(); removeTopic(subject, section, topic) }}
          style={{ display: 'flex', width: 18, height: 18, borderRadius: 999, border: 'none', cursor: 'pointer', alignItems: 'center', justifyContent: 'center', background: 'transparent', color: 'var(--color-red-text)', flexShrink: 0 }}>
          <X size={12} strokeWidth={2.5} />
        </button>
      )}
    </span>
  )
}

// ── Single line row ───────────────────────────────────────────────────────────
function LineRow({ subject, l, accent, accentBg, updateLine, removeLine }: {
  subject: Subject
  l: { n: number; name: string; part: 1 | 2; section: string }
  accent: string
  accentBg: string
  updateLine: (subject: Subject, n: number, patch: Partial<{ n: number; name: string; part: 1 | 2 }>) => void
  removeLine: (subject: Subject, n: number) => void
}) {
  const t = useT()
  const del = useRightHover()
  return (
    <div {...del.bind} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 11, background: 'var(--color-bg-input)', border: '1px solid var(--color-border-soft)' }}>
      {/* Number */}
      <input type="number" min={1} value={l.n}
        onChange={e => { const v = Number(e.target.value); if (v > 0) updateLine(subject, l.n, { n: v }) }}
        style={{ width: 48, padding: '6px 6px', borderRadius: 8, border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-2)', color: accent, fontWeight: 700, fontSize: 12, textAlign: 'center', outline: 'none', fontFamily: 'inherit', flexShrink: 0 }} />
      {/* Name */}
      <input value={l.name} onChange={e => updateLine(subject, l.n, { name: e.target.value })}
        style={{ flex: 1, minWidth: 0, padding: '6px 8px', borderRadius: 8, border: '1px solid transparent', background: 'transparent', color: 'var(--color-text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
        onFocus={e => { e.currentTarget.style.borderColor = 'var(--color-border-medium)'; e.currentTarget.style.background = 'var(--color-bg-2)' }}
        onBlur={e => { e.currentTarget.style.borderColor = 'transparent'; e.currentTarget.style.background = 'transparent' }} />
      {/* Part toggle */}
      <div style={{ display: 'flex', borderRadius: 8, background: 'var(--color-bg-3)', padding: 2, flexShrink: 0 }}>
        {([1, 2] as const).map(p => (
          <button data-hover="layer" key={p} onClick={() => updateLine(subject, l.n, { part: p })}
            style={{ padding: '4px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: 'inherit', outline: 'none',
              background: l.part === p ? accentBg : 'transparent', color: l.part === p ? accent : 'var(--color-text-3)' }}>
            <OpticalText as="iskra-button-label">{t('Ч')}{p}</OpticalText>
          </button>
        ))}
      </div>
      <button data-hover="layer" onClick={() => removeLine(subject, l.n)} style={{ display: 'flex', width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', alignItems: 'center', justifyContent: 'center', background: 'var(--color-red-soft)', color: 'var(--color-red-text)', flexShrink: 0, ...revealStyle(del.visible, 28, 8) }}>
        <Trash2 size={12} />
      </button>
    </div>
  )
}

// ── Section card ──────────────────────────────────────────────────────────────
function SectionCard({ subject, section, accent, accentBg, partFilter }: {
  subject: Subject; section: string; accent: string; accentBg: string; partFilter: 0 | 1 | 2
}) {
  const t = useT()
  const data = useCurriculum(s => s.data[subject])
  const { renameSection, removeSection, addTopic, renameTopic, removeTopic, addLine, updateLine, removeLine } = useCurriculum()
  const [open, setOpen] = useState(false)
  const del = useRightHover()

  const topics = data.topics[section] ?? []
  const lines = useMemo(
    () => data.lines.filter(l => l.section === section && (partFilter === 0 || l.part === partFilter)).sort((a, b) => a.n - b.n),
    [data.lines, section, partFilter],
  )
  const totalLines = data.lines.filter(l => l.section === section).length

  return (
    <div style={{
      borderRadius: 18, border: '1px solid var(--color-border-glass)',
      background: 'rgba(var(--glass-rgb), 0.96)', boxShadow: 'var(--shadow-2)', overflow: 'hidden',
    }}>
      {/* Header */}
      <div data-hover="layer" onClick={() => setOpen(o => !o)} {...del.bind}
        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', cursor: 'pointer' }}>
        <GripVertical size={16} style={{ color: 'var(--color-text-5)', flexShrink: 0 }} />
        <motion.span animate={{ rotate: open ? 0 : -90 }} transition={{ duration: 0.15 }} style={{ display: 'flex', color: 'var(--color-text-3)', flexShrink: 0 }}>
          <ChevronDown size={16} />
        </motion.span>
        <InlineText value={section} onCommit={v => renameSection(subject, section, v)}
          style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', flexShrink: 1, minWidth: 0 }} inputStyle={{ fontSize: 15, fontWeight: 700 }} />
        {/* Spacer fills the empty middle and stays clickable to toggle */}
        <div style={{ flex: 1, alignSelf: 'stretch', minWidth: 0 }} />
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999, background: accentBg, color: accent, fontSize: 11, fontWeight: 700 }}>
            <Hash size={12} /> {totalLines}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999, background: 'var(--color-bg-5)', color: 'var(--color-muted)', fontSize: 11, fontWeight: 700 }}>
            <BookOpen size={12} /> {topics.length}
          </span>
        </span>
        <button data-hover="layer" onClick={e => { e.stopPropagation(); void confirmDialog({ title: `${t('Удалить раздел')} «${section}»?`, message: t('Темы и линии раздела тоже удалятся.'), confirmLabel: t('Удалить'), tone: 'danger' }).then(ok => { if (ok) removeSection(subject, section) }) }}
          style={{ display: 'flex', width: 30, height: 30, borderRadius: 9, border: 'none', cursor: 'pointer', alignItems: 'center', justifyContent: 'center', background: 'var(--color-red-soft)', color: 'var(--color-red-text)', flexShrink: 0, ...revealStyle(del.visible, 30, 10) }}>
          <Trash2 size={14} />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '4px 16px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Topics */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>{t('Темы')}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {topics.map(t => (
                    <TopicChip key={t} subject={subject} section={section} topic={t} accent={accent}
                      renameTopic={renameTopic} removeTopic={removeTopic} />
                  ))}
                  <AddInline onAdd={v => addTopic(subject, section, v)} placeholder={t('Тема')} accent={accent} />
                </div>
              </div>

              {/* Lines */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>{t('Линии')}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {lines.map(l => (
                    <LineRow key={l.n} subject={subject} l={l} accent={accent} accentBg={accentBg} updateLine={updateLine} removeLine={removeLine} />
                  ))}
                  {lines.length === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--color-text-4)', padding: '6px 2px' }}>{t('Нет линий')}{partFilter ? ` (${t('Часть')} ${partFilter})` : ''}</div>
                  )}
                </div>
                <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                  <button data-hover="layer" onClick={() => addLine(subject, section, partFilter === 2 ? 2 : 1)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, border: '1px solid transparent', background: 'var(--color-bg-3)', color: accent, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                    <Plus size={14} strokeWidth={2.5} /> <OpticalText as="iskra-button-label">{t('Добавить линию')}</OpticalText>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Разметка заданий — половина внутри вкладки «Задания» ─────────────────────
//
// Раньше жила отдельной вкладкой «Банк заданий», и это путало: банка заданий в
// ней нет ни одного — только структура, по которой они раскладываются.
export default function CurriculumManager() {
  const t = useT()
  const [subject, setSubject] = useState<Subject>('biology')
  const allowedSubjects = useTeacherAccess(s => s.subjects) // [] = all
  const subjectOptions = bankSubjectOptionsFor(allowedSubjects, false).map(o => ({ value: o.value, label: t(o.label), icon: subjectIcon(o.value) }))
  // Keep the active subject within the allowed set.
  useEffect(() => {
    if (subjectOptions.length && !subjectOptions.some(o => o.value === subject)) {
      setSubject(subjectOptions[0].value as Subject)
    }
  }, [subjectOptions, subject])
  const [partFilter, setPartFilter] = useState<0 | 1 | 2>(0)
  const data = useCurriculum(s => s.data[subject])
  const addSection = useCurriculum(s => s.addSection)
  const resetSubject = useCurriculum(s => s.resetSubject)
  const saveState = useCurriculum(s => s.saveState)
  const load = useCurriculum(s => s.load)
  useEffect(() => { load() }, [load])
  // Bank заданий has its own identity colour (orange/peach), independent of the
  // per-subject palette — the Биология/Химия pills below still carry subject colour.
  const accent = 'var(--color-peach-text)', accentBg = 'var(--color-peach-soft)'

  const totalLines = data.lines.length
  const totalTopics = Object.values(data.topics).reduce((s, t) => s + t.length, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', maxWidth: PAGE_WIDTH.wide, margin: '0 auto' }}>
      {/* Intro / controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: accentBg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: accent }}>
            <Database size={20} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)' }}>{t('Разметка заданий')}</div>
            <div style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('Разделы, темы, линии и части. Меняется всюду в фильтрах тренажёра.')}</div>
          </div>
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          {/* Save status */}
          {saveState === 'saving' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)' }}>
              <motion.span animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }} style={{ display: 'flex' }}><Loader2 size={14} /></motion.span> {t('Сохранение…')}
            </span>
          )}
          {saveState === 'saved' && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-green-text)' }}>
              <Cloud size={14} /> {t('Сохранено в БД')}
            </span>
          )}
          {saveState === 'error' && (
            <span title={t('Войдите как преподаватель, чтобы сохранять изменения')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--color-red-text)' }}>
              <CloudOff size={14} /> {t('Не сохранено — нужен вход')}
            </span>
          )}
          {/* Subject picker — adaptive; scoped to the teacher's bank subjects */}
          <div style={{ minWidth: 180 }}>
            <SubjectPicker
              options={subjectOptions}
              value={subject}
              onChange={v => setSubject(v as Subject)}
              ariaLabel={t('Предмет')}
            />
          </div>
          <button data-hover="layer" onClick={() => { void confirmDialog({ title: t('Вернуть стандартную структуру ЕГЭ?'), message: t('Ваши правки структуры этого предмета будут потеряны.'), confirmLabel: t('Вернуть'), tone: 'danger' }).then(ok => { if (ok) resetSubject(subject) }) }}
            title={t('Сбросить к стандарту ЕГЭ')}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 12, border: '1px solid var(--color-border-medium)', cursor: 'pointer', background: 'rgba(var(--glass-rgb),0.9)', color: 'var(--color-muted)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
            <RotateCcw size={14} /> <OpticalText as="iskra-button-label">{t('Сбросить')}</OpticalText>
          </button>
        </div>
      </div>

      {/* Stats + part filter */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>
          {data.sections.length} {t('разделов')} · {totalTopics} {t('тем')} · {totalLines} {t('линий')}
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4, padding: 4, borderRadius: 999, background: 'var(--color-bg-3)' }}>
          {([[0, t('Все')], [1, t('Часть 1')], [2, t('Часть 2')]] as [0 | 1 | 2, string][]).map(([p, l]) => (
            <button data-hover="layer" key={p} onClick={() => setPartFilter(p)}
              style={{ padding: '6px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
                background: partFilter === p ? 'var(--color-surface)' : 'transparent', color: partFilter === p ? 'var(--color-text)' : 'var(--color-muted)',
                boxShadow: partFilter === p ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>
              <OpticalText as="iskra-button-label">{l}</OpticalText>
            </button>
          ))}
        </div>
      </div>

      {/* Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {data.sections.map(s => (
          <SectionCard key={s} subject={subject} section={s} accent={accent} accentBg={accentBg} partFilter={partFilter} />
        ))}
      </div>

      <div>
        <AddInline onAdd={v => addSection(subject, v)} placeholder={t('Добавить раздел')} accent={accent} />
      </div>
    </div>
  )
}
