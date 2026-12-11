import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {startFixture,groupA,groupB} from './serveTelegramConversationFixture.mjs'
import {chooseClassOption} from './telegramCustomSelectFixture.mjs'
const server=await startFixture(0),base=`http://127.0.0.1:${server.address().port}`,out='/tmp/iskra-telegram-lesson-entry';mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:process.env.QA_BROWSER_CHANNEL||'chrome',headless:true}),results=[]
const ua={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',ipad:'Mozilla/5.0 (iPad; CPU OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',android:'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'}
try{
for(const[platform,w,h]of[['pc',1440,900],['iphone',320,680],['ipad',820,1180],['ipad-wide',1180,820],['android',412,915]])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width:w,height:h},userAgent:platform.startsWith('ipad')?ua.ipad:ua[platform],hasTouch:platform!=='pc',reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
 const enter=()=>page.getByRole('button',{name:platform.startsWith('ipad')?'В чат':'Написать в чат группы',exact:true}).click()
 const close=()=>platform==='iphone'||platform==='android'?page.keyboard.press('Escape'):page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click()
 const preview=()=>page.getByRole('button',{name:'Предпросмотр',exact:true})
 await page.goto(`${base}/?entry=lesson&theme=${theme}`);await enter()
 const mat=page.getByRole('combobox',{name:'Материал для группы',exact:true})
 await page.waitForFunction(()=>document.querySelector('[aria-label="Материал для группы"]')?.getAttribute('data-value')==='l_exact')
 await page.waitForFunction(()=>!document.querySelector('[aria-label="Материал для группы"]').disabled)
 await chooseClassOption(page,'Материал для группы','l_exact');assert.equal(await mat.getAttribute('data-value'),'l_exact')
 await chooseClassOption(page,'Материал для группы','');await chooseClassOption(page,'Материал для группы','l_exact');assert.equal(await mat.getAttribute('data-value'),'l_exact')
 assert.equal(await page.getByRole('combobox',{name:'Группа Искры',exact:true}).count(),0)
 assert.equal(await page.getByText('Группа А — химия',{exact:true}).count(),1)
 assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
 assert.deepEqual(await page.evaluate(()=>window.qa.rpcs.find(r=>r[0]==='tg_class_schedule_material')[1]),{p_schedule:'schedule-a',p_group:groupA})
 await page.getByLabel('Комментарий к материалу').fill('Повторите тему перед занятием.')
 await page.screenshot({path:`${out}/${platform}-${theme}-lesson.png`})
 await preview().click();await page.getByText('Получатель: Учебный чат А',{exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
 await close();await page.getByRole('dialog').waitFor({state:'detached'});await enter();await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>window.qa.rpcs.filter(r=>r[0]==='tg_class_schedule_material').length),1)
 await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).click();await page.getByRole('button',{name:'Новое сообщение',exact:true}).waitFor()
 const sent=await page.evaluate(()=>window.qa.sends);assert.equal(sent.length,1);assert.equal(sent[0].chat,-11);assert.equal(sent[0].material.ref,'exact-a')
 await page.goto(`${base}/?entry=home&theme=${theme}`);await enter();await chooseClassOption(page,'Группа Искры',groupB);await page.getByText('Учебный чат Б',{exact:true}).waitFor();await page.getByLabel('Сообщение для группы').fill('Не забудьте тетради.');await preview().click();await page.getByText('Получатель: Учебный чат Б',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
 await close();await page.getByRole('dialog').waitFor({state:'detached'});await page.getByRole('button',{name:'Интеграции',exact:true}).click();await page.getByText('Учебный чат А',{exact:true}).waitFor();assert.equal(await page.getByRole('textbox').count(),0);assert.equal(await preview().count(),0);await page.getByRole('button',{name:'Отключить общий чат',exact:true}).waitFor();await page.screenshot({path:`${out}/${platform}-${theme}-settings.png`})
 const settingsCount=await page.evaluate(()=>window.qa.rpcs.filter(r=>r[0]==='tg_class_schedule_material').length);assert.equal(settingsCount,0)
 await page.goto(`${base}/?entry=lesson&theme=${theme}`);await page.evaluate(()=>window.qa.mode='missing');await enter();await page.getByText('Этот урок пока недоступен ученикам.',{exact:false}).waitFor();assert.equal(await mat.getAttribute('data-value'),'');await page.getByLabel('Сообщение для группы').fill('Напоминание без ссылки');assert.equal(await preview().isEnabled(),true)
 await page.goto(`${base}/?entry=lesson&theme=${theme}`);await page.evaluate(()=>window.qa.mode='context-error');await enter();await page.getByText('Не удалось загрузить урок.',{exact:false}).waitFor();assert.equal(await preview().isDisabled(),true);await page.evaluate(()=>window.qa.mode='success');await page.getByRole('button',{name:'Повторить',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="Материал для группы"]')?.getAttribute('data-value')==='l_exact')
 assert.deepEqual(errors,[]);results.push({platform,theme,lessonContext:'PASS',manualPreview:'PASS',settingsOnly:'PASS',missingAndRetry:'PASS'});await ctx.close()
}
writeFileSync(out+'/results.json',JSON.stringify(results,null,2));console.log(`Lesson/home/settings: ${results.length} platform/theme flows passed; no production network`)
}finally{await browser.close();await new Promise(r=>server.close(r))}
