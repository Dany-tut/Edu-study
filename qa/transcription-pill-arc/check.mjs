import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const css = readFileSync('src/index.css', 'utf8')
const tokens = [css.match(/:root\s*\{[^}]+\}/)?.[0], css.match(/\[data-theme="dark"\]\s*\{[^}]+\}/)?.[0]].filter(Boolean).join('\n')
const mock = {
  i18n: 'export const useT=()=>s=>s, useTc=()=>s=>s',
  localTranscription: 'export const localRequest=()=>{}',
  LocalTranscription: 'export const useTranscriptionOwner=()=>null',
  teacherStore: 'export const useTeacher=s=>s({})',
  dashboardStore: 'export const useDashboard=s=>s({topPillW:Number(new URLSearchParams(location.search).get("width"))||320})',
  useHomework: 'export const useHomework=()=>({homework:[]})',
  useScheduleToday: 'export const useScheduleToday=()=>({schedule:[]})',
  teacherSchedule: 'export const scheduleHasEnded=()=>false, todayMsk=()=>2026-12-11',
  useGroups: 'export const useJournalPending=()=>0',
  teacherNav: 'export const openCourseByShortRefs=()=>{}, openLessonInCourseEditor=()=>{}',
  utils: 'export const mskToVietnam=()=>{}, getContrastColor=()=>"#fff"',
  notificationsStore: 'export const useNotificationsStore=s=>s({notifications:[]}), followNotifAction=()=>{}',
}
const server = await createServer({
  configFile: false, cacheDir: join(tmpdir(), 'iskra-pill-arc-vite'),
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime','react/jsx-dev-runtime','framer-motion','lucide-react'] },
  server: { host: '127.0.0.1', port: 5273, strictPort: true, watch: null },
  plugins: [{
    name: 'pill-fixture', enforce: 'pre',
    resolveId(source) {
      const key = source.split('/').at(-1)
      if (Object.hasOwn(mock, key)) return '\0pill:' + key
    },
    load(id) { if (id.startsWith('\0pill:')) return mock[id.slice(6)] },
    configureServer(vite) {
      vite.middlewares.use('/fixture', (_request, response) => {
        response.setHeader('Content-Type', 'text/html')
        response.end(`<!doctype html><html lang="ru"><style>${tokens}
          body{background:var(--color-bg);font:15px system-ui} *{box-sizing:border-box}
          </style><div id="root"></div><script type="module" src="/qa/transcription-pill-arc/stand.tsx"></script></html>`)
      })
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({channel:'chrome'})
  for (const width of [260, 320]) for (const theme of ['light','dark']) {
    const page = await browser.newPage({reducedMotion:'reduce'})
    page.setDefaultTimeout(7000)
    const errors=[]
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
    await page.goto('http://127.0.0.1:5273/fixture?width=' + width)
    await page.evaluate(theme => { document.documentElement.dataset.theme=theme }, theme)
    const pill=page.locator('[data-fluid-pill]')
    const meter=pill.getByRole('progressbar',{name:/^Расшифровка/})
    const ring=pill.locator('.tqw-island-arc')
    await meter.waitFor()
    const first=await meter.boundingBox()
    for (const value of [0, 8, 68, 99]) {
      await page.getByRole('button',{name:String(value),exact:true}).click()
      assert.equal(await meter.getAttribute('aria-valuenow'),String(value))
      assert.equal(await meter.innerText(),value+'%')
      assert.equal(await ring.locator('circle').last().evaluate(el=>el.style.strokeDasharray.replaceAll(',','')),value+' 100')
      assert.deepEqual(await meter.boundingBox(),first)
      assert.equal(await pill.locator('.tqw-island-indeterminate, [style*="bottom: 6px"][style*="height: 2px"]').count(),0)
    }
    await page.getByRole('button',{name:'68',exact:true}).click()
    await pill.screenshot({path:join(tmpdir(),`iskra-pill-arc-${width}-${theme}.png`)})
    for (const name of ['unknown','queued']) {
      await page.getByRole('button',{name,exact:true}).click()
      assert.equal(await meter.count(),0)
      assert.equal(await ring.count(),0)
      assert.equal(await pill.locator('.tqw-island-indeterminate, [style*="bottom: 6px"][style*="height: 2px"]').count(),0)
    }
    await page.getByRole('button',{name:'68',exact:true}).click()
    await pill.click({position:{x:100,y:24}})
    await ring.waitFor({state:'hidden'})
    assert.equal(await pill.locator('.tqw-prog i').evaluate(el=>el.style.width),'68%')
    await page.getByRole('button',{name:'68',exact:true}).click()
    await ring.waitFor({state:'visible'})
    assert.deepEqual(errors,[])
    await page.close()
    console.log('PASS',width,theme)
  }
} finally {
  await browser?.close()
  await server.close()
}
