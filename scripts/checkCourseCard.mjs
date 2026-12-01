// Проверка карточки ссылки на курс (api/course-card.js): og-теги, картинка
// 1200×630 с кириллицей, нейтральная карточка закрытой ссылки, перенос
// длинных названий, защита от чужого X-Iskra-Host.
//   node scripts/checkCourseCard.mjs
import assert from 'node:assert/strict'

process.env.SUPABASE_PUBLISHABLE_KEY = 'test-key'
const { default: handler, wrapTitle, plural } = await import('../api/course-card.js')

const TOKEN = 'sOAyE1J2dTuGSfqy'
const open = { state: 'open', title: 'Бухгалтерия: Excel, 1С и закон на практике', subtitle: 'Для практикующих бухгалтеров', author: 'Наталья', lessons: 335, cover_tone: 'green', category: 'accounting' }
let current = open
globalThis.fetch = async () => ({ ok: true, json: async () => current })

function call(url, headers = {}) {
  return new Promise(resolve => {
    const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v }, end(body) { resolve({ status: this.statusCode, headers: this.headers, body }) } }
    handler({ url, headers }, res)
  })
}
const meta = (html, prop) => new RegExp(`(?:property|name)="${prop}" content="([^"]*)"`).exec(html)?.[1]

// HTML открытой ссылки
let r = await call(`/api/course-card?token=${TOKEN}`, { 'x-iskra-host': 'iskra-study.ru' })
assert.equal(r.status, 200); assert.match(r.headers['Content-Type'], /text\/html/)
assert.match(meta(r.body, 'og:title'), /Бухгалтерия: Excel, 1С и закон на практике/)
assert.match(meta(r.body, 'og:description'), /Наталья · 335 уроков · бесплатно/)
assert.equal(meta(r.body, 'og:image'), `https://iskra-study.ru/og/c/${TOKEN}.png`)
assert.equal(meta(r.body, 'twitter:card'), 'summary_large_image')
assert.equal(meta(r.body, 'og:image:width'), '1200'); assert.equal(meta(r.body, 'og:image:height'), '630')
assert.match(r.body, new RegExp(`location.replace\\("/#/c/${TOKEN}"\\)`)); assert.match(r.body, /http-equiv="refresh"/)
assert.match(r.headers['Cache-Control'], /s-maxage=300/)

// Чужой заголовок хоста не попадает в og:image
r = await call(`/api/course-card?token=${TOKEN}`, { 'x-iskra-host': 'evil.example', 'x-forwarded-host': 'evil.example' })
assert.equal(meta(r.body, 'og:image'), `https://edu-study-app.vercel.app/og/c/${TOKEN}.png`)

// Название с разметкой экранируется
current = { ...open, title: 'Курс <script>alert(1)</script> "x"' }
r = await call(`/api/course-card?token=${TOKEN}`)
assert.ok(!r.body.includes('<script>alert'), 'title is escaped')
current = open

// Картинка: PNG 1200×630
r = await call(`/api/course-card?token=${TOKEN}&img=1`)
assert.equal(r.status, 200); assert.equal(r.headers['Content-Type'], 'image/png')
assert.deepEqual([...Buffer.from(r.body).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG signature')
assert.equal(Buffer.from(r.body).readUInt32BE(16), 1200); assert.equal(Buffer.from(r.body).readUInt32BE(20), 630)
assert.ok(r.body.length > 30_000, 'image has content (text rendered)')

// Закрытая / неизвестная ссылка — нейтральная карточка
for (const state of ['closed', 'expired', 'full', 'not_found']) {
  current = { state, title: 'Секретное название' }
  r = await call(`/api/course-card?token=${TOKEN}`)
  assert.match(meta(r.body, 'og:title'), /Запись закрыта/, state)
  assert.ok(!r.body.includes('Секретное название'), `${state}: no title leak`)
  assert.match(r.headers['Cache-Control'], /s-maxage=60/)
}
current = { state: 'open', title: 'Курс' }
r = await call('/api/course-card?token=bad'); assert.match(meta(r.body, 'og:title'), /Запись закрыта/)

// Перенос длинного названия, склонение
const lines = wrapTitle('Бухгалтерия: Excel, 1С и закон на практике для главных бухгалтеров группы компаний и производства', 66, 1040, 4)
assert.ok(lines.length <= 4 && lines.every(l => l.length <= 28), JSON.stringify(lines))
assert.equal(plural(1, 'урок', 'урока', 'уроков'), 'урок'); assert.equal(plural(335, 'урок', 'урока', 'уроков'), 'уроков'); assert.equal(plural(22, 'урок', 'урока', 'уроков'), 'урока')

console.log('PASS: og tags, host allowlist, escaping, 1200×630 PNG, neutral closed card, title wrap')
