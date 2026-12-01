// iskra-course-card — карточка ссылки на курс для мессенджеров.
// Работает на VPS (iskra-study.ru), Node 22 + @resvg/resvg-js. Слушает
// 127.0.0.1:8788; nginx проксирует на неё /c/<токен> и /og/c/<токен>.png
// (docs/infra/course-card/nginx.conf). Логика — card.mjs, установка —
// docs/infra/setup-course-card.sh.
//
//   GET /c/<токен>          HTML с og-тегами, затем переход на /#/c/<токен>
//   GET /og/c/<токен>.png   картинка 1200×630
//   GET /health

import http from 'node:http'
import { TOKEN, loadInfo, png, cardHtml, originOf } from './card.mjs'

const PORT = Number(process.env.PORT || 8788)
const HOST = process.env.HOST || '127.0.0.1'
// Кэш: данные ссылки (краулеры приходят пачкой) и готовые картинки.
const INFO_TTL = 60_000
const PNG_TTL = 300_000
const MAX_ENTRIES = 200
const infoCache = new Map()
const pngCache = new Map()

function remember(map, key, value, ttl) {
  if (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value)
  map.set(key, { value, until: Date.now() + ttl })
}
function recall(map, key) {
  const hit = map.get(key)
  if (!hit) return undefined
  if (hit.until < Date.now()) { map.delete(key); return undefined }
  return hit.value
}

async function info(token) {
  const cached = recall(infoCache, token)
  if (cached) return cached
  const fresh = await loadInfo(token)
  // Закрытую ссылку не держим долго: учитель может включить её заново.
  remember(infoCache, token, fresh, fresh.state === 'open' ? INFO_TTL : 15_000)
  return fresh
}

export async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const send = (status, type, body, cache = 'no-store') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' })
    res.end(body)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'method not allowed')
  if (path === '/health') return send(200, 'text/plain', 'ok')

  const page = /^\/c\/([A-Za-z0-9]{10,40})\/?$/.exec(path)
  const image = /^\/og\/c\/([A-Za-z0-9]{10,40})\.png$/.exec(path)
  if (!page && !image) return send(404, 'text/plain', 'not found')
  const token = (page ?? image)[1]
  if (!TOKEN.test(token)) return send(404, 'text/plain', 'not found')

  const data = await info(token)
  const open = data.state === 'open' && !!data.title
  const cache = open ? 'public, max-age=300' : 'public, max-age=60'
  if (image) {
    try {
      const key = `${token}:${JSON.stringify([data.state, data.title, data.author, data.lessons, data.cover_tone, data.category])}`
      let body = recall(pngCache, key)
      if (!body) { body = Buffer.from(png(data)); remember(pngCache, key, body, PNG_TTL) }
      return send(200, 'image/png', body, cache)
    } catch (e) {
      console.error('card render failed', e)
      return send(500, 'text/plain', 'card render failed')
    }
  }
  return send(200, 'text/html; charset=utf-8', cardHtml(data, token, originOf(req.headers)), cache)
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  http.createServer((req, res) => {
    handle(req, res).catch(e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end() })
  }).listen(PORT, HOST, () => console.log(`iskra-course-card on ${HOST}:${PORT}`))
}
