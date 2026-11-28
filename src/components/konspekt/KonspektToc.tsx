// ─────────────────────────────────────────────────────────────────────────────
// Оглавление урока справа от конспекта (ПК ≥ 1280, вариант A — выбор Дани
// 28.11.2026, Figma стр. 31). Пункты — заголовки разделов конспекта; текущий
// раздел подсвечен по мере чтения. Колонка липкая, своей прокрутки нет —
// пунктов немного, поэтому фейды не нужны. Вид — рельс с полоской
// (по мотивам Grokipedia, выбор Дани 29.11, Figma стр. 33).
// ─────────────────────────────────────────────────────────────────────────────
import { Fragment, useEffect, useState } from 'react'
import { useT } from '../../lib/i18n'
import type { TocItem } from '../../lib/konspekt'

/** Текущий раздел конспекта: последний заголовок, ушедший к верху экрана. */
export function useActiveHeading(items: { id: string }[]) {
  const [active, setActive] = useState<string | null>(items[0]?.id ?? null)
  const key = items.map(i => i.id).join('|')
  useEffect(() => {
    const els = key.split('|').map(id => document.getElementById(id)).filter((e): e is HTMLElement => !!e)
    if (!els.length) return
    let raf = 0
    const update = () => {
      raf = 0
      // Линия «текущего» — чуть ниже места, куда встаёт заголовок по клику
      // (scroll-margin 96/128): иначе после перехода к короткому разделу
      // отметка перескакивала на следующий заголовок в верхней трети экрана.
      const line = Math.min(window.innerHeight / 3, 168)
      let cur: string | null = els[0].id
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id
      setActive(cur)
    }
    // Прокрутка бывает и у окна, и у мобильного контейнера — слушаем захватом.
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    update()
    return () => { document.removeEventListener('scroll', onScroll, { capture: true }); if (raf) cancelAnimationFrame(raf) }
  }, [key])
  return [active, setActive] as const
}

/** Перейти к разделу конспекта. Без smooth: в части вебвью плавная прокрутка
 *  молча не срабатывает (memory: invisible-in-dark). */
export function goToHeading(id: string) {
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}

export default function KonspektToc({ items }: { items: TocItem[] }) {
  const t = useT()
  // Следим и за разделами, и за подразделами: текущим считается самый нижний
  // заголовок, ушедший к верху экрана, — он может быть подразделом.
  const flat = items.flatMap(it => [it, ...(it.subs ?? [])])
  const [active, setActive] = useActiveHeading(flat)
  const section = items.find(it => it.id === active || it.subs?.some(s => s.id === active))

  const row = (id: string, text: string, sub: boolean, path = false) => {
    const on = id === active
    return (
      <button
        key={id}
        type="button"
        data-hover="layer"
        aria-current={on ? 'location' : undefined}
        className={`k-toc-item${sub ? ' is-sub' : ''}${on ? ' is-on' : path ? ' is-path' : ''}`}
        onClick={() => { goToHeading(id); setActive(id) }}
      >
        {text}
      </button>
    )
  }

  return (
    <nav className="konspekt-toc" aria-label={t('В уроке')}>
      <span style={{ padding: '0 0 10px', fontSize: 12, fontWeight: 600, lineHeight: 1.35, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--color-text-3)' }}>
        {t('В уроке')}
      </span>
      <div className="k-toc-rail">
        {items.map(it => (
          <Fragment key={it.id}>
            {row(it.id, it.text, false, it === section)}
            {/* Подразделы — только у раздела, который сейчас читают. */}
            {it === section && it.subs?.map(s => row(s.id, s.text, true))}
          </Fragment>
        ))}
      </div>
    </nav>
  )
}
