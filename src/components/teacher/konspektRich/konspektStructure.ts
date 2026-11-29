import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

export type OutlineHeading = { id: string; pos: number; end: number; size: number; level: number; title: string; parent: string | null }
export type StructureSnapshot = { headings: OutlineHeading[]; collapsed: ReadonlySet<string> }
type StructureState = StructureSnapshot & { nextId: number }
type Action = { toggle: string } | { all: boolean } | { reveal: string } | { refresh: true } | { expand: readonly string[] }
export const structureKey = new PluginKey<StructureState>('konspekt-structure')

/** Positions are mapped through edits. These IDs and folds are UI-only, never node attrs. */
function scan(doc: PMNode, previous?: StructureState, tr?: Transaction): StructureState {
  const known = new Map<number, string>()
  if (previous) for (const heading of previous.headings) {
    const mapped = tr?.mapping.mapResult(heading.pos, 1)
    if (!mapped || !mapped.deleted) known.set(mapped?.pos ?? heading.pos, heading.id)
  }
  let nextId = previous?.nextId ?? 0
  const headings: OutlineHeading[] = []
  const stack: OutlineHeading[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'kHeading') return
    const level = Number(node.attrs.level) === 3 ? 3 : 2
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()!.end = pos
    const heading: OutlineHeading = { id: known.get(pos) ?? `section-${++nextId}`, pos, end: doc.content.size, size: node.nodeSize,
      level, title: node.textContent, parent: stack[stack.length - 1]?.id ?? null }
    headings.push(heading); stack.push(heading)
  })
  const live = new Set(headings.map(h => h.id))
  return { headings, nextId, collapsed: new Set([...(previous?.collapsed ?? [])].filter(id => live.has(id))) }
}

export function hiddenSectionRanges(snapshot: StructureSnapshot) {
  const ranges: Array<{ from: number; to: number }> = []
  for (const h of snapshot.headings) {
    if (!snapshot.collapsed.has(h.id) || h.end <= h.pos + h.size) continue
    const range = { from: h.pos + h.size, to: h.end }, last = ranges[ranges.length - 1]
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else ranges.push(range)
  }
  return ranges
}

function moveOutOfHidden(tr: Transaction, snapshot: StructureSnapshot) {
  const ranges = hiddenSectionRanges(snapshot)
  const hidden = ranges.find(r => tr.selection.empty
    ? tr.selection.from >= r.from && tr.selection.from < r.to
    : tr.selection.to > r.from && tr.selection.from < r.to)
  if (!hidden) return
  const h = snapshot.headings.find(h => h.pos + h.size === hidden.from)
  if (h) tr.setSelection(TextSelection.near(tr.doc.resolve(h.pos + 1)))
}

export function changeStructure(view: EditorView, action: Action) {
  const snapshot = structureKey.getState(view.state)
  if (!snapshot) return
  const collapsed = new Set(snapshot.collapsed)
  if ('toggle' in action) { if (!collapsed.delete(action.toggle)) collapsed.add(action.toggle) }
  if ('all' in action) { collapsed.clear(); if (action.all) snapshot.headings.forEach(h => collapsed.add(h.id)) }
  const tr = view.state.tr.setMeta(structureKey, action).setMeta('addToHistory', false)
  if ('reveal' in action) {
    const heading = snapshot.headings.find(h => h.id === action.reveal)
    if (heading) tr.setSelection(TextSelection.near(tr.doc.resolve(heading.pos + 1)))
  } else moveOutOfHidden(tr, { ...snapshot, collapsed })
  view.dispatch(tr)
}

/** Local view plugin: folding creates decorations, not document transactions/history entries. */
export function createStructurePlugin(options: {
  publish: (snapshot: StructureSnapshot) => void
  icon: (collapsed: boolean) => Element | null
  label: (collapsed: boolean) => string
  summary: () => string
}) {
  let cachedSnapshot: StructureState | undefined
  let cachedDocument: PMNode | undefined
  let cachedDecorations = DecorationSet.empty
  return new Plugin<StructureState>({
    key: structureKey,
    state: {
      init: (_, state) => scan(state.doc),
      apply: (tr, previous) => {
        let next = tr.docChanged ? scan(tr.doc, previous, tr) : previous
        const action = tr.getMeta(structureKey) as Action | undefined
        if (!action) return next
        const collapsed = new Set(next.collapsed)
        if ('toggle' in action) { if (!collapsed.delete(action.toggle)) collapsed.add(action.toggle) }
        if ('all' in action) { collapsed.clear(); if (action.all) next.headings.forEach(h => collapsed.add(h.id)) }
        if ('expand' in action) action.expand.forEach(id => collapsed.delete(id))
        if ('reveal' in action) {
          const heading = next.headings.find(h => h.id === action.reveal)
          if (heading) for (const h of next.headings) if (h.id === heading.id || h.pos < heading.pos && h.end > heading.pos) collapsed.delete(h.id)
        }
        next = { ...next, collapsed }
        return next
      },
    },
    appendTransaction: (transactions, _, state) => {
      if (!transactions.some(tr => tr.docChanged || tr.selectionSet) || transactions.some(tr => tr.getMeta(structureKey))) return null
      const snapshot = structureKey.getState(state)!
      const hidden = snapshot.headings.filter(h => snapshot.collapsed.has(h.id) && (state.selection.empty
        ? state.selection.from >= h.pos + h.size && state.selection.from < h.end
        : state.selection.to > h.pos + h.size && state.selection.from < h.end))
      if (!hidden.length) return null
      // A keyboard/programmatic edit must never continue invisibly inside a folded section.
      return state.tr.setMeta(structureKey, { expand: hidden.map(h => h.id) }).setMeta('addToHistory', false)
    },
    props: {
      decorations(state: EditorState) {
        const snapshot = structureKey.getState(state)!
        if (cachedSnapshot === snapshot && cachedDocument === state.doc) return cachedDecorations
        const ranges = hiddenSectionRanges(snapshot), decorations: Decoration[] = []
        let rangeIndex = 0
        state.doc.descendants((node, pos) => {
          while (ranges[rangeIndex] && ranges[rangeIndex].to <= pos) rangeIndex++
          const range = ranges[rangeIndex]
          if (range && pos >= range.from && pos + node.nodeSize <= range.to) {
            decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'kx-section-hidden' })); return false
          }
        })
        let headingRange = 0
        for (const h of snapshot.headings) {
          while (ranges[headingRange] && ranges[headingRange].to <= h.pos) headingRange++
          const hiddenHeading = ranges[headingRange] && h.pos >= ranges[headingRange].from && h.pos < ranges[headingRange].to
          if (hiddenHeading) continue
          const folded = snapshot.collapsed.has(h.id)
          decorations.push(Decoration.node(h.pos, h.pos + h.size, { 'data-outline-id': h.id }))
          decorations.push(Decoration.widget(h.pos + 1, view => {
            const wrap = document.createElement('span'); wrap.className = 'kx-section-control'; wrap.contentEditable = 'false'
            const button = document.createElement('button'); button.type = 'button'; button.dataset.sectionToggle = h.id
            button.setAttribute('aria-expanded', String(!folded)); button.setAttribute('aria-label', `${options.label(folded)}: ${h.title}`)
            const icon = options.icon(folded); if (icon) button.append(icon.cloneNode(true))
            button.addEventListener('mousedown', e => e.preventDefault())
            button.addEventListener('click', e => { e.preventDefault(); changeStructure(view, { toggle: h.id }) })
            wrap.append(button); return wrap
          }, { key: `${h.id}:${folded}:${h.title}:${options.icon(folded) ? 'ready' : 'pending'}:${options.label(folded)}`, side: -1, stopEvent: () => true }))
          if (folded && h.end > h.pos + h.size) decorations.push(Decoration.widget(h.pos + h.size, () => {
            const summary = document.createElement('div'); summary.className = 'kx-section-summary'; summary.contentEditable = 'false'; summary.textContent = options.summary(); return summary
          }, { key: `summary:${h.id}:${options.summary()}`, side: 1 }))
        }
        cachedSnapshot = snapshot; cachedDocument = state.doc
        cachedDecorations = DecorationSet.create(state.doc, decorations)
        return cachedDecorations
      },
    },
    view(view) {
      let current: StructureState | undefined
      const publish = () => { const next = structureKey.getState(view.state); if (next !== current) { current = next; if (next) options.publish(next) } }
      publish()
      return { update: publish }
    },
  })
}
