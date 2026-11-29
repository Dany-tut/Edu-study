const { webkit, chromium } = require('../../node_modules/playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')

const engine = process.env.QA_ENGINE || 'webkit'
const runner = engine === 'chromium' ? chromium : webkit
const executablePath = engine === 'chromium'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/Users/dany/.codex/iskra-qa/browser-cache/webkit-2370/pw_run.sh'

;(async () => {
  const browser = await runner.launch({ headless: true, executablePath })
  const results = []
  try {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      await page.clock.install()
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
      await page.goto(`http://127.0.0.1:18787/qa/editor-hint/?theme=${theme}`)
      const editor = page.locator('.ProseMirror')
      await editor.click({ position: { x: 100, y: 30 } })
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
      const trigger = page.locator('.kx-inline-anchor button').first()
      await trigger.waitFor()

      // Escape while the pointer remains on the opening block: no stationary reopen.
      await trigger.hover()
      await page.clock.runFor(300)
      await page.locator('.bim').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('.bim').waitFor({ state: 'detached' })
      await page.clock.runFor(650)
      assert.equal(await page.locator('.bim').count(), 0, `${engine}/${theme}: reopened under stationary pointer`)

      // Leaving, closing, and returning must open on the first genuine 300 ms hover.
      await page.mouse.move(10, 10)
      await trigger.hover()
      await page.clock.runFor(650)
      await page.locator('.bim').waitFor()
      await page.mouse.move(10, 10)
      await page.keyboard.press('Escape')
      await page.locator('.bim').waitFor({ state: 'detached' })
      await page.clock.runFor(650)
      assert.equal(await page.locator('.bim').count(), 0)

      await trigger.hover()
      await page.clock.runFor(650)
      await page.locator('.bim').waitFor()
      results.push({ engine, theme, stationaryClose: 'stays closed 650ms', leaveReturn: 'first hover opens at 300ms', status: 'PASS' })
      console.log('PASS close/reopen', engine, theme)
      await page.close()
    }
  } finally {
    await browser.close()
    fs.writeFileSync(`docs/qa/block-gallery-single-column-20261129/reopen-${engine}.json`, JSON.stringify(results, null, 2))
  }
})().catch(error => { console.error(error); process.exit(1) })
