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

const FLAKES = Array.from({ length: 30 }, (_, i) => ({
  left: rnd(i, 1) * 100,
  y: rnd(i, 2) * 100,
  size: Math.round(4 + rnd(i, 3) * 6),
  dur: 11 + rnd(i, 4) * 10,
  delay: -rnd(i, 5) * 21,
  drift: Math.round((rnd(i, 6) - 0.5) * 70),
  o: 0.5 + rnd(i, 7) * 0.45,
}))

/** Редкие хлопья поверх страницы. Не ловят клики и стоят под шапкой сайта. */
export function NySnow() {
  return (
    <div aria-hidden className="lpny-snow">
      {FLAKES.map((f, i) => (
        <i key={i} style={{
          left: `${f.left}%`, width: f.size, height: f.size, opacity: f.o,
          animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`,
          '--lpny-y': `${f.y}%`, '--lpny-drift': `${f.drift}px`,
        } as CSSProperties} />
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

// ── первый экран: гирлянда, сугроб и наклейки на снегу ──────────────────

export function NyHeroDecor() {
  return (
    <>
      <Garland />
      <div aria-hidden className="lpny-ground">
        <svg className="lpny-drift" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <defs>
            <linearGradient id="lpny-near" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.55" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lpny-far" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#E2DBFF" />
              <stop offset="1" stopColor="#E2DBFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path fill="url(#lpny-far)" d="M0 46 C160 6 330 14 520 40 C700 64 860 18 1040 22 C1200 26 1330 52 1440 30 V120 H0 Z" />
          <path fill="url(#lpny-near)" d="M0 70 C140 40 300 78 470 62 C650 44 800 84 980 66 C1150 50 1300 36 1440 62 V120 H0 Z" />
        </svg>
        <img src={img('firs')} alt="" className="lpny-st lpny-st--firs" />
        <img src={img('snowman-lab')} alt="" className="lpny-st lpny-st--snowman" />
        <img src={img('sled')} alt="" className="lpny-st lpny-st--sled" />
        <img src={img('gifts')} alt="" className="lpny-st lpny-st--gifts" />
      </div>
    </>
  )
}

// ── колпак Огонька ──────────────────────────────────────────────────────

/** Колпак сидит на кончике пламени. Размеры и место — в долях картинки Огонька
 *  (ogonek-wave.webp), поэтому колпак держится на месте при любом размере. */
export function NyHat() {
  return (
    <svg aria-hidden className="lpny-hat" viewBox="0 0 140 120">
      <defs>
        <linearGradient id="lpny-hat-red" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#FF7A7A" />
          <stop offset="0.45" stopColor="#F0364F" />
          <stop offset="1" stopColor="#B8173A" />
        </linearGradient>
        <linearGradient id="lpny-hat-fur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#DCD3FF" />
        </linearGradient>
        <radialGradient id="lpny-hat-pom" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#D6CCFF" />
        </radialGradient>
      </defs>
      {/* колпак: широкое основание, кончик заваливается вправо */}
      <path fill="url(#lpny-hat-red)" d="M22 88 C24 50 46 12 84 12 C106 12 122 28 124 50 C116 46 108 46 102 50 C100 40 92 36 86 40 C98 54 106 70 108 88 Z" />
      {/* блик */}
      <path fill="#fff" opacity="0.28" d="M38 70 C40 46 54 26 74 20 C58 30 48 48 46 72 Z" />
      {/* помпон */}
      <circle cx="114" cy="58" r="13" fill="url(#lpny-hat-pom)" />
      {/* меховая опушка */}
      <rect x="10" y="78" width="110" height="26" rx="13" fill="url(#lpny-hat-fur)" />
    </svg>
  )
}
