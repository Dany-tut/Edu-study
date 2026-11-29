// ─── Превью блока конспекта в меню «+» ───────────────────────────────────────
//
// Наведение на пункт меню блоков показывает, как блок выглядит у ученика, —
// скелетоном, как превью типов заданий в конструкторе ДЗ (TaskTypePreviewCard):
// та же стеклянная карточка в портале, мини-макет из полос вместо текста, а
// рамки, плашки и значки — как в настоящем блоке (KonspektBlocks, стр. 31).

import type { CSSProperties, ReactNode } from 'react'
import { AlertTriangle, Atom, CheckCircle2, ChevronDown, Copy, Eye, Image as ImageIcon, Lightbulb, Lock, Quote, Sparkles, XCircle } from '../icons/appIcons'
import { useT } from '../../lib/i18n'
import { textFadeLines } from '../../lib/textFades'
import type { BlockTemplate } from '../../lib/konspektBlocks'

export const BLOCK_PREVIEW_W = 300

type Tone = 'accent' | 'warn' | 'danger' | 'green' | 'muted'
const SOFT: Record<Tone, string> = {
  accent: 'var(--color-accent-soft)', warn: 'var(--color-amber-soft)', danger: 'var(--color-red-soft)',
  green: 'var(--color-green-soft)', muted: 'var(--color-bg-3)',
}
const INK: Record<Tone, string> = {
  accent: 'var(--color-purple-text)', warn: 'var(--color-amber-text)', danger: 'var(--color-red-text)',
  green: 'var(--color-green-text)', muted: 'var(--color-text-3)',
}

/** Полоса-скелетон вместо строки текста. */
function Bar({ w = '100%', h = 6, strong = false, tone }: { w?: number | string; h?: number; strong?: boolean; tone?: Tone }) {
  return <span style={{
    display: 'block', width: w, height: h, borderRadius: h,
    background: tone ? INK[tone] : 'var(--color-text-4)', opacity: tone ? 0.45 : strong ? 0.55 : 0.28,
  }} />
}
const Lines = ({ ws }: { ws: (number | string)[] }) => <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{ws.map((w, i) => <Bar key={i} w={w} />)}</span>

/** Плитка-значок выноски: тон только в плитке, без заливки карточки (AI-01). */
function Tile({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 7, display: 'grid', placeItems: 'center', background: SOFT[tone], color: INK[tone] }}>{children}</span>
}

const CARD: CSSProperties = { border: '1px solid var(--color-border)', borderRadius: 11, background: 'var(--color-bg)', padding: '9px 10px', display: 'flex', flexDirection: 'column', gap: 8 }
const T = ({ children, size = 11, w = 650, color = 'var(--color-text)' }: { children: ReactNode; size?: number; w?: number; color?: string }) =>
  <span style={{ fontSize: size, fontWeight: w, lineHeight: 1.3, color }}>{children}</span>

function Callout({ tone, icon, title, extra }: { tone: Tone; icon: ReactNode; title: string; extra?: ReactNode }) {
  return (
    <div style={CARD}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Tile tone={tone}>{icon}</Tile><T>{title}</T>
        {extra && <span style={{ marginLeft: 'auto' }}>{extra}</span>}
      </span>
      <Lines ws={['94%', '70%']} />
    </div>
  )
}

const Pill = ({ children }: { children: ReactNode }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 999, border: '1px solid var(--color-border)', fontSize: 9.5, fontWeight: 600, color: 'var(--color-text-2)' }}>{children}</span>
)

function Mock({ id }: { id: string }) {
  switch (id) {
    case 'p': return <Lines ws={['100%', '96%', '88%', '62%']} />
    case 'h2': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <T size={14} w={700}>Шаги</T>
        <Lines ws={['100%', '84%']} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, paddingLeft: 8, borderLeft: '2px solid var(--color-accent)' }}>
          <T size={9.5} w={600} color="var(--color-text-3)">В уроке → Шаги</T>
        </span>
      </span>
    )
    case 'h3': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Lines ws={['92%']} />
        <T size={12} w={650}>Граничные случаи</T>
        <Lines ws={['100%', '74%']} />
      </span>
    )
    case 'quote': return (
      <div style={CARD}>
        <Tile tone="accent"><Quote size={12} /></Tile>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><Bar w="96%" h={8} strong /><Bar w="70%" h={8} strong /></span>
        <Bar w="40%" />
      </div>
    )
    case 'hero': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        <T size={9.5} w={600} color="var(--color-accent)">Вопрос из работы</T>
        <Bar w="100%" h={9} strong /><Bar w="86%" h={9} strong /><Bar w="48%" h={9} strong />
      </span>
    )
    case 'meta': return (
      <span style={{ display: 'grid', gridTemplateColumns: '78px 1fr', gap: '8px 10px' }}>
        {[0, 1].map(i => <span key={i} style={{ display: 'contents' }}><Bar w="90%" /><Lines ws={['100%', '66%']} /></span>)}
      </span>
    )
    case 'steps': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {[80, 96, 60].map((w, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 16, height: 16, borderRadius: 999, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 9, fontWeight: 700, background: 'var(--color-bg-3)', color: 'var(--color-text-2)' }}>{i + 1}</span>
            <Bar w={`${w}%`} />
          </span>
        ))}
      </span>
    )
    case 'formula': return (
      <div style={{ border: '1px solid rgba(var(--accent-rgb), 0.28)', borderRadius: 11, background: 'var(--color-purple-soft)', overflow: 'hidden' }}>
        {['RU', 'EN'].map((tag, i) => (
          <span key={tag} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '7px 8px', borderTop: i ? '1px solid rgba(var(--accent-rgb), 0.2)' : 0 }}>
            <span style={{ padding: '1px 4px', borderRadius: 4, fontSize: 8.5, fontWeight: 700, background: 'var(--color-bg-card)', color: i ? 'var(--color-text-3)' : 'var(--color-purple-text)' }}>{tag}</span>
            <span style={{ flex: 1, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 9.5, color: i ? 'var(--color-text-2)' : 'var(--color-purple-text)', ...textFadeLines(1) }}>{i ? '=IFERROR(TRIM(MID(A2,…)),A2)' : '=ЕСЛИОШИБКА(ПСТР(A2;…);A2)'}</span>
            <span style={{ width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', background: 'var(--color-bg-card)', color: 'var(--color-purple-text)' }}><Copy size={10} /></span>
          </span>
        ))}
      </div>
    )
    case 'tip': return <Callout tone="accent" icon={<Lightbulb size={12} />} title="Подсказка" />
    case 'warn': return <Callout tone="warn" icon={<AlertTriangle size={12} />} title="Внимание" />
    case 'errors': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <T size={13} w={700}>Типичные ошибки</T>
        <div style={CARD}>
          {[0, 1].map(i => (
            <span key={i} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-red-text)' }}><XCircle size={11} /><Bar w="72%" /></span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-green-text)' }}><CheckCircle2 size={11} /><Bar w="86%" /></span>
            </span>
          ))}
        </div>
      </span>
    )
    case 'check': return (
      <div style={{ ...CARD, flexDirection: 'row', alignItems: 'center' }}>
        <Tile tone="muted"><Eye size={12} /></Tile>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><T>Проверка себя</T><T size={9.5} w={400} color="var(--color-text-3)">Сначала решите сами</T></span>
        <span style={{ marginLeft: 'auto' }}><Pill>Показать <ChevronDown size={9} /></Pill></span>
      </div>
    )
    case 'after': return (
      <div style={{ ...CARD, flexDirection: 'row', alignItems: 'center' }}>
        <Tile tone="muted"><Lock size={12} /></Tile>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><T>Разбор после сдачи</T><T size={9.5} w={400} color="var(--color-text-3)">Откроется, когда сдадите работу</T></span>
      </div>
    )
    case 'fast': return (
      <div style={{ ...CARD, flexDirection: 'row', alignItems: 'center' }}>
        <Tile tone="accent"><Sparkles size={12} /></Tile>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><T>Быстрее с ИИ</T><T size={9.5} w={400} color="var(--color-text-3)">Разбор и промпт</T></span>
        <span style={{ marginLeft: 'auto' }}><Pill>Открыть <ChevronDown size={9} /></Pill></span>
      </div>
    )
    case 'prompt': return (
      <div style={CARD}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Tile tone="accent"><Sparkles size={12} /></Tile><T>Промпт для ИИ</T>
          <span style={{ marginLeft: 'auto' }}><Pill><Copy size={9} /> Копировать</Pill></span>
        </span>
        <span style={{ padding: '7px 8px', borderRadius: 7, background: 'var(--color-bg-3)' }}><Lines ws={['100%', '92%', '54%']} /></span>
      </div>
    )
    case 'image': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 7, alignItems: 'center' }}>
        <span style={{ width: '100%', height: 84, borderRadius: 10, background: '#fff', border: '1px solid var(--color-border-soft)', display: 'grid', placeItems: 'center', color: '#B8B8C2' }}><ImageIcon size={20} /></span>
        <Bar w="60%" />
      </span>
    )
    case 'model': return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 7, alignItems: 'center' }}>
        <span style={{ width: '100%', height: 84, borderRadius: 10, background: 'var(--color-bg-3)', border: '1px solid var(--color-border-soft)', display: 'grid', placeItems: 'center', color: 'var(--color-text-3)' }}><Atom size={22} /></span>
        <Bar w="50%" />
      </span>
    )
    default: return <Lines ws={['100%', '80%']} />
  }
}

export default function KonspektBlockPreview({ tpl }: { tpl: BlockTemplate }) {
  const t = useT()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-text)' }}>{t(tpl.label)}</span>
        <span style={{ fontSize: 10.5, color: 'var(--color-muted)' }}>{t('Так увидит ученик')}</span>
      </span>
      <div style={{ padding: 12, borderRadius: 12, background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)' }}>
        <Mock id={tpl.id} />
      </div>
    </div>
  )
}
