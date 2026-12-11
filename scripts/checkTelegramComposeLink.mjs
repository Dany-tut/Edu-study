import {build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const bundle=await build({entryPoints:['src/lib/tgClassComposeLink.ts'],bundle:true,write:false,platform:'node',format:'cjs'})
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++},key='iskra:tgClassCompose'
function fixture(blocked=false,session=new Map(),local=new Map()){
 const storage=map=>({getItem(k){if(blocked)throw Error('blocked');return map.get(k)??null},setItem(k,v){if(blocked)throw Error('blocked');map.set(k,v)},removeItem(k){if(blocked)throw Error('blocked');map.delete(k)}})
 const module={exports:{}},window={sessionStorage:storage(session),localStorage:storage(local),location:{href:'https://iskra.example/?tgcompose=1#/teacher/chat'},history:{replaceState(_,__,url){window.location.href=new URL(url,window.location.href).toString()}}}
 vm.runInNewContext(bundle.outputFiles[0].text,{module,exports:module.exports,window,Date,URL,URLSearchParams});return{api:module.exports,window,session,local}
}
const loc=(search='?tgcompose=1',hash='#tgWebAppData=unsigned-user-data',pathname='/')=>({pathname,search,hash})
for(const blocked of [false,true]){
 const f=fixture(blocked),a=f.api
 eq(a.captureClassCompose(loc()),'/?tgcompose=1#/teacher/chat');eq(a.pendingClassCompose(),true)
 eq(a.classComposeReturn('#/teacher'),'#/teacher/chat');eq(a.classComposeReturn('#/'),'#/teacher/chat')
 for(const route of ['#/login','#/teacher/chat','#/teacher/groups','#/review','#/tg-join'])eq(a.classComposeReturn(route),null)
 a.clearClassCompose();eq(a.pendingClassCompose(),false);eq(new URL(f.window.location.href).search,'')
}
for(const location of [loc('?tgcompose=2'),loc('?tgcompose=1&tgjoin=g_fixture'),loc('?tgcompose=1','#/teacher/profile'),loc('?tgcompose=1','#access_token=secret'),loc('?tgcompose=1','#error=access_denied'),loc('?tgcompose=1','','/auth/yandex')]){
 const f=fixture();eq(f.api.captureClassCompose(location),null);eq(f.api.pendingClassCompose(),false)
}
let f=fixture();f.api.captureClassCompose(loc());let reload=fixture(false,f.session,f.local);eq(reload.api.classComposeReturn('#/teacher'),'#/teacher/chat');reload.api.clearClassCompose();eq(reload.local.has(key),false)
for(const at of [Date.now()-16*60000,Date.now()+120000,NaN])eq(fixture(false,new Map(),new Map([[key,String(at)]])).api.pendingClassCompose(),false)
console.log(`Mini App action link: ${checks} capture/return/storage/TTL/cleanup assertions passed; no identity or credential stored`)
