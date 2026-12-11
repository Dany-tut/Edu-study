import {chooseClassOption} from './telegramCustomSelectFixture.mjs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {startFixture,groupA,groupB} from './serveTelegramConversationFixture.mjs'
const server=await startFixture(0),base=`http://127.0.0.1:${server.address().port}`,out=process.env.QA_OUTPUT_DIR||'/tmp/iskra-telegram-conversation-20261211'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({headless:true,channel:process.env.QA_BROWSER_CHANNEL||undefined}),errors=[],results=[]
const matrix=[['pc',1440,900],['pc-low',1280,720],['iphone-small',320,680],['iphone',390,844],['ipad',820,1180],['ipad-wide',1180,820],['android',412,915]]
const ua={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',ipad:'Mozilla/5.0 (iPad; CPU OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',android:'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'}
async function open(platform='pc',width=1440,height=900,theme='light',motion='reduce'){
 const context=await browser.newContext({viewport:{width,height},hasTouch:!platform.startsWith('pc'),userAgent:platform.startsWith('iphone')?ua.iphone:platform.startsWith('ipad')?ua.ipad:platform==='android'?ua.android:undefined,reducedMotion:motion})
 const page=await context.newPage();await page.addInitScript(()=>{window.motionFrames=[];function frame(t){const el=document.querySelector('.teacher-tg-class');if(el){const r=el.getBoundingClientRect();window.motionFrames.push({t,x:r.x,y:r.y,w:r.width,h:r.height,opacity:getComputedStyle(el).opacity,preview:!!el.querySelector('.teacher-tg-preview')})}if(window.motionFrames.length<1000)requestAnimationFrame(frame)}requestAnimationFrame(frame)});page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());await page.goto(base+'/?theme='+theme);await page.getByText('Учебный чат А',{exact:true}).waitFor();await page.getByLabel('Материал для группы').waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('[role="combobox"][aria-label="Материал для группы"]')?.getAttribute('data-option-count')==='3');return{page,context}
}
try{
 for(const [platform,width,height] of matrix)for(const theme of ['light','dark']){
  const{page,context}=await open(platform,width,height,theme)
  assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
  await chooseClassOption(page,'Материал для группы','h_'+groupA)
  await page.getByLabel('Комментарий к материалу').fill('Решаем задания 1–5. Вопросы обсуждаем под карточкой.')
  await page.screenshot({path:`${out}/${platform}-${theme}-compose.png`})
  await page.getByRole('button',{name:'Предпросмотр',exact:true}).click()
  await page.locator('.teacher-tg-preview').waitFor()
  assert.equal(await page.locator('.teacher-tg-preview strong').innerText(),'Задание · Квадратные уравнения <А>')
  assert((await page.locator('.teacher-tg-preview').innerText()).includes('20.12.2026'))
  assert.equal(await page.evaluate(()=>window.qa.sends.length),0)
  await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).scrollIntoViewIfNeeded()
  await page.screenshot({path:`${out}/${platform}-${theme}-preview.png`})
  const geom=await page.locator('.teacher-tg-class').evaluate(el=>({width:el.getBoundingClientRect().width,overflow:el.scrollWidth>el.clientWidth+1,platform:document.documentElement.dataset.platform}))
  assert.equal(geom.overflow,false,platform+' horizontal overflow')
  await page.getByRole('button',{name:'Редактировать',exact:true}).click()
  assert.equal(await page.getByLabel('Комментарий к материалу').inputValue(),'Решаем задания 1–5. Вопросы обсуждаем под карточкой.')
  await page.getByRole('button',{name:'Предпросмотр',exact:true}).click()
  await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).evaluate(el=>{el.click();el.click()})
  await page.getByText('Сообщение отправлено в общий чат.',{exact:true}).waitFor()
  const sends=await page.evaluate(()=>window.qa.sends);assert.equal(sends.length,1);assert.equal(sends[0].chat,-11);assert.equal(sends[0].material.ref,'lesson-a')
  const reads=await page.evaluate(()=>window.qa.reads.length);await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.qa.reads.length),reads)
  results.push({platform,theme,width,height,geom,status:'PASS'});await context.close()
 }
 for(const[platform,width,height]of[['pc',1440,900],['iphone',390,844]]){
  const{page,context}=await open(platform,width,height,'light','no-preference')
  await chooseClassOption(page,'Материал для группы','h_'+groupA);await page.getByLabel('Комментарий к материалу').fill('Вопросы обсуждаем здесь.')
  await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();await page.waitForTimeout(700)
  for(let i=0;i<5;i++){await page.keyboard.press('Escape');await page.getByRole('button',{name:'Открыть общий чат',exact:true}).click();await page.waitForTimeout(40)}
  await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).waitFor();assert((await page.locator('.teacher-tg-preview').innerText()).includes('Вопросы обсуждаем здесь.'))
  const frames=await page.evaluate(()=>window.motionFrames);assert(frames.length>10);assert(frames.some(f=>f.preview));writeFileSync(out+'/'+platform+'-motion.json',JSON.stringify(frames))
  const overflow=[]
  for(const point of [0,.5,1]){
   const metrics=await page.locator('.teacher-tg-class').evaluate((el,point)=>{let area=el;while(area&&!(area.scrollHeight>area.clientHeight+2&&/auto|scroll/.test(getComputedStyle(area).overflowY)))area=area.parentElement;if(!area)return{scroll:false};area.scrollTop=(area.scrollHeight-area.clientHeight)*point;area.dispatchEvent(new Event('scroll'));return{scroll:true,top:area.scrollTop,height:area.clientHeight,total:area.scrollHeight,class:area.className}},point)
   await page.waitForTimeout(80);await page.screenshot({path:out+'/'+platform+'-overflow-'+point+'.png'});overflow.push(metrics)
  }
  writeFileSync(out+'/'+platform+'-overflow.json',JSON.stringify(overflow));await context.close()
 }
 const{page,context}=await open()
 async function choose(){await chooseClassOption(page,'Материал для группы','h_'+groupA);await page.getByRole('button',{name:'Предпросмотр',exact:true}).click()}
 await choose();await page.evaluate(()=>window.qa.mode='changed');await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).click();await page.getByText('Материал изменился. Выбери его заново и проверь предпросмотр.',{exact:true}).waitFor();assert.equal(await page.locator('.teacher-tg-preview').count(),0)
 await page.waitForFunction(()=>!document.querySelector('[role="combobox"][aria-label="Материал для группы"]').disabled);await choose();await page.evaluate(()=>window.qa.mode='unknown');await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).click();await page.getByRole('button',{name:'Проверить отправку',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Редактировать',exact:true}).isDisabled(),true);const id=await page.evaluate(()=>window.qa.sends.at(-1).id);await page.getByRole('button',{name:'Проверить отправку',exact:true}).click();await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.qa.sends.at(-1).id),id)
 await page.evaluate(()=>window.qa.mode='success');await page.getByRole('button',{name:'Проверить отправку',exact:true}).click();await page.getByRole('button',{name:'Новое сообщение',exact:true}).click();await chooseClassOption(page,'Материал для группы','');await page.keyboard.press('Escape');await page.getByRole('button',{name:'Открыть общий чат',exact:true}).click();await page.getByText('Учебный чат А',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('[role="combobox"][aria-label="Материал для группы"]')?.getAttribute('data-option-count')==='3')
 await page.getByLabel('Сообщение для группы').fill('a'.repeat(800));await chooseClassOption(page,'Материал для группы','h_'+groupA);assert.equal((await page.getByLabel('Комментарий к материалу').inputValue()).length,800);assert.equal(await page.getByRole('button',{name:'Предпросмотр',exact:true}).isDisabled(),true)
 await chooseClassOption(page,'Группа Искры',groupB);await page.getByText('Учебный чат Б',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('[role="combobox"][aria-label="Материал для группы"]')?.getAttribute('data-option-count')==='3');assert.equal(await page.getByLabel('Сообщение для группы').inputValue(),'');await chooseClassOption(page,'Материал для группы','h_'+groupB);await page.getByRole('button',{name:'Предпросмотр',exact:true}).click();assert((await page.locator('.teacher-tg-preview').innerText()).includes('English homework B'));assert(!(await page.locator('.teacher-tg-preview').innerText()).includes('Квадратные'))
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Открыть общий чат',exact:true}).click();await page.getByText('Учебный чат Б',{exact:true}).waitFor();assert((await page.locator('.teacher-tg-preview').innerText()).includes('English homework B'));await chooseClassOption(page,'Группа Искры',groupA);await page.getByText('Учебный чат А',{exact:true}).waitFor();await page.waitForFunction(()=>document.querySelector('[role="combobox"][aria-label="Материал для группы"]')?.getAttribute('data-option-count')==='3')
 await page.getByLabel('Найти задание или урок').fill('slow');await page.waitForTimeout(300);await page.getByLabel('Найти задание или урок').fill('empty');await page.getByText('Материалов не найдено. Можно отправить объявление.',{exact:true}).waitFor();await page.waitForTimeout(1000);assert.equal(await page.getByLabel('Материал для группы').getAttribute('data-option-count'),'1')
 await page.evaluate(()=>window.qa.delayA=true);await chooseClassOption(page,'Группа Искры',groupB);await page.getByText('Учебный чат Б',{exact:true}).waitFor();await chooseClassOption(page,'Группа Искры',groupA);await page.waitForTimeout(50);await chooseClassOption(page,'Группа Искры',groupB);await page.getByText('Учебный чат Б',{exact:true}).waitFor();await page.waitForTimeout(1000);assert.equal(await page.getByText('Учебный чат А',{exact:true}).count(),0)
 await page.clock.install();const reads=await page.evaluate(()=>window.qa.reads.length);await page.clock.fastForward(15000);assert.equal(await page.evaluate(()=>window.qa.reads.length),reads)
 await context.close()
 assert.deepEqual(errors,[]);writeFileSync(out+'/results.json',JSON.stringify({results,errors,extra:'changed preview, uncertain retry UUID, long draft preserved, group A/B, Escape',engine:'Chromium synthetic data; no real Telegram or production auth'},null,2));console.log(`Telegram conversation browser: ${results.length} platform/theme flows + error/ownership scenarios passed; ${out}`)
}finally{await browser.close();await new Promise(r=>server.close(r))}
