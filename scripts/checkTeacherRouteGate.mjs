// Actual route gate with deferred role RPC and a mounted editor/portal fixture.
import { build } from 'esbuild'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { chromium } = await import(
  process.env.ISKRA_PLAYWRIGHT_MODULE || 'playwright'
)
const out = process.env.ISKRA_QA_OUTPUT || '/tmp/iskra-teacher-gate-qa'
mkdirSync(out, { recursive: true })
const entry = `import React,{useState,useEffect}from'react';import{createRoot}from'react-dom/client';import{createPortal}from'react-dom';import Gate from'./src/components/teacher/TeacherRouteGate';function Editor(){const[v,set]=useState('');useEffect(()=>{window.__mounts++;return()=>window.__unmounts++},[]);return <div data-testid="editor"><input aria-label="Draft" value={v} onChange={e=>set(e.target.value)}/><button>Save</button>{createPortal(<button data-testid="portal">Portal save</button>,document.body)}</div>}const root=createRoot(document.getElementById('root'));window.__render=(session,options={})=>root.render(<Gate session={session} {...options}><Editor/></Gate>);window.__student=()=>root.render(<p>Student lesson</p>);window.__render(null);`
const mocks = {
  fallback: `export const linkedStudentProfile=async()=>{window.__fallbackCalls=(window.__fallbackCalls||0)+1;return window.__linkedStudent||null}`,
  auth: `export const supabase={rpc:(name)=>{window.__names.push(name);let resolve,reject;const p=new Promise((yes,no)=>{resolve=yes;reject=no});window.__requests.push({resolve,reject});p.abortSignal=()=>p;return p}}`,
  i18n: `export const useT=()=>x=>x`,
  native: `export const useNativeOverlay=()=>{}`,
  login: `import React from'react';export default function Login({accessNotice,onRetryAccess,onLogin}){return <div data-testid="login"><p>{accessNotice||'guest'}</p>{onRetryAccess&&<button onClick={onRetryAccess}>Retry role</button>}<button onClick={onLogin}>Login again</button></div>}`,
}
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true,
  write: false,
  format: 'iife',
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'deferred-role',
      setup(b) {
        b.onResolve(
          {
            filter:
              /lib\/(supabase|i18n|nativeGlass|authActions)$|pages\/teacher\/TeacherLoginPage$/,
          },
          (a) => ({
            path: /authActions$/.test(a.path)?'fallback':/supabase$/.test(a.path)
              ? 'auth'
              : /i18n$/.test(a.path)
                ? 'i18n'
                : /nativeGlass$/.test(a.path)
                  ? 'native'
                  : 'login',
            namespace: 'qa',
          }),
        )
        b.onLoad({ filter: /.*/, namespace: 'qa' }, (a) => ({
          contents: mocks[a.path],
          loader: 'jsx',
          resolveDir: process.cwd(),
        }))
      },
    },
  ],
})
const browser = await chromium.launch({ channel: 'chrome', headless: true }),
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }),
  p = await ctx.newPage(),
  results = []
function session(user, sid, rotation, role = null) {
  return {
    user: { id: user, app_metadata: role === null ? {} : { role } },
    access_token:
      'header.' +
      Buffer.from(JSON.stringify({ session_id: sid, rotation })).toString(
        'base64url',
      ) +
      '.signature',
  }
}
async function render(s) {
  await p.evaluate((s) => window.__render(s), s)
}
async function calls(n) {
  await p.waitForFunction((n) => window.__requests.length === n, n)
}
async function resolve(i, data, error = null) {
  await p.evaluate(
    ({ i, data, error }) => window.__requests[i].resolve({ data, error }),
    { i, data, error },
  )
}
async function editorNow() {
  assert.equal(await p.getByTestId('editor').isVisible(), true)
}
async function noEditor() {
  assert.equal(
    await p
      .getByTestId('editor')
      .isVisible()
      .catch(() => false),
    false,
  )
}
try {
  await ctx.route('**/*', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<meta charset="utf-8"><div id="root"></div>',
    }),
  )
  await p.goto('http://127.0.0.1/gate-fixture')
  await p.clock.install()
  await p.evaluate(() => {
    window.__requests = []
    window.__names = []
    window.__mounts = 0
    window.__unmounts = 0
  })
  await p.addScriptTag({ content: bundle.outputFiles[0].text })
  await p.getByText('guest', { exact: true }).waitFor()
  assert.equal(await p.evaluate(() => window.__requests.length), 0)
  results.push('guest renders login without role RPC')
  await render(session('legacy', 'legacy', 1, null))
  await calls(1)
  await noEditor()
  await resolve(0, false)
  await p.getByText('denied', { exact: true }).waitFor()
  await noEditor()
  results.push('legacy student without metadata is denied by server false')
  await render(session('teacherA', 'sessionA', 1))
  await calls(2)
  await noEditor()
  await resolve(1, true)
  await p.getByLabel('Draft').fill('Unpublished draft A')
  await p.evaluate(
    () => (window.__editor = document.querySelector('[data-testid=editor]')),
  )
  await render(session('teacherA', 'sessionA', 2))
  await calls(3)
  assert.equal(await p.getByLabel('Draft').inputValue(), 'Unpublished draft A')
  assert.equal(
    await p.evaluate(
      () => document.querySelector('[data-testid=editor]') === window.__editor,
    ),
    true,
  )
  await resolve(2, true)
  assert.equal(await p.evaluate(() => window.__mounts), 1)
  results.push('same-scope token refresh keeps editor DOM/draft/mount count')
  await render(session('teacherA', 'sessionA', 3))
  await calls(4)
  await resolve(3, null, { message: 'offline' })
  await p.getByText('Не удалось проверить доступ', { exact: true }).waitFor()
  await noEditor()
  assert.equal(await p.getByTestId('portal').evaluate((e) => e.inert), true)
  assert.equal(await p.getByTestId('portal').isVisible(), false)
  await p.getByTestId('portal').evaluate((e) => {
    e.inert = false
    e.style.display = 'block'
  })
  await p.waitForFunction(() => {
    const e = document.querySelector('[data-testid=portal]')
    return e.inert && getComputedStyle(e).display === 'none'
  })
  await p.evaluate(() => {
    const b = document.createElement('button')
    b.id = 'late-portal'
    document.body.append(b)
  })
  await p.waitForFunction(() => document.getElementById('late-portal').inert)
  assert.equal(await p.locator('#late-portal').isVisible(), false)
  assert.equal(await p.evaluate(() => window.__mounts), 1)
  await p
    .getByRole('button', { name: 'Проверить доступ ещё раз' })
    .evaluate((e) => {
      e.click()
      e.click()
    })
  await calls(5)
  await noEditor()
  assert.equal(
    await p
      .getByRole('button', { name: 'Проверить доступ ещё раз' })
      .isDisabled(),
    true,
  )
  await resolve(4, true)
  await p.getByLabel('Draft').waitFor()
  assert.equal(await p.getByLabel('Draft').inputValue(), 'Unpublished draft A')
  assert.equal(await p.evaluate(() => window.__mounts), 1)
  assert.equal(await p.getByTestId('portal').evaluate((e) => e.inert), false)
  assert.equal(await p.getByTestId('portal').isVisible(), true)
  assert.equal(await p.locator('#late-portal').evaluate((e) => e.inert), false)
  results.push(
    'RPC error preserves hidden/inert editor and real portals; double retry coalesces, only latest positive check restores draft',
  )
  await render(session('teacherA', 'sessionA', 4))
  await calls(6)
  await render(session('legacyB', 'sessionB', 1, null))
  await calls(7)
  await noEditor()
  await resolve(5, true)
  await noEditor()
  await resolve(6, false)
  await p.getByText('denied', { exact: true }).waitFor()
  await noEditor()
  results.push(
    'identity switch immediately fences old editor and ignores late old-account allow',
  )
  await p.getByRole('button', { name: 'Login again' }).click()
  await calls(8)
  await resolve(7, true)
  await p.getByLabel('Draft').waitFor()
  assert.equal(await p.getByLabel('Draft').inputValue(), '')
  results.push('repeat login performs a fresh authoritative check')
  await render(session('legacyB', 'new-sessionB', 1))
  await calls(9)
  await editorNow()
  await resolve(8, true)
  await p.getByLabel('Draft').waitFor()
  await render(session('legacyB', 'new-sessionB', 2, 'admin'))
  await calls(10)
  await editorNow()
  await resolve(9, false)
  await p.getByText('denied', { exact: true }).waitFor()
  await noEditor()
  assert.equal(await p.evaluate(() => localStorage.getItem('iskra.staffHint')), null)
  results.push(
    'remembered staff opens a new session at once; server false still closes it and drops the hint',
  )
  const n = await p.evaluate(() => window.__requests.length)
  await render(session('teacherC', 'sessionC', 1))
  await calls(n + 1)
  await resolve(n, true)
  await p.getByLabel('Draft').fill('Draft C')
  await render(session('teacherC', 'sessionC', 2))
  await calls(n + 2)
  await resolve(n + 1, null, { message: 'offline' })
  await p.getByText('Не удалось проверить доступ', { exact: true }).waitFor()
  await p
    .getByRole('button', { name: 'Проверить доступ ещё раз' })
    .evaluate((e) => {
      e.click()
      e.click()
    })
  await calls(n + 3)
  await render(session('legacyD', 'sessionD', 1, null))
  await calls(n + 4)
  await resolve(n + 2, true)
  await noEditor()
  await resolve(n + 3, false)
  await p.getByText('denied', { exact: true }).waitFor()
  await noEditor()
  results.push(
    'double retry followed by foreign scope change cannot expose old draft on late retry allow',
  )
  const pendingIndex = await p.evaluate(() => window.__requests.length)
  await render(session('pending', 'sessionP', 1))
  await calls(pendingIndex + 1)
  await p.clock.runFor(31000)
  await p.getByText('error', { exact: true }).waitFor()
  await resolve(pendingIndex, true)
  await noEditor()
  results.push(
    'initial timeout fails closed and ignores late successful role result',
  )
  const trustedIndex = await p.evaluate(() => window.__requests.length)
  await render(session('appTeacher', 'sessionT', 1, 'teacher'))
  await calls(trustedIndex + 1)
  await editorNow()
  await resolve(trustedIndex, false)
  await p.getByText('denied', { exact: true }).waitFor()
  await noEditor()
  await render(session('appTeacher', 'sessionT2', 1, 'teacher'))
  await calls(trustedIndex + 2)
  await editorNow()
  await resolve(trustedIndex + 1, null, { message: 'offline' })
  await p.getByText('Не удалось проверить доступ', { exact: true }).waitFor()
  await noEditor()
  results.push(
    'server teacher role opens the cabinet during the check; false closes it, error blocks it',
  )
  const before = await p.evaluate(() => window.__requests.length)
  await p.evaluate(() => window.__student())
  await p.getByText('Student lesson', { exact: true }).waitFor()
  await p.clock.runFor(1000)
  assert.equal(await p.evaluate(() => window.__requests.length), before)
  const app = readFileSync('src/App.tsx', 'utf8')
  const start = app.indexOf("if (hash.startsWith('#/teacher'))")
  assert.ok(
    start > 0 &&
      app.indexOf('<TeacherRouteGate session={session}', start) > start,
  )
  assert.equal((app.match(/<TeacherRouteGate session=/g) || []).length, 2)
  assert.ok(app.includes('allowStudentFallback={false}'))
  assert.ok(app.includes('import.meta.env.DEV && session === null'))
  results.push(
    'student branch has no mounted gate/RPC; App mounts gate only for teacher and dev demo only after confirmed null',
  )
  const miniIndex=await p.evaluate(()=>window.__requests.length)
  await p.evaluate(s=>{window.__linkedStudent={id:'student-linked',name:'Student'};window.__fallbackBefore=window.__fallbackCalls||0;window.__render(s,{allowStudentFallback:false})},session('mini-student','mini-session',1))
  await calls(miniIndex+1);await resolve(miniIndex,false);await p.getByTestId('login').waitFor()
  assert.equal(await p.evaluate(()=>window.__fallbackCalls||0),await p.evaluate(()=>window.__fallbackBefore))
  assert.equal(await p.getByTestId('editor').count(),0)
  results.push('explicit teacher Mini App denies student without invoking linked-student navigation; no redirect loop')
  await p.screenshot({ path: out + '/final.png' })
  writeFileSync(
    out + '/result.json',
    JSON.stringify(
      {
        status: 'PASS',
        scope:
          'Actual TeacherRouteGate/deferred RPC, editor+portal fixture; login/native chrome mocked, not live Auth',
        results,
      },
      null,
      2,
    ),
  )
  console.log(JSON.stringify({ status: 'PASS', results }))
} finally {
  await browser.close()
}
