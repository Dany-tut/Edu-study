import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

mkdirSync('node_modules/.cache', { recursive: true })
const out = resolve('node_modules/.cache/checkAccountingDownloads.mjs')
await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
  import React from 'react'
  import { renderToStaticMarkup } from 'react-dom/server'
  import Prose from './src/components/Prose'
  import AccountingFileLinks from './src/components/AccountingFileLinks'
  export { accountingDownload, accountingReferences } from './src/data/accounting/downloadReferences'
  export { ACC_LESSONS } from './src/data/accounting/accountingLessons'
  export const render = (text, lessonId = 'acc-ru-1') => renderToStaticMarkup(<AccountingFileLinks lessonId={lessonId}><Prose text={text} /></AccountingFileLinks>)
` }, outfile: out, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"http://127.0.0.1:9","VITE_SUPABASE_PUBLISHABLE_KEY":"fixture"}' }, loader: { '.css': 'empty' },
})
const { accountingDownload, accountingReferences, render, ACC_LESSONS } = await import(pathToFileURL(out).href)
const file = 'praktikum-ishodnyj.xlsx', member = 'vygruzka_2026-01.xlsx'
const links = text => (render(text).match(/class="accounting-file-link"/g) ?? []).length
assert.equal(accountingDownload(file).url, `/courses/accounting/${file}`)
assert.equal(accountingDownload(member).downloadName, 'vygruzki-dlya-power-query.zip')
assert.equal(accountingDownload('Мои упражнения.xlsx'), undefined)
assert.equal((render(file, 'stand-acc-ru-1').match(/class="accounting-file-link"/g) ?? []).length, 1)
for (const text of [file, `Скачайте ${file}.`, `**Скачайте ${file}**`, '`' + file + '`']) assert.equal(links(text), 1, text)
assert.equal(links(`Скачайте ${file} и ${member}`), 2)
assert.equal(links('praktikum-\u2060ishodnyj.xlsx'), 1)
assert.equal(links('old-praktikum-ishodnyj.xlsx'), 0)
assert.equal(links('praktikum-ishodnyj.xlsx.bak'), 0)
assert.equal(links('https://other.invalid/praktikum-ishodnyj.xlsx'), 0)
assert.equal(links(`[Файл](https://other.invalid/${file})`), 0)
assert.equal(links('`=СУММЕСЛИ(A:A;"praktikum-ishodnyj.xlsx";B:B)`'), 0)
assert.equal((render(file, 'biocell-1').match(/accounting-file-link/g) ?? []).length, 0)
assert.ok(render('`=СУММ(A1:A4)`').includes('Копировать'))
const zip = render(member)
assert.ok(zip.includes('download="vygruzki-dlya-power-query.zip"'))
assert.ok(zip.includes('>ZIP</span>'))
assert.ok(!zip.includes('<br'))
assert.ok(!/<a[^>]*>[^]*<a/.test(render(`[${file}](https://other.invalid/${file})`)))
let count = 0
for (const { lesson } of ACC_LESSONS) for (const p of lesson.content.paragraphs) {
  for (const part of accountingReferences(p.text)) if (part.file) {
    assert.ok(readFileSync(resolve('public', part.file.url.slice(1))).byteLength > 0)
    count++
  }
}
assert.equal(ACC_LESSONS.length, 335)
execFileSync('python3', ['-c', `
import json,zipfile
from pathlib import Path
data=json.loads(Path('src/data/accounting/archiveDownloads.json').read_text())
for name,archive in data.items():
 with zipfile.ZipFile(Path('public/courses/accounting')/archive) as z:
  assert name in [Path(p).name for p in z.namelist()], (name,archive)
`])
console.log(`PASS: inline downloads across ${ACC_LESSONS.length} lessons, ${count} references; ZIP, typography, formulas, explicit links and other-course isolation`)
