import { useRef, useLayoutEffect, useEffect, useState } from 'react'
import type { BlockTemplate } from '../../lib/konspektBlocks'
import { parseKonspekt } from '../../lib/konspekt'
import KonspektPara, { type RenderText } from '../konspekt/KonspektBlocks'
import Prose from '../Prose'
import AnswerReveal from '../AnswerReveal'
import Model3DThumb from '../Model3DThumb'
import BlockExampleModel from './BlockExampleModel'
import { BLOCK_PREVIEW_EXAMPLES, type PreviewExample } from './blockPreviewExamples'

const rt: RenderText = (text, key, style) => <div key={key} style={{ lineHeight: 1.6, ...style }}><Prose text={text} /></div>
function exampleText(id: string, e: PreviewExample) {
  if (id === 'h2' || id === 'h3') return `${id === 'h2' ? '##' : '###'} ${e.text}`
  if (id === 'quote') return `> ${e.text}`
  if (id === 'hero') return `**Вопрос из работы.** ${e.text}`
  if (id === 'meta') return (e.rows ?? []).map(([label, value]) => `**Что нужно.** ${label}: ${value}`).join('\n')
  if (id === 'steps') return (e.steps ?? []).map((step, i) => `**Шаг ${i + 1}.** ${step}`).join('\n')
  if (id === 'formula') return `\`${e.formula?.ru ?? ''}\`\nАнгл.: \`${e.formula?.en ?? ''}\``
  if (id === 'tip' || id === 'warn') return `**${id === 'tip' ? 'Подсказка' : 'Внимание'}.** ${e.text}`
  if (id === 'errors') return `**Типичные ошибки.**\n— ${e.wrong} Исправление: ${e.text}`
  if (id === 'fast') return `**Быстрее с ИИ.** — ${e.text}`
  if (id === 'prompt') return `**Готовый промпт для ИИ.** «${e.text}»`
  return e.text
}
function Diagram({ kind }: { kind: PreviewExample['diagram'] }) {
  return <svg viewBox="0 0 260 170" role="img" aria-label={kind === 'circle' ? 'Радиус окружности' : kind === 'motion' ? 'Равномерное движение' : 'Выручка и расходы'} style={{ width: '100%', height: 170, color: 'var(--color-accent)' }}>
    {kind === 'circle' ? <><circle cx="120" cy="85" r="65" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M120 85h65" stroke="currentColor" strokeWidth="2" /><circle cx="120" cy="85" r="3" fill="currentColor" /><text x="148" y="77" fill="currentColor">r</text></>
      : kind === 'motion' ? <><path d="M20 130h220M30 140V20M30 130L220 30" stroke="currentColor" strokeWidth="2" fill="none" /><text x="20" y="18" fill="currentColor">s</text><text x="240" y="147" fill="currentColor">t</text><text x="90" y="60" fill="currentColor">v = const</text></>
      : <><rect x="40" y="25" width="65" height="110" rx="6" fill="currentColor" opacity=".85" /><rect x="145" y="65" width="65" height="70" rx="6" fill="currentColor" opacity=".35" /><text x="29" y="156" fill="currentColor" fontSize="13">Выручка</text><text x="143" y="156" fill="currentColor" fontSize="13">Расходы</text></>}
  </svg>
}
function Sample({ template, example }: { template: BlockTemplate; example: PreviewExample }) {
  const text = exampleText(template.id, example), blocks = parseKonspekt(text)
  if (template.id === 'meta') return <KonspektPara pid="example-meta" blocks={(example.rows ?? []).map(([label, text]) => ({ k: 'meta', label, text }))} rt={rt} />
  if (template.id === 'fast') return <KonspektPara pid="example-fast" blocks={[{ k: 'details', title: example.text, body: [{ k: 'text', text: example.text }] }]} rt={rt} />
  if (template.id === 'image') return <figure><Diagram kind={example.diagram} /><figcaption>{example.text}</figcaption></figure>
  if (template.id === 'model') return <figure>{example.diagram === 'molecule'
    ? <Model3DThumb src="model:molecule:h2o" style={{ height: 210, borderRadius: 12 }} />
    : <BlockExampleModel shape={example.diagram === 'cube' ? 'cube' : 'tetrahedron'} />}<figcaption>{example.text}</figcaption></figure>
  if (template.id === 'check' || template.id === 'after') return <AnswerReveal kind={template.id === 'check' ? 'tap' : 'after-submit'} title={example.text} unlocked={false}><Prose text={example.text} /></AnswerReveal>
  return <>{blocks ? <KonspektPara pid={`block-example-${template.id}`} blocks={blocks} rt={rt} /> : rt(text, 'example')}{example.author && <small>{example.author}</small>}</>
}

/** Display-only, rotating samples. Original insertion templates never receive sample text. */
export default function BlockExamplePreview({ template }: { template: BlockTemplate }) {
  const ref = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const examples = BLOCK_PREVIEW_EXAMPLES[template.id]
  useLayoutEffect(() => { ref.current?.setAttribute('inert', '') }, [])
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setIndex(value => (value + 1) % examples.length) }, 4000)
    return () => window.clearInterval(timer)
  }, [examples])
  const example = examples[index % examples.length]
  return <div ref={ref} className="bim-example" data-example={template.id} data-sample={index}>
    <div className="bim-example-subject"><span>{example.subject}</span><span>{index + 1} / {examples.length}</span></div>
    <div className="bim-example-content" key={index}><Sample template={template} example={example} /></div>
  </div>
}
