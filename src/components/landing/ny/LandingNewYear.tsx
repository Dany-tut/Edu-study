// Новогоднее оформление сайта — ОТДЕЛЬНЫЙ БЛОК. Всё праздничное живёт в этой
// папке (вёрстка здесь, стили в landing-ny.css) и включается одним условием —
// useLandingNewYear() (lib/landingSeason.ts, часть `landing` сезона «Новый год»
// в админке). Секции сайта о празднике не знают: первый экран получает флаг
// newYear и ставит готовые слои, остальное красит класс .lpny на корне страницы.
// Убрать оформление насовсем = удалить папку ny и три места, где стоит newYear.

import { useMemo, type CSSProperties } from 'react'
import './landing-ny.css'

/** Картинки общие с новогодней темой кабинета: public/season/new-year. */
const img = (name: string) => `/season/new-year/${name}.webp`

/** Детерминированный «случай»: раскладка одна и та же на каждом рендере. */
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

// ── снег по всей странице ───────────────────────────────────────────────

/** Три плана глубины: дальний — мелкая медленная крупа, средний — хлопья,
 *  ближний — редкие крупные снежинки-звёздочки, слегка не в фокусе. Каждая
 *  падает и при этом покачивается из стороны в сторону в своём ритме. */
type Flake = { layer: 'far' | 'mid' | 'near'; left: number; y: number; size: number; dur: number; delay: number; sway: number; swayDur: number; o: number }
const layer = (name: Flake['layer'], count: number, salt: number, size: [number, number], dur: [number, number], sway: number, o: [number, number]): Flake[] =>
  Array.from({ length: count }, (_, i) => ({
    layer: name,
    left: rnd(i, salt + 1) * 100,
    y: rnd(i, salt + 2) * 100,
    size: Math.round(size[0] + rnd(i, salt + 3) * (size[1] - size[0])),
    dur: dur[0] + rnd(i, salt + 4) * (dur[1] - dur[0]),
    delay: -rnd(i, salt + 5) * dur[1],
    sway: Math.round((0.5 + rnd(i, salt + 6) * 0.5) * sway) * (rnd(i, salt + 8) > 0.5 ? 1 : -1),
    swayDur: 3.2 + rnd(i, salt + 7) * 3.4,
    o: o[0] + rnd(i, salt + 9) * (o[1] - o[0]),
  }))
const FLAKES: Flake[] = [
  ...layer('far', 26, 10, [3, 5], [18, 28], 14, [0.45, 0.8]),
  ...layer('mid', 18, 30, [6, 9], [12, 18], 26, [0.6, 0.95]),
  ...layer('near', 9, 50, [16, 26], [9, 13], 40, [0.7, 0.95]),
]

/** Снег поверх страницы. Не ловит клики и стоит под шапкой сайта. */
export function NySnow() {
  return (
    <div aria-hidden className="lpny-snow">
      {FLAKES.map((f, i) => (
        <i key={i} className={`lpny-snow__${f.layer}`} style={{
          left: `${f.left}%`, width: f.size, height: f.size, opacity: f.o,
          animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`,
          '--lpny-y': `${f.y}%`, '--lpny-sway': `${f.sway}px`, '--lpny-sway-dur': `${f.swayDur}s`,
        } as CSSProperties}><b>{f.layer === 'near' && (
          <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.9" strokeLinecap="round">
            <path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M12 5.2 9.6 3.4M12 5.2l2.4-1.8M12 18.8l-2.4 1.8M12 18.8l2.4 1.8M6.1 8.6 5.7 5.6M6.1 8.6 3.3 9.8M17.9 15.4l.4 3M17.9 15.4l2.8-1.2M6.1 15.4l-.4 3M6.1 15.4 3.3 14.2M17.9 8.6l.4-3M17.9 8.6l2.8 1.2" />
          </svg>
        )}</b></i>
      ))}
    </div>
  )
}

// ── гирлянда под шапкой ─────────────────────────────────────────────────

const BULB_COLORS = ['#FFC93C', '#FF5FA2', '#5FD98A', '#5FB8FF', '#FF8A3D', '#B48CFF']
/** Провес — 132 px; лента шире любого экрана и стоит по центру, поэтому густота
 *  лампочек одна и та же на телефоне и на широком мониторе. */
const SWAG = 132
const SWAGS = 30
const SAG = 44

function Garland() {
  const { path, bulbs } = useMemo(() => {
    let d = `M0 4`
    const out: { x: number; y: number; c: string; delay: number }[] = []
    for (let s = 0; s < SWAGS; s++) {
      const x0 = s * SWAG
      d += ` Q${x0 + SWAG / 2} ${SAG} ${x0 + SWAG} 4`
      ;[0.2, 0.5, 0.8].forEach((t, k) => {
        const n = s * 3 + k
        out.push({ x: x0 + SWAG * t, y: 4 + 2 * (SAG - 4) * t * (1 - t), c: BULB_COLORS[n % BULB_COLORS.length], delay: (n % 6) * 0.35 })
      })
    }
    return { path: d, bulbs: out }
  }, [])
  const width = SWAG * SWAGS
  return (
    <div aria-hidden className="lpny-garland">
      <div className="lpny-garland__strip" style={{ width }}>
        <svg width={width} height={48} viewBox={`0 0 ${width} 48`}><path d={path} /></svg>
        {bulbs.map((b, i) => (
          <i key={i} style={{ left: b.x, top: b.y, '--lpny-bulb': b.c, animationDelay: `${b.delay}s` } as CSSProperties} />
        ))}
      </div>
    </div>
  )
}

// ── первый экран: гирлянда и зимняя сцена внизу ─────────────────────────

/** Картинки сцены — 3D в стиле Огонька (исходники: design/new-year-2027/landing). */
const scene = (name: string) => `/season/new-year/landing/${name}.webp`

export function NyHeroDecor() {
  return (
    <>
      <Garland />
      <div aria-hidden className="lpny-ground">
        <svg className="lpny-drift" viewBox="0 0 1440 220" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lpny-far" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#DCD4FF" />
              <stop offset="1" stopColor="#DCD4FF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lpny-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#EFEBFF" />
              <stop offset="0.7" stopColor="#EFEBFF" />
              <stop offset="1" stopColor="#EFEBFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lpny-near" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.6" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path fill="url(#lpny-far)" d="M0 70 C140 20 300 24 470 62 C640 98 800 30 980 34 C1160 38 1310 80 1440 44 V220 H0 Z" />
          <path fill="url(#lpny-mid)" d="M0 112 C120 74 270 70 430 104 C600 138 760 92 930 100 C1110 108 1280 70 1440 98 V220 H0 Z" />
          <path fill="url(#lpny-near)" d="M0 150 C150 118 310 152 480 138 C660 122 810 158 990 142 C1160 128 1310 114 1440 140 V220 H0 Z" />
        </svg>
        <img src={scene('tree')} alt="" className="lpny-sc lpny-sc--tree" />
        <img src={scene('snowman')} alt="" className="lpny-sc lpny-sc--snowman" />
        <img src={scene('deer')} alt="" className="lpny-sc lpny-sc--deer" />
        <img src={scene('sleigh')} alt="" className="lpny-sc lpny-sc--sleigh" />
      </div>
    </>
  )
}

// ── новогодний Огонёк ───────────────────────────────────────────────────

/** Огонёк в колпаке и шарфе с бенгальским огнём — вместо обычного на первом
 *  экране. Искры на кончике бенгальского огня живые: место задано в долях
 *  картинки, поэтому держатся на месте при любом размере. */
export function NyOgonek() {
  return (
    <div className="lpny-og">
      <img src={scene('og')} alt="" draggable={false} decoding="async" />
      <span aria-hidden className="lpny-sparkler"><i /><i /><i /></span>
    </div>
  )
}
