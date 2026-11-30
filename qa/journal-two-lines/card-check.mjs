import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 })
    page.setDefaultTimeout(18000)
    const writes = []
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.hostname === '127.0.0.1') return route.continue()
      if (url.pathname.endsWith('/teacher_journal_save_fast')) {
        writes.push(route.request().postDataJSON())
        return route.fulfill({ status: 204, body: '' })
      }
      return route.fulfill({ json: [] })
    })
    await page.goto('http://127.0.0.1:5397/qa/journal-two-lines/?card&theme=' + theme, { waitUntil: 'domcontentloaded', timeout: 45000 })
    await page.getByRole('button', { name: /Посещаемость/ }).first().click()
    const frame = page.locator('.js-matrix-scroll')
    await frame.evaluate(el => { el.scrollLeft = 0 })
    await page.waitForFunction(() => !document.querySelector('.js-matrix-viewport')?.dataset.edges?.split(' ').includes('left'))
    await frame.evaluate(el => { el.scrollLeft = 301.5 })
    await page.waitForFunction(() => document.querySelector('.js-matrix-viewport')?.dataset.edges?.split(' ').includes('left'))
    const seams = await page.locator('th[aria-colindex="1"]').evaluateAll(cells => cells.map(cell => {
      const fade = getComputedStyle(cell, '::before')
      return { width: cell.getBoundingClientRect().width, left: fade.left, background: fade.backgroundImage, cell: getComputedStyle(cell).backgroundColor }
    }))
    assert.ok(seams.length > 1 && seams.every(s => Math.abs(parseFloat(s.left) - (s.width - 1)) < 0.5 && s.background.includes(s.cell)), JSON.stringify(seams))
    const previous = await page.addStyleTag({ content: ".js-matrix-viewport[data-edges~='left'] th:first-child::before { left: calc(100% + 1px); }" })
    const previousOffset = await page.locator('th[aria-colindex="1"]').first()
      .evaluate(cell => parseFloat(getComputedStyle(cell, '::before').left) - cell.getBoundingClientRect().width)
    assert.ok(previousOffset >= 0.5, 'The old CSS leaves a gap the check can detect')
    await previous.evaluate(el => el.remove())
    await frame.evaluate(el => { el.scrollLeft = 0 })
    await page.waitForFunction(() => !document.querySelector('.js-matrix-viewport')?.dataset.edges?.split(' ').includes('left'))
    const modal = page.getByRole('dialog', { name: 'Карточка занятия' })
    const seen = new Set()
    for (let row = 0; row < 6; row++) {
      const cell = page.locator('.js-matrix tbody tr').nth(row).locator('.js-cell:enabled').first()
      await cell.click({ button: 'right' })
      await modal.waitFor()
      const status = await modal.locator('.jl-status-payment-line strong').innerText()
      const expected = ['Оплачено', 'К оплате', 'Есть долг'].find(value => status.startsWith(value))
      assert.ok(expected, status)
      seen.add(expected)
      assert.equal(await modal.getByText('Тестовый пример', { exact: true }).count(), 1)
      assert.equal(await modal.getByRole('link', { name: 'К оплатам' }).count(), 0)
      if (row === 0) {
        if (process.env.JOURNAL_QA_DIR) await modal.screenshot({ path: process.env.JOURNAL_QA_DIR + '/card-' + theme + '.png' })
        const present = modal.getByRole('button', { name: 'Был', exact: true })
        const grade = modal.getByRole('button', { name: '5', exact: true })
        assert.equal(await grade.isEnabled(), false)
        await present.click()
        await grade.click()
        assert.equal(writes.length, 0)
        await modal.getByRole('button', { name: 'Сохранить отметки' }).click()
        await page.locator('#opened').filter({ hasText: 'marks-saved' }).waitFor({ state: 'attached' })
        assert.equal(writes.length, 1)
        assert.equal(writes[0].p_entries.length, 1)
        assert.equal(writes[0].p_entries[0].grade, 5)
        assert.equal(writes[0].p_entries[0].present, true)
        assert.equal(await modal.isVisible(), true)
      }
      await page.keyboard.press('Escape')
      await modal.waitFor({ state: 'hidden' })
    }
    assert.equal(seen.size, 3)
    assert.deepEqual(errors, [])
    console.log('PASS', theme, 'sticky fade overlaps with the matching surface; all test payments and explicit inline save')
    await page.close()
  }
} finally {
  await browser.close()
}
