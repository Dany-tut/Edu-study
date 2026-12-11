import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const src=readFileSync('supabase/functions/tg-class-post/index.ts','utf8').replace(/^import .*jsr:.*;\s*$/gm,'').replace('if(import.meta.main)Deno.serve','Deno.serve')
const b=await build({stdin:{contents:src,resolveDir:process.cwd()+'/supabase/functions/tg-class-post',loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs'})
async function run({auth=true,mode='send',network=false,ok=true,chat=-11,material=null,rpcError=null,text='Hello <class> & teacher'}={}){
 const actions=[];let handler;const sb={auth:{getUser:async()=>({data:{user:auth?{id:'owner'}:null}})},rpc:async()=>({data:[{mode,chat_id:chat,material}],error:rpcError}),from:()=>({update:value=>({eq:()=>({eq:async()=>{actions.push(['receipt',value]);return{}}})})})}
 vm.runInNewContext(b.outputFiles[0].text,{module:{exports:{}},exports:{},Request,Response,URL,AbortSignal,JSON,Date,Number,Deno:{env:{get:key=>['TG_LINK_BASE','TG_IMAGE_BASE'].includes(key)?'https://fixture.invalid':'fixture'},serve:fn=>handler=fn},createClient:()=>sb,fetch:async(_,r)=>{actions.push(['send',JSON.parse(r.body)]);if(network)throw Error('network');return Response.json({ok,result:ok?{message_id:42}:null},{status:ok?200:403})}})
 const response=await handler(new Request('https://fixture.invalid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'10000000-0000-0000-0000-000000000001',connection:'20000000-0000-0000-0000-000000000001',chat,text,material})}));return{status:response.status,actions}
}
let r=await run();assert.equal(r.status,200);assert.equal(r.actions[0][1].chat_id,-11);assert(r.actions[0][1].caption.includes('&lt;class&gt; &amp;'));assert.equal(r.actions[1][1].status,'sent')
r=await run({auth:false});assert.equal(r.status,401);assert.equal(r.actions.length,0)
r=await run({mode:'sent'});assert.equal(r.status,200);assert.equal(r.actions.length,0)
r=await run({mode:'sending'});assert.equal(r.status,409);assert.equal(r.actions.length,0)
r=await run({chat:11});assert.equal(r.status,400);assert.equal(r.actions.length,0)
r=await run({network:true});assert.equal(r.status,502);assert.equal(r.actions[1][1].status,'unknown');assert.equal(r.actions.filter(x=>x[0]==='send').length,1)
r=await run({ok:false});assert.equal(r.actions[1][1].status,'failed')
const material={key:'h_fixture',title:'Задача <А>',ref:'hw-fixture',view:'work',due:'2026-12-20'}
r=await run({material,text:''});assert.equal(r.status,200);assert.equal(r.actions[0][1].caption.includes('Задача &lt;А&gt;'),true);assert.equal(r.actions[0][1].reply_markup.inline_keyboard[0][0].url,'https://fixture.invalid/?open=hw-fixture&view=work');assert.equal(r.actions[0][1].reply_markup.inline_keyboard[1][0].callback_data,'cq|10000000-0000-0000-0000-000000000001');assert(!JSON.stringify(r.actions[0]).includes('student='))
r=await run({material,rpcError:{code:'40001'}});assert.equal(r.status,409);assert.equal(r.actions.length,0)
r=await run({material,text:'x'.repeat(501)});assert.equal(r.status,400);assert.equal(r.actions.length,0)
console.log('Class post worker: 10 HTTP/RPC scenarios passed, zero external requests')
