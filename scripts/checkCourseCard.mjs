// Проверка службы карточки ссылки на курс (docs/infra/course-card): og-теги,
// картинка 1200×630 с кириллицей, нейтральная карточка закрытой ссылки,
// перенос длинных названий, защита от чужого X-Iskra-Host, кэш, маршруты.
//   node scripts/checkCourseCard.mjs
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.SUPABASE_ANON_KEY = 'test-key'
const { wrapTitle, plural } = await import('../docs/infra/course-card/card.mjs')
const { handle } = await import('../docs/infra/course-card/server.mjs')

const TOKEN = 'sOAyE1J2dTuGSfqy'
const open = { state: 'open', title: 'Бухгалтерия: Excel, 1С и закон на практике', subtitle: 'Для практикующих бухгалтеров', author: 'Наталья', lessons: 335, cover_tone: 'green', category: 'accounting' }
let current = open
let rpcCalls = 0
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  if (String(url).includes('/rest/v1/rpc/course_link_info')) { rpcCalls++; return { ok: true, json: async () => current } }
  return realFetch(url, init)
}

const server = http.createServer((req, res) => { handle(req, res).catch(e => { res.statusCode = 500; res.end(String(e)) }) })
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
const get = async (path, headers = {}) => {
  const r = await realFetch(base + path, { headers })
  return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), body: Buffer.from(await r.arrayBuffer()) }
}
const text = r => r.body.toString('utf8')
const meta = (html, prop) => new RegExp(`(?:property|name)="${prop}" content="([^"]*)"`).exec(html)?.[1]
// Кэш служба держит по токену: для разных состояний берём разные токены.
let n = 0
const tok = () => `tok${String(++n).padStart(10, '0')}`

try {
  // HTML открытой ссылки
  let t = tok()
  let r = await get(`/c/${t}`, { 'x-iskra-host': 'iskra-study.ru' })
  assert.equal(r.status, 200); assert.match(r.type, /text\/html/)
  assert.match(meta(text(r), 'og:title'), /Бухгалтерия: Excel, 1С и закон на практике/)
  assert.match(meta(text(r), 'og:description'), /Наталья · 335 уроков · бесплатно/)
  assert.equal(meta(text(r), 'og:image'), `https://iskra-study.ru/og/c/${t}.png`)
  assert.equal(meta(text(r), 'twitter:card'), 'summary_large_image')
  assert.equal(meta(text(r), 'og:image:width'), '1200'); assert.equal(meta(text(r), 'og:image:height'), '630')
  assert.match(text(r), new RegExp(`location.replace\\("/#/c/${t}"\\)`)); assert.match(text(r), /http-equiv="refresh"/)
  assert.match(r.cache, /max-age=300/)

  // Кэш данных: повторный запрос не ходит в базу
  const before = rpcCalls
  await get(`/c/${t}`); await get(`/og/c/${t}.png`)
  assert.equal(rpcCalls, before, 'info cached')

  // Чужой заголовок хоста не попадает в og:image; без заголовка — основной домен
  r = await get(`/c/${tok()}`, { 'x-iskra-host': 'evil.example' })
  assert.match(meta(text(r), 'og:image'), /^https:\/\/iskra-study\.ru\/og\/c\//)

  // Название с разметкой экранируется
  current = { ...open, title: 'Курс <script>alert(1)</script> "x"' }
  r = await get(`/c/${tok()}`)
  assert.ok(!text(r).includes('<script>alert'), 'title is escaped')
  current = open

  // Картинка: PNG 1200×630
  t = tok()
  r = await get(`/og/c/${t}.png`)
  assert.equal(r.status, 200); assert.equal(r.type, 'image/png')
  assert.deepEqual([...r.body.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG signature')
  assert.equal(r.body.readUInt32BE(16), 1200); assert.equal(r.body.readUInt32BE(20), 630)
  assert.ok(r.body.length > 30_000, 'image has content (text rendered)')

  // Закрытая / неизвестная ссылка — нейтральная карточка без названия
  for (const state of ['closed', 'expired', 'full', 'not_found']) {
    current = { state, title: 'Секретное название' }
    r = await get(`/c/${tok()}`)
    assert.match(meta(text(r), 'og:title'), /Запись закрыта/, state)
    assert.ok(!text(r).includes('Секретное название'), `${state}: no title leak`)
    assert.match(r.cache, /max-age=60/)
  }
  current = open

  // Маршруты: только /c/<токен>, /og/c/<токен>.png, /health
  assert.equal((await get('/health')).status, 200)
  assert.equal((await get('/c/short')).status, 404)
  assert.equal((await get('/og/c/abcdefghij12.jpg')).status, 404)
  assert.equal((await get('/other')).status, 404)
  assert.equal((await realFetch(base + `/c/${tok()}`, { method: 'POST' })).status, 405)

  // Перенос длинного названия, склонение
  const lines = wrapTitle('Бухгалтерия: Excel, 1С и закон на практике для главных бухгалтеров группы компаний и производства', 66, 1040, 4)
  assert.ok(lines.length <= 4 && lines.every(l => l.length <= 28), JSON.stringify(lines))
  assert.equal(plural(1, 'урок', 'урока', 'уроков'), 'урок'); assert.equal(plural(335, 'урок', 'урока', 'уроков'), 'уроков'); assert.equal(plural(22, 'урок', 'урока', 'уроков'), 'урока')

  console.log('PASS: course card service — og tags, host allowlist, escaping, cache, 1200×630 PNG, neutral closed card, routes, title wrap')
} finally { server.close() }
