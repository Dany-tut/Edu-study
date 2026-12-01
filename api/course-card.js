// Карточка ссылки на курс для мессенджеров: /c/<token>.
//
// Часть адреса после «#» до сервера не доходит, поэтому /#/c/<token> у всех
// ссылок даёт одно превью. Короткая ссылка без «#» попадает сюда (rewrite в
// vercel.json): отдаём страницу с og-тегами (название курса, автор, число
// уроков, картинка 1200×630) и сразу уводим человека на /#/c/<token>.
//   GET /c/<token>            → HTML (api/course-card?token=…)
//   GET /og/c/<token>.png     → картинка (api/course-card?token=…&img=1)
// Данные — публичная RPC course_link_info (anon, ничего лишнего не раскрывает).
// Закрытая, истёкшая или неизвестная ссылка — нейтральная карточка «запись
// закрыта». РФ-зеркало iskra-study.ru проксирует /c/ и /og/c/ сюда
// (docs/infra/course-link-card-nginx.md), заголовок X-Iskra-Host несёт домен.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'

const HOSTS = new Set(['iskra-study.ru', 'www.iskra-study.ru', 'edu-study-app.vercel.app'])
const DEFAULT_HOST = 'edu-study-app.vercel.app'
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://igsdwvwiqnozgwczzycx.supabase.co'
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || ''
const TOKEN = /^[A-Za-z0-9]{10,40}$/

const TONES = {
  green: ['#2FA862', '#1C6B4A'], blue: ['#5A9BF0', '#1F4FB8'], coral: ['#F58A6E', '#C2405A'],
  amber: ['#FFC94D', '#E0762E'], violet: ['#9D8BFF', '#5A47D6'], teal: ['#5AD4C5', '#13887A'],
  graphite: ['#6E6C7E', '#2E2D38'],
}
const TONE_BY_CATEGORY = {
  accounting: 'green', data: 'amber', it: 'blue', business: 'graphite', design: 'coral',
  languages: 'coral', exams: 'violet', science: 'teal', self: 'violet', other: 'graphite',
}

// new URL(…, import.meta.url) Vercel трассирует и кладёт шрифт в функцию
// (блок functions.includeFiles в vercel.json формата services не принимается).
const FONT_URL = new URL('./_assets/Inter-Bold.otf', import.meta.url)
function fontFile() { return fileURLToPath(FONT_URL) }

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
}

/** Перенос названия по словам под ширину строки (Inter Bold ≈ 0.6 em на знак). */
export function wrapTitle(title, size, maxWidth, maxLines) {
  const perLine = Math.max(8, Math.floor(maxWidth / (size * 0.6)))
  const words = String(title).split(/\s+/).filter(Boolean)
  const lines = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (next.length <= perLine || !cur) cur = next
    else { lines.push(cur); cur = w }
  }
  if (cur) lines.push(cur)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = kept[maxLines - 1].slice(0, Math.max(1, perLine - 1)).replace(/[\s,.;:—-]+$/, '') + '…'
    return kept
  }
  return lines
}

async function loadInfo(token) {
  if (!TOKEN.test(token) || !SUPABASE_KEY) return { state: 'not_found' }
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/course_link_info`, {
      method: 'POST', signal: ctrl.signal,
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token }),
    })
    clearTimeout(timer)
    if (!res.ok) return { state: 'not_found' }
    const data = await res.json()
    return data && typeof data === 'object' ? data : { state: 'not_found' }
  } catch { return { state: 'not_found' } }
}

function cardText(info) {
  if (info.state !== 'open' || !info.title) {
    return {
      open: false,
      title: 'Запись закрыта',
      description: 'Ссылка на курс в Искре больше не принимает новых учеников. Напишите автору курса.',
    }
  }
  const lessons = Number(info.lessons) || 0
  const parts = [`Автор — ${info.author || 'Искра'}`]
  if (lessons) parts.push(`${lessons} ${plural(lessons, 'урок', 'урока', 'уроков')}`)
  parts.push('бесплатно')
  const sub = String(info.subtitle || '').trim()
  return { open: true, title: String(info.title), description: [parts.join(' · '), sub].filter(Boolean).join('. ') }
}

export function cardSvg(info) {
  const t = cardText(info)
  const [c1, c2] = t.open
    ? TONES[info.cover_tone] || TONES[TONE_BY_CATEGORY[info.category] || 'violet']
    : ['#8C8AA0', '#4B4960']
  const size = t.title.length > 70 ? 56 : t.title.length > 40 ? 66 : 78
  const lines = wrapTitle(t.title, size, 1040, 4)
  const lineH = Math.round(size * 1.16)
  const startY = 330 - Math.round(((lines.length - 1) * lineH) / 2)
  const tspans = lines.map((l, i) => `<tspan x="80" y="${startY + i * lineH}">${esc(l)}</tspan>`).join('')
  const foot = t.open
    ? [`Автор — ${info.author || 'Искра'}`, Number(info.lessons) ? `${info.lessons} ${plural(Number(info.lessons), 'урок', 'урока', 'уроков')}` : '', 'бесплатно'].filter(Boolean).join('  ·  ')
    : 'Напишите автору курса'
  const badge = t.open ? 'Вас пригласили на курс' : 'Ссылка на курс'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/>
<circle cx="1080" cy="-20" r="260" fill="#fff" fill-opacity="0.08"/><circle cx="1180" cy="620" r="200" fill="#fff" fill-opacity="0.08"/>
<circle cx="96" cy="86" r="18" fill="#fff"/><text x="128" y="98" font-family="Inter" font-weight="700" font-size="34" fill="#fff">Искра</text>
<rect x="80" y="150" width="${badge.length * 15 + 40}" height="46" rx="23" fill="#fff" fill-opacity="0.92"/>
<text x="100" y="182" font-family="Inter" font-weight="700" font-size="24" fill="#1E1E24">${esc(badge)}</text>
<text font-family="Inter" font-weight="700" font-size="${size}" fill="#fff">${tspans}</text>
<text x="80" y="570" font-family="Inter" font-weight="700" font-size="30" fill="#fff" fill-opacity="0.92">${esc(foot)}</text>
</svg>`
}

function png(info) {
  const resvg = new Resvg(cardSvg(info), {
    fitTo: { mode: 'width', value: 1200 },
    font: { fontFiles: [fontFile()], loadSystemFonts: false, defaultFontFamily: 'Inter' },
  })
  return resvg.render().asPng()
}

function originOf(req) {
  const h = String(req.headers['x-iskra-host'] || req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase().split(',')[0].trim()
  return `https://${HOSTS.has(h) ? h : DEFAULT_HOST}`
}

export function cardHtml(info, token, origin) {
  const t = cardText(info)
  const target = `/#/c/${token}`
  const url = `${origin}/c/${token}`
  const image = `${origin}/og/c/${token}.png`
  const title = `${t.title}${t.open ? ' — запись на курс' : ''} · Искра`
  return `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(t.description)}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Искра">
<meta property="og:locale" content="ru_RU">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(t.description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(t.description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)})</script>
</head><body style="font-family:-apple-system,Arial,sans-serif;padding:24px"><a href="${esc(target)}">${esc(t.open ? 'Открыть курс' : 'Искра')}</a></body></html>`
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const token = String(url.searchParams.get('token') || '').replace(/\.png$/i, '')
  const info = await loadInfo(token)
  const open = info.state === 'open' && !!info.title
  // Живая ссылка кэшируется на 5 минут, закрытая — на минуту (быстро откроется заново).
  const cache = open ? 'public, s-maxage=300, stale-while-revalidate=3600' : 'public, s-maxage=60, stale-while-revalidate=300'
  if (url.searchParams.get('img')) {
    try {
      const body = png(info)
      res.statusCode = 200
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', cache)
      res.end(Buffer.from(body))
    } catch {
      res.statusCode = 500
      res.setHeader('Cache-Control', 'no-store')
      res.end('card render failed')
    }
    return
  }
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', cache)
  res.end(cardHtml(info, TOKEN.test(token) ? token : '', originOf(req)))
}
