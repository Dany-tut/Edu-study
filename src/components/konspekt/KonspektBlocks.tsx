// ─────────────────────────────────────────────────────────────────────────────
// Блоки конспекта (Figma «Искра», стр. 31 «Конспект — система форматирования»).
//
// Абзац урока разбирает lib/konspekt.ts, здесь — только вид. Язык карточек тот
// же, что у «Проверки себя» (AnswerReveal) и «Вопроса по уроку»: поверхность
// bg-2, рамка border-soft, радиус 16, тон — ТОЛЬКО в плитке-значке слева (как
// Alert), без заливки карточки и без полосы слева (ui-rules AI-01).
//
// Текст внутри блоков рисует вызывающий (`rt`) — тем же путём, что обычный
// абзац: Prose с типографикой и формулами или GlossedText с разбором слов.
// Все размеры в em от кегля конспекта: растут с «Крупным текстом».
// ─────────────────────────────────────────────────────────────────────────────
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import type { KBlock, CalloutTone, StoryKind } from '../../lib/konspekt'
import { headingId } from '../../lib/konspekt'
import { FormulaCard, useCopy } from '../Prose'
import { CopyCheckIcon } from '../icons/CopyCheckIcon'
import OpticalText from '../OpticalText'
import { useAccountingFileLinks } from '../AccountingFileLinks'
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, Clock, Flame, Lightbulb, Quote, ScrollText, Sparkles, XCircle } from '../icons/appIcons'
import { useT } from '../../lib/i18n'

/** Нарисовать текст абзаца (строками, с разбором слов, формулами). */
export type RenderText = (text: string, key: string, style?: CSSProperties) => ReactNode

const CARD: CSSProperties = {
  borderRadius: 16, border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-2)',
}
const TONE: Record<CalloutTone, { soft: string; ink: string; Icon: typeof Lightbulb }> = {
  tip:    { soft: 'var(--color-accent-soft)', ink: 'var(--color-accent)',      Icon: Lightbulb },
  warn:   { soft: 'var(--color-yellow-soft)', ink: 'var(--color-yellow-text)', Icon: AlertTriangle },
  danger: { soft: 'var(--color-red-soft)',    ink: 'var(--color-red-text)',    Icon: AlertCircle },
}

// Тон — только в плитке (AI-01): справка — янтарь, факт — акцент, продвинутым — зелёный.
const STORY_TONE: Record<StoryKind, { soft: string; ink: string; Icon: typeof Lightbulb }> = {
  history: { soft: 'var(--color-amber-soft)',  ink: 'var(--color-amber-text)', Icon: ScrollText },
  fact:    { soft: 'var(--color-accent-soft)', ink: 'var(--color-accent)',     Icon: Lightbulb },
  pro:     { soft: 'var(--color-green-soft)',  ink: 'var(--color-green-text)', Icon: Flame },
}

function Tile({ soft, ink, children }: { soft: string; ink: string; children: ReactNode }) {
  return (
    <span aria-hidden style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      width: '2em', height: '2em', borderRadius: '0.625em', background: soft, color: ink,
    }}>{children}</span>
  )
}

/** «Лука Пачоли» → «ЛП»; одно слово (компания) — две первые буквы. */
const initials = (name: string) => { const w = name.replace(/[«»"]/g, '').split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? '').slice(0, 2)).toUpperCase() }

const SMALL: CSSProperties = { fontSize: '0.9375em', lineHeight: 1.55 }

function Blocks({ blocks, rt, k }: { blocks: KBlock[]; rt: RenderText; k: string }) {
  return <>{blocks.map((b, i) => <Block key={`${k}-${i}`} b={b} rt={rt} k={`${k}-${i}`} />)}</>
}

function Block({ b, rt, k, anchor }: { b: KBlock; rt: RenderText; k: string; anchor?: string }) {
  const t = useT()
  const accounting = useAccountingFileLinks()
  const [open, setOpen] = useState(false)
  switch (b.k) {
    case 'hero':
      return (
        <div className="k-hero" style={{ display: 'flex', flexDirection: 'column', gap: '0.375em' }}>
          <span style={{ fontSize: '0.8125em', fontWeight: 600, lineHeight: 1.35, color: 'var(--color-accent)' }}>{b.eyebrow}</span>
          {rt(b.text, k, { fontSize: '1.375em', lineHeight: 1.36, fontWeight: 700 })}
        </div>
      )
    case 'meta':
      return (
        <div className="k-meta">
          <span style={{ fontSize: '0.8125em', fontWeight: 600, lineHeight: 1.85, color: 'var(--color-text-3)' }}><span style={{ whiteSpace: 'pre-line' }}>{b.label.replace(/\u2028/g, '\n')}</span></span>
          {rt(b.text, k, SMALL)}
        </div>
      )
    case 'h2':
      return <h2 id={anchor} className="k-h2" style={{ margin: '0.6em 0 0', fontSize: '1.25em', lineHeight: 1.4, fontWeight: 700, color: 'var(--color-text)' }}><span style={{ whiteSpace: 'pre-line' }}>{b.text.replace(/\u2028/g, '\n')}</span></h2>
    case 'h3':
      return <h3 id={anchor} className="k-h3" style={{ margin: '0.25em 0 0', fontSize: '1em', lineHeight: 1.5, fontWeight: 650, color: 'var(--color-text)' }}><span style={{ whiteSpace: 'pre-line' }}>{b.text.replace(/\u2028/g, '\n')}</span></h3>
    case 'text':
      return <>{rt(b.text, k)}</>
    case 'quote':
      return (
        <figure className="k-quote" style={{ ...CARD, margin: 0, padding: '1em 1.25em', display: 'flex', flexDirection: 'column', gap: '0.5em' }}>
          <Quote size="1.25em" style={{ color: 'var(--color-accent)' }} />
          {rt(b.text, k, { fontSize: '1.25em', lineHeight: 1.5, fontWeight: 600 })}
        </figure>
      )
    case 'formula':
      return <FormulaCard rows={b.en ? [{ tag: 'RU', code: b.code }, { tag: 'EN', code: b.en }] : [{ code: b.code }]} />
    case 'steps':
      return (
        <ol className="k-steps" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '1em' }}>
          {b.items.map((it, i) => (
            <li key={i} style={{ display: 'flex', gap: '0.75em', alignItems: 'flex-start', lineHeight: accounting ? 1.6 : undefined }}>
              <span aria-hidden style={{
                // Keep the original 1.625 × 0.8125 diameter, but measure 1lh in body-text units.
                flexShrink: 0, width: accounting ? '1.3203125em' : '1.625em', height: accounting ? '1.3203125em' : '1.625em', borderRadius: '50%',
                marginTop: accounting ? 'max(0px, calc((1lh - 1.3203125em) / 2))' : '0.0625em',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'var(--color-accent-soft)', color: 'var(--color-purple-text)', fontSize: accounting ? '1em' : '0.8125em', fontWeight: 700,
              }}>{accounting
                ? <OpticalText alignment="ink" style={{ fontSize: '0.8125em' }}>{i + 1}</OpticalText>
                : <span style={{ fontSize: '1em' }}>{i + 1}</span>}</span>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.625em' }}>
                <span className="sr-only">{t('Шаг')} {i + 1}. </span>
                {rt(it.text, `${k}-s${i}`)}
                <Blocks blocks={it.extra} rt={rt} k={`${k}-s${i}`} />
              </div>
            </li>
          ))}
        </ol>
      )
    case 'errors':
      return (
        <div className="k-errors" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {b.items.map((it, i) => (
            <div key={i} style={{ ...CARD, padding: '0.75em 0.875em', display: 'flex', flexDirection: 'column', gap: '0.375em' }}>
              <div style={{ display: 'flex', gap: '0.625em', alignItems: 'flex-start' }}>
                <XCircle size="1.125em" style={{ flexShrink: 0, marginTop: '0.2em', color: 'var(--color-red-text)' }} aria-label={t('Ошибка')} />
                <div style={{ flex: 1, minWidth: 0 }}>{rt(it.bad, `${k}-b${i}`, SMALL)}</div>
              </div>
              {it.fix && (
                <div style={{ display: 'flex', gap: '0.625em', alignItems: 'flex-start' }}>
                  <CheckCircle2 size="1.125em" style={{ flexShrink: 0, marginTop: '0.2em', color: 'var(--color-green-text)' }} aria-label={t('Исправление')} />
                  <div style={{ flex: 1, minWidth: 0 }}>{rt(it.fix, `${k}-f${i}`, { ...SMALL, color: 'var(--color-text-2)' })}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )
    case 'callout': {
      const tone = TONE[b.tone]
      return (
        <div className="k-callout" style={{ ...CARD, padding: '0.875em 1em', display: 'flex', gap: '0.75em', alignItems: 'flex-start' }}>
          <Tile soft={tone.soft} ink={tone.ink}><tone.Icon size="1.125em" /></Tile>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.5em', paddingTop: '0.25em' }}>
            <span style={{ fontSize: '0.9375em', fontWeight: 650, lineHeight: 1.45, color: 'var(--color-text)' }}><span style={{ whiteSpace: 'pre-line' }}>{b.title.replace(/\u2028/g, '\n')}</span></span>
            <Blocks blocks={b.body} rt={(x, kk, st) => rt(x, kk, { ...SMALL, color: 'var(--color-text-2)', ...st })} k={k} />
          </div>
        </div>
      )
    }
    case 'story': {
      const tone = STORY_TONE[b.kind]
      return (
        <div className={`k-story k-story-${b.kind}`} style={{ ...CARD, padding: '0.75em 0.875em 0.875em', display: 'flex', flexDirection: 'column', gap: '0.625em' }}>
          <div style={{ display: 'flex', gap: '0.75em', alignItems: 'center' }}>
            <Tile soft={tone.soft} ink={tone.ink}><tone.Icon size="1.125em" /></Tile>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.125em' }}>
              <span style={{ fontSize: '0.8125em', lineHeight: 1.35, color: 'var(--color-text-3)' }}>{b.over}</span>
              {b.title && <span style={{ fontSize: '1em', fontWeight: 650, lineHeight: 1.4, color: 'var(--color-text)' }}>{b.title}</span>}
            </div>
          </div>
          {b.who.length > 0 && (
            <div className="k-story-who" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5em' }}>
              {b.who.map((p, i) => (
                // Плашка «кто»: роль может занять 2–3 строки на телефоне, поэтому не
                // «таблетка» (999 срезала бы текст скруглением), а радиус по высоте строки.
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.625em', padding: '0.5em 0.875em 0.5em 0.5em', borderRadius: '1.125em', background: 'var(--color-bg-3)', minWidth: 0, maxWidth: '100%' }}>
                  <span aria-hidden style={{ flexShrink: 0, width: '1.75em', height: '1.75em', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: tone.soft, color: tone.ink, fontSize: '0.6875em', fontWeight: 700 }}>
                    <span style={{ fontSize: '1em' }}>{initials(p.name)}</span>
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ fontSize: '0.8125em', fontWeight: 600, lineHeight: 1.35, color: 'var(--color-text)' }}>{p.name}</span>
                    {p.role && <span style={{ fontSize: '0.75em', lineHeight: 1.35, color: 'var(--color-text-3)' }}>{p.role}</span>}
                  </span>
                </span>
              ))}
            </div>
          )}
          <Blocks blocks={b.body} rt={(x, kk, st) => rt(x, kk, { ...SMALL, color: 'var(--color-text-2)', ...st })} k={k} />
          {b.solution && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5em' }}>
              <button
                type="button" data-hover="layer" aria-expanded={open} onClick={() => setOpen(v => !v)}
                className="flex items-center flex-shrink-0 cursor-pointer"
                style={{ alignSelf: 'flex-start', gap: '0.25em', height: '2em', padding: '0 0.75em', borderRadius: 999, border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-card)', fontFamily: 'inherit', fontSize: '0.8125em', fontWeight: 600, color: 'var(--color-text)' }}
              >
                <OpticalText as="iskra-button-label">{open ? t('Скрыть решение') : t('Показать решение')}</OpticalText>
                <ChevronDown size="1.15em" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease', color: 'var(--color-text-3)' }} />
              </button>
              {open && <Blocks blocks={b.solution} rt={(x, kk, st) => rt(x, kk, { ...SMALL, ...st })} k={`${k}-sol`} />}
            </div>
          )}
        </div>
      )
    }
    case 'savings': {
      const fmt = (m: number) => `≈${String(m).replace('.', ',')} мин`
      const max = Math.max(...b.rows.map(r => r.min), 1)
      const isAi = (l: string) => /ИИ/.test(l)
      const pair = b.rows.length === 2
      const saved = pair ? Math.round((b.rows[0].min - b.rows[1].min) * 10) / 10 : 0
      return (
        <div className={`k-savings${pair ? ' is-pair' : ''}`} style={{ ...CARD, padding: '0.75em 0.875em 0.875em', display: 'flex', flexDirection: 'column', gap: '0.75em' }}>
          <div style={{ display: 'flex', gap: '0.75em', alignItems: 'center' }}>
            <Tile soft="var(--color-green-soft)" ink="var(--color-green-text)"><Clock size="1.125em" /></Tile>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.125em' }}>
              <span style={{ fontSize: '0.8125em', lineHeight: 1.35, color: 'var(--color-text-3)' }}>{b.over}</span>
              {b.title && <span style={{ fontSize: '1em', fontWeight: 650, lineHeight: 1.4, color: 'var(--color-text)' }}>{b.title}</span>}
            </div>
          </div>
          {pair ? (
            // B — «было → стало»: два числа крупно и плашка экономии.
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5em 1em' }}>
              {b.rows.map((r, i) => (
                <Fragment key={i}>
                  {i === 1 && <ArrowRight size="1.25em" style={{ color: 'var(--color-text-3)' }} aria-hidden />}
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '1.75em', fontWeight: 700, lineHeight: 1.15, color: i === 1 ? 'var(--color-green-text)' : 'var(--color-text-3)' }}>{fmt(r.min)}</span>
                    <span style={{ fontSize: '0.8125em', lineHeight: 1.35, color: 'var(--color-text-3)' }}>{r.label}{r.note ? ` · ${r.note}` : ''}</span>
                  </span>
                </Fragment>
              ))}
              {saved > 0 && <span style={{ padding: '0.25em 0.75em', borderRadius: 999, background: 'var(--color-green-soft)', color: 'var(--color-green-text)', fontSize: '0.8125em', fontWeight: 650 }}>{t('экономия')} {fmt(saved)}</span>}
            </div>
          ) : (
            // A — полосы: длина = время, у ИИ — акцент.
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625em' }}>
              {b.rows.map((r, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '0.3125em' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75em' }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: '0.875em', lineHeight: 1.4 }}>
                      <span style={{ fontWeight: 650, color: 'var(--color-text)' }}>{r.label}</span>
                      {r.note && <span style={{ color: 'var(--color-text-3)' }}> · {r.note}</span>}
                    </span>
                    <span style={{ flexShrink: 0, fontSize: '0.875em', fontWeight: 650, color: isAi(r.label) ? 'var(--color-green-text)' : 'var(--color-text)' }}>{fmt(r.min)}</span>
                  </div>
                  <div style={{ height: '0.5em', borderRadius: 999, background: 'var(--color-bg-3)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(3, (100 * r.min) / max)}%`, height: '100%', borderRadius: 999, background: isAi(r.label) ? 'var(--color-accent)' : i === 0 ? 'var(--color-text-4)' : 'color-mix(in srgb, var(--color-accent) 55%, transparent)' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          <Blocks blocks={b.body} rt={(x, kk, st) => rt(x, kk, { ...SMALL, color: 'var(--color-text-2)', ...st })} k={k} />
        </div>
      )
    }
    case 'prompt':
      return <PromptCard text={b.text} note={b.note} rt={rt} k={k} />
    case 'details':
      return (
        <div className="k-details" style={{ ...CARD, overflow: 'hidden' }}>
          <button
            type="button" data-hover="layer" aria-expanded={open} onClick={() => setOpen(v => !v)}
            className="flex items-center w-full text-left"
            style={{ flexWrap: 'wrap', rowGap: '0.375em', gap: '0.75em', padding: '0.75em 0.875em', border: 0, borderRadius: 0, background: 'transparent', fontFamily: 'inherit', fontSize: 'inherit', cursor: 'pointer', color: 'var(--color-text)' }}
          >
            <Tile soft="var(--color-accent-soft)" ink="var(--color-accent)"><Sparkles size="1.0625em" /></Tile>
            <span style={{ flex: 1, minWidth: 0, fontSize: '0.875em', fontWeight: 600, lineHeight: 1.35 }}><span style={{ whiteSpace: 'pre-line' }}>{b.title.replace(/\u2028/g, '\n')}</span></span>
            <span className="flex items-center flex-shrink-0" style={{
              gap: '0.25em', height: '2em', padding: '0 0.75em', borderRadius: 999,
              border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-card)', fontSize: '0.8125em', fontWeight: 600,
            }}>
              <OpticalText as="iskra-button-label">{open ? t('Скрыть') : t('Открыть')}</OpticalText>
              <ChevronDown size="1.15em" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease', color: 'var(--color-text-3)' }} />
            </span>
            {/* C — плашка экономии (Figma стр. 42): своей строкой под заголовком, по левому краю
                текста — на телефоне рядом с кнопкой ей не хватает места. */}
            {b.save && (
              <span style={{ flexBasis: '100%', display: 'flex', paddingLeft: '2.75em' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375em', padding: '0.1875em 0.625em 0.1875em 0.5em', borderRadius: '0.75em', background: 'var(--color-green-soft)', color: 'var(--color-green-text)', fontSize: '0.75em', fontWeight: 650, lineHeight: 1.35 }}>
                  <Clock size="1.1em" style={{ flexShrink: 0 }} aria-hidden />{b.save}
                </span>
              </span>
            )}
          </button>
          {open && (
            <div style={{ padding: '0.75em 0.875em 0.875em', borderTop: '1px solid var(--color-border-soft)', display: 'flex', flexDirection: 'column', gap: '0.5em' }}>
              <Blocks blocks={b.body} rt={(x, kk, st) => rt(x, kk, { ...SMALL, ...st })} k={k} />
            </div>
          )}
        </div>
      )
  }
}

/** «Промпт для ИИ»: карточка, текст обычным шрифтом, кнопка «Копировать». */
function PromptCard({ text, note, rt, k }: { text: string; note: string; rt: RenderText; k: string }) {
  const t = useT()
  const { copied, copy } = useCopy(text)
  return (
    <div className="k-prompt" style={{ ...CARD, padding: '0.75em 0.875em 0.875em', display: 'flex', flexDirection: 'column', gap: '0.625em' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75em' }}>
        <Tile soft="var(--color-accent-soft)" ink="var(--color-accent)"><Sparkles size="1.0625em" /></Tile>
        <span style={{ flex: 1, minWidth: 0, fontSize: '0.875em', fontWeight: 600, lineHeight: 1.35 }}>{t('Промпт для ИИ')}</span>
        <button
          type="button" data-hover="layer" onClick={copy}
          className="flex items-center flex-shrink-0 cursor-pointer"
          style={{
            gap: '0.375em', height: '2em', padding: '0 0.75em', borderRadius: 999, fontFamily: 'inherit', fontSize: '0.8125em', fontWeight: 600,
            border: '1px solid var(--color-border-soft)', background: 'var(--color-bg-card)',
            color: 'var(--color-text)',
          }}
          aria-label={copied ? t('Скопировано') : t('Копировать')}
        >
          <span className="cc-btn" style={{ display: 'flex', color: copied ? 'var(--color-green-text)' : 'var(--color-accent)' }}><CopyCheckIcon done={copied} size="1.15em" /></span>
          <OpticalText as="iskra-button-label">{t('Копировать')}</OpticalText>
        </button>
      </div>
      <div style={{ padding: '0.625em 0.75em', borderRadius: '0.625em', background: 'var(--color-bg-3)', fontSize: '0.9375em', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }}>{text.replace(/\u2028/g, '\n')}</div>
      {note && rt(note, `${k}-n`, { fontSize: '0.8125em', lineHeight: 1.45, color: 'var(--color-text-3)' })}
    </div>
  )
}

/** Смысловой блок из абзаца с жирным началом (Figma стр. 45): A — заголовок
 *  над абзацем, B — карточка с номером. Заголовок — якорь оглавления. */
export function KonspektLeadSection({ pid, title, body, subs = [], style, n, rt }: { pid: string; title: string; body: string; subs?: { title: string; body: string }[]; style: 'headings' | 'cards'; n?: number; rt: RenderText }) {
  const anchor = headingId(pid, 0)
  const subParts = subs.map((x, j) => (
    <div key={j} style={{ display: 'flex', flexDirection: 'column', gap: '0.25em', marginTop: '0.5em' }}>
      <h4 id={headingId(pid, j + 1)} style={{ margin: 0, fontSize: '1.03125em', lineHeight: 1.4, fontWeight: 700, color: 'var(--color-text)' }}>{x.title}</h4>
      {rt(x.body, `${pid}-ls${j}`, style === 'cards' ? { fontSize: '0.96875em' } : undefined)}
    </div>
  ))
  if (style === 'cards') return (
    <section className="k-lead k-lead-card" style={{ ...CARD, padding: '0.875em 1.125em 1em', display: 'flex', flexDirection: 'column', gap: '0.5em' }}>
      <h3 id={anchor} style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.625em', fontSize: '1.0625em', lineHeight: 1.4, fontWeight: 700, color: 'var(--color-text)' }}>
        {n != null && <span aria-hidden style={{ flex: 'none', display: 'grid', placeItems: 'center', width: '1.625em', height: '1.625em', borderRadius: '0.5em', background: 'var(--color-accent-soft)', color: 'var(--color-accent)', fontSize: '0.75em', fontWeight: 700 }}>{n}</span>}
        <span>{title}</span>
      </h3>
      {body && rt(body, `${pid}-lb`, { fontSize: '0.96875em' })}
      {subParts}
    </section>
  )
  return (
    <section className="k-lead" style={{ display: 'flex', flexDirection: 'column', gap: '0.375em', marginTop: '0.5em' }}>
      <h3 id={anchor} style={{ margin: 0, fontSize: '1.1875em', lineHeight: 1.35, fontWeight: 700, color: 'var(--color-text)' }}>{title}</h3>
      {body && rt(body, `${pid}-lb`)}
      {subParts}
    </section>
  )
}

/** Абзац конспекта, разобранный на блоки. Заголовки получают якорь для оглавления. */
export default function KonspektPara({ pid, blocks, rt }: { pid: string; blocks: KBlock[]; rt: RenderText }) {
  return <>{blocks.map((b, i) => <Block key={i} b={b} rt={rt} k={`${pid}-${i}`} anchor={b.k === 'h2' || b.k === 'h3' ? headingId(pid, i) : undefined} />)}</>
}
