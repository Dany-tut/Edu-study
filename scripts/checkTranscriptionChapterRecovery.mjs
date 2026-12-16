// Exercise the actual transcription component, its local storage, and the
// same fallback order as TimecodeRail. No teacher login or backend writes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const { outputFiles } = await build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {TranscriptionAction} from './src/components/teacher/LocalTranscription'
    const root=createRoot(document.querySelector('#app'))
    window.show = (source, codes, opts={}) => root.render(<TranscriptionAction owner="qa" lessonKey="lesson" source={source}
      copiedFrom={opts.copiedFrom} confirmedRecording={opts.confirmed} chapterVariants={opts.remote} existingChapters={codes} file={opts.file}
      existing={{transcript:opts.transcript ?? {source,segments:[{start:0,end:1,text:'QA'}]},timecodes:codes}}
      onApply={async (draft,variants) => { window.writes.push({draft,variants}); return await window.respond() }}
      onApplyChapters={async value => { window.writes.push(value); return await window.respond() }}>
      {(action,rail,chapters) => {
        window.chapters=chapters; window.rail=rail
        const visible = chapters?.codes ?? rail?.draft.timecodes ?? codes
        return <>{action}<output data-mode={chapters?.mode}>{visible.map(c=>c.label).join('|')}</output></>
      }}</TranscriptionAction>)
  ` },
  bundle: true, format: 'iife', platform: 'browser', write: false,
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
  plugins: [{ name: 'isolated-browser', setup(api) {
    api.onResolve({ filter: /\/supabase$/ }, () => ({ path: 'db', namespace: 'fixture' }))
    api.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: 'export const supabase={auth:{onAuthStateChange(){}}};export const SUPABASE_URL="";export const SUPABASE_KEY=""',
    }))
    if (process.env.ISKRA_CHAPTER_BASELINE) api.onLoad({ filter: /\/LocalTranscription\.tsx$/ }, () => ({
      contents: execFileSync('git', ['show', process.env.ISKRA_CHAPTER_BASELINE + ':src/components/teacher/LocalTranscription.tsx'], { encoding: 'utf8' }), loader: 'tsx',
    }))
  } }],
})
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(3000)
  await page.route('**/*', route => route.request().url() === 'http://qa.test/' ?
    route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' }) : route.abort())
  const key = 'iskra.transcription.job.' + JSON.stringify(['qa', 'lesson'])
  const chapters = label => [{ label, time: '00:01', seconds: 1 }]
  const server = chapters('Server chapters')
  async function mount(source, published, saved) {
    await page.goto('http://qa.test/')
    await page.evaluate(({ key, saved }) => {
      window.writes = []; window.respond = async () => true
      if (saved) { localStorage.clear(); localStorage.setItem(key + '.chapter-variants', JSON.stringify(saved)) }
    }, { key, saved })
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.evaluate(({ source, published }) => window.show(source, published), { source, published })
    await page.locator('output').waitFor({state:'attached'})
  }
  const text = () => page.locator('output').innerText()
  const waitLabel = label => page.waitForFunction(expected => document.querySelector('output')?.textContent === expected, label)
  const save = page.getByRole('button', { name: 'Сохранить', exact: true })
  await mount('video-A', server, { source: 'video-A', revision: 99, active: 'slides', text: server, slides: [] })
  assert.equal(await text(), 'Server chapters', 'old empty mode shadows published chapters')
  assert.equal(await save.count(), 0)
  await page.evaluate(() => window.chapters.select('slides'))
  await waitLabel('')
  // Reload without a save. Switching to a mode without generated chapters is temporary.
  await mount('video-A', server)
  assert.equal(await text(), 'Server chapters')
  await page.evaluate(() => window.chapters.change([]))
  await waitLabel('')
  assert.ok(await save.isEnabled(), 'an explicit last deletion remains reviewable')
  await mount('video-A', server)
  assert.equal(await text(), '', 'explicit deletion survived reload')
  await page.evaluate(() => window.respond = async () => false)
  await save.click()
  await page.getByRole('alert').filter({ hasText: 'Черновик' }).waitFor()
  await page.evaluate(() => window.respond = async () => true)
  await save.click()
  await page.waitForFunction(() => window.writes.length === 2)
  assert.deepEqual(await page.evaluate(() => window.writes.at(-1).text), [])
  assert.ok(!(await page.evaluate(() => 'clearedFrom' in window.writes.at(-1))))
  // A later read from the backend may supersede the local ACK.
  await page.evaluate(codes => window.show('video-A', codes), chapters('Updated after ACK'))
  await waitLabel('Updated after ACK')
  await page.evaluate(() => localStorage.clear())
  await mount('video-A', [])
  await page.evaluate(codes => window.show('video-A', codes), server)
  await waitLabel('Server chapters')
  // Edit A, change recording, edit B. Each recording recovers its own edit.
  await page.evaluate(codes => window.chapters.change(codes), chapters('Draft A'))
  await waitLabel('Draft A')
  await page.evaluate(codes => window.show('video-B', codes), chapters('Server B'))
  await waitLabel('Server B')
  await page.evaluate(codes => window.chapters.change(codes), chapters('Draft B'))
  await waitLabel('Draft B')
  await page.evaluate(codes => window.show('video-A', codes), server)
  await waitLabel('Draft A')
  // A stale ACK must not discard B typed after dispatch.
  await page.evaluate(() => window.respond = () => new Promise(resolve => window.finish = resolve))
  await save.click()
  await page.waitForFunction(() => typeof window.finish === 'function')
  await page.evaluate(codes => { window.chapters.change(codes); window.finish(true) }, chapters('Newer edit'))
  await waitLabel('Newer edit')
  await mount('video-A', server)
  assert.equal(await text(), 'Newer edit')
  // A confirmed change in the database invalidates an older explicit empty intent.
  await page.evaluate(() => window.chapters.change([]))
  await waitLabel('')
  await mount('video-A', chapters('Changed in another tab'))
  assert.equal(await text(), 'Changed in another tab')
  // Offline local files can have the same empty source URL.
  const file = async name => {
    await page.evaluate(({ name, server }) => window.show('', server, { file: new File(['test'], name, { lastModified: 123 }) }), { name, server })
  }
  await file('a.mp4')
  await waitLabel('Server chapters')
  await page.evaluate(codes => window.chapters.change(codes), chapters('File A only'))
  await waitLabel('File A only')
  await file('b.mp4')
  await waitLabel('Server chapters')
  await file('a.mp4')
  await waitLabel('File A only')
  // A completed Drive import is a new URL for the same recording. First
  // reproduce the pre-fix state on reload, then deliver its import receipt.
  const drive = 'https://drive.google.com/file/d/old-drive-id'
  const r2 = 'https://pub-7fc0bdb31ef8477cb024b613af34e1d8.r2.dev/rec/lesson.mp4'
  const driveKey = key + '.' + JSON.stringify([drive, null]) + '.chapter-variants'
  const slides = [{ ...chapters('Правка преподавателя')[0], originalTitle:'Исходный слайд' }]
  const variant = { source:drive, revision:12345, active:'slides', slides, text:server }
  await page.evaluate(({driveKey,variant}) => {
    localStorage.clear()
    localStorage.setItem(driveKey, JSON.stringify(variant))
  }, {driveKey,variant})
  await mount(r2, [])
  assert.equal(await text(), '', 'a new URL without verified identity must not borrow chapters')
  const deliver = () => page.evaluate(({drive,r2}) => window.show(r2, [], {copiedFrom:drive}), {drive,r2})
  await deliver()
  await waitLabel('Правка преподавателя')
  assert.equal(await page.evaluate(() => window.writes.length),0)
  await page.evaluate(() => {window.respond=async()=>false})
  await save.click()
  await page.getByRole('alert').filter({hasText:'Черновик'}).waitFor()
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),driveKey),variant)
  await mount(r2, [])
  await deliver()
  await waitLabel('Правка преподавателя')
  await save.click()
  await page.waitForFunction(k=>!localStorage.getItem(k),driveKey)
  assert.deepEqual(await page.evaluate(()=>window.writes),[{...variant,source:r2}])
  // Speech with teacher corrections, privacy, and both chapter modes. Test
  // a live transition (without remount) as well as a fresh browser read.
  const transcript = { source:drive, segments:[{start:0,end:1,text:'Отредактировано'}], forStudents:true }
  await page.evaluate(({key,driveKey,variant,transcript})=>{
    localStorage.setItem(key+'.draft',JSON.stringify({transcript,timecodes:variant.text}))
    localStorage.setItem(driveKey,JSON.stringify(variant))
  }, {key,driveKey,variant,transcript})
  await mount(drive, [])
  await waitLabel('Правка преподавателя')
  await deliver()
  await page.waitForFunction(url=>window.rail.draft.transcript.source===url,r2)
  await mount(r2, [])
  await deliver()
  await waitLabel('Правка преподавателя')
  await save.click()
  await page.waitForFunction(k=>!localStorage.getItem(k+'.draft'),key)
  const payload = await page.evaluate(()=>window.writes[0])
  assert.deepEqual(payload.draft.transcript,{...transcript,source:r2})
  assert.deepEqual(payload.variants,{...variant,source:r2})
  assert.deepEqual(payload.draft.timecodes,slides)
  // A 409 resolves the original request with false. The review then makes
  // a separate write, so the optimistic rerender must not clear the draft.
  const reviewed = { youtube_url:r2, content:{transcript:payload.draft.transcript},
    chapter_variants:payload.variants, timecodes:slides }
  const review = row => page.evaluate(({drive,r2,payload,row}) => window.show(r2,payload.draft.timecodes,{
    copiedFrom:drive,remote:payload.variants,transcript:payload.draft.transcript,confirmed:row,
  }),{drive,r2,payload,row})
  for (const lateEdit of [true,false]) {
    await page.evaluate(({key,driveKey,variant,transcript})=>{
      localStorage.clear()
      localStorage.setItem(key+'.draft',JSON.stringify({transcript,timecodes:variant.text}))
      localStorage.setItem(driveKey,JSON.stringify(variant))
    },{key,driveKey,variant,transcript})
    await mount(drive, [])
    await waitLabel('Правка преподавателя')
    await page.evaluate(()=>{window.respond=async()=>false})
    await save.press('Enter')
    const alert = page.getByRole('alert').filter({hasText:'Черновик'})
    await alert.waitFor()
    await review({...reviewed,content:{}})
    await page.waitForFunction(url=>window.rail.draft.transcript.source===url,r2)
    await review({...reviewed,chapter_variants:{...payload.variants,text:[]}})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
    assert.equal(await alert.isVisible(),true)
    assert.ok(await page.evaluate(k=>localStorage.getItem(k+'.draft'),key))
    if (lateEdit) {
      await page.evaluate(()=>window.rail.change({...window.rail.draft,transcript:{
        ...window.rail.draft.transcript,segments:[{start:0,end:1,text:'Ещё одна правка'}],
      }}))
      await review(reviewed)
      await page.waitForFunction(()=>window.rail.draft.transcript.segments[0].text==='Ещё одна правка')
      assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k+'.draft')).transcript.segments[0].text,key),'Ещё одна правка')
    } else {
      await review(reviewed)
      await page.getByText('Добавлено',{exact:true}).waitFor()
      assert.equal(await alert.count(),0)
      assert.equal(await page.evaluate(([k,v])=>!!(localStorage.getItem(k+'.draft')||localStorage.getItem(v)),[key,driveKey]),false)
    }
  }
  console.log('PASS reviewed Drive copy acknowledges exact saved content, retaining later changes')
  // A teacher may have subsequently saved a newer set. The recovered alias
  // must not replace those server chapters with an older abandoned draft.
  const newer = { ...variant, source:r2, revision:variant.revision + 1, slides:chapters('Новые главы') }
  await page.evaluate(({driveKey,variant})=>localStorage.setItem(driveKey,JSON.stringify(variant)),{driveKey,variant})
  await mount(r2, newer.slides)
  await page.evaluate(({drive,r2,newer})=>window.show(r2,newer.slides,{copiedFrom:drive,remote:newer}),{drive,r2,newer})
  await page.waitForFunction(()=>document.querySelector('output')?.dataset.mode==='slides')
  assert.equal(await text(),'Новые главы')
  assert.equal(await save.count(),0)
  assert.equal(await page.evaluate(()=>window.writes.length),0)
  assert.deepEqual(errors, [])
  console.log('PASS actual React chapter hydration, legacy empty tab, explicit deletion/refusal/retry, late ACK, two recordings, Drive copy in flight/reload, slides & speech')
} finally { await browser.close() }
