import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const source=readFileSync('supabase/functions/tg-notify/index.ts','utf8').replace(/^import .*jsr:.*;\s*$/gm,'')
const compiled=await build({stdin:{contents:source,resolveDir:process.cwd()+'/supabase/functions/tg-notify',loader:'ts'},bundle:true,write:false,format:'cjs',platform:'node'})
const row={id:'10000000-0000-0000-0000-000000000001',student_id:'student-a',chat_id:11,event:'graded',entity_key:'work:1',lesson_ref:'lesson',title:'Work',body:'Checked',link:{},card_message_id:100,card_sent_at:new Date().toISOString(),card_has_photo:true,sounds_today:0}
async function run({header='fixture',ready=true,markError=false,telegramError=null,event='graded'}={}){
 let handler;const actions=[];const db={rpc:async(name,args)=>{actions.push([name,args]);return name==='tg_notify_retire_claim'?{data:telegramError||!ready||event==='submitted'?[]:[{id:row.id,chat_id:11,message_id:100,attempt:1}]}:name==='tg_notify_claim'?{data:[{...row,event}]}:name==='tg_notify_ready'?{data:ready}:{data:!markError,error:markError?{}:null}}}
 vm.runInNewContext(compiled.outputFiles[0].text,{exports:{},module:{exports:{}},Request,Response,URLSearchParams,TextEncoder,AbortSignal,Date,JSON,Error,Promise,setTimeout:fn=>{fn();return 0},Deno:{env:{get:()=> 'fixture'},serve:fn=>handler=fn},createClient:()=>db,
 fetch:async(url,options)=>{const method=url.split('/').at(-1);actions.push([method,JSON.parse(options.body)]);return telegramError?Response.json({ok:false,error_code:telegramError,description:'fixture error',parameters:{retry_after:83}},{status:telegramError}):Response.json({ok:true,result:{message_id:101}})}})
 const response=await handler(new Request('https://fixture.invalid',{method:'POST',headers:header?{'x-reminders-secret':header}:{}}));return{status:response.status,actions}
}
let r=await run({header:'wrong'});assert.equal(r.status,403);assert.equal(r.actions.length,0)
r=await run({ready:false});assert.deepEqual(r.actions.map(x=>x[0]),['tg_notify_claim','tg_notify_ready','tg_notify_retire_claim'])
r=await run();assert.deepEqual(r.actions.map(x=>x[0]),['tg_notify_claim','tg_notify_ready','sendPhoto','tg_notify_finish','tg_notify_retire_claim','deleteMessage','tg_notify_retire_mark'])
r=await run({markError:true});assert.equal(r.status,500);assert.deepEqual(r.actions.map(x=>x[0]),['tg_notify_claim','tg_notify_ready','sendPhoto','tg_notify_finish'])
r=await run({event:'submitted'});assert.deepEqual(r.actions.map(x=>x[0]),['tg_notify_claim','tg_notify_ready','editMessageMedia','tg_notify_finish','tg_notify_retire_claim']);assert.equal(r.actions.find(x=>x[0]==='tg_notify_finish')[1].p_sound,false)
r=await run({telegramError:429});assert.equal(r.actions.find(x=>x[0]==='tg_notify_finish')[1].p_retry_after,83);assert.equal(r.actions.find(x=>x[0]==='tg_notify_finish')[1].p_retry,true)
r=await run({telegramError:403});assert.equal(r.actions.find(x=>x[0]==='tg_notify_finish')[1].p_blocked,true);assert.equal(r.actions.filter(x=>x[0]==='deleteMessage').length,0)
console.log('Telegram real worker: 7 mock HTTP/RPC scenarios passed; no network calls')
