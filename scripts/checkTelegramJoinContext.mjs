import {build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const b=await build({entryPoints:['src/lib/tgJoin.ts'],bundle:true,write:false,platform:'node',format:'cjs'})
const token='g_'+ 'a'.repeat(24),other='g_'+'b'.repeat(24)
function fixture(block=false,session=new Map(),local=new Map()) {
 const storage=map=>({setItem(k,v){if(block)throw Error('SecurityError');map.set(k,v)},getItem(k){if(block)throw Error('SecurityError');return map.get(k)},removeItem(k){map.delete(k)}})
 const module={exports:{}};const window={sessionStorage:storage(session),localStorage:storage(local),location:{href:'https://fixture.invalid/?tgjoin='+token+'#/tg-join'},history:{replaceState(){}}}
 vm.runInNewContext(b.outputFiles[0].text,{module,exports:module.exports,window,Date,URL,URLSearchParams});return{api:module.exports,session,local}
}
const loc=(token,hash='#tgWebAppData='+encodeURIComponent('auth_date=123&hash=fixture'))=>({pathname:'/',search:'?tgjoin='+token,hash})
let checks=0
for(const blocked of [false,true]){
 const f=fixture(blocked);const url=f.api.captureTgJoin(loc(token));assert(url.includes('tgjoin='+token));assert(!url.includes('auth_date'));assert.equal(f.api.pendingTgJoin().initData,'auth_date=123&hash=fixture');checks++
 f.api.captureTgJoin(loc(token,'#/tg-join'));assert.equal(f.api.pendingTgJoin().initData,'auth_date=123&hash=fixture');checks++
 f.api.captureTgJoin(loc(other,'#/tg-join'));assert.equal(f.api.pendingTgJoin().initData,'');checks++
 f.api.clearTgJoin();assert.equal(f.api.pendingTgJoin(),null);checks++
}
let f=fixture();f.api.captureTgJoin(loc(token));let reload=fixture(false,f.session,f.local);reload.api.captureTgJoin(loc(token,'#/tg-join'));assert.equal(reload.api.pendingTgJoin().initData,'auth_date=123&hash=fixture');checks++
f=fixture(false,new Map(),new Map([['iskra:tgJoin',JSON.stringify({token,initData:'fixture',at:Date.now()-3*3600_000})]]));assert.equal(f.api.pendingTgJoin(),null);checks++
f=fixture();assert.equal(f.api.captureTgJoin(loc('invalid')),null);assert.equal(f.api.pendingTgJoin(),null);checks++
console.log(`Telegram launch context: ${checks} scenarios passed (blocked storage, refresh, cross-token, TTL, cleanup)`)
