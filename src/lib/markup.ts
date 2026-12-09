import type { CSSProperties } from 'react'
// ─────────────────────────────────────────────────────────────────────────────
// Выделение в учебном тексте: **важное** становится жирным, а не звёздочками.
//
// ЗАЧЕМ ОТДЕЛЬНЫЙ РАЗБОР, А НЕ MARKDOWN-БИБЛИОТЕКА. Абзац конспекта доезжает до
// экрана не строкой, а разметкой: слова разбирает словарь (GlossedText), стыки
// склеивает типографика (lib/typography). Готовый парсер вернул бы свой HTML —
// и слова в нём перестали бы тапаться. Поэтому из текста мы достаём ровно одно:
// ГДЕ выделение, в координатах уже очищенной строки. Само оформление остаётся
// за тем, кто рисует текст.
//
// ПОЧЕМУ ГРАНИЦЫ, А НЕ КУСКИ. Позиции переживают любую последующую нарезку:
// на слова, на связки, на колонки транскрипции. Куски пришлось бы резать ещё
// раз в каждом из этих мест.
// ─────────────────────────────────────────────────────────────────────────────

/** Отрезок выделенного текста в очищенной строке: [start, end). */
export type BoldRun = { start: number; end: number }

// Пара звёздочек вокруг непустого куска. Ленивый квантификатор — чтобы два
// выделения в абзаце не слиплись в одно вместе с текстом между ними.
const BOLD = /\*\*([^*]+?)\*\*/g

/**
 * Убрать маркеры и запомнить, что было выделено.
 *
 * Одиночная звёздочка остаётся в тексте как есть: это либо опечатка автора,
 * либо настоящая звёздочка (сноска, умножение), и молча съедать её нельзя.
 */
export function parseBold(text: string): { text: string; bold: BoldRun[] } {
  if (!text.includes('**')) return { text, bold: [] }
  const bold: BoldRun[] = []
  let out = ''
  let at = 0
  for (const m of text.matchAll(BOLD)) {
    out += text.slice(at, m.index)
    const start = out.length
    out += m[1]
    bold.push({ start, end: out.length })
    at = m.index + m[0].length
  }
  return { text: out + text.slice(at), bold }
}

/** Попадает ли знак под номером `at` в выделение. */
export function isBoldAt(bold: BoldRun[], at: number): boolean {
  return bold.some(r => at >= r.start && at < r.end)
}

/** Насыщенность выделенного текста. Одно число на все места показа. */
export const BOLD_WEIGHT = 750

// ─── Курсив, маркер, ссылка (Дани 29.11: «как в Telegram») ───────────────────
//
// `_курсив_` (и старое `*курсив*` — им уже размечены английские уроки),
// `==маркер==`, `++подчёркивание++`, `[текст](https://…)`, `**жирный**`. Отметки можно вкладывать:
// `**_жирный курсив_**`. Одиночные `_`/`*` считаются отметкой только на
// границе слова и не у пробела: «__;__» (пропуск в формуле), «snake_case» и
// «2 * 3» остаются как есть. Без lookbehind в регулярках — его нет в Safari
// до 16.4, а старые iOS у учеников живы (project-old-ios-support).

export type InlineKind = 'bold' | 'italic' | 'mark' | 'link' | 'under'
export type InlineSeg = { text: string; kinds: InlineKind[]; href?: string; delim?: '*' | '_' }

// Адрес ссылки берём любым и проверяем уже после: типографика (tidyProse)
// вставляет в него невидимые склейки U+2060, и строгий шаблон его бы не узнал.
const INLINE = /\*\*([^*]+?)\*\*|\[([^\]\n]+)\]\(([^\s)]+)\)|==([^=\s][^=\n]*?)==|\*([^*\s][^*\n]*?)\*|_([^_\s][^_\n]*?)_|\+\+([^+\s][^+\n]*?)\+\+/g
const WORDISH = /[\p{L}\p{N}_*]/u

/** Строка → куски с отметками (вложенность раскрыта). */
export function tokenizeInline(s: string, kinds: InlineKind[] = [], href?: string, delim?: '*' | '_'): InlineSeg[] {
  const out: InlineSeg[] = []
  const push = (text: string, k = kinds, h = href, d = delim) => {
    if (!text) return
    const prev = out[out.length - 1]
    if (prev && prev.kinds.join() === k.join() && prev.href === h && prev.delim === d) prev.text += text
    else out.push({ text, kinds: k, href: h, delim: d })
  }
  const re = new RegExp(INLINE.source, 'gu')
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const [all, bold, linkText, rawHref, mark, star, under, ins] = m
    const linkHref = rawHref?.replace(/\u2060/g, '')
    // Только http(s): «[1](2)» в тексте урока и javascript: ссылкой не станут.
    if (linkText !== undefined && !/^https?:\/\/\S+$/.test(linkHref ?? '')) { re.lastIndex = m.index + 1; continue }
    if (star !== undefined || under !== undefined) {
      const inner = star ?? under ?? ''
      const before = s[m.index - 1] ?? ''
      const after = s[m.index + all.length] ?? ''
      // Курсив только на границе слова и без пробела у закрывающей отметки.
      // И только перед буквой, цифрой или кавычкой: «(? и *): код «A*»» —
      // подстановочный знак Excel, а не курсив.
      if ((before && WORDISH.test(before)) || (after && WORDISH.test(after)) || /\s$/.test(inner) || !/^[\p{L}\p{N}«"'“]/u.test(inner)) {
        re.lastIndex = m.index + 1
        continue
      }
    }
    push(s.slice(last, m.index))
    if (bold !== undefined) out.push(...tokenizeInline(bold, [...kinds, 'bold'], href, delim))
    else if (linkText !== undefined) out.push(...tokenizeInline(linkText, [...kinds, 'link'], linkHref, delim))
    else if (mark !== undefined) out.push(...tokenizeInline(mark, [...kinds, 'mark'], href, delim))
    else if (ins !== undefined) out.push(...tokenizeInline(ins, [...kinds, 'under'], href, delim))
    else out.push(...tokenizeInline(star ?? under ?? '', [...kinds, 'italic'], href, star !== undefined ? '*' : '_'))
    last = m.index + all.length
  }
  push(s.slice(last))
  return out
}

/** Отрезок с отметками в очищенной строке: [start, end). */
export type InlineRun = { start: number; end: number; kinds: InlineKind[]; href?: string }

/** Убрать все отметки и запомнить, где какая была (для показа у ученика). */
export function parseInline(text: string): { text: string; runs: InlineRun[] } {
  if (!/[*_=[+]/.test(text)) return { text, runs: [] }
  let out = ''
  const runs: InlineRun[] = []
  for (const seg of tokenizeInline(text)) {
    const start = out.length
    out += seg.text
    if (seg.kinds.length) runs.push({ start, end: out.length, kinds: seg.kinds, href: seg.href })
  }
  return { text: out, runs }
}

/** Оформление знака под номером `at`: жирный, курсив, маркер, ссылка. */
export function inlineStyleAt(runs: InlineRun[], at: number): CSSProperties | undefined {
  const r = runs.find(x => at >= x.start && at < x.end)
  return r ? inlineStyle(r.kinds) : undefined
}

export function inlineStyle(kinds: InlineKind[]): CSSProperties {
  const st: CSSProperties = {}
  if (kinds.includes('bold')) st.fontWeight = BOLD_WEIGHT
  if (kinds.includes('italic')) st.fontStyle = 'italic'
  if (kinds.includes('mark')) { st.background = 'var(--color-yellow-soft)'; st.borderRadius = '0.25em'; st.padding = '0 0.12em'; st.boxDecorationBreak = 'clone'; st.WebkitBoxDecorationBreak = 'clone' }
  // Подчёркивание — термин в момент определения: линия цвета акцента, текст
  // своего цвета, чтобы не путать со ссылкой (у неё акцентный и текст).
  if (kinds.includes('under')) { st.textDecoration = 'underline'; st.textDecorationColor = 'var(--color-accent)'; st.textDecorationThickness = '0.08em'; st.textUnderlineOffset = '0.22em' }
  if (kinds.includes('link')) { st.color = 'var(--color-accent)'; st.textDecoration = 'underline'; st.textUnderlineOffset = '0.18em' }
  return st
}
