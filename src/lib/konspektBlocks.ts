// ─────────────────────────────────────────────────────────────────────────────
// Конспект в редакторе учителя блоками (Figma «Искра», стр. 33).
//
// ЗАЧЕМ. Ученик видит конспект блоками — шаги, формулы, выноски (стр. 31), но
// учитель писал его одним полем и угадывал разметку («**Шаг 1.**», «`формула`»).
// Здесь тот же текст показан блоками: блок — это абзац конспекта (кусок между
// пустыми строками), тип блока узнаётся тем же разбором, что у ученика.
//
// ХРАНЕНИЕ НЕ МЕНЯЕТСЯ. Блоки собираются обратно в ту же строку через «\n\n»,
// поэтому 335 уроков открываются блоками сами, а «Текстом» показывает прежнее
// поле. Новый блок из меню — это просто абзац с нужным лид-словом.
// ─────────────────────────────────────────────────────────────────────────────

import { parseKonspekt } from './konspekt'
import { revealKind } from './answerReveal'

/** Абзацы конспекта — блоки редактора. Пустые не теряем при вводе: их держит состояние редактора. */
export function splitBlocks(theory: string): string[] {
  return theory.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
}

/** Блоки обратно в текст конспекта: пустые выпадают, пробелы по краям — тоже. */
export function joinBlocks(blocks: string[]): string {
  // Пустой «## » / «> » из меню, в который ничего не написали, не сохраняем:
  // обрезанный до «##» он стал бы у ученика абзацем из двух решёток.
  return blocks.map(s => s.trim()).filter(s => s && !/^(##|###|>)$/.test(s)).join('\n\n')
}

/** Строка-маркер картинки или 3D-модели: `![подпись](img:2)`. */
const FIGURE = /^!\[([^\]]*)\]\(\s*(img:\S+)\s*\)$/
export function figureOf(block: string): { caption: string; key: string } | null {
  const m = block.trim().match(FIGURE)
  return m ? { caption: m[1].trim(), key: m[2].slice(4) } : null
}

export type BlockTone = 'accent' | 'warn' | 'danger' | 'muted'

/** Что за блок — подпись на его плашке. Тот же разбор, что видит ученик. */
export function blockKind(text: string): { label: string; tone: BlockTone } {
  const s = text.trim()
  if (!s) return { label: 'Абзац', tone: 'muted' }
  const reveal = revealKind(s)
  if (reveal === 'after-submit') return { label: 'Разбор после сдачи', tone: 'muted' }
  if (reveal === 'tap') return { label: 'Проверка себя', tone: 'muted' }
  const b = parseKonspekt(s)
  if (!b?.length) return { label: 'Абзац', tone: 'muted' }
  const first = b[0]
  switch (first.k) {
    case 'hero': return { label: 'Вопрос из работы', tone: 'warn' }
    case 'meta': return { label: 'Подпись — значение', tone: 'muted' }
    case 'h2':
      if (b.some(x => x.k === 'errors')) return { label: 'Типичные ошибки', tone: 'danger' }
      if (b.some(x => x.k === 'steps')) return { label: 'Шаги', tone: 'accent' }
      return { label: b.length > 1 ? 'Раздел с текстом' : 'Раздел', tone: 'muted' }
    case 'h3': return { label: 'Подраздел', tone: 'muted' }
    case 'quote': return { label: 'Цитата', tone: 'muted' }
    case 'steps': return { label: 'Шаги', tone: 'accent' }
    case 'formula': return { label: 'Формула', tone: 'accent' }
    case 'prompt': return { label: 'Промпт для ИИ', tone: 'accent' }
    case 'details': return { label: first.title, tone: 'accent' }
    case 'callout':
      return first.tone === 'tip' ? { label: first.title || 'Подсказка', tone: 'accent' }
        : first.tone === 'danger' ? { label: 'Главная ошибка', tone: 'danger' }
          : { label: first.title || 'Внимание', tone: 'warn' }
    default: return { label: 'Абзац', tone: 'muted' }
  }
}

export type BlockTemplate = {
  id: string
  label: string
  hint: string
  group: 'Текст' | 'Работа' | 'Выноски' | 'Скрытое' | 'ИИ' | 'Медиа'
  /** Готовый абзац с лид-словом; курсор встаёт в конец. Нет текста — особое действие. */
  text?: string
  action?: 'image' | 'model'
}

/** Меню «+»: какие блоки можно вставить. Шаблон — абзац, который разбор узнаёт. */
export const BLOCK_TEMPLATES: BlockTemplate[] = [
  { id: 'p', label: 'Абзац', hint: 'обычный текст', group: 'Текст', text: '' },
  { id: 'h2', label: 'Раздел', hint: 'попадёт в «В уроке»', group: 'Текст', text: '## ' },
  { id: 'h3', label: 'Подраздел', hint: 'внутри раздела', group: 'Текст', text: '### ' },
  { id: 'quote', label: 'Цитата', hint: 'главная мысль', group: 'Текст', text: '> ' },
  { id: 'hero', label: 'Вопрос из работы', hint: 'открывает урок', group: 'Работа', text: '**Вопрос из работы.** ' },
  { id: 'meta', label: 'Подпись — значение', hint: '«Что нужно.» …', group: 'Работа', text: '**Что нужно.** ' },
  { id: 'steps', label: 'Шаги', hint: 'нумерованные', group: 'Работа', text: '**Шаг 1.** \n**Шаг 2.** ' },
  { id: 'formula', label: 'Формула', hint: 'RU и английский Excel', group: 'Работа', text: '`=`\nАнгл.: `=`' },
  { id: 'tip', label: 'Подсказка', hint: 'совет, короткий путь', group: 'Выноски', text: '**Подсказка.** ' },
  { id: 'warn', label: 'Внимание', hint: 'не путайте…', group: 'Выноски', text: '**Внимание.** ' },
  { id: 'errors', label: 'Типичные ошибки', hint: 'ошибка → исправление', group: 'Выноски', text: '**Типичные ошибки.**\n— . Исправление: ' },
  { id: 'check', label: 'Проверка себя', hint: 'свёрнуто до нажатия', group: 'Скрытое', text: '**Проверка себя.** ' },
  { id: 'after', label: 'Разбор после сдачи', hint: 'закрыт до сдачи ДЗ', group: 'Скрытое', text: '**Разбор после сдачи.** ' },
  { id: 'fast', label: 'Быстрее с ИИ', hint: 'свёрнутый блок', group: 'ИИ', text: '**Быстрее с ИИ.** — ' },
  { id: 'prompt', label: 'Промпт для ИИ', hint: 'с кнопкой копирования', group: 'ИИ', text: '**Готовый промпт для ИИ.** «»' },
  { id: 'image', label: 'Картинка', hint: 'схема, скриншот', group: 'Медиа', action: 'image' },
  { id: 'model', label: '3D-модель', hint: 'живая сцена', group: 'Медиа', action: 'model' },
]

/**
 * Лид-слово блока («**Подсказка.** »), которое редактор показывает плашкой, а
 * не звёздочками в поле. Только для блоков, чей вид задаёт лид; «**Шаг 1.**»
 * и строки внутри остаются в поле — это содержимое, а не вид.
 * `lead + body` всегда равно исходному тексту: ничего не теряется.
 */
export function splitLead(text: string): { lead: string; label: string; body: string } | null {
  // Разметка автора одной строкой: «## Раздел», «### Подраздел», «> цитата».
  const mk = /^(##|###|>) /.exec(text)
  if (mk && !text.includes('\n')) return { lead: mk[0], label: mk[1] === '##' ? 'Раздел' : mk[1] === '###' ? 'Подраздел' : 'Цитата', body: text.slice(mk[0].length) }
  const m = /^\*\*([^*\n]+?)\*\*[ \t]*/.exec(text)
  if (!m) return null
  const label = m[1].trim().replace(/[.:]+$/, '').trim()
  if (/^шаг\s+\d+$/i.test(label)) return null
  if (blockKind(text).label === 'Абзац') return null
  return { lead: m[0], label, body: text.slice(m[0].length) }
}
