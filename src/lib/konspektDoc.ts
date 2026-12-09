// ─────────────────────────────────────────────────────────────────────────────
// Конспект ⇄ документ визуального редактора (TipTap/ProseMirror JSON).
//
// ЗАЧЕМ. Учитель правит конспект в том виде, в каком его видит ученик (стр. 31):
// выноска — карточкой, шаги — кружками, формула — RU/EN. Хранение прежнее —
// строка theory с разметкой (lib/konspekt.ts её разбирает у ученика).
//
// БЕЗ ПОТЕРЬ. Абзац конспекта (кусок между пустыми строками) — один узел
// верхнего уровня. Редактор помнит исходный текст каждого узла и, пока узел не
// тронут, отдаёт этот текст байт в байт (см. KonspektRichEditor: узлы
// ProseMirror неизменяемы, нетронутый узел — тот же объект). Канонический вид
// ниже нужен только для узлов, которые учитель правил; он проверяется на всех
// курсах так: разбор у ученика (parseKonspekt) до и после — одинаковый.
// ─────────────────────────────────────────────────────────────────────────────

import { parseKonspekt, trimKonspektChunk, type KBlock } from './konspekt'
import { revealKind } from './answerReveal'
import { tokenizeInline, type InlineKind } from './markup'

export type JMark = { type: 'bold' | 'code' | 'italic' | 'highlight' | 'underline' | 'link'; attrs?: Record<string, unknown> }
export type JNode = { type: string; attrs?: Record<string, unknown>; content?: JNode[]; text?: string; marks?: JMark[] }

export { trimKonspektChunk } from './konspekt'

const LEAD = /^\*\*([^*\n]+?)\*\*[ \t]*/
const CAPS_LEAD = /^([А-ЯЁ][А-ЯЁ ,-]{7,}[А-ЯЁ])[.:!]\s+/
const FIGURE = /^!\[([^\]]*)\]\(\s*(img:\S+)\s*\)$/

// ─── Строка ⇄ инлайн ─────────────────────────────────────────────────────────

const MARK_OF: Record<InlineKind, JMark['type']> = { bold: 'bold', italic: 'italic', mark: 'highlight', under: 'underline', link: 'link' }

/** Строка с разметкой (жирный, курсив, маркер, ссылка, `код`) → текстовые узлы. */
export function inlineToJSON(s: string): JNode[] {
  // Код прячем за метку до разбора отметок: «**а `б` в**» — это жирный кусок с
  // кодом внутри, а не две половинки звёздочек вокруг кода.
  const codes: string[] = []
  const masked = s.replace(/`[^`\n]+`/g, m => { codes.push(m.slice(1, -1)); return `\uE000${codes.length - 1}\uE001` })
  const out: JNode[] = []
  for (const seg of tokenizeInline(masked)) {
    const marks: JMark[] = seg.kinds.map(k => k === 'link' ? { type: 'link', attrs: { href: seg.href } }
      : k === 'italic' ? { type: 'italic', attrs: { delim: seg.delim ?? '_' } } : { type: MARK_OF[k] })
    for (const piece of seg.text.split(/(\uE000\d+\uE001)/)) {
      if (!piece) continue
      const code = /^\uE000(\d+)\uE001$/.exec(piece)
      if (code) out.push({ type: 'text', text: codes[Number(code[1])], marks: [{ type: 'code' }] })
      else {
        // Unicode LINE SEPARATOR keeps an inline break inside the existing chunk.
        // Literal blank lines continue to delimit top-level blocks.
        piece.split('\u2028').forEach((line, index) => {
          if (index) out.push({ type: 'hardBreak' })
          if (line) out.push(marks.length ? { type: 'text', text: line, marks } : { type: 'text', text: line })
        })
      }
    }
  }
  return out
}

/** Отметки куска в разметку: код; иначе курсив → маркер → жирный → ссылка. */
function wrap(text: string, marks: JMark[]): string {
  const has = (t: JMark['type']) => marks.find(m => m.type === t)
  if (has('code')) return '`' + text + '`'
  // Пробелы по краям выносим за отметку: «_ слово_» курсивом не читается.
  const lead = /^\s*/.exec(text)![0], trail = /\s*$/.exec(text)![0]
  let core = text.slice(lead.length, text.length - trail.length)
  if (!core) return text
  const it = has('italic')
  if (it) { const d = it.attrs?.delim === '*' ? '*' : '_'; core = d + core + d }
  if (has('underline')) core = '++' + core + '++'
  if (has('highlight')) core = '==' + core + '=='
  if (has('bold')) core = '**' + core + '**'
  const link = has('link')
  if (link) core = `[${core}](${String(link.attrs?.href ?? '')})`
  return lead + core + trail
}

const sig = (marks: JMark[] = []) => JSON.stringify(marks.map(m => [m.type, m.attrs ?? null]).sort())

/** Обратно: текстовые узлы → разметка; соседние куски с теми же отметками склеены. */
export function inlineToText(nodes: JNode[] = []): string {
  const runs: Array<{ text: string; marks: JMark[] }> = []
  for (const n of nodes) {
    if (n.type === 'hardBreak') { runs.push({ text: '\u2028', marks: [] }); continue }
    const prev = runs[runs.length - 1]
    if (prev && sig(prev.marks) === sig(n.marks)) prev.text += n.text ?? ''
    else runs.push({ text: n.text ?? '', marks: n.marks ?? [] })
  }
  return runs.map(r => r.marks.length ? wrap(r.text, r.marks) : r.text).join('')
}

/** Подпись лида так, как её видит ученик: без точки или двоеточия в конце. */
const bare = (s: string) => trimKonspektChunk(trimKonspektChunk(s).replace(/[.:]+$/, ''))

const inl = (type: string, s: string, attrs?: Record<string, unknown>): JNode => {
  const content = inlineToJSON(s)
  return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) }
}

// ─── Части внутри абзаца ─────────────────────────────────────────────────────

function partsFromBlocks(blocks: KBlock[], top = true): JNode[] {
  const out: JNode[] = []
  for (const b of blocks) {
    switch (b.k) {
      case 'h2': out.push(inl('kHeading', b.text, { level: 2 })); break
      case 'h3': out.push(inl('kHeading', b.text, { level: 3 })); break
      case 'text': for (const line of b.text.split('\n')) out.push(inl('kText', line)); break
      case 'quote': out.push(inl('kQuote', b.text)); break
      case 'formula': out.push({ type: 'kFormula', attrs: { code: b.code, en: b.en ?? '', prompt: false } }); break
      case 'prompt': out.push({ type: 'kFormula', attrs: { code: b.text, en: '', prompt: true } }); break
      case 'steps':
        out.push({
          type: 'kSteps',
          content: b.items.map(it => ({ type: 'kStep', content: [inl('kText', it.text), ...partsFromBlocks(it.extra, false)] })),
        })
        break
      default:
        // Остальные виды внутри абзаца не встречаются; на всякий случай — текст.
        break
    }
  }
  return out.length || !top ? out : [{ type: 'kText' }]
}

const linesToParts = (text: string): JNode[] => {
  const lines = text.split('\n')
  return lines.map(l => inl('kText', l))
}

/** Тело выноски/блока: разбор как у ученика, иначе строки текста. */
const bodyParts = (body: string): JNode[] => {
  const b = trimKonspektChunk(body) ? parseKonspekt(trimKonspektChunk(body)) : null
  return b ? partsFromBlocks(b) : trimKonspektChunk(body) ? linesToParts(trimKonspektChunk(body)) : [{ type: 'kText' }]
}

// ─── Абзац ⇄ узел верхнего уровня ────────────────────────────────────────────

/** Абзац конспекта → узел редактора. `src` — исходный текст абзаца. */
export function chunkToJSON(chunk: string): JNode {
  const src = chunk
  const fig = FIGURE.exec(chunk.trim())
  if (fig) return { type: 'kFigure', attrs: { src, key: fig[2].slice(4), caption: trimKonspektChunk(fig[1]) } }

  // Служебные абзацы: источники норм и «Вопрос или комментарий к уроку» — в
  // редакторе свёрнутой строкой (KService), текст тот же, что у обычного абзаца.
  if (/^Источники:/.test(chunk.trim()) || /^\*\*Вопрос или комментарий к уроку\.\*\*/.test(chunk.trim())) {
    return { type: 'kService', attrs: { src, kind: /^Источники:/.test(chunk.trim()) ? 'sources' : 'ask' }, content: linesToParts(chunk) }
  }
  const lead = LEAD.exec(chunk)
  const reveal = revealKind(chunk)
  if (reveal && lead) {
    return { type: 'kReveal', attrs: { src, kind: reveal, lead: lead[0], title: bare(lead[1]) }, content: [inl('kTitle', bare(lead[1])), ...bodyParts(chunk.slice(lead[0].length))] }
  }

  const blocks = parseKonspekt(chunk)
  if (!blocks) return { type: 'kGeneric', attrs: { src }, content: linesToParts(chunk) }
  const first = blocks[0]
  if (blocks.length === 1 && first.k === 'hero' && lead) {
    return { type: 'kHero', attrs: { src, lead: lead[0], label: first.eyebrow }, content: [inl('kText', first.text)] }
  }
  if (blocks.length === 1 && first.k === 'meta' && lead) {
    return { type: 'kMeta', attrs: { src, lead: lead[0], label: bare(lead[1]) }, content: [inl('kTitle', bare(lead[1])), inl('kText', first.text)] }
  }
  if (blocks.length === 1 && first.k === 'callout') {
    const caps = !lead ? CAPS_LEAD.exec(chunk) : null
    const leadRaw = lead?.[0] ?? caps?.[0] ?? ''
    const title = bare(lead?.[1] ?? caps?.[1] ?? first.title)
    return {
      type: 'kCallout', attrs: { src, tone: first.tone, lead: leadRaw, title, caps: !!caps },
      content: [inl('kTitle', title), ...partsFromBlocks(first.body)],
    }
  }
  if (blocks.length === 1 && first.k === 'details' && lead) {
    return { type: 'kDetails', attrs: { src, lead: lead[0], title: bare(lead[1]) }, content: [inl('kTitle', bare(lead[1])), ...partsFromBlocks(first.body)] }
  }
  if (blocks.length === 1 && first.k === 'prompt' && lead) {
    return { type: 'kPrompt', attrs: { src, lead: lead[0] }, content: [inl('kText', first.text), ...(first.note ? [inl('kText', first.note)] : [])] }
  }
  if (first.k === 'h2' && blocks.some(b => b.k === 'errors') && lead) {
    const content: JNode[] = [inl('kTitle', bare(lead[1]))]
    for (const b of blocks.slice(1)) {
      if (b.k === 'errors') for (const it of b.items) content.push({ type: 'kErr', content: [inl('kText', it.bad), inl('kText', it.fix ?? '')] })
      else content.push(...partsFromBlocks([b]))
    }
    return { type: 'kErrors', attrs: { src, lead: lead[0], title: bare(lead[1]) }, content }
  }
  // Шаги, продолжающие прошлый абзац («**Шаг 3.**»), сохраняют свой номер.
  const content = partsFromBlocks(blocks)
  const startNo = /\*\*Шаг\s+(\d+)\.\*\*/.exec(chunk)
  const steps = content.find(p => p.type === 'kSteps')
  if (steps && startNo) steps.attrs = { start: Number(startNo[1]) }
  return { type: 'kGeneric', attrs: { src }, content }
}

const txt = (n?: JNode) => inlineToText(n?.content)

function partsToText(parts: JNode[] = []): string {
  const lines: string[] = []
  for (const p of parts) {
    switch (p.type) {
      case 'kHeading': lines.push(`${(p.attrs?.level as number) === 3 ? '###' : '##'} ${txt(p)}`); break
      case 'kQuote': lines.push(`> ${txt(p)}`); break
      case 'kText': lines.push(txt(p)); break
      case 'kFormula': {
        const code = String(p.attrs?.code ?? ''), en = String(p.attrs?.en ?? '')
        lines.push('`' + code + '`')
        if (en.trim()) lines.push('Англ.: `' + en + '`')
        break
      }
      case 'kSteps':
        (p.content ?? []).forEach((st, i) => {
          const [head, ...extra] = st.content ?? []
          const start = Number(p.attrs?.start ?? 1) || 1
          lines.push(trimKonspektChunk(`**Шаг ${start + i}.** ${txt(head)}`))
          if (extra.length) lines.push(partsToText(extra))
        })
        break
    }
  }
  return lines.join('\n')
}

/** Заголовок с лидом: если учитель его не менял — исходный лид байт в байт. */
function leadFor(n: JNode, titleNode: JNode | undefined, fallbackDot = '.'): string {
  const title = trimKonspektChunk(txt(titleNode))
  const orig = String(n.attrs?.title ?? n.attrs?.label ?? '')
  const raw = String(n.attrs?.lead ?? '')
  if (raw && title === orig) return raw
  if (n.attrs?.caps) return `${title.toUpperCase()}. `
  return `**${title.replace(/[.:]+$/, '')}${fallbackDot}** `
}

/** Узел верхнего уровня → абзац конспекта (канонический вид). */
export function nodeToChunk(n: JNode): string {
  const [first, ...rest] = n.content ?? []
  switch (n.type) {
    case 'kFigure': return `![${String(n.attrs?.caption ?? '')}](img:${String(n.attrs?.key ?? '')})`
    case 'kHero': return `${String(n.attrs?.lead ?? '**Вопрос из работы.** ')}${txt(first)}`
    case 'kMeta': return trimKonspektChunk(`${leadFor(n, first)}${txt(rest[0])}`)
    case 'kCallout': return trimKonspektChunk(`${leadFor(n, first)}${partsToText(rest)}`)
    case 'kDetails': return trimKonspektChunk(`${leadFor(n, first)}— ${partsToText(rest)}`)
    case 'kReveal': return trimKonspektChunk(`${leadFor(n, first)}${partsToText(rest)}`)
    case 'kPrompt': {
      const lead = String(n.attrs?.lead ?? '**Готовый промпт для ИИ.** ')
      const note = rest[0] ? ' ' + txt(rest[0]) : ''
      return `${lead}«${txt(first)}»${note}`.trim()
    }
    case 'kErrors': {
      const lines = [leadFor(n, first).trim()]
      for (const p of rest) {
        if (p.type === 'kErr') {
          const [bad, fix] = p.content ?? []
          const f = txt(fix).trim()
          lines.push(`— ${txt(bad).trim()}${f ? ` Исправление: ${f}` : ''}`)
        } else lines.push(partsToText([p]))
      }
      return lines.join('\n')
    }
    default: return partsToText(n.content)
  }
}

/** Конспект → документ редактора. */
export function theoryToDoc(theory: string): JNode {
  const chunks = theory.split(/\n\s*\n/).map(trimKonspektChunk).filter(Boolean)
  return { type: 'doc', content: chunks.length ? chunks.map(chunkToJSON) : [{ type: 'kGeneric', attrs: { src: '' }, content: [{ type: 'kText' }] }] }
}
