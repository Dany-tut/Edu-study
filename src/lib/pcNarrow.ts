import { useEffect, useState } from 'react'
import { PLATFORM } from './platform'
import { useIsDesktop } from './useIsDesktop'

// ─────────────────────────────────────────────────────────────────────────────
// ПК в узком окне (пол-экрана рядом с Pages, Split View на Mac, 320–1023 px).
//
// Версию выбирает устройство, раскладку — ширина (docs/platforms.md). Раньше
// всё уже 1024 считалось телефоном: учитель получал мобильное приложение с
// нижней панелью, а Конструктор оставался десктопным без шапки и сжимал центр.
// Теперь ПК остаётся ПК в любом окне: десктопные экраны, наведение, Escape, а
// разделы и действия экрана переезжают в капсулу справа — как на iPad
// (утверждённый концепт: Figma «Искра», стр. 52, вариант C).
//
// Ступени ширины (стр. 52, блок 6):
//   xs   < 440    капсула свёрнута, материалы значками
//   sm   440–759  одна колонка, боковые панели — шторками из капсулы
//   md   760–899  + список уроков колонкой
//   lg   900–1023 список шире
//   desk ≥ 1024   как раньше: верхняя панель, все колонки
// ─────────────────────────────────────────────────────────────────────────────

export type WidthTier = 'xs' | 'sm' | 'md' | 'lg' | 'desk'

/** Компьютер (не айфон, не айпад, не Android) — не зависит от ширины.
 *  Плюс страховка: у ПК есть мышь или тачпад. Телефон с непривычным UA
 *  (HarmonyOS без «Android» и т. п.) детектится как 'pc', но точного указателя
 *  у него нет — он остаётся в мобильном приложении, как раньше. */
export const IS_PC = PLATFORM === 'pc'
  && (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(any-pointer: fine)').matches
    // DEV-ONLY: ?pc=1 в превью — панель уже 768 px эмулирует тач, проверку указателя пропускаем.
    || (!!import.meta.env?.DEV && /[?&]pc=1(?:&|$)/.test(window.location.search)))

/** ПК, окно уже 1024: десктопные экраны + капсула справа вместо топбара. */
export function usePcNarrow(): boolean {
  const desktop = useIsDesktop()
  return IS_PC && !desktop
}

/** Капсула справа: айпад в любой ориентации или ПК в узком окне. */
export function useRailShell(): boolean {
  const pcNarrow = usePcNarrow()
  return PLATFORM === 'ipad' || pcNarrow
}

function tierOf(w: number): WidthTier {
  if (w >= 1024) return 'desk'
  if (w >= 900) return 'lg'
  if (w >= 760) return 'md'
  if (w >= 440) return 'sm'
  return 'xs'
}

const QUERIES = ['(min-width: 440px)', '(min-width: 760px)', '(min-width: 900px)', '(min-width: 1024px)']

/** Ступень ширины окна; меняется только на порогах, а не на каждый пиксель. */
export function useWidthTier(): WidthTier {
  const [tier, setTier] = useState<WidthTier>(() => typeof window === 'undefined' ? 'desk' : tierOf(window.innerWidth))
  useEffect(() => {
    const update = () => setTier(tierOf(window.innerWidth))
    const lists = QUERIES.map(q => window.matchMedia(q))
    lists.forEach(mq => mq.addEventListener('change', update))
    update()
    return () => lists.forEach(mq => mq.removeEventListener('change', update))
  }, [])
  return tier
}
