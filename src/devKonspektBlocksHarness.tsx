// Локальный стенд: поле «Конспект» блоками на уроках курса «Бухгалтерия».
// ?l=24 — номер урока, ?theme=dark. Проверяет вид блоков и что текст после
// разбора на блоки и сборки обратно совпадает с исходным (window.__kbeRoundTrip).
import './lib/platform'
import './index.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import KonspektBlockEditor from './components/teacher/KonspektBlockEditor'
import { ACC_LESSONS } from './data/accounting/accountingLessons'
import { paragraphsToTheory } from './lib/theoryImages'
import { joinBlocks, splitBlocks } from './lib/konspektBlocks'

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

function Stand() {
  const [theory, setTheory] = useState(() => paragraphsToTheory(ACC_LESSONS[idx].lesson.content.paragraphs).theory)
  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: 24, background: 'var(--color-bg)', minHeight: '100vh' }}>
      <h2 style={{ fontSize: 16, margin: '0 0 12px', color: 'var(--color-text)' }}>{ACC_LESSONS[idx].lesson.title}</h2>
      <KonspektBlockEditor
        theory={theory}
        onTheory={setTheory}
        placeholder="Объяснение темы…"
        onInsertMedia={() => {}}
        renderFigure={(key, caption) => <div style={{ padding: 10, borderRadius: 14, border: '1px solid var(--color-border-medium)', fontSize: 12, color: 'var(--color-muted)' }}>Картинка img:{key} · {caption}</div>}
      />
      <pre id="kbe-out" style={{ display: 'none' }}>{theory}</pre>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Stand />)
