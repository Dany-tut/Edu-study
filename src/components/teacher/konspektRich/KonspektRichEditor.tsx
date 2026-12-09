// ─────────────────────────────────────────────────────────────────────────────
// Конспект урока в конструкторе — сразу в том виде, как у ученика (WYSIWYG).
//
// Дани 29.11: «ни текстом ни блоками, а прям норм с форматированием страницу:
// добавляю + — и сразу модуль в том виде, как будет у учеников». Поэтому здесь
// нет полей с разметкой: выноска — карточка с плиткой-значком, шаги — кружки с
// номерами, формула — RU/EN-карточка, вопрос из работы — крупный заголовок, и всё
// это правится прямо на месте (TipTap/ProseMirror). Вид повторяет
// KonspektBlocks (стр. 31) — те же размеры в em, токены и карточки.
//
// ХРАНЕНИЕ НЕ МЕНЯЕТСЯ (lib/konspektDoc.ts). Абзац конспекта — узел верхнего
// уровня. Пока узел не тронут, он сохраняется своим исходным текстом байт в
// байт: узлы ProseMirror неизменяемы, нетронутый абзац остаётся тем же объектом,
// и его исходник лежит в WeakMap. Поэтому «открыл и закрыл» ничего не пишет, а
// правка одного абзаца не переписывает соседние.
//
// Чанк ленивый: TipTap едет только в конструктор, бандл ученика не растёт.
// ─────────────────────────────────────────────────────────────────────────────
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Node as TNode, Mark as TMark, Extension, InputRule } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { createPortal } from 'react-dom'
import { useEditor, EditorContent, NodeViewWrapper, NodeViewContent, ReactNodeViewRenderer, BubbleMenu, type NodeViewProps, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Highlight from '@tiptap/extension-highlight'
import Link from '@tiptap/extension-link'
import Italic from '@tiptap/extension-italic'
import { chunkToJSON, nodeToChunk, theoryToDoc, trimKonspektChunk, type JNode } from '../../../lib/konspektDoc'
import { PLATFORM } from '../../../lib/platform'
import BlockInsertMenu, { blockIcon } from '../BlockInsertMenu'
import { BLOCK_TEMPLATES, type BlockTemplate } from '../../../lib/konspektBlocks'
import { BlockMenu } from '../KonspektBlockEditor'
import { FIELD } from '../../../lib/fieldStyle'
import { useT } from '../../../lib/i18n'
import {
  AlertCircle, AlertTriangle, Atom, ChevronDown, ChevronUp, Copy, Eye, FileText, Lightbulb, Link2, Lock, MessageCircleQuestion, Plus, Quote, Sparkles, X, Info, Maximize2, LayoutList, ChevronRight,
} from '../../icons/appIcons'
import './konspektRich.css'
import './konspektWritingModes.css'
import KonspektOutline from './KonspektOutline'
import { changeStructure, createStructurePlugin, structureKey, type StructureSnapshot } from './konspektStructure'
import { useOverlayScroll, fadeMask, ScrollOverlays } from '../OverlayScroll'

// ─── Связь с редактором урока: картинки, модели ──────────────────────────────

type MediaCtx = {
  figureSrc: (key: string) => string | undefined
  isModel: (src: string) => boolean
  renderModelThumb: (src: string) => ReactNode
  removeFigure: (key: string) => void
  replaceModel: (key: string) => void
}
const Media = createContext<MediaCtx | null>(null)

// ─── Части внутри абзаца ─────────────────────────────────────────────────────

const KText = TNode.create({
  name: 'kText', group: 'kPart', content: 'inline*', priority: 1000,
  parseHTML: () => [{ tag: 'div.kx-text' }],
  renderHTML: () => ['div', { class: 'kx-text' }, 0],
})
const KTitle = TNode.create({
  name: 'kTitle', content: 'inline*',
  parseHTML: () => [{ tag: 'div.kx-title' }],
  renderHTML: () => ['div', { class: 'kx-title' }, 0],
})
const KHeading = TNode.create({
  name: 'kHeading', group: 'kPart', content: 'inline*', defining: true,
  addAttributes: () => ({ level: { default: 2 } }),
  parseHTML: () => [{ tag: 'h2.kx-h', attrs: { level: 2 } }, { tag: 'h3.kx-h', attrs: { level: 3 } }],
  renderHTML: ({ node }) => [node.attrs.level === 3 ? 'h3' : 'h2', { class: `kx-h kx-h${node.attrs.level}` }, 0],
})
const KQuote = TNode.create({
  name: 'kQuote', group: 'kPart', content: 'inline*', defining: true,
  parseHTML: () => [{ tag: 'div.kx-quote' }],
  renderHTML: () => ['div', { class: 'kx-quote' }, 0],
})
const KSteps = TNode.create({
  name: 'kSteps', group: 'kPart', content: 'kStep+',
  addAttributes: () => ({ start: { default: 1 } }),
  parseHTML: () => [{ tag: 'ol.kx-steps' }],
  renderHTML: ({ node }) => ['ol', { class: 'kx-steps', start: String(node.attrs.start ?? 1), style: `counter-reset: kx-step ${Number(node.attrs.start ?? 1) - 1}` }, 0],
})
const KStep = TNode.create({
  name: 'kStep', content: 'kText (kText | kFormula)*', defining: true,
  parseHTML: () => [{ tag: 'li.kx-step' }],
  renderHTML: () => ['li', { class: 'kx-step' }, 0],
})
const KErr = TNode.create({
  name: 'kErr', content: 'kText kText',
  parseHTML: () => [{ tag: 'div.kx-err' }],
  renderHTML: () => ['div', { class: 'kx-err' }, 0],
})

/** Формула RU/EN — как FormulaCard у ученика, строки правятся на месте. */
function FormulaView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const t = useT()
  const prompt = !!node.attrs.prompt
  const rows: Array<['code' | 'en', string]> = prompt ? [['code', 'Промпт']] : [['code', 'RU'], ['en', 'EN']]
  return (
    <NodeViewWrapper className={prompt ? 'kx-prompt-inline' : 'kx-formula'} contentEditable={false}>
      {rows.map(([field, tag], i) => (
        <div key={field} className="kx-formula-row" data-first={i === 0 || undefined}>
          {!prompt && <span className="kx-formula-tag">{tag}</span>}
          <textarea
            rows={1}
            value={String(node.attrs[field] ?? '').replace(/\u2028/g, '\n')}
            spellCheck={false}
            placeholder={field === 'en' ? t('Английский Excel — по желанию') : prompt ? t('Текст промпта') : '=ФОРМУЛА()'}
            onChange={e => updateAttributes({ [field]: e.target.value.replace(/\n/g, '\u2028') })}
            className="kx-formula-input"
          />
          {i === 0 && <span className="kx-formula-copy" aria-hidden><Copy size="1em" /></span>}
        </div>
      ))}
      <button type="button" className="kx-node-x" title={t('Убрать')} aria-label={t('Убрать')} onClick={deleteNode}><X size={12} /></button>
    </NodeViewWrapper>
  )
}
const KFormula = TNode.create({
  name: 'kFormula', group: 'kPart', atom: true, selectable: true,
  addAttributes: () => ({ code: { default: '' }, en: { default: '' }, prompt: { default: false } }),
  parseHTML: () => [{ tag: 'div.kx-formula' }],
  renderHTML: () => ['div', { class: 'kx-formula' }],
  addNodeView: () => ReactNodeViewRenderer(FormulaView),
})

// ─── Абзацы верхнего уровня ──────────────────────────────────────────────────

/** Подчёркивание «++термин++» — термин в момент определения (у ученика линия цвета акцента). */
const Underline = TMark.create({
  name: 'underline',
  parseHTML: () => [{ tag: 'u' }],
  renderHTML: () => ['u', { class: 'kx-under' }, 0],
  addKeyboardShortcuts() { return { 'Mod-u': () => this.editor.commands.toggleMark(this.name) } },
})

const top = { group: 'kTop', defining: true, isolating: true }
const srcAttr = { src: { default: null, rendered: false } }

const KGeneric = TNode.create({
  name: 'kGeneric', ...top, content: 'kPart+', isolating: false,
  addAttributes: () => srcAttr,
  parseHTML: () => [{ tag: 'div.kx-generic' }],
  renderHTML: () => ['div', { class: 'kx-top kx-generic' }, 0],
})

/** Служебные абзацы урока: «Источники: …» (ученик не видит) и «Вопрос или
 *  комментарий к уроку» (ученик видит карточкой «Задать вопрос»). В редакторе —
 *  свёрнутой строкой: по тексту урока они не нужны, но править их можно,
 *  раскрыв. Текст абзаца сохраняется как есть (nodeToChunk → partsToText). */
function ServiceView({ node }: NodeViewProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const ask = node.attrs.kind === 'ask'
  const Icon = ask ? MessageCircleQuestion : FileText
  return (
    <NodeViewWrapper className={`kx-top kx-card kx-fold kx-service${open ? ' is-open' : ''}`}>
      <div className="kx-fold-head" contentEditable={false}>
        <span className="kx-tile"><Icon size="1.0625em" /></span>
        <span className="kx-fold-note">{ask ? t('Вопрос по уроку — ученик видит карточку «Задать вопрос»') : t('Источники — ученик не видит')}</span>
        <button type="button" className="kx-pill" onMouseDown={e => e.preventDefault()} onClick={() => setOpen(v => !v)} aria-expanded={open}>
          {open ? t('Скрыть') : t('Показать')}<ChevronDown size="1.1em" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
        </button>
      </div>
      <NodeViewContent className="kx-fold-body" />
    </NodeViewWrapper>
  )
}
const KService = TNode.create({
  name: 'kService', ...top, content: 'kPart+',
  addAttributes: () => ({ ...srcAttr, kind: { default: 'sources', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-service-block' }],
  renderHTML: () => ['div', { class: 'kx-service-block' }, 0],
  addNodeView: () => ReactNodeViewRenderer(ServiceView),
})

const KHero = TNode.create({
  name: 'kHero', ...top, content: 'kText',
  addAttributes: () => ({ ...srcAttr, lead: { default: '**Вопрос из работы.** ', rendered: false }, label: { default: 'Вопрос из работы', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-hero' }],
  renderHTML: ({ node }) => ['div', { class: 'kx-top kx-hero' }, ['div', { class: 'kx-eyebrow', contenteditable: 'false' }, String(node.attrs.label)], ['div', { class: 'kx-hero-body' }, 0]],
})

const KMeta = TNode.create({
  name: 'kMeta', ...top, content: 'kTitle kText',
  addAttributes: () => ({ ...srcAttr, lead: { default: '', rendered: false }, label: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-meta' }],
  renderHTML: () => ['div', { class: 'kx-top kx-meta' }, 0],
})

const TONES = {
  tip: { soft: 'var(--color-accent-soft)', ink: 'var(--color-accent)', Icon: Lightbulb },
  warn: { soft: 'var(--color-yellow-soft)', ink: 'var(--color-yellow-text)', Icon: AlertTriangle },
  danger: { soft: 'var(--color-red-soft)', ink: 'var(--color-red-text)', Icon: AlertCircle },
} as const

function TopX({ deleteNode }: { deleteNode: () => void }) {
  const t = useT()
  return <button type="button" className="kx-node-x" contentEditable={false} title={t('Убрать блок')} aria-label={t('Убрать блок')} onClick={deleteNode}><X size={12} /></button>
}

function CalloutView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const t = useT()
  const tone = TONES[(node.attrs.tone as keyof typeof TONES) ?? 'tip'] ?? TONES.tip
  // Тон меняется кликом по плитке: подсказка → внимание → ошибка.
  const next = { tip: 'warn', warn: 'danger', danger: 'tip' }[node.attrs.tone as 'tip'] ?? 'tip'
  return (
    <NodeViewWrapper className="kx-top kx-card kx-callout">
      <button type="button" contentEditable={false} className="kx-tile" title={t('Сменить вид выноски')}
        style={{ background: tone.soft, color: tone.ink }} onClick={() => updateAttributes({ tone: next })}>
        <tone.Icon size="1.125em" />
      </button>
      <NodeViewContent className="kx-callout-body" />
      <TopX deleteNode={deleteNode} />
    </NodeViewWrapper>
  )
}
const KCallout = TNode.create({
  name: 'kCallout', ...top, content: 'kTitle kPart*',
  addAttributes: () => ({ ...srcAttr, tone: { default: 'tip' }, lead: { default: '', rendered: false }, title: { default: '', rendered: false }, caps: { default: false, rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-callout' }],
  renderHTML: () => ['div', { class: 'kx-callout' }, 0],
  addNodeView: () => ReactNodeViewRenderer(CalloutView),
})

/** Свёрнутые у ученика блоки: в редакторе раскрыты, справа — что увидит ученик. */
function FoldView({ node, deleteNode, kind }: NodeViewProps & { kind: 'details' | 'reveal' }) {
  const t = useT()
  const after = kind === 'reveal' && node.attrs.kind === 'after-submit'
  const Icon = kind === 'details' ? Sparkles : after ? Lock : Eye
  return (
    <NodeViewWrapper className="kx-top kx-card kx-fold">
      <div className="kx-fold-head" contentEditable={false}>
        <span className="kx-tile" style={kind === 'details' ? { background: 'var(--color-accent-soft)', color: 'var(--color-accent)' } : undefined}><Icon size="1.0625em" /></span>
        <span className="kx-fold-note">{kind === 'details' ? t('У ученика свёрнуто — «Открыть»') : after ? t('У ученика закрыто до сдачи работы') : t('У ученика свёрнуто — «Показать»')}</span>
        <span className="kx-pill">{kind === 'details' ? t('Открыть') : after ? t('После сдачи') : t('Показать')}<ChevronDown size="1.1em" /></span>
      </div>
      <NodeViewContent className="kx-fold-body" />
      <TopX deleteNode={deleteNode} />
    </NodeViewWrapper>
  )
}
const KDetails = TNode.create({
  name: 'kDetails', ...top, content: 'kTitle kPart*',
  addAttributes: () => ({ ...srcAttr, lead: { default: '', rendered: false }, title: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-details' }],
  renderHTML: () => ['div', { class: 'kx-details' }, 0],
  addNodeView: () => ReactNodeViewRenderer((p: NodeViewProps) => <FoldView {...p} kind="details" />),
})
const KReveal = TNode.create({
  name: 'kReveal', ...top, content: 'kTitle kPart*',
  addAttributes: () => ({ ...srcAttr, kind: { default: 'tap', rendered: false }, lead: { default: '', rendered: false }, title: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-reveal' }],
  renderHTML: () => ['div', { class: 'kx-reveal' }, 0],
  addNodeView: () => ReactNodeViewRenderer((p: NodeViewProps) => <FoldView {...p} kind="reveal" />),
})

function PromptView({ deleteNode }: NodeViewProps) {
  const t = useT()
  return (
    <NodeViewWrapper className="kx-top kx-card kx-prompt">
      <div className="kx-prompt-head" contentEditable={false}>
        <span className="kx-tile" style={{ background: 'var(--color-accent-soft)', color: 'var(--color-accent)' }}><Sparkles size="1.0625em" /></span>
        <span className="kx-prompt-title">{t('Промпт для ИИ')}</span>
        <span className="kx-pill"><Copy size="1.05em" />{t('Копировать')}</span>
      </div>
      <NodeViewContent className="kx-prompt-body" />
      <TopX deleteNode={deleteNode} />
    </NodeViewWrapper>
  )
}
const KPrompt = TNode.create({
  name: 'kPrompt', ...top, content: 'kText kText?',
  addAttributes: () => ({ ...srcAttr, lead: { default: '**Готовый промпт для ИИ.** ', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-prompt' }],
  renderHTML: () => ['div', { class: 'kx-prompt' }, 0],
  addNodeView: () => ReactNodeViewRenderer(PromptView),
})

const KErrors = TNode.create({
  name: 'kErrors', ...top, content: 'kTitle (kErr | kText)+',
  addAttributes: () => ({ ...srcAttr, lead: { default: '', rendered: false }, title: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'div.kx-errors' }],
  renderHTML: () => ['div', { class: 'kx-top kx-errors' }, 0],
})

/** Картинка или 3D-модель — как у ученика, подпись правится под ней. */
function FigureView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const t = useT()
  const media = useContext(Media)
  const key = String(node.attrs.key)
  const src = media?.figureSrc(key)
  const move = (dir: -1 | 1) => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    const { state } = editor
    const $pos = state.doc.resolve(pos)
    const index = $pos.index(0)
    const sibling = dir < 0 ? state.doc.maybeChild(index - 1) : state.doc.maybeChild(index + 1)
    if (!sibling) return
    const tr = state.tr.delete(pos, pos + node.nodeSize)
    const at = dir < 0 ? pos - sibling.nodeSize : pos + sibling.nodeSize
    tr.insert(at, node)
    editor.view.dispatch(tr)
  }
  return (
    <NodeViewWrapper className="kx-top kx-figure" contentEditable={false}>
      {src && media?.isModel(src)
        ? <div className="kx-figure-model">{media.renderModelThumb(src)}<span><Atom size={14} /> {t('У ученика — живая 3D-сцена')}</span></div>
        : src ? <div className="kx-figure-sheet"><img src={src} alt="" /></div>
          : <div className="kx-figure-missing">{t('Картинка не найдена — ученик её не увидит')}</div>}
      <textarea rows={1} className="kx-figure-caption" value={String(node.attrs.caption ?? '').replace(/\u2028/g, '\n')} placeholder={t('Подпись к картинке')}
        onChange={e => updateAttributes({ caption: e.target.value.replace(/\n/g, '\u2028') })} />
      <div className="kx-figure-tools">
        <button type="button" title={t('Выше')} onClick={() => move(-1)}><ChevronUp size={14} /></button>
        <button type="button" title={t('Ниже')} onClick={() => move(1)}><ChevronDown size={14} /></button>
        {src && media?.isModel(src) && <button type="button" title={t('Заменить модель')} onClick={() => media.replaceModel(key)}><Atom size={13} /></button>}
        <button type="button" title={t('Убрать')} onClick={() => media?.removeFigure(key)}><X size={12} /></button>
      </div>
    </NodeViewWrapper>
  )
}
const KFigure = TNode.create({
  name: 'kFigure', group: 'kTop', atom: true, selectable: true, draggable: false,
  addAttributes: () => ({ ...srcAttr, key: { default: '' }, caption: { default: '' } }),
  parseHTML: () => [{ tag: 'div.kx-figure' }],
  renderHTML: () => ['div', { class: 'kx-figure' }],
  addNodeView: () => ReactNodeViewRenderer(FigureView),
})

const Doc = TNode.create({ name: 'doc', topNode: true, content: 'kTop+' })

// ─── Клавиши и разметка при наборе ───────────────────────────────────────────

/** Строка в начале kText превращается в вид: «## », «### », «> ». */
function blockRule(find: RegExp, make: (state: Editor['state'], from: number, to: number) => boolean) {
  return new InputRule({ find, handler: ({ state, range }) => { make(state, range.from, range.to) } })
}

const Shortcuts = Extension.create({
  name: 'kShortcuts',
  addInputRules() {
    const { schema } = this.editor
    const setType = (type: string, attrs?: Record<string, unknown>) => (state: Editor['state'], from: number, to: number) => {
      const $from = state.doc.resolve(from)
      if ($from.parent.type.name !== 'kText') return false
      const tr = state.tr.delete(from, to)
      tr.setBlockType(from, from, schema.nodes[type], attrs)
      return true
    }
    return [
      blockRule(/^###\s$/, setType('kHeading', { level: 3 })),
      blockRule(/^##\s$/, setType('kHeading', { level: 2 })),
      blockRule(/^>\s$/, setType('kQuote')),
    ].map(r => r)
  },
  addKeyboardShortcuts() {
    return {
      // Пустая строка в конце абзаца + Enter — новый абзац конспекта (как
      // пустая строка в тексте), а не ещё одна строка внутри этого.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        // Fixed-shape blocks (hero/meta/title) cannot be split by splitBlock.
        if ($from.parent.isTextblock && ($from.parent.type.name !== 'kText' || $from.node(1).type.name !== 'kGeneric')) {
          return editor.commands.setHardBreak()
        }
        if (!empty || $from.parent.type.name !== 'kText' || $from.parent.content.size) return false
        if ($from.depth !== 2) return false
        const topNode = $from.node(1)
        if ($from.index(1) !== topNode.childCount - 1 || topNode.childCount < 2) return false
        const tr = editor.state.tr
        const lineStart = $from.before(2), lineEnd = $from.after(2)
        tr.delete(lineStart, lineEnd)
        const after = tr.mapping.map($from.after(1))
        const node = editor.schema.nodeFromJSON({ type: 'kGeneric', content: [{ type: 'kText' }] })
        tr.insert(after, node)
        tr.setSelection(TextSelection.create(tr.doc, after + 2))
        editor.view.dispatch(tr.scrollIntoView())
        return true
      },
    }
  },
})

// ─── Сам редактор ────────────────────────────────────────────────────────────

export type KonspektRichProps = {
  theory: string
  /** UI modes are controlled by the course layout, never serialized with theory. */
  writingFocus?: boolean
  /** External course rail. null waits for its mount; undefined keeps the standalone layout. */
  structureTarget?: HTMLElement | null
  onWritingFocusChange?: (focus: boolean) => void
  onTheory: (next: string) => void
  placeholder: string
  figureSrc: (key: string) => string | undefined
  isModel: (src: string) => boolean
  renderModelThumb: (src: string) => ReactNode
  removeFigure: (key: string) => void
  replaceModel: (key: string) => void
  /** Картинка/модель встанет перед абзацем `at` (номер в тексте). */
  onInsertMedia: (kind: 'image' | 'model', at: number) => void
}

/** Документ → текст: нетронутые абзацы — исходником, правленые — канонически. */
function serialize(doc: PMNode, src: WeakMap<PMNode, string>): string {
  const out: string[] = []
  doc.forEach(child => {
    const own = src.get(child)
    const text = trimKonspektChunk(own ?? nodeToChunk(child.toJSON() as JNode))
    if (text && !/^(##|###|>)$/.test(text)) out.push(text)
  })
  return out.join('\n\n')
}

export default function KonspektRichEditor(props: KonspektRichProps) {
  const t = useT()
  const { theory, onTheory } = props
  const srcMap = useRef(new WeakMap<PMNode, string>())
  const pushed = useRef(theory)
  const onTheoryRef = useRef(onTheory); onTheoryRef.current = onTheory
  const [menu, setMenu] = useState<{ left: number; top: number; origin?: { left: number; top: number; width: number; height: number } } | null>(null)
  const menuTrigger = useRef<HTMLButtonElement | null>(null)
  const suppressedHoverTrigger = useRef<HTMLButtonElement | null>(null)
  const lastPointerPosition = useRef<{ x: number; y: number } | null>(null)
  const insertIcon = useRef<HTMLSpanElement | null>(null)
  const [linkDraft, setLinkDraft] = useState<string | null>(null)
  const desktop = PLATFORM === 'pc'
  const [empty, setEmpty] = useState(!theory.trim())
  const [writing, setWriting] = useState(false)
  const [help, setHelp] = useState(false)
  const revealAfterInsert = useRef(false)
  const welcome = desktop && empty && !writing


  const writingModes = desktop && !!props.onWritingFocusChange
  const structureLocale = `${t('Развернуть раздел')}|${t('Свернуть раздел')}|${t('Содержимое свёрнуто')}`
  const [structureOpen, setStructureOpen] = useState(false)
  const [outline, setOutline] = useState<StructureSnapshot>(() => ({ headings: [], collapsed: new Set() }))
  const [activeHeading, setActiveHeading] = useState<string | null>(null)
  const structureIcons = useRef<HTMLSpanElement>(null)
  const labels = useRef(t); labels.current = t
  const alive = useRef(false)
  const pendingOutline = useRef<StructureSnapshot | null>(null)
  useLayoutEffect(() => {
    alive.current = true
    if (pendingOutline.current) setOutline(pendingOutline.current)
    return () => { alive.current = false }
  }, [])
  const structureExtension = useMemo(() => Extension.create({
    name: 'konspektStructure',
    addProseMirrorPlugins() {
      return writingModes ? [createStructurePlugin({
        publish: snapshot => {
          pendingOutline.current = snapshot
          if (alive.current) queueMicrotask(() => { if (alive.current && pendingOutline.current) setOutline(pendingOutline.current) })
        },
        icon: folded => structureIcons.current?.querySelector(folded ? '[data-closed] svg' : '[data-open] svg') ?? null,
        label: folded => labels.current(folded ? 'Развернуть раздел' : 'Свернуть раздел'),
        summary: () => labels.current('Содержимое свёрнуто'),
      })] : []
    },
  }), [writingModes])
  const documentScroll = useOverlayScroll()
  const savedScroll = useRef<Array<{ element: HTMLElement; top: number; left: number }>>([])
  const writingShell = useRef<HTMLDivElement>(null)
  function toggleWritingFocus() {
    if (!props.writingFocus) {
      savedScroll.current = []
      for (let el = writingShell.current?.parentElement; el; el = el.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) savedScroll.current.push({ element: el, top: el.scrollTop, left: el.scrollLeft })
      }
    }
    props.onWritingFocusChange?.(!props.writingFocus)
  }

  const remember = (ed: Editor, text: string) => {
    const chunks = text.split(/\n\s*\n/).map(trimKonspektChunk).filter(Boolean)
    const map = new WeakMap<PMNode, string>()
    let i = 0
    ed.state.doc.forEach(child => { if (chunks[i] !== undefined) map.set(child, chunks[i]); i++ })
    srcMap.current = map
  }

  const editor = useEditor({
    immediatelyRender: !writingModes,
    extensions: [
      StarterKit.configure({
        document: false, paragraph: false, heading: false, blockquote: false, bulletList: false, orderedList: false,
        listItem: false, codeBlock: false, horizontalRule: false, italic: false, strike: false,
      }),
      structureExtension,
      Doc, KText, KTitle, KHeading, KQuote, KSteps, KStep, KErr, KFormula,
      KGeneric, KService, KHero, KMeta, KCallout, KDetails, KReveal, KPrompt, KErrors, KFigure,
      Shortcuts,
      Extension.create({
        name: 'emptyBlockInsert',
        addProseMirrorPlugins() {
          if (!desktop) return []
          return [new Plugin({
            props: {
              decorations(state) {
                const widgets: Decoration[] = []
                state.doc.descendants((node, pos) => {
                  if (node.type.name !== 'kText' || node.content.size) return
                  widgets.push(Decoration.widget(pos + 1, view => {
                    const row = document.createElement('span')
                    row.className = 'kx-inline-insert'
                    row.contentEditable = 'false'
                    const button = document.createElement('button')
                    button.type = 'button'
                    button.className = 'kx-inline-add'
                    button.setAttribute('aria-label', t('Добавить блок'))
                    button.setAttribute('aria-haspopup', 'dialog')
                    const icon = document.createElement('span')
                    icon.className = 'kx-inline-icon'
                    let destroyed = false
                    const paintIcon = () => {
                      const svg = insertIcon.current?.querySelector('svg')
                      if (!destroyed && svg && !icon.firstChild) icon.append(svg.cloneNode(true))
                    }
                    paintIcon()
                    if (!icon.firstChild) queueMicrotask(paintIcon)
                    button.append(icon)
                    const hint = document.createElement('span')
                    hint.className = 'kx-inline-hint'
                    hint.textContent = t('или нажмите /')
                    // Stable hit area: the lifted square must not leave its own hover target.
                    const anchor = document.createElement('span')
                    anchor.className = 'kx-inline-anchor'
                    anchor.append(button)
                    row.append(anchor, hint)
                    let timer: ReturnType<typeof setTimeout> | undefined
                    let hoverTimer: ReturnType<typeof setTimeout> | undefined
                    let held = false
                    const cancelHover = () => { clearTimeout(hoverTimer); hoverTimer = undefined }
                    const cancel = () => { clearTimeout(timer); timer = undefined; cancelHover() }
                    const open = () => {
                      cancel()
                      if (!button.isConnected) return
                      const r = button.getBoundingClientRect()
                      const current = view.posAtDOM(row.parentNode!, 0)
                      view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(current))))
                      menuTrigger.current = button
                      setMenu({ left: r.left, top: r.bottom + 6, origin: { left: r.left, top: r.top, width: r.width, height: r.height } })
                    }
                    anchor.addEventListener('pointerenter', event => {
                      if (event.pointerType !== 'mouse' || event.buttons !== 0) return
                      lastPointerPosition.current = { x: event.clientX, y: event.clientY }
                      if (suppressedHoverTrigger.current === button) return
                      cancelHover()
                      hoverTimer = setTimeout(open, 300)
                    })
                    anchor.addEventListener('pointerleave', () => {
                      cancel()
                      if (suppressedHoverTrigger.current === button) suppressedHoverTrigger.current = null
                    })
                    button.addEventListener('mousedown', event => event.preventDefault())
                    button.addEventListener('pointerdown', event => {
                      if (event.button !== 0) return
                      cancel(); held = false
                      timer = setTimeout(() => { held = true; open() }, 1200)
                    })
                    for (const event of ['pointerup', 'pointercancel']) button.addEventListener(event, cancel)
                    window.addEventListener('blur', cancel)
                    button.addEventListener('click', event => {
                      event.preventDefault()
                      if (held) { held = false; return }
                      open()
                    })
                    row.addEventListener('kx-destroy', () => { destroyed = true; cancel(); window.removeEventListener('blur', cancel) }, { once: true })
                    return row
                  }, { key: `empty-block-insert-${pos}`, side: -1, stopEvent: () => true, destroy: dom => dom.dispatchEvent(new Event('kx-destroy')) }))
                })
                return DecorationSet.create(state.doc, widgets)
              },
            },
          })]
        },
      }),
      // Курсив помнит, чем был размечен в тексте (`_` или старое `*`), чтобы
      // нетронутый кусок сохранялся теми же знаками.
      Italic.extend({ addAttributes: () => ({ delim: { default: '_', rendered: false } }) }),
      Highlight.configure({ multicolor: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: false, linkOnPaste: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node, editor: ed }) => {
          // Containers and their empty text child must not draw the same hint twice.
          if (!node.isTextblock) return ''
          if (node.type.name === 'kTitle') return t('Заголовок')
          if (node.type.name === 'kHeading') return t('Раздел')
          if (ed.state.doc.childCount === 1 && ed.state.doc.textContent === '') return props.placeholder
          return desktop ? '' : t('Текст… «/» — выбрать блок')
        },
      }),
    ],
    content: theoryToDoc(theory) as never,
    editorProps: {
      attributes: { class: 'kx-editor konspekt-col-like', spellcheck: 'true', ...(desktop ? { writingsuggestions: 'false' } : {}) },
      handleKeyDown: (view, event) => {
        if (event.key === '/' && view.state.selection.empty && view.state.selection.$from.parent.content.size === 0) {
          menuTrigger.current = null
          const c = view.coordsAtPos(view.state.selection.from)
          setMenu({ left: c.left, top: c.bottom + 6 })
          event.preventDefault()
          return true
        }
        if (event.key === 'Escape' && menu) { setMenu(null); return true }
        return false
      },
    },
    onCreate: ({ editor: ed }) => { remember(ed as Editor, theory); setEmpty(ed.isEmpty) },
    onUpdate: ({ editor: ed }) => {
      setEmpty(ed.isEmpty)
      const text = serialize(ed.state.doc, srcMap.current)
      // Пишем только настоящую разницу: выделение и фокус ничего не меняют.
      if (text !== pushed.current) { pushed.current = text; onTheoryRef.current(text) }
    },
  })

  useLayoutEffect(() => {
    if (editor && writingModes) queueMicrotask(() => {
      if (alive.current && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(structureKey, { refresh: true }).setMeta('addToHistory', false))
    })
  }, [editor, writingModes, structureLocale])

  useLayoutEffect(() => {
    if (!writingModes || !editor) return
    const frame = requestAnimationFrame(() => {
      if (!props.writingFocus) {
        for (const { element, top, left } of savedScroll.current) if (element.isConnected) { element.scrollTop = top; element.scrollLeft = left }
        savedScroll.current = []
      } else {
        const scroller = documentScroll.ref.current
        if (!scroller) return
        const caret = editor.view.coordsAtPos(editor.state.selection.from), box = scroller.getBoundingClientRect()
        if (caret.top < box.top + 12 || caret.bottom > box.bottom - 12) scroller.scrollTop += caret.top - box.top - 24
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, props.writingFocus, structureOpen, writingModes, documentScroll.ref])

  useEffect(() => {
    if (!writingModes) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"],[role="menu"],.kx-bubble-input')) return
      if (props.writingFocus) { event.preventDefault(); props.onWritingFocusChange?.(false) }
      else if (structureOpen) { event.preventDefault(); setStructureOpen(false) }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [writingModes, props.writingFocus, props.onWritingFocusChange, structureOpen])

  useEffect(() => {
    const trackPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      lastPointerPosition.current = { x: event.clientX, y: event.clientY }
      const suppressed = suppressedHoverTrigger.current
      if (suppressed) {
        const rect = suppressed.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
          suppressedHoverTrigger.current = null
        }
      }
    }
    window.addEventListener('pointermove', trackPointer)
    return () => window.removeEventListener('pointermove', trackPointer)
  }, [])

  useLayoutEffect(() => {
    if (editor && revealAfterInsert.current && !welcome) {
      revealAfterInsert.current = false
      editor.view.focus()
    }
  }, [editor, welcome])

  // Чужая правка (картинка, «Исходник», загрузка урока) — перечитываем.
  useEffect(() => {
    if (!editor || theory === pushed.current) return
    pushed.current = theory
    editor.commands.setContent(theoryToDoc(theory) as never, false)
    setEmpty(editor.isEmpty)
    remember(editor as Editor, theory)
  }, [theory, editor])

  /** Вставить блок из меню на место курсора (пустую строку — заменить). */
  function insert(tpl: BlockTemplate) {
    setMenu(null)
    if (!editor) return
    const { state } = editor
    const $from = state.selection.$from
    const topIndex = $from.depth >= 1 ? $from.index(0) : state.doc.childCount - 1
    const topNode = state.doc.child(topIndex)
    let pos = 0
    for (let i = 0; i < topIndex; i++) pos += state.doc.child(i).nodeSize
    const emptyTop = topNode.type.name === 'kGeneric' && topNode.textContent === '' && topNode.childCount === 1
    if (tpl.action) {
      const before = emptyTop ? topIndex : topIndex + 1
      props.onInsertMedia(tpl.action, textIndex(state.doc, before))
      return
    }
    revealAfterInsert.current = welcome
    setWriting(true)
    const json = chunkToJSON(tpl.text ?? '')
    const node = editor.schema.nodeFromJSON(json.type === 'kGeneric' && !(json.content?.length) ? { type: 'kGeneric', content: [{ type: 'kText' }] } : json)
    const tr = state.tr
    const at = emptyTop ? pos : pos + topNode.nodeSize
    if (emptyTop) tr.replaceWith(pos, pos + topNode.nodeSize, node)
    else tr.insert(at, node)
    // Курсор — в первую пустую строку нового блока (под заголовком выноски),
    // а если пустых нет — в первую строку.
    let first = -1, firstEmpty = -1
    tr.doc.nodesBetween(at, at + node.nodeSize, (n, p) => {
      if (!n.isTextblock) return true
      if (first < 0) first = p + 1
      if (firstEmpty < 0 && n.content.size === 0) firstEmpty = p + 1
      return false
    })
    const caret = firstEmpty >= 0 ? firstEmpty : first >= 0 ? first : at + 1
    tr.setSelection(TextSelection.near(tr.doc.resolve(caret)))
    editor.view.dispatch(tr.scrollIntoView())
    editor.view.focus()
  }

  const media = useMemo<MediaCtx>(() => ({
    figureSrc: props.figureSrc, isModel: props.isModel, renderModelThumb: props.renderModelThumb,
    removeFigure: props.removeFigure, replaceModel: props.replaceModel,
  }), [props.figureSrc, props.isModel, props.renderModelThumb, props.removeFigure, props.replaceModel])

  function closeMenu() {
    const trigger = menuTrigger.current
    const pointer = lastPointerPosition.current
    if (menu?.origin && trigger?.isConnected && pointer) {
      const rect = trigger.getBoundingClientRect()
      suppressedHoverTrigger.current = pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom ? trigger : null
    } else {
      suppressedHoverTrigger.current = null
    }
    setMenu(null)
    if (menuTrigger.current?.isConnected) menuTrigger.current.focus()
    else editor?.commands.focus()
  }

  if (!editor) return null
  const structurePanel = writingModes && structureOpen ? <KonspektOutline snapshot={outline} active={activeHeading}
            onClose={() => setStructureOpen(false)} onToggle={id => changeStructure(editor.view, { toggle: id })}
            onAll={all => changeStructure(editor.view, { all })} onJump={id => {
              changeStructure(editor.view, { reveal: id }); setActiveHeading(id)
              requestAnimationFrame(() => {
                const heading = editor.view.dom.querySelector<HTMLElement>(`[data-outline-id="${id}"]`)
                if (!heading) return
                let scroller: HTMLElement | null = documentScroll.ref.current
                if (!props.writingFocus) {
                  scroller = writingShell.current?.parentElement ?? null
                  while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
                }
                if (scroller) scroller.scrollTop += heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24
              })
            }} /> : null
  return (
    <Media.Provider value={media}>
      <div ref={writingShell} className="kx-shell" data-writing-modes={writingModes || undefined} data-writing-focus={props.writingFocus || undefined} data-structure={structureOpen || undefined} data-has-sections={outline.headings.length > 0 || undefined} style={{ ...FIELD, padding: '18px 20px', height: props.writingFocus ? '100%' : 'auto', minHeight: props.writingFocus ? 0 : 140, ...(props.writingFocus ? { flex: 1 } : {}) }}>
        <BubbleMenu editor={editor} tippyOptions={{ duration: 120, placement: 'top' }}
          shouldShow={({ editor: ed, state }) => !state.selection.empty && ed.isEditable && !ed.isActive('kFormula') && !ed.isActive('kFigure')}>
          <div className="kx-bubble" role="toolbar" aria-label={t('Форматирование')}>
            <button type="button" className={editor.isActive('bold') ? 'is-on' : ''} onClick={() => editor.chain().focus().toggleBold().run()} title="⌘B"><b>Ж</b></button>
            <button type="button" className={editor.isActive('italic') ? 'is-on' : ''} onClick={() => editor.chain().focus().toggleItalic().run()} title="⌘I"><i style={{ fontFamily: 'Georgia, serif' }}>К</i></button>
            <button type="button" className={editor.isActive('highlight') ? 'is-on' : ''} onClick={() => editor.chain().focus().toggleHighlight().run()} title={t('Выделение маркером')}><span className="kx-bubble-mark">М</span></button>
            <button type="button" className={editor.isActive('underline') ? 'is-on' : ''} onClick={() => editor.chain().focus().toggleMark('underline').run()} title={t('Подчеркнуть термин') + ' · ⌘U'}><u className="kx-under">Ч</u></button>
            <button type="button" className={editor.isActive('code') ? 'is-on' : ''} onClick={() => editor.chain().focus().toggleCode().run()} title={t('Формула в строке')}><span className="kx-bubble-mono">fx</span></button>
            <button type="button" className={editor.isActive('link') ? 'is-on' : ''} onClick={() => {
              if (editor.isActive('link')) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return }
              setLinkDraft('https://')
            }} title={t('Ссылка')}><Link2 size={14} /></button>
            {linkDraft !== null && (
              <input autoFocus className="kx-bubble-input" value={linkDraft} placeholder="https://…"
                onChange={e => setLinkDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') { setLinkDraft(null); editor.commands.focus() }
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    const href = linkDraft.trim()
                    // Только http(s): javascript: и прочее в конспект ученика не попадёт.
                    if (/^https?:\/\/\S+$/.test(href)) editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
                    setLinkDraft(null)
                  }
                }} />
            )}
            <span className="kx-bubble-sep" />
            <button type="button" className={editor.isActive('kHeading', { level: 2 }) ? 'is-on' : ''} onClick={() => editor.chain().focus().setNode(editor.isActive('kHeading') ? 'kText' : 'kHeading', { level: 2 }).run()} title={t('Раздел')}>H</button>
            <button type="button" className={editor.isActive('kQuote') ? 'is-on' : ''} onClick={() => editor.chain().focus().setNode(editor.isActive('kQuote') ? 'kText' : 'kQuote').run()} title={t('Цитата')}><Quote size={14} /></button>
          </div>
        </BubbleMenu>
        {welcome && <div className="kx-welcome">
          <h3>{t('С чего начнём конспект?')}</h3>
          <p>{t('Добавьте текст, шаги решения или иллюстрацию.')}</p>
          <div className="kx-quick-blocks">
            {['p', 'steps', 'formula', 'image'].map(id => {
              const tpl = BLOCK_TEMPLATES.find(item => item.id === id)!
              const Icon = blockIcon(id)
              return <button type="button" key={id} data-hover="layer" onClick={() => insert(tpl)}><Icon size={16} />{t(tpl.label)}</button>
            })}
            <button type="button" data-hover="layer" onClick={event => { menuTrigger.current = event.currentTarget; const r = event.currentTarget.getBoundingClientRect(); setMenu({ left: r.left, top: r.bottom + 6 }) }}>{t('Ещё')}</button>
          </div>
        </div>}
        <span hidden aria-hidden="true" ref={insertIcon}><Plus size={16} aria-hidden="true" /></span>
        {writingModes && <>
          <span hidden aria-hidden="true" ref={structureIcons}><span data-open><ChevronDown size={14} /></span><span data-closed><ChevronRight size={14} /></span></span>
          <div className="kx-writing-toolbar" role="group" aria-label={t('Режимы конспекта')}>
            <button type="button" data-hover="layer" aria-pressed={!!props.writingFocus} onClick={toggleWritingFocus}><Maximize2 size={15} />{t('Фокус')}</button>
            <button type="button" data-hover="layer" aria-pressed={structureOpen} onClick={() => setStructureOpen(v => !v)}><LayoutList size={15} />{t('Структура')}</button>
          </div>
        </>}
        <div className="kx-writing-body">
          {structurePanel && (props.structureTarget === undefined ? structurePanel
            : props.structureTarget ? createPortal(structurePanel, props.structureTarget) : null)}
          <div className="kx-document-frame">
            {props.writingFocus && <ScrollOverlays thumb={documentScroll.thumb} />}
            <div ref={documentScroll.ref} className="kx-document-scroll no-scrollbar" onScroll={documentScroll.onScroll} style={props.writingFocus ? fadeMask(documentScroll.fade) : undefined}>
              <div hidden={welcome}><EditorContent editor={editor} /></div>
            </div>
          </div>
        </div>
        {(!desktop || !empty || writing) && <div className="kx-add">
          <button type="button" data-hover="layer" onClick={e => { menuTrigger.current = e.currentTarget; const r = e.currentTarget.getBoundingClientRect(); setMenu(m => m ? null : { left: r.left, top: r.bottom + 6 }) }}>
            <Plus size={14} /> {t('Блок')}
          </button>
          {desktop ? <button type="button" data-hover="layer" aria-label={t('Подсказки редактора')} aria-expanded={help} onClick={() => setHelp(value => !value)}><Info size={14} /></button>
            : <span>{t('«/» в пустой строке — выбрать блок · выделите текст — жирный, курсив, маркер, формула, ссылка')}</span>}
        </div>}
        {desktop && help && <p className="kx-help">{t('«/» в пустой строке — выбрать блок · выделите текст — жирный, курсив, маркер, формула, ссылка')}</p>}
      </div>
      {menu && (desktop ? <BlockInsertMenu anchor={menu} onPick={insert} onClose={closeMenu} /> : (
        <div style={{ position: 'fixed', left: Math.min(menu.left, window.innerWidth - 660), top: Math.min(menu.top, window.innerHeight - 420), width: 640, zIndex: 3500 }}>
          <BlockMenu onPick={insert} onClose={closeMenu} />
        </div>
      ))}
    </Media.Provider>
  )
}

/** Номер абзаца в сохранённом тексте для узла верхнего уровня (пустые не считаются). */
function textIndex(doc: PMNode, upto: number): number {
  let n = 0
  for (let i = 0; i < upto && i < doc.childCount; i++) if (doc.child(i).textContent.trim() || doc.child(i).type.name === 'kFigure') n++
  return n
}

export { BLOCK_TEMPLATES }
