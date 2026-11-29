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

import { parseKonspekt, type KBlock } from './konspekt'
import { revealKind } from './answerReveal'

export type JMark = { type: 'bold' | 'code' }
export type JNode = { type: string; attrs?: Record<string, unknown>; content?: JNode[]; text?: string; marks?: JMark[] }

const LEAD = /^\*\*([^*\n]+?)\*\*[ \t]*/
const CAPS_LEAD = /^([А-ЯЁ][А-ЯЁ ,-]{7,}[А-ЯЁ])[.:!]\s+/
const FIGURE = /^!\[([^\]]*)\]\(\s*(img:\S+)\s*\)$/

// ─── Строка ⇄ инлайн ─────────────────────────────────────────────────────────

/** «Текст с **жирным** и `кодом`» → текстовые узлы с отметками. */
export function inlineToJSON(s: string): JNode[] {
  const out: JNode[] = []
  const re = /(\*\*[^*\n]+?\*\*|`[^`\n]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  const push = (text: string, marks?: JMark[]) => { if (text) out.push(marks ? { type: 'text', text, marks } : { type: 'text', text }) }
  while ((m = re.exec(s))) {
    push(s.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) push(tok.slice(2, -2), [{ type: 'bold' }])
    else push(tok.slice(1, -1), [{ type: 'code' }])
    last = m.index + tok.length
  }
  push(s.slice(last))
  return out
}

/** Обратно: отметки → звёздочки и обратные кавычки. */
export function inlineToText(nodes: JNode[] = []): string {
  // Соседние куски с одной и той же отметкой склеиваем до разметки: иначе
  // «**а****б**» — четыре звёздочки, которые ученик увидит как текст.
  const runs: Array<{ text: string; mark: string }> = []
  for (const n of nodes) {
    if (n.type === 'hardBreak') { runs.push({ text: '\n', mark: '' }); continue }
    const marks = n.marks?.map(m => m.type) ?? []
    const mark = marks.includes('code') ? 'code' : marks.includes('bold') ? 'bold' : ''
    const prev = runs[runs.length - 1]
    if (prev && prev.mark === mark && mark) prev.text += n.text ?? ''
    else runs.push({ text: n.text ?? '', mark })
  }
  return runs.map(r => r.mark === 'code' ? '`' + r.text + '`' : r.mark === 'bold' ? '**' + r.text + '**' : r.text).join('')
}

/** Подпись лида так, как её видит ученик: без точки или двоеточия в конце. */
const bare = (s: string) => s.trim().replace(/[.:]+$/, '').trim()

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
  const b = body.trim() ? parseKonspekt(body.trim()) : null
  return b ? partsFromBlocks(b) : body.trim() ? linesToParts(body.trim()) : [{ type: 'kText' }]
}

// ─── Абзац ⇄ узел верхнего уровня ────────────────────────────────────────────

/** Абзац конспекта → узел редактора. `src` — исходный текст абзаца. */
export function chunkToJSON(chunk: string): JNode {
  const src = chunk
  const fig = FIGURE.exec(chunk.trim())
  if (fig) return { type: 'kFigure', attrs: { src, key: fig[2].slice(4), caption: fig[1].trim() } }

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
          lines.push(`**Шаг ${start + i}.** ${txt(head)}`.trimEnd())
          if (extra.length) lines.push(partsToText(extra))
        })
        break
    }
  }
  return lines.join('\n')
}

/** Заголовок с лидом: если учитель его не менял — исходный лид байт в байт. */
function leadFor(n: JNode, titleNode: JNode | undefined, fallbackDot = '.'): string {
  const title = txt(titleNode).trim()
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
    case 'kMeta': return `${leadFor(n, first)}${txt(rest[0])}`.trim()
    case 'kCallout': return `${leadFor(n, first)}${partsToText(rest)}`.trim()
    case 'kDetails': return `${leadFor(n, first)}— ${partsToText(rest)}`.trim()
    case 'kReveal': return `${leadFor(n, first)}${partsToText(rest)}`.trim()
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
  const chunks = theory.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  return { type: 'doc', content: chunks.length ? chunks.map(chunkToJSON) : [{ type: 'kGeneric', attrs: { src: '' }, content: [{ type: 'kText' }] }] }
}
