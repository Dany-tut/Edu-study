import { createServer } from 'vite'
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const css = readFileSync('src/index.css', 'utf8')
const tokens = [css.match(/:root\s*\{[^}]+\}/)?.[0], css.match(/\[data-theme="dark"\]\s*\{[^}]+\}/)?.[0]].filter(Boolean).join('\n')
const server = await createServer({
  configFile: false,
  cacheDir: join(tmpdir(), 'iskra-teacher-tg-vite'),
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'framer-motion', 'zustand', '@capacitor/core'] },
  server: { host: '127.0.0.1', port: 5271, strictPort: true, watch: null },
  plugins: [{
    name: 'readiness-fixture',
    enforce: 'pre',
    configureServer(vite) {
      vite.middlewares.use('/fixture', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end(`<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1">
          <style>${tokens}*{box-sizing:border-box}body{margin:0;background:var(--color-bg);color:var(--color-text);font:14px system-ui}
          button,a{font:inherit}button{background:none;border:0}.no-scrollbar{scrollbar-width:none}</style>
          <div id="root"></div><script type="module" src="/qa/teacher-telegram-panel/stand.tsx"></script></html>`)
      })
    },
    resolveId(id, importer) {
      if (/\/i18n$/.test(id)) return '\0fixture-i18n'
      if (id.endsWith('/supabase')) return '\0fixture-rpc'
      if (!importer?.includes('TeacherLessonReadiness.tsx')) return
      if (/\/(teacherStore|teacherNav|teacherTz)$/.test(id)) return '\0fixture-teacher'
    },
    load(id) {
      if (id === '\0fixture-i18n') return 'export const t=x=>x, tc=x=>x, useT=()=>t, useTc=()=>tc'
      if (id === '\0fixture-teacher') return 'export const useTeacher=()=>()=>{}, useTeacherTz=()=> "Europe/Moscow", openLessonInCourseEditor=()=>true'
      if (id === '\0fixture-rpc') return `
        const probe = window.fixture = { connected: true, stop: 0, connect: 0, failStop: false, failConnect: false }
        export const SUPABASE_URL='https://example.invalid', SUPABASE_KEY=''
        export const supabase = {
          async rpc(name, options) {
            if (name === 'teacher_lesson_telegram_status') return {data:probe.connected}
            if (name === 'teacher_lesson_telegram_stop') {
              probe.stop++
              if(probe.failStop) return {error:true}
              probe.connected=false
              return {}
            }
            const day=options.p_tomorrow?'tomorrow':'today'
            return {data:Array.from({length:8},(_,i)=>({schedule_id:day+i,starts_at:'2026-12-11T16:00:00Z',title:day+' '+(i+1)}))}
          },
          functions:{ async invoke() {
            probe.connect++
            return probe.failConnect ? {error:true} : {data:{url:'https://t.me/iskra_fixture_bot?start=t_0123456789abcdef0123456789abcdef'}}
          } }
        }`
    },
  }],
})
await server.listen()
const browsers = {
  desktop: await chromium.launch({ channel: 'chrome' }),
  ios: await webkit.launch(),
}
try {
  for (const [name, browser, viewport, userAgent] of [
    ['pc', 'desktop', {width: 1440, height: 900}],
    ['pc-small', 'desktop', {width: 360, height: 440}],
    ['iphone', 'ios', {width: 402, height: 874}, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'],
    ['ipad', 'ios', {width: 820, height: 1180}, 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'],
    ['android', 'desktop', {width: 412, height: 915}, 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'],
  ]) for (const theme of ['light', 'dark']) {
    const page = await browsers[browser].newPage({ viewport, userAgent, hasTouch: !!userAgent, isMobile: !!userAgent })
    const errors = []
    page.setDefaultTimeout(7000)
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
    page.on('response', response => { if (response.status() >= 400) console.error(response.status(), response.url()) })
    await page.goto('http://127.0.0.1:5271/fixture')
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme)
    const trigger = page.getByRole('button', {name:'Сводки в Telegram подключены', exact:true})
    const lesson = page.getByRole('button', {name:/today 1/})
    const panel = page.getByRole('dialog', {name:'Сводки в Telegram'})
    const geometry = () => page.locator('.teacher-preparation-feed').evaluate(el => {
      const {x,y,width,height} = el.getBoundingClientRect()
      return [x,y,width,height,el.scrollTop,el.scrollHeight]
    })
    await lesson.waitFor()
    const base = await geometry()
    const sample = page.evaluate(async expected => {
      for (let frame = 0; frame < 28; frame++) {
        await new Promise(requestAnimationFrame)
        const el = document.querySelector('.teacher-preparation-feed')
        const {x,y,width,height} = el.getBoundingClientRect()
        if (String([x,y,width,height,el.scrollTop,el.scrollHeight]) !== String(expected)) return false
      }
      return true
    }, base)
    await trigger.click()
    await panel.waitFor()
    assert(await sample)
    assert.deepEqual(await geometry(),base)
    await page.screenshot({path: join(tmpdir(), `teacher-telegram-panel-${name}-${theme}.png`)})
    await panel.getByRole('button',{name:'Отключить сводки'}).click()
    assert.equal(await page.evaluate(() => window.fixture.stop),0)
    await panel.getByRole('button',{name:'Отмена'}).click()
    await panel.getByRole('button',{name:'Отключить сводки'}).click()
    await page.evaluate(() => window.fixture.failStop=true)
    await panel.getByRole('button',{name:'Отключить',exact:true}).click()
    await panel.getByRole('alert').waitFor()
    await page.evaluate(() => window.fixture.failStop=false)
    await panel.getByRole('button',{name:'Отключить',exact:true}).click()
    await panel.getByText('Не подключено',{exact:true}).waitFor()
    await page.evaluate(() => window.fixture.failConnect=true)
    await panel.getByRole('button',{name:'Подключить',exact:true}).click()
    await panel.getByRole('alert').waitFor()
    await page.evaluate(() => window.fixture.failConnect=false)
    await panel.getByRole('button',{name:'Повторить',exact:true}).click()
    assert.match(await panel.getByRole('link',{name:'Открыть Telegram'}).getAttribute('href'), /^https:\/\/t\.me\/iskra_fixture_bot\?start=t_/)
    await page.keyboard.press('Escape')
    await panel.waitFor({state:'hidden'})
    assert.deepEqual(await geometry(),base)
    await page.getByRole('button',{name:'Завтра',exact:true}).click()
    await page.getByRole('button',{name:/tomorrow 1/}).waitFor()
    assert.deepEqual(errors,[])
    await page.close()
    console.log(name,theme,'no shift, connection retry, disconnect confirmation, Escape, day change')
  }
} finally {
  await Promise.all(Object.values(browsers).map(browser => browser.close()))
  await server.close()
}
