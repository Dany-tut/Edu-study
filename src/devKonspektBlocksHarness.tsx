// Локальный стенд: поле «Конспект» блоками на уроках курса «Бухгалтерия».
// ?l=24 — номер урока, ?theme=dark. Проверяет вид блоков и что текст после
// разбора на блоки и сборки обратно совпадает с исходным (window.__kbeRoundTrip).
import './lib/platform'
import './index.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import KonspektRichEditor from './components/teacher/konspektRich/KonspektRichEditor'
import Prose from './components/Prose'
import { ACC_LESSONS } from './data/accounting/accountingLessons'
import { paragraphsToTheory } from './lib/theoryImages'
import { joinBlocks, splitBlocks } from './lib/konspektBlocks'
import { chunkToJSON, nodeToChunk } from './lib/konspektDoc'
import { parseKonspekt } from './lib/konspekt'
import { revealKind } from './lib/answerReveal'
import { AP_LESSON_CONTENT } from './data/apChemistryLessons'
import { BIO_CELL_LESSON_CONTENT } from './data/bioCellLessons'
import { BIO_PREU_LESSON_CONTENT } from './data/bioPreULessons'
import { COURSE_SEEDS } from './data/courseSeeds'

const params = new URLSearchParams(location.search)
if (params.get('theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark')
const idx = Math.max(0, Math.min(ACC_LESSONS.length - 1, Number(params.get('l') ?? 24)))

;(window as unknown as { __kbeRoundTrip: () => unknown }).__kbeRoundTrip = () => {
  let bad = 0
  for (const { lesson } of ACC_LESSONS) {
    const { theory } = paragraphsToTheory(lesson.content.paragraphs)
    if (joinBlocks(splitBlocks(theory)) !== splitBlocks(theory).join('\n\n')) bad++
    if (splitBlocks(theory).length !== lesson.content.paragraphs.filter(p => (p.image ? true : p.text.trim())).length) bad++
  }
  return { lessons: ACC_LESSONS.length, bad }
}

/**
 * Визуальный редактор: каждый абзац всех курсов → узел → абзац. У ученика
 * разбор (parseKonspekt, revealKind) должен совпасть с исходным. Абзацы без
 * разметки должны вернуться строка в строку.
 */
;(window as unknown as { __kdocCheck: () => Promise<unknown> }).__kdocCheck = async () => {
  const theories: Array<[string, string]> = []
  const fromAuthored = (name: string, rec: Record<string, { paragraphs: { text: string; image?: string }[] }>) => {
    for (const [id, c] of Object.entries(rec)) theories.push([`${name}:${id}`, paragraphsToTheory(c.paragraphs as never).theory])
  }
  fromAuthored('ap', AP_LESSON_CONTENT as never); fromAuthored('bioCell', BIO_CELL_LESSON_CONTENT as never); fromAuthored('bioPreU', BIO_PREU_LESSON_CONTENT as never)
  for (const { shortId, lesson } of ACC_LESSONS) theories.push([`acc:${shortId}`, paragraphsToTheory(lesson.content.paragraphs).theory])
  const walk = (key: string, o: unknown, depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 6) return
    const r = o as Record<string, unknown>
    if (typeof r.theory === 'string' && r.theory.trim()) theories.push([`${key}:${String(r.id ?? r.title ?? '')}`, r.theory])
    for (const v of Object.values(r)) if (v && typeof v === 'object') walk(key, v, depth + 1)
  }
  for (const seed of COURSE_SEEDS) { try { walk(seed.key, await seed.build('stand')) } catch { /* курс не собрался на стенде */ } }
  let chunks = 0, same = 0, semantic = 0
  const bad: Array<{ where: string; chunk: string; back: string }> = []
  const norm = (x: unknown) => JSON.stringify(x)
  for (const [where, th] of theories) {
    for (const chunk of splitBlocks(th)) {
      chunks++
      const back = nodeToChunk(chunkToJSON(chunk) as never)
      if (back === chunk) { same++; continue }
      if (norm(parseKonspekt(back)) === norm(parseKonspekt(chunk)) && revealKind(back) === revealKind(chunk)) { semantic++; continue }
      if (bad.length < 40) bad.push({ where, chunk: chunk.slice(0, 300), back: back.slice(0, 300) })
    }
  }
  return { lessons: theories.length, chunks, same, semantic, bad: chunks - same - semantic, examples: bad }
}

function Stand() {
  const [writes, setWrites] = useState(0)
  const [theory, setTheory] = useState(() => paragraphsToTheory(ACC_LESSONS[idx].lesson.content.paragraphs).theory)
  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: 24, background: 'var(--color-bg)', minHeight: '100vh' }}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px', color: 'var(--color-text)' }}>{ACC_LESSONS[idx].lesson.title}</h2>
      <KonspektRichEditor
        theory={theory}
        onTheory={next => { setTheory(next); setWrites(w => w + 1) }}
        placeholder="Объяснение темы…"
        figureSrc={() => undefined}
        isModel={() => false}
        renderModelThumb={() => null}
        removeFigure={() => {}}
        replaceModel={() => {}}
        onInsertMedia={() => {}}
      />
      {/* Как это увидит ученик: абзацы с курсивом, маркером, ссылкой — через Prose. */}
      <div id="kbe-student" style={{ marginTop: 16, padding: 16, borderRadius: 16, border: '1px solid transparent', background: 'var(--color-bg-3)', fontSize: 16, lineHeight: 1.6, color: 'var(--color-text)' }}>
        {splitBlocks(theory).filter(c => /==|\]\(https?:|(^|\s)[_*][^_*\s]/.test(c)).slice(0, 6).map((c, i) => <p key={i} style={{ margin: '0 0 8px' }}><Prose text={c} /></p>)}
      </div>
      <div id="kbe-writes" style={{ marginTop: 12, fontSize: 12, color: 'var(--color-muted)' }}>Записей конспекта: {writes}</div>
      <pre id="kbe-out" style={{ display: 'none' }}>{theory}</pre>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Stand />)
