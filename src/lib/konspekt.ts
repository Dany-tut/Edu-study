// ─────────────────────────────────────────────────────────────────────────────
// Конспект: абзац урока → визуальные блоки (Figma «Искра», стр. 31).
//
// ЗАЧЕМ. Уроки написаны абзацами с жирным лид-словом: «**Шаг 1.** …»,
// «**Типичные ошибки.** — … Исправление: …», «**Подсказка.** …». Раньше всё это
// рисовалось одинаковым сплошным текстом. Здесь мы узнаём смысл абзаца по его
// лид-слову и строкам — БЕЗ правки текста 335 уроков — и отдаём рендереру
// типизированные блоки: шаги, формулы, выноски, ошибки, заголовки разделов.
//
// ПРАВИЛА РАЗБОРА (узко, чтобы не ломать чужие курсы):
//  - неизвестное лид-слово остаётся жирным началом абзаца, как было;
//  - строка, целиком состоящая из `кода`, — формула; следующая «Англ.: `…`» —
//    вторая строка той же формулы (английский Excel), без переключателя;
//  - разметка автора для курсов без лид-слов: «## », «### », «> »;
//  - текст блоков не меняется — рендерер рисует его тем же Prose/GlossedText.
// ─────────────────────────────────────────────────────────────────────────────

export type CalloutTone = 'tip' | 'warn' | 'danger'
export type StoryKind = 'history' | 'fact' | 'pro'

export type KBlock =
  | { k: 'hero'; eyebrow: string; text: string }
  | { k: 'meta'; label: string; text: string }
  | { k: 'h2'; text: string }
  | { k: 'h3'; text: string }
  | { k: 'text'; text: string }
  | { k: 'quote'; text: string }
  | { k: 'formula'; code: string; en?: string }
  | { k: 'steps'; items: { text: string; extra: KBlock[] }[] }
  | { k: 'errors'; items: { bad: string; fix?: string }[] }
  | { k: 'callout'; tone: CalloutTone; title: string; body: KBlock[] }
  | { k: 'details'; title: string; body: KBlock[]; save?: string }
  | { k: 'prompt'; text: string; note: string }
  /** «Историческая справка», «Любопытный факт», «Для продвинутых» (Figma стр. 39, вариант A):
   *  открытая карточка — надпись, заголовок, «кто», текст; у «Для продвинутых» решение свёрнуто. */
  /** «Экономия с ИИ» (Figma стр. 42): две строки времени — «было → стало» (B),
   *  три и больше — полосы (A). Время — оценка на учебном файле урока. */
  | { k: 'savings'; over: string; title: string; rows: { label: string; note: string; min: number }[]; body: KBlock[] }
  | { k: 'story'; kind: StoryKind; over: string; title: string; who: { name: string; role: string }[]; body: KBlock[]; solution?: KBlock[] }

/** Inline LINE SEPARATOR belongs to a field, while blank LF lines delimit blocks. */
export const trimKonspektChunk = (s: string) => s.replace(/^[^\S\u2028]+|[^\S\u2028]+$/g, '')

const LEAD = /^\*\*([^*\n]+?)\*\*[ \t]*/
const CODE_LINE = /^`([^`\n]+)`$/
const EN_LINE = /^Англ\.?:\s*`([^`\n]+)`\s*$/
const STEP_LINE = /^\*\*Шаг\s+(\d+)\.\*\*[ \t]*([\s\S]*)$/
const LIST_LINE = /^[—–-]\s+([\s\S]*)$/
const FIX = /\s*Исправление[.:]\s*/
// «ГЛАВНАЯ ОШИБКА РУССКОЯЗЫЧНЫХ.» — капслок-лид в языковых курсах.
const CAPS_LEAD = /^([А-ЯЁ][А-ЯЁ ,-]{7,}[А-ЯЁ])[.:!]\s+/

const norm = (s: string) => trimKonspektChunk(trimKonspektChunk(s).replace(/[.:]+$/, ''))
const lc = (s: string) => norm(s.replace(/\u2028/g, '')).toLowerCase()

const HERO = new Set(['вопрос из работы', 'постановка'])
const META = new Set([
  'когда нужно и что получится', 'что получится', 'что нужно', 'исходный пример',
  'исходный пример (вымышленный)', 'входные данные', 'зачем', 'зачем это в отчёте',
  'в какой версии excel', 'в бухгалтерской работе',
])
const SECTION = new Set([
  'шаги', 'почему работает', 'почему так', 'ожидаемый результат', 'было → стало',
  'как автоматизировать', 'какой способ выбрать', 'поменяйте и проверьте',
  'что вставить в excel', 'схема текстом', 'расчёт текстом', 'формулы', 'эталон расчёта',
  'короче в новых версиях', 'если нужна помощь — спросите ии', 'синтаксис и аргументы',
  'где это у вас в работе', 'где подробнее в курсе', 'что говорит закон', 'пример таблицы (текстом)',
  'вариант с ндс', 'учебные файлы', 'опора', 'безопасность',
])
const SECTION_PREFIX = ['обратная задача', 'если файл откроют в excel']
const ERRORS = new Set(['типичные ошибки', 'типичная ошибка'])
const TIP = new Set(['подсказка', 'совет'])
const WARN_PREFIX = ['не путайте', 'внимание', 'важно', 'осторожно']
const DETAILS = new Set(['быстрее с ии'])
// Лид блока-истории: «Историческая справка · 1494, Венеция.», «Любопытный факт.»,
// «Для продвинутых · Excel 365 и 2024.» — после « · » идёт надпись мелким шрифтом.
const STORY: [string, StoryKind][] = [['историческая справка', 'history'], ['любопытный факт', 'fact'], ['для продвинутых', 'pro']]
const WHO_LINE = /^Кто:\s*(.+)$/
const SOLUTION_LINE = /^Решение[.:]\s*/

/** Абзац-история. Формат автора (текст остаётся читаемым и без разбора):
 *  `**Историческая справка · 1494.** Заголовок` / `Кто: Имя — роль; Имя — роль` /
 *  текст строками, формулы как везде / `Решение: …` — свёрнутая часть «Для продвинутых». */
// «⏱ Вручную — правка каждой строки — ≈40 мин»: метка, пояснение (необязательно), минуты.
const SAVE_ROW = /^⏱\s*(.+?)\s+—\s+(?:(.+?)\s+—\s+)?≈?\s*(\d+(?:[.,]\d+)?)\s*мин\.?$/

function parseSavings(label: string, rest: string): KBlock {
  const lines = rest.split('\n')
  const title = trimKonspektChunk(lines.shift() ?? '')
  const rows: { label: string; note: string; min: number }[] = []
  const other: string[] = []
  for (const raw of lines) {
    const m = SAVE_ROW.exec(trimKonspektChunk(raw))
    if (m) rows.push({ label: m[1].trim(), note: (m[2] ?? '').trim(), min: Number(m[3].replace(',', '.')) })
    else other.push(raw)
  }
  return { k: 'savings', over: norm(label), title, rows, body: parseBody(other.join('\n')) }
}

function parseStory(kind: StoryKind, label: string, rest: string): KBlock {
  const lines = rest.split('\n')
  const title = trimKonspektChunk(lines.shift() ?? '')
  const who: { name: string; role: string }[] = []
  while (lines.length && !trimKonspektChunk(lines[0])) lines.shift()
  const w = lines.length ? WHO_LINE.exec(trimKonspektChunk(lines[0])) : null
  if (w) {
    lines.shift()
    for (const part of w[1].split(/;\s*/)) {
      const [name, ...role] = part.split(/\s+—\s+/)
      if (name.trim()) who.push({ name: name.trim(), role: role.join(' — ').trim() })
    }
  }
  const at = lines.findIndex(l => SOLUTION_LINE.test(trimKonspektChunk(l)))
  const bodyLines = at >= 0 ? lines.slice(0, at) : lines
  const sol = at >= 0 ? [trimKonspektChunk(lines[at]).replace(SOLUTION_LINE, ''), ...lines.slice(at + 1)].join('\n') : ''
  return { k: 'story', kind, over: norm(label), title, who, body: parseBody(bodyLines.join('\n')), solution: sol.trim() ? parseBody(sol) : undefined }
}

function isSection(label: string): boolean {
  const l = lc(label)
  return SECTION.has(l) || SECTION_PREFIX.some(p => l.startsWith(p))
}

/** Разбор тела абзаца по строкам: шаги, формулы, списки, текст. */
function parseBody(body: string, errorsMode = false): KBlock[] {
  const out: KBlock[] = []
  const lines = body.split('\n')
  let steps: Extract<KBlock, { k: 'steps' }> | null = null
  let errors: Extract<KBlock, { k: 'errors' }> | null = null
  const push = (b: KBlock) => {
    if (steps && steps.items.length) steps.items[steps.items.length - 1].extra.push(b)
    else out.push(b)
  }
  for (let i = 0; i < lines.length; i++) {
    const line = trimKonspektChunk(lines[i])
    if (!line) continue
    const step = STEP_LINE.exec(line)
    if (step) {
      errors = null
      if (!steps) { steps = { k: 'steps', items: [] }; out.push(steps) }
      steps.items.push({ text: step[2], extra: [] })
      continue
    }
    const code = CODE_LINE.exec(line)
    // Текст для ИИ в обратных кавычках — промпт, а не формула (то же правило,
    // что в Prose: не начинается с «=» и от шести слов).
    if (code && !code[1].trimStart().startsWith('=') && code[1].trim().split(/\s+/).length >= 6) {
      push({ k: 'prompt', text: code[1], note: '' })
      continue
    }
    if (code) {
      const en = i + 1 < lines.length ? EN_LINE.exec(lines[i + 1].trim()) : null
      if (en) i++
      push({ k: 'formula', code: code[1], en: en?.[1] })
      continue
    }
    const li = LIST_LINE.exec(line)
    if (li && errorsMode) {
      steps = null
      if (!errors) { errors = { k: 'errors', items: [] }; out.push(errors) }
      const [bad, ...fix] = li[1].split(FIX)
      const f = fix.length ? fix.join(' Исправление: ').trim() : ''
      errors.items.push({ bad: bad.trim(), fix: f ? f[0].toUpperCase() + f.slice(1) : undefined })
      continue
    }
    // Строка-заголовок группы шагов внутри абзаца («**Объединить функцией.**»).
    const lead = LEAD.exec(line)
    if (lead && !line.slice(lead[0].length).trim()) { steps = null; out.push({ k: 'h3', text: norm(lead[1]) }); continue }
    if (errors) { errors = null }
    push({ k: 'text', text: line })
  }
  return out
}

/** Строки разметки автора: «## Раздел», «### Подраздел», «> цитата». */
function authorMarkup(text: string): KBlock[] | null {
  if (!/^(#{2,3} |> )/m.test(text)) return null
  const out: KBlock[] = []
  let buf: string[] = []
  const flush = () => { if (buf.length) { out.push(...parseBody(buf.join('\n'))); buf = [] } }
  for (const raw of text.split('\n')) {
    const line = trimKonspektChunk(raw)
    if (line.startsWith('### ')) { flush(); out.push({ k: 'h3', text: trimKonspektChunk(line.slice(4)) }) }
    else if (line.startsWith('## ')) { flush(); out.push({ k: 'h2', text: trimKonspektChunk(line.slice(3)) }) }
    else if (line.startsWith('> ')) { flush(); out.push({ k: 'quote', text: trimKonspektChunk(line.slice(2)) }) }
    else buf.push(raw)
  }
  flush()
  return out
}

/**
 * Абзац конспекта → блоки. Возвращает `null`, если разбирать нечего — тогда
 * абзац рисуется по-старому (обычный текст строками).
 */
export function parseKonspekt(text: string): KBlock[] | null {
  const marked = authorMarkup(text)
  if (marked) return marked

  const lead = LEAD.exec(text)
  if (lead) {
    const label = lead[1]
    const rest = text.slice(lead[0].length)
    const l = lc(label)
    // «Готовый промпт для ИИ. «текст» приписка» — карточка с копированием.
    if (l.startsWith('готовый промпт')) {
      const pr = splitPrompt(rest)
      return pr ? [{ k: 'prompt', text: pr[0].replace(/`/g, ''), note: pr[1] }] : null
    }
    if (l === 'экономия с ии' || l.startsWith('экономия с ии ·')) return [parseSavings(label, rest)]
    const story = STORY.find(([p]) => l === p || l.startsWith(p + ' ·'))
    if (story) return [parseStory(story[1], label, rest)]
    if (HERO.has(l)) return [{ k: 'hero', eyebrow: norm(label), text: trimKonspektChunk(rest) }]
    if (META.has(l) && !rest.includes('\n')) return [{ k: 'meta', label: norm(label), text: trimKonspektChunk(rest) }]
    if (META.has(l) || l.startsWith('исходный пример')) return [{ k: 'h2', text: norm(label) }, ...parseBody(rest)]
    if (ERRORS.has(l)) return [{ k: 'h2', text: norm(label) }, ...parseBody(rest, true)]
    if (TIP.has(l)) return [{ k: 'callout', tone: 'tip', title: norm(label), body: parseBody(rest) }]
    if (WARN_PREFIX.some(p => l.startsWith(p))) return [{ k: 'callout', tone: 'warn', title: norm(label), body: parseBody(rest) }]
    if (DETAILS.has(l)) {
      // «Экономия: ≈4 мин вместо ≈40 вручную» первой строкой — плашка в шапке блока (Figma стр. 42, C).
      const body = rest.replace(/^—\s*/, '')
      const sv = /^Экономия:\s*(.+)$/m.exec(body)
      return [{ k: 'details', title: norm(label), body: parseBody(sv ? body.replace(sv[0], '') : body), save: sv?.[1].trim() }]
    }
    if (l === 'короче в новых версиях') return [{ k: 'callout', tone: 'tip', title: norm(label), body: parseBody(rest) }]
    if (isSection(label)) return [{ k: 'h2', text: norm(label) }, ...parseBody(rest)]
    // Абзац, где лид — «Шаг 1.»: весь абзац — шаги.
    if (/^шаг\s+\d+$/.test(l)) return [...(l === 'шаг 1' ? [{ k: 'h2' as const, text: 'Шаги' }] : []), ...parseBody(text)]
    // Неизвестный лид, но внутри шаги или формулы — разбираем тело, лид
    // остаётся жирным началом первой строки.
    if (STEP_LINE.test(text.split('\n').find(s => STEP_LINE.test(s.trim()))?.trim() ?? '') || /\n`[^`\n]+`\s*(\n|$)/.test(text)) {
      const first = text.split('\n')[0]
      const leadOnly = !first.slice(lead[0].length).trim()
      const body = parseBody(leadOnly ? rest : text)
      return leadOnly ? [{ k: 'h3', text: norm(label) }, ...body] : body
    }
    return null
  }

  const caps = CAPS_LEAD.exec(text)
  if (caps) {
    const t = caps[1].toLowerCase()
    return [{ k: 'callout', tone: /ошибк/.test(t) ? 'danger' : 'warn', title: t[0].toUpperCase() + t.slice(1), body: parseBody(text.slice(caps[0].length)) }]
  }
  // Абзац без лида, но со строками шагов/формул (например, «Англ.:» после кода).
  if (text.includes('\n') && (/^`[^`\n]+`$/m.test(text) || /^\*\*Шаг\s+\d+\.\*\*/m.test(text))) return parseBody(text)
  return null
}

/** «текст промпта» хвост → [промпт, хвост]; вложенные «…» учитываются. */
function splitPrompt(rest: string): [string, string] | null {
  const t = rest.trimStart()
  if (!t.startsWith('«')) return null
  let depth = 0
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '«') depth++
    else if (t[i] === '»' && --depth === 0) return [t.slice(1, i), t.slice(i + 1).trim()]
  }
  return null
}

/** Оформление абзацев с жирным началом («**Как это работает.** …») — Figma стр. 45.
 *  inline — как раньше, жирное слово в строке; headings (A) — заголовок над
 *  абзацем; cards (B) — абзац в карточке с номером. В headings/cards такие
 *  абзацы попадают в оглавление «В уроке». Текст уроков не меняется. */
export type LeadStyle = 'inline' | 'headings' | 'cards'

/** Абзац «**Заголовок.** текст», у которого нет своего типа блока, → смысловой
 *  блок. Лид без точки/двоеточия считается заголовком, только если текст идёт
 *  с новой строки, иначе это жирное начало фразы. */
export type LeadPart = { title: string; body: string }
export function leadSection(text: string): (LeadPart & { subs: LeadPart[] }) | null {
  const m = LEAD.exec(text)
  if (!m) return null
  const label = m[1].trim(), rest = text.slice(m[0].length)
  if (!label || label.length > 90 || !rest.trim()) return null
  if (!/[.:]$/.test(label) && !rest.startsWith('\n')) return null
  if (parseKonspekt(text)) return null
  // Строка внутри абзаца, начатая «**Подзаголовок.** …», — подраздел блока:
  // иначе он прилипает к тексту выше («Откуда взять ID…» в №113).
  // Подзаголовок и посреди строки, сразу после конца фразы: «…свой. **Откуда взять ID.** Если…».
  const pieces = rest.replace(/^\n+/, '').replace(/([.!?»)])[ \t]+(\*\*[^*\n]{2,90}?[.:]\*\*[ \t])/g, '$1\n$2').split(/\n(?=\*\*[^*\n]{2,90}?[.:]\*\*[ \t])/)
  const subs = pieces.slice(1).map(p => {
    const sm = LEAD.exec(p)!
    return { title: sm[1].trim().replace(/[.:]+$/, ''), body: trimKonspektChunk(p.slice(sm[0].length)) }
  }).filter(x => x.body)
  return { title: label.replace(/[.:]+$/, ''), body: trimKonspektChunk(pieces[0]), subs }
}

export type TocItem = { id: string; text: string; subs?: { id: string; text: string }[] }

/** Заголовки разделов для оглавления: разделы (##) и их подразделы (###).
 *  Подраздел до первого раздела урока в оглавление не попадает. */
export function konspektToc(paragraphs: { id: string; text: string; image?: string; reactionId?: string }[], leads: LeadStyle = 'inline'): TocItem[] {
  const out: TocItem[] = []
  for (const p of paragraphs) {
    if (p.image) continue
    // Смысловые блоки (стр. 45) — пункты оглавления наравне с разделами.
    const lead = leads !== 'inline' && !p.reactionId ? leadSection(p.text) : null
    if (lead) {
      out.push({ id: headingId(p.id, 0), text: lead.title, ...(lead.subs.length ? { subs: lead.subs.map((x, j) => ({ id: headingId(p.id, j + 1), text: x.title })) } : {}) })
      continue
    }
    const blocks = parseKonspekt(p.text)
    blocks?.forEach((b, i) => {
      if (b.k === 'h2') out.push({ id: headingId(p.id, i), text: b.text })
      else if (b.k === 'h3' && out.length) (out[out.length - 1].subs ??= []).push({ id: headingId(p.id, i), text: b.text })
    })
  }
  return out
}

export const headingId = (pid: string, i: number) => `k-${pid}-${i}`.replace(/[^A-Za-z0-9_-]/g, '_')
