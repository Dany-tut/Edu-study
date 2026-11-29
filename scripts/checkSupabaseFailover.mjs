import assert from 'node:assert/strict'
import { build } from 'esbuild'
const direct = 'https://project.supabase.co', proxy = 'https://api.example.test', path = '/rest/v1/groups?select=id', key = 'iskra:supabase-endpoint'
const { outputFiles } = await build({entryPoints:[process.argv[2] ?? 'src/lib/supabaseFailover.ts'],bundle:true,write:false,format:'esm',define:{'import.meta.env.VITE_SUPABASE_PROXY_URL':'undefined','import.meta.env.VITE_SUPABASE_URL':'undefined'}})
let serial = 0
async function setup(cached, handler) {
  const cache = new Map(cached ? [[key,cached]] : [])
  globalThis.sessionStorage = {getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)}
  const module = await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text+`\n// ${serial++}`).toString('base64'))
  const calls = []
  const fetcher = module.ruFailoverFetch(async (input, init) => {const url = input instanceof Request ? input.url : String(input);calls.push(url);return handler(url,init)},direct,proxy)
  return {fetcher,calls,cache}
}
const ok = () => new Response('{}')
const timer = globalThis.setTimeout
// Preserve relative ordering while shortening network-deadline scenarios.
globalThis.setTimeout = (fn,ms,...args)=>timer(fn,ms===2500?10:ms===8000?20:ms,...args)
try {
  let t = await setup('direct', async (url,init) => {
    await new Promise((resolve,reject)=>{timer(resolve,35);init?.signal?.addEventListener('abort',()=>reject(init.signal.reason),{once:true})})
    return ok()
  })
  await t.fetcher(direct+path)
  assert.deepEqual(t.calls,[direct+path],'slow healthy direct read must not detour')
  for(const failure of ['cors','gateway','hang']) {
    t = await setup('proxy', async (url,init) => {
      if(url.startsWith(direct)) return ok()
      if(failure==='gateway') return new Response('Bad gateway',{status:502})
      if(failure==='cors') throw new TypeError('Failed to fetch')
      return new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true}))
    })
    assert.equal((await t.fetcher(direct+path)).status,200)
    assert.deepEqual(t.calls,[proxy+path,direct+path])
    assert.equal(t.cache.get(key),'direct')
  }
  t=await setup('proxy',async()=>{throw new TypeError('Failed to fetch')})
  await assert.rejects(t.fetcher(direct+path))
  assert.equal(t.cache.has(key),false,'both failures clear stale routing')
  t=await setup('proxy',async(url,init)=>new Promise((resolve,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true})))
  const controller=new AbortController(), pending=t.fetcher(direct+path,{signal:controller.signal})
  controller.abort();await assert.rejects(pending)
  assert.equal(t.calls.length,1,'caller cancellation must not retry')
  t=await setup('proxy',async()=>{throw new TypeError('Failed to fetch')})
  await assert.rejects(t.fetcher(direct+'/rest/v1/rpc/save_work',{method:'POST',body:'{}'}))
  assert.equal(t.calls.length,1,'failed writes must never replay')
  t=await setup(undefined,async url=>{if(url.startsWith(direct))throw new TypeError('Blocked direct');return ok()})
  await t.fetcher(direct+path)
  assert.equal(t.cache.get(key),'proxy','blocked direct access still fails over')
  t=await setup('proxy',async(url,init)=>{
    await new Promise((resolve,reject)=>{timer(resolve,35);init?.signal?.addEventListener('abort',()=>reject(init.signal.reason),{once:true})})
    return ok()
  })
  await t.fetcher(direct+'/storage/v1/object/authenticated/course/video.mp4')
  assert.equal(t.calls.length,1,'slow storage downloads must not inherit the REST proxy deadline')
  console.log('Supabase failover: 9 scenarios passed')
} finally {globalThis.setTimeout=timer;delete globalThis.sessionStorage}
