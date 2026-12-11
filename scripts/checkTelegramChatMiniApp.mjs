import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {startFixture,groupA,groupB} from './serveTelegramConversationFixture.mjs'
import {chooseClassOption} from './telegramCustomSelectFixture.mjs'
const server=await startFixture(0),base=`http://127.0.0.1:${server.address().port}`,out='/tmp/iskra-telegram-chat-miniapp';mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true}),results=[];let activePage,activeCase
const ua={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',ipad:'Mozilla/5.0 (iPad; CPU OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',android:'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'}
try{for(const[platform,w,h]of[['pc',1440,900],['iphone',320,680],['ipad',820,1180],['ipad-wide',1180,820],['android',412,915]])for(const theme of ['light','dark']){
 if(process.env.QA_CASE&&process.env.QA_CASE!==platform+'-'+theme)continue
 activeCase=platform+'-'+theme
 const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:platform!=='pc',userAgent:platform.startsWith('ipad')?ua.ipad:ua[platform],reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[];activePage=page;page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
 await page.addInitScript(()=>{window.TelegramWebviewProxy={postEvent:(type,data)=>{window.__tgEvents=(window.__tgEvents||[]).concat([[type,data]])}}})
 await page.goto(`${base}/?entry=miniapp&theme=${theme}`);await page.getByText('Учебный чат А',{exact:true}).waitFor()
 const queries=await page.evaluate(()=>window.qa.queries);assert(queries.some(q=>q[0]==='groups'&&q[1]==='created_by'&&q[2]==='fixture-teacher'));assert(queries.some(q=>q[0]==='groups'&&q[1]==='is_individual'&&q[2]===false))
 assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
 await chooseClassOption(page,'Группа Искры',groupB);await page.getByText('Учебный чат Б',{exact:true}).waitFor()
 await page.getByLabel('Сообщение для группы').fill('Завтра начнём с повторения. Возьмите тетради.');await page.screenshot({path:`${out}/${platform}-${theme}-draft.png`})
 const preview=page.getByRole('button',{name:'Предпросмотр',exact:true});await preview.click();await page.getByText('Получатель: Учебный чат Б',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
 await page.getByRole('button',{name:'Редактировать',exact:true}).click();assert.match(await page.getByLabel('Сообщение для группы').inputValue(),/Возьмите тетради/)
 await preview.click();await page.evaluate(()=>window.qa.mode='unknown');await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).click();await page.getByRole('button',{name:'Проверить отправку',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Редактировать',exact:true}).isDisabled(),true)
 await page.evaluate(()=>window.qa.mode='success');await page.getByRole('button',{name:'Проверить отправку',exact:true}).click();await page.getByRole('button',{name:'Новое сообщение',exact:true}).waitFor();const sends=await page.evaluate(()=>window.qa.sends);assert.equal(sends.length,2);assert.equal(sends[0].id,sends[1].id);assert.equal(sends[0].chat,-22);assert.equal(sends[0].material,null)
 await page.screenshot({path:`${out}/${platform}-${theme}-sent.png`});await page.keyboard.press('Escape');await page.waitForFunction(()=>window.__tgEvents?.some(e=>e[0]==='web_app_close'))
 await page.goto(`${base}/?entry=miniapp&theme=${theme}&failure=groups-error`);await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('dialog').count(),0);await page.evaluate(()=>window.qa.mode='success');await page.getByRole('button',{name:'Повторить',exact:true}).click();await page.getByText('Учебный чат А',{exact:true}).waitFor()
 await page.goto(`${base}/?entry=miniapp&theme=${theme}&emptyGroups=1`);await page.getByText('Сначала создай группу в Искре.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Предпросмотр',exact:true}).count(),0)
 assert.deepEqual(errors,[]);results.push({platform,theme,ownGroups:true,previewBeforeSend:true,receiptRetrySameId:true,closeIPC:true,loadRetry:true,emptyGroups:true});await ctx.close()
}writeFileSync(out+(process.env.QA_CASE?'/results-filter.json':'/results.json'),JSON.stringify(results,null,2));console.log(`Telegram Mini App: ${results.length} platform/theme flows passed; production page + composer, synthetic transport only`)}catch(error){console.error('Failed case',activeCase,await activePage?.evaluate(()=>({body:document.body.innerText,sends:window.qa?.sends,mode:window.qa?.mode})));await activePage?.screenshot({path:out+'/failure.png'});throw error}finally{await browser.close();await new Promise(r=>server.close(r))}
