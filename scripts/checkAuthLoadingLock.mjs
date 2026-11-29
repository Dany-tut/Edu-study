// Real production auth options + installed SDK; synthetic storage/network only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { createClient, navigatorLock } from '@supabase/supabase-js'

const baselineRef = process.argv.find(a => a.startsWith('--baseline='))?.slice('--baseline='.length)
const baseline = !!baselineRef
if (baseline) assert.match(baselineRef, /^[a-f0-9]{7,40}$/)
const source = baseline
  ? execFileSync('git', ['show', `${baselineRef}:src/lib/supabase.ts`], { encoding: 'utf8' })
  : readFileSync('src/lib/supabase.ts', 'utf8')
let options
const bundle = await build({
  stdin: { contents: source, resolveDir: process.cwd() + '/src/lib', loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'esm',
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://fixture.supabase.co'),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('fixture-public-key'),
  },
  plugins: [{ name: 'isolate-unrelated-observers', setup(b) {
    b.onResolve({ filter: /.*/ }, a => ({ path: a.path, namespace: 'qa' }))
    b.onLoad({ filter: /.*/, namespace: 'qa' }, a => ({ contents:
      a.path === '@supabase/supabase-js'
        ? 'export const createClient=(u,k,o)=>globalThis.__lockQA.capture(o);export const navigatorLock=(...a)=>globalThis.__lockQA.navigatorLock(...a)'
        : a.path === './supabaseFailover'
          ? 'export const ruFailoverEnabled=false,PROXY_URL=null;export const ruFailoverFetch=f=>f;export const registerProxyFailoverHook=()=>{}'
          : 'export const diagnosticFetch=f=>f,teacherViewFetch=(...a)=>fetch(...a),withRequestTiming=f=>f,authTransport=f=>f,withWriteActivity=f=>f',
    }))
  } }],
})
globalThis.__lockQA = { capture: o => { options = o; return {} }, navigatorLock }
let lockCalls = 0
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  locks: { request: async () => { lockCalls++; throw new Error('fixture: unavailable Web Lock') } },
} })
let client
const initErrors = []
const onUnhandled = error => { initErrors.push(error) }
if (baseline) process.on('unhandledRejection', onUnhandled)
try {
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'))
  const now = Math.floor(Date.now() / 1000)
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  const token = `${b64({ alg: 'HS256' })}.${b64({ sub: 'fixture-a', exp: now + 3600 })}.fixture`
  const store = new Map([['fixture-auth', JSON.stringify({ access_token: token, refresh_token: 'fixture-refresh', expires_at: now + 3600, expires_in: 3600, token_type: 'bearer', user: { id: 'fixture-a' } })]])
  let requests = 0
  client = createClient('https://fixture.supabase.co', 'fixture-public-key', {
    ...options,
    auth: { ...options.auth, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'fixture-auth',
      storage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) },
    },
    global: { fetch: async (_input, init) => {
      requests++
      assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${token}`)
      return new Response('[{"id":"fixture-course-a"}]', { headers: { 'content-type': 'application/json' } })
    } },
  })
  const load = async () => {
    assert.equal((await client.auth.getSession()).data.session.user.id, 'fixture-a')
    const results = await Promise.all(Array.from({ length: 8 }, () => client.from('courses').select('id')))
    for (const r of results) { assert.equal(r.error, null); assert.equal(r.data[0].id, 'fixture-course-a') }
  }
  if (baseline) {
    await assert.rejects(load(), /fixture: unavailable Web Lock/)
    await new Promise(resolve => setImmediate(resolve))
    assert.ok(initErrors.every(e => /fixture: unavailable Web Lock/.test(String(e))))
    assert.ok(lockCalls > 0)
    assert.equal(requests, 0)
    console.log('BASELINE: unavailable auth lock blocks all data requests (reproduced)')
  } else {
    await load()
    assert.equal(lockCalls, 0)
    assert.equal(requests, 8)
    assert.ok(store.has('fixture-auth'))
    console.log('PASS: session and 8 parallel authenticated reads complete without Web Lock')
  }
} finally {
  await client?.auth.dispose()
  if (baseline) process.off('unhandledRejection', onUnhandled)
  delete globalThis.__lockQA
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
  else delete globalThis.navigator
}
