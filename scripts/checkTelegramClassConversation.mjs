import {build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const b=await build({entryPoints:['supabase/functions/_shared/tgClassConversation.ts'],bundle:true,write:false,format:'cjs',platform:'node'})
const module={exports:{}};vm.runInNewContext(b.outputFiles[0].text,{module,exports:module.exports,Number,URL})
const {handleClassCallback,handleClassReply}=module.exports
const material={key:'h_a',title:'Work',ref:'lesson~extra',view:'work',due:'2026-12-20'}
const msg={chat:{id:-11,type:'supergroup'},message_id:50,reply_to_message:{message_id:42},message_thread_id:7}
let checks=0
async function run(text,{data={id:'post-a',material},error=null,message=msg,callback=false}={}){
 const calls=[],rpcs=[];const sb={rpc:async(name,args)=>{rpcs.push([name,args]);return{data,error}}};const send=async(method,body)=>{calls.push([method,body])}
 if(callback)await handleClassCallback({id:'click',data:text,message:{...message,message_id:42}},sb,send)
 else await handleClassReply({...message,text},sb,send,'https://fixture.invalid')
 checks++;return{calls,rpcs}
}
let r=await run('срок?');assert.equal(r.calls[0][1].text,'Срок: 20.12.2026');assert.equal(r.calls[0][1].message_thread_id,7);assert.equal(r.rpcs[0][1].p_message,42)
r=await run('/deadline@IskraPlatformBot');assert.equal(r.calls.length,1)
r=await run('мой результат');assert.equal(r.calls.length,1);assert(!JSON.stringify(r.calls).includes('score'));assert.equal(r.calls[0][1].reply_markup.inline_keyboard[0][0].url,'https://fixture.invalid/?open=lesson%7Eextra&view=work')
r=await run('помогите решить');assert.equal(r.calls.length,0);assert.equal(r.rpcs.length,0)
r=await run('срок?',{data:null});assert.equal(r.calls.length,0)
r=await run('срок?',{error:{message:'offline'}});assert.equal(r.calls.length,0)
r=await run('срок?',{message:{...msg,chat:{id:11,type:'private'}}});assert.equal(r.rpcs.length,0)
r=await run('срок?',{message:{...msg,reply_to_message:null}});assert.equal(r.rpcs.length,0)
r=await run('срок?',{data:{id:'post-a',material:{...material,due:null}}});assert.equal(r.calls[0][1].text,'Без срока сдачи')
r=await run('cq|post-a',{callback:true});assert.equal(r.calls[0][0],'answerCallbackQuery');assert.equal(r.calls[0][1].show_alert,true);assert(r.calls[0][1].text.includes('Ответить'));assert(r.calls[0][1].text.length<=200)
r=await run('cq|foreign',{callback:true});assert(r.calls[0][1].text.includes('устарела'))
r=await run('cq|post-a',{callback:true,data:null});assert(r.calls[0][1].text.includes('устарела'))
r=await run('cq|post-a',{callback:true,message:{...msg,chat:{id:11,type:'private'}}});assert.equal(r.rpcs.length,0)
r=await run('debts:0',{callback:true});assert.equal(r.calls.length,0)
console.log(`Class conversation: ${checks} explicit interaction scenarios passed, no Telegram requests`)
