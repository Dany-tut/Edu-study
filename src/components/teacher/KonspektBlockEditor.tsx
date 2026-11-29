// ─────────────────────────────────────────────────────────────────────────────
// Поле «Конспект» в редакторе урока — блоками (Figma «Искра», стр. 33).
//
// Встроено в текущий экран, ничего нового вокруг: те же поля (FIELD), те же
// маленькие кнопки, что у картинки конспекта, тот же Segmented для
// «Блоки / Текстом». Блок — абзац конспекта; плашка над полем говорит, чем
// он станет у ученика (тот же разбор, что на стр. 31). «+» между блоками
// вставляет абзац с нужным лид-словом. Хранение прежнее — lib/konspektBlocks.
// ─────────────────────────────────────────────────────────────────────────────
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import KonspektBlockPreview, { BLOCK_PREVIEW_W } from './KonspektBlockPreview'
import GrowTextarea from '../GrowTextarea'
import KonspektPara from '../konspekt/KonspektBlocks'
import Prose from '../Prose'
import { FIELD } from '../../lib/fieldStyle'
import { useT } from '../../lib/i18n'
import { parseKonspekt } from '../../lib/konspekt'
import { BLOCK_TEMPLATES, blockKind, figureOf, joinBlocks, splitBlocks, splitLead, type BlockTemplate, type BlockTone } from '../../lib/konspektBlocks'
import { ChevronDown, ChevronUp, Eye, EyeOff, Plus, X } from '../icons/appIcons'

const TONE: Record<BlockTone, { bg: string; fg: string }> = {
  accent: { bg: 'var(--color-accent-soft)', fg: 'var(--color-purple-text)' },
  warn: { bg: 'var(--color-amber-soft, var(--color-bg-3))', fg: 'var(--color-amber-text, var(--color-text-2))' },
  danger: { bg: 'var(--color-red-soft, var(--color-bg-3))', fg: 'var(--color-red-text, var(--color-text-2))' },
  muted: { bg: 'var(--color-bg-3)', fg: 'var(--color-text-3)' },
}

/** Маленькая кнопка справа от блока — та же, что у картинки конспекта (FigureBtn). */
function SideBtn({ onClick, disabled, title, children }: { onClick: () => void; disabled?: boolean; title: string; children: ReactNode }) {
  return (
    <button type="button" data-hover="layer" onClick={onClick} disabled={disabled} title={title} aria-label={title}
      style={{
        width: 26, height: 26, flexShrink: 0, borderRadius: 8, border: 'none', padding: 0,
        background: 'var(--color-bg-3)', color: 'var(--color-text-3)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1,
      }}
    >{children}</button>
  )
}

/** Меню блоков у «+»: группы, как в концепте; ввод фильтрует. */
export function BlockMenu({ onPick, onClose }: { onPick: (t: BlockTemplate) => void; onClose: () => void }) {
  const t = useT()
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [onClose])
  // Превью на наведении — выпадает у самого пункта, как подсказка типа
  // задания в конструкторе ДЗ: скелетон блока «так увидит ученик».
  const [peek, setPeek] = useState<{ tpl: BlockTemplate; left: number; top: number; up: boolean } | null>(null)
  const peekTimer = useRef<number | null>(null)
  useEffect(() => () => { if (peekTimer.current) clearTimeout(peekTimer.current) }, [])
  function showPeek(tpl: BlockTemplate, el: HTMLElement) {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    peekTimer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect()
      const W = BLOCK_PREVIEW_W + 24, PAD = 8, H = 230
      const left = Math.min(Math.max(PAD, r.left), window.innerWidth - W - PAD)
      const up = r.bottom + PAD + H > window.innerHeight
      setPeek({ tpl, left, top: up ? r.top - PAD : r.bottom + 4, up })
    }, 150)
  }
  function hidePeek() { if (peekTimer.current) clearTimeout(peekTimer.current); setPeek(null) }
  const shown = BLOCK_TEMPLATES.filter(b => !q.trim() || t(b.label).toLowerCase().includes(q.trim().toLowerCase()))
  const groups = [...new Set(shown.map(b => b.group))]
  return (
    <div ref={ref} role="menu" style={{
      display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 14,
      border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-card)',
      boxShadow: 'var(--shadow-2)',
    }}>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Какой блок? Например, «шаги»')}
        onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && shown[0]) { e.preventDefault(); onPick(shown[0]) } }}
        style={{ ...FIELD, padding: '7px 10px', fontSize: 13 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px 12px', alignContent: 'start' }}>
        {groups.map(g => (
          <div key={g} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.4, color: 'var(--color-text-3)', padding: '0 8px 2px' }}>{t(g).toUpperCase()}</span>
            {shown.filter(b => b.group === g).map(b => (
              <button key={b.id} type="button" role="menuitem" data-hover="layer" onClick={() => { hidePeek(); onPick(b) }}
                onPointerEnter={e => { if (e.pointerType === 'mouse') showPeek(b, e.currentTarget) }}
                onPointerLeave={hidePeek}
                onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showPeek(b, e.currentTarget) }}
                onBlur={hidePeek}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, padding: '6px 8px', borderRadius: 8, border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{t(b.label)}</span>
                <span style={{ fontSize: 11.5, color: 'var(--color-muted)' }}>{t(b.hint)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {peek && createPortal(
        // Только показ: мышь идёт дальше по пунктам меню сквозь подсказку.
        <div aria-hidden style={{
          position: 'fixed', left: peek.left, top: peek.top, transform: peek.up ? 'translateY(-100%)' : undefined,
          zIndex: 4000, pointerEvents: 'none', width: BLOCK_PREVIEW_W + 24, padding: 12, borderRadius: 18,
          background: 'rgba(var(--glass-rgb), 0.92)', backdropFilter: 'var(--blur-solid)', WebkitBackdropFilter: 'var(--blur-solid)',
          border: '1px solid var(--color-border-strong)', boxShadow: 'var(--shadow-lg)',
        }}>
          <KonspektBlockPreview tpl={peek.tpl} />
        </div>,
        document.body,
      )}
    </div>
  )
}

/** «+» между блоками: тонкая линия, видна на наведении; на касании — всегда. */
function InsertLine({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const t = useT()
  return (
    <div className={`kbe-insert${open ? ' is-open' : ''}`}>
      <button type="button" data-hover="layer" onClick={onOpen} title={t('Добавить блок')} aria-label={t('Добавить блок')}>
        <Plus size={14} />
      </button>
    </div>
  )
}

/** Как увидит ученик — тот же рендер блоков, что на странице урока. */
function StudentPreview({ text, id }: { text: string; id: string }) {
  const blocks = parseKonspekt(text)
  const rt = (x: string, k: string, st?: React.CSSProperties) => <div key={k} style={{ lineHeight: 1.6, ...st }}><Prose text={x} /></div>
  return (
    <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--color-bg-2)', border: '1px dashed var(--color-border-medium)', fontSize: 15, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {blocks ? <KonspektPara pid={`pv-${id}`} blocks={blocks} rt={rt} /> : rt(text, 'pv')}
    </div>
  )
}

export default function KonspektBlockEditor({
  theory, onTheory, renderFigure, onInsertMedia, placeholder,
}: {
  theory: string
  onTheory: (next: string) => void
  /** Картинка или модель на своём месте — рисует редактор урока (TheoryFigure). */
  renderFigure: (key: string, caption: string, block: number, setCaption: (c: string) => void) => ReactNode
  /** Вставить картинку/модель перед блоком `at`. */
  onInsertMedia: (kind: 'image' | 'model', at: number) => void
  placeholder: string
}) {
  const t = useT()
  const [blocks, setBlocks] = useState<string[]>(() => splitBlocks(theory))
  const pushed = useRef(theory)
  // Чужая правка (загрузка, «Текстом», картинка) — перечитываем блоки.
  useEffect(() => {
    if (theory !== pushed.current) { pushed.current = theory; setBlocks(splitBlocks(theory)) }
  }, [theory])
  const [menuAt, setMenuAt] = useState<number | null>(null)
  const [focusAt, setFocusAt] = useState<number | null>(null)
  const [preview, setPreview] = useState<Set<number>>(new Set())
  const rootRef = useRef<HTMLDivElement>(null)
  // Новый блок из меню — сразу под курсор. autoFocus не годится: поле на этом
  // месте уже было (ключ — номер блока) и заново не монтируется.
  useEffect(() => {
    if (focusAt === null) return
    const el = rootRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-kbe="${focusAt}"]`)
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
    setFocusAt(null)
  }, [focusAt, blocks])

  function commit(next: string[]) {
    setBlocks(next)
    const text = joinBlocks(next)
    pushed.current = text
    onTheory(text)
  }
  const edit = (i: number, v: string) => commit(blocks.map((b, j) => (j === i ? v : b)))
  const move = (i: number, d: -1 | 1) => {
    const n = [...blocks]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); commit(n)
  }
  const removeAt = (i: number) => commit(blocks.filter((_, j) => j !== i))
  /** Номер блока в сохранённом тексте (без пустых блоков редактора). */
  const saved = (i: number) => blocks.slice(0, i).filter(b => b.trim()).length
  function pick(tpl: BlockTemplate, at: number) {
    setMenuAt(null)
    // Индекс в сохранённом тексте: пустые блоки редактора туда не попадают.
    if (tpl.action) { onInsertMedia(tpl.action, saved(at)); return }
    // Пустой блок (в нём нажали «/» или «+» над ним) заменяется, а не толкается вниз.
    const n = [...blocks]
    if (n[at] !== undefined && !n[at].trim()) n[at] = tpl.text ?? ''
    else n.splice(at, 0, tpl.text ?? '')
    setFocusAt(at); commit(n)
  }

  const list = blocks.length ? blocks : ['']
  return (
    <div ref={rootRef} className="kbe" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {list.map((text, i) => {
        const fig = figureOf(text)
        const kind = blockKind(text)
        const tone = TONE[kind.tone]
        // Лид-слово — в плашке, в поле только текст блока (lead + body = text).
        const lead = splitLead(text)
        const pv = preview.has(i)
        return (
          <Fragment key={i}>
            <InsertLine open={menuAt === i} onOpen={() => setMenuAt(menuAt === i ? null : i)} />
            {menuAt === i && <BlockMenu onPick={tpl => pick(tpl, i)} onClose={() => setMenuAt(null)} />}
            {fig ? renderFigure(fig.key, fig.caption, saved(i), c => edit(i, `![${c}](img:${fig.key})`))
              : (
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {/* Плашка — чем блок станет у ученика. У пустого абзаца её нет. */}
                    {text.trim() && (
                      <span style={{ alignSelf: 'flex-start', marginLeft: 13, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 650, background: tone.bg, color: tone.fg }}>
                        {lead ? lead.label : t(kind.label)}
                      </span>
                    )}
                    <GrowTextarea
                      value={lead ? lead.body : text}
                      onChange={v => edit(i, lead ? lead.lead + v : v)}
                      minHeight={i === 0 && list.length === 1 ? 96 : 48}
                      data-kbe={i}
                      onKeyDown={e => {
                        // «/» в пустом блоке — то же меню, что у «+».
                        if (e.key === '/' && !text.trim()) { e.preventDefault(); setMenuAt(i) }
                      }}
                      placeholder={i === 0 && list.length === 1 ? placeholder : t('Текст блока… «/» — выбрать вид')}
                      style={{ ...FIELD, lineHeight: 1.6 }}
                    />
                    {pv && text.trim() && <StudentPreview text={text} id={String(i)} />}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: text.trim() ? 26 : 0 }}>
                    <SideBtn onClick={() => move(i, -1)} disabled={i === 0} title={t('Блок выше')}><ChevronUp size={14} /></SideBtn>
                    <SideBtn onClick={() => move(i, 1)} disabled={i >= blocks.length - 1} title={t('Блок ниже')}><ChevronDown size={14} /></SideBtn>
                    <SideBtn onClick={() => setPreview(p => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n })}
                      title={pv ? t('Скрыть вид у ученика') : t('Как увидит ученик')}>
                      {pv ? <EyeOff size={13} /> : <Eye size={13} />}
                    </SideBtn>
                    <SideBtn onClick={() => removeAt(i)} disabled={!blocks.length} title={t('Убрать блок')}><X size={12} /></SideBtn>
                  </div>
                </div>
              )}
          </Fragment>
        )
      })}
      <InsertLine open={menuAt === list.length} onOpen={() => setMenuAt(menuAt === list.length ? null : list.length)} />
      {menuAt === list.length && <BlockMenu onPick={tpl => pick(tpl, list.length)} onClose={() => setMenuAt(null)} />}
      <span style={{ fontSize: 11, color: 'var(--color-muted)', paddingLeft: 13 }}>
        {t('Блок — абзац конспекта. «+» или «/» в пустом блоке — выбрать вид: шаги, формула, подсказка, картинка…')}
      </span>
    </div>
  )
}
