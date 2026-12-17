// Execute the real Edge handler with a stub database: unauthorized requests must never write.
import {readFileSync} from 'node:fs'
import {transformSync,build} from 'esbuild'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const path=process.env.QA_WEBHOOK_SOURCE||'supabase/functions/tg-webhook/index.ts'
const source=transformSync(readFileSync(path,'utf8').replace(/^import .*;\s*$/gm,''),{loader:'ts',format:'cjs'}).code
const classModule={exports:{}};
const classBundle=await build({entryPoints:['supabase/functions/_shared/tgClassConversation.ts'],bundle:true,write:false,platform:'node',format:'cjs'});
vm.runInNewContext(classBundle.outputFiles[0].text,{module:classModule,exports:classModule.exports,Number,URL});
const {handleClassCallback,handleClassReply}=classModule.exports;
const composeModule={exports:{}};const composeBundle=await build({entryPoints:['supabase/functions/_shared/tgClassCompose.ts'],bundle:true,write:false,platform:'node',format:'cjs'});vm.runInNewContext(composeBundle.outputFiles[0].text,{module:composeModule,exports:composeModule.exports,URL});const{handleClassComposeCommand}=composeModule.exports;
const studentModule={exports:{}};
const studentBundle=await build({entryPoints:['supabase/functions/_shared/tgStudentConversation.ts'],bundle:true,write:false,platform:'node',format:'cjs'});
vm.runInNewContext(studentBundle.outputFiles[0].text,{module:studentModule,exports:studentModule.exports,Number,URL});
const {handleStudentConversation,studentIntent}=studentModule.exports;
async function invoke(secret,header,body,claim='Анна',parent=false,stops={}){
 let handler,writes=0;const debtCalls=[]
 const rpcs=[],replies=[],logged=[],telegram=[],stickers=[]
 const db={from(table){return {upsert(row){writes++;logged.push(row.last_message_text);return {select(){return {single:async()=>({data:{id:'fixture-thread'},error:null})}}}},async insert(row){writes++;logged.push(row.text);return {error:null}}}},
  async rpc(name,args){rpcs.push([name,args]);return {data:name==='tg_link_claim'?claim:(name in stops?stops[name]:name==='teacher_lesson_telegram_stop'?false:1),error:null}}}
 const fetch=async(url,init)=>{
 if(url.endsWith('/ogonek-heart-sticker.webp')) return new Response(new Uint8Array([1,2]),{headers:{'content-type':'image/webp'}});
 if(url.endsWith('/sendSticker')) {stickers.push(init.body.get('chat_id'));return Response.json({ok:true})}
 const payload=JSON.parse(init.body);replies.push(payload.text??payload.caption);telegram.push(payload);return Response.json({ok:true})}
 vm.runInNewContext(source,{Request,Response,Date,JSON,URL,fetch,AbortSignal,FormData,handleStudentConversation,handleClassComposeCommand,handleClassCallback,handleClassReply,Deno:{env:{get:n=>n==='TELEGRAM_WEBHOOK_SECRET'?secret:n==='TG_LINK_BASE'?'https://iskra.example':'fixture'},serve:fn=>handler=fn},createClient:()=>db,tgImage:(base,name)=>base+'/telegram/cards/'+name+'.jpg?v=20261211-readable',showDebts:async(...args)=>{debtCalls.push(args.slice(2));return true},handleParentCommand:async()=>parent})
 const response=await handler(new Request('https://fixture.invalid',{method:'POST',headers:{'content-type':'application/json',...(header?{'x-telegram-bot-api-secret-token':header}:{})},body:JSON.stringify(body)}))
 return {status:response.status,writes,rpcs,replies,logged,debtCalls,telegram,stickers}
}
const pick=({status,writes})=>({status,writes})
const msg={message:{message_id:1,text:'Synthetic fixture',chat:{id:1,first_name:'Fixture',type:'private'}}}
for(const [secret,header] of [[undefined,undefined],[undefined,'attacker'],['configured',undefined],['configured','wrong']])assert.deepEqual(pick(await invoke(secret,header,msg)),{status:403,writes:0})
assert.deepEqual(pick(await invoke('configured','configured',{})),{status:200,writes:0})
const plain=await invoke('configured','configured',msg)
assert.deepEqual(pick(plain),{status:200,writes:2})
assert.equal(plain.rpcs.length,0,'обычное сообщение не трогает привязку')
// /start <код>: привязка, ответ боту, код не попадает в журнал диалогов.
const code='0123456789abcdef0123456789abcdef'
const start=await invoke('configured','configured',{message:{...msg.message,text:`/start ${code}`}})
assert.deepEqual(JSON.parse(JSON.stringify(start.rpcs)),[['tg_link_claim',{p_code:code,p_chat:1,p_username:null,p_first_name:'Fixture'}]])
assert.match(start.replies[0],/Анна, готово!/)
assert.ok(start.logged.every(t=>!t.includes(code)),'код ссылки записан в журнал диалогов')
const stale=await invoke('configured','configured',{message:{...msg.message,text:`/start ${code}`}},null)
assert.match(stale.replies[0],/устарела/)
// В группе /start <код> не привязывает (код мог бы увидеть кто угодно).
const group=await invoke('configured','configured',{message:{...msg.message,text:`/start ${code}`,chat:{id:-5,type:'group'}}})
assert.equal(group.rpcs.length,0)
assert.equal(group.writes,0,'group discussion must not enter personal inbox')
assert.deepEqual(pick(await invoke('configured','configured',{message:{...msg.message,chat:{id:-5,type:'group'}}})),{status:200,writes:0})
// Правка старого сообщения не привязывает.
assert.equal((await invoke('configured','configured',{edited_message:{...msg.message,text:`/start ${code}`}})).rpcs.length,0)
// /stop гасит обе подписки: родительские отчёты и напоминания ученику.
const stopMsg={message:{...msg.message,text:'/stop'}}
const both=await invoke('configured','configured',stopMsg)
assert.deepEqual(JSON.parse(JSON.stringify(both.rpcs)).map(r=>r[0]).sort(),['parent_contact_stop_chat','teacher_lesson_telegram_stop','tg_unlink_chat'])
assert.match(both.replies[0],/отчёты и напоминания/)
const onlyStudent=await invoke('configured','configured',stopMsg,'Анна',false,{parent_contact_stop_chat:0})
assert.match(onlyStudent.replies[0],/Уведомления отключены/)
assert.equal(onlyStudent.writes,2,'/stop ученика пишется в обращения, как раньше')
const onlyParent=await invoke('configured','configured',stopMsg,'Анна',false,{tg_unlink_chat:0})
assert.match(onlyParent.replies[0],/отчёты больше не придут/)
assert.equal(onlyParent.writes,0,'/stop родителя в обращения не пишется')
const nobody=await invoke('configured','configured',stopMsg,'Анна',false,{tg_unlink_chat:0,parent_contact_stop_chat:0})
assert.equal(nobody.replies.length,0)
// /start p_<код> и /stop родителя обрабатывает parentLink и не пишет их в обращения.
const par=await invoke('configured','configured',msg,'Анна',true)
assert.deepEqual(pick(par),{status:200,writes:0})
assert.equal(par.rpcs.length,0,'команда родителя не трогает привязку ученика')
const classToken='c_'+'a'.repeat(32)
const classChat=await invoke('configured','configured',{message:{...msg.message,text:'/start@IskraPlatformBot '+classToken,chat:{id:-11,type:'supergroup',title:'Fixture class'}}})
assert.deepEqual(JSON.parse(JSON.stringify(classChat.rpcs)),[['tg_class_capture',{p_token:classToken,p_chat:-11,p_title:'Fixture class'}]])
assert.equal(classChat.replies.length,0,'connection must not publish anything to class')
assert.equal(classChat.writes,0,'connect token must not reach dialog log')
const privateClass=await invoke('configured','configured',{message:{...msg.message,text:'/start '+classToken}})
assert(!privateClass.rpcs.some(x=>x[0]==='tg_class_capture'))
console.log('Telegram webhook: 18 authorization/handler cases passed; parent /start handled by parentLink; /stop stops both subscriptions; missing configuration denies writes; /start code links privately without logging the code; /stop unlinks')

const debts=await invoke('configured','configured',{message:{...msg.message,text:'/debts',from:{id:1}}});
assert.equal(debts.debtCalls.length,1);assert.equal(debts.writes,0);
for(const update of [
 {message:{...msg.message,text:'/debts',from:{id:2}}},
 {message:{...msg.message,text:'/debts',from:{id:1},chat:{id:-5,type:'supergroup'}}},
 {edited_message:{...msg.message,text:'/debts',from:{id:1}}},
 {callback_query:{id:'cb',data:'debts:1',from:{id:2},message:{...msg.message}}},
 {callback_query:{id:'cb',data:'debts:1',from:{id:1},message:{...msg.message,chat:{id:-5,type:'group'}}}}
])assert.equal((await invoke('configured','configured',update)).debtCalls.length,0);
const pagination=await invoke('configured','configured',{callback_query:{id:'cb',data:'debts:99999',from:{id:1},message:msg.message}});
assert.deepEqual(JSON.parse(JSON.stringify(pagination.debtCalls)),[[1,99999,1]]);assert.equal(pagination.writes,0);
console.log('Telegram debts authorization: 7 private/foreign/group/edited/pagination cases passed');

for(const text of ['/post','/chat@IskraPlatformBot','Отправить в чат','/start post','/start','/menu']){
 const result=await invoke('configured','configured',{message:{...msg.message,from:{id:1},text}})
 assert.equal(result.writes,0);assert.equal(result.rpcs.length,0)
 const button=result.telegram[0].reply_markup.inline_keyboard.flat().find(b=>b.text==='Отправить в чат')
 assert.equal(button.web_app.url,'https://iskra.example/?tgcompose=1')
 assert.equal(result.telegram[0].chat_id,1)
}
for(const chat of [{id:-10,type:'group'},{id:-11,type:'supergroup'},{id:-12,type:'channel'},{id:1,type:'private'}]){
 const r=await invoke('configured','configured',{message:{...msg.message,from:{id:999},chat,text:'/post'}})
 assert.equal(r.writes,0);assert.equal(r.telegram.length,0)
}
console.log('Telegram Mini App entry: 10 private-only command/menu guards passed; no group publication or database write')

const q='q:30000000-0000-0000-0000-000000000001'
const realMessage=(text,extra={})=>({update_id:19,message:{...msg.message,text,from:{id:1},...extra}})
const call=(update,result)=>invoke('configured','configured',update,'Анна',false,{tg_student_conversation:result})
for(const [text,kind,expected,sticky] of [
 ['Спасибо большое! 💜','thanks',/как мило/i,true],
 ['Хорошо)','okay',/получится/,true],
 ['Я устал','tired',/отдохнуть/,false],
 ['отстань пожалуйста','pause',/передышку/,false],
 ['Нужна помощь','help',/скриншот/,false],
 ['ДЗ не открывается','logged',/Ответ придёт сюда/,false],
 ['напомни позже','later',/Когда напомнить/,false],
]) {
 const r=await call(realMessage(text),{kind,target:q})
 assert.equal(r.rpcs[0][0],'tg_student_conversation')
 assert.equal(r.writes,0,'recognized actions do not take the legacy inbox path')
 assert.match(r.replies[0],expected)
 assert.deepEqual(r.stickers,sticky?['1']:[])
}
const photo=await call(realMessage(undefined,{photo:[{file_id:'small'},{file_id:'large'}],reply_to_message:{message_id:87}}),{kind:'logged'})
assert.equal(photo.rpcs[0][1].p_message.image,'large')
assert.equal(photo.rpcs[0][1].p_message.reply,87)
assert.equal(photo.rpcs[0][1].p_action,'report')
for(const [suffix,kind] of [['help','help'],['later','later'],['hour','Напомню сегодня в 18:00 МСК'],['tomorrow','Напомню завтра в 18:00 МСК']]){
 const cb={update_id:20,callback_query:{id:'tap',from:{id:1},message:msg.message,data:'sc|'+suffix+'|'+q}}
 const r=await call(cb,{kind,target:q})
 assert.equal(r.rpcs[0][1].p_message.target,q)
 assert.equal(r.telegram[0].callback_query_id,'tap')
 assert.ok(r.telegram[1].text)
}
const foreign=await call({update_id:21,callback_query:{id:'tap',from:{id:2},message:msg.message,data:'sc|later|'+q}},{kind:'later',target:q})
assert.equal(foreign.rpcs.length,0)
assert.equal(foreign.telegram[0].text,'Кнопка устарела')
assert.equal((await call(realMessage('Спасибо'),{kind:'duplicate'})).telegram.length,0)
assert.equal(studentIntent('Спасибо, но домашка не открывается'),'report')
assert.equal(studentIntent('не отстань'),'other')
assert.equal(studentIntent('Хватит напоминать!'),'pause')
assert.equal(studentIntent('Устала 😪'),'tired')
console.log('Student bot: free text, sticker, help, screenshot, timed actions, foreign callback and retry passed')
