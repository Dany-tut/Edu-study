import {chooseClassOption} from './telegramCustomSelectFixture.mjs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {startFixture,groupA} from './serveTelegramConversationFixture.mjs'
const out='/tmp/iskra-telegram-design-rules-20261211';mkdirSync(out,{recursive:true})
const server=await startFixture(0),base=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({headless:true,channel:process.env.QA_BROWSER_CHANNEL||undefined}),results=[],failures=[]
const ua={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',ipad:'Mozilla/5.0 (iPad; CPU OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Version/26.5 Mobile/15E148 Safari/604.1',android:'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'}
async function metrics(page){return page.evaluate(()=>{
 const rgba=s=>{const v=s.match(/[\d.]+/g)?.map(Number)||[0,0,0,0];return[v[0],v[1],v[2],v[3]??1]},blend=(a,b)=>[...a.slice(0,3).map((c,i)=>c*a[3]+b[i]*(1-a[3])),1]
 const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0)
 const texts=[]
 for(const el of document.querySelectorAll('.teacher-tg-class .tgg-lead,.teacher-tg-class .ff-label,.teacher-tg-class .ff-note,.teacher-tg-class .teacher-tg-select-trigger,.teacher-tg-class .teacher-tg-preview>strong,.teacher-tg-class .teacher-tg-preview>p,.teacher-tg-class .teacher-tg-preview>span,.teacher-tg-class .teacher-tg-status,.teacher-tg-class .tgg-reset,.teacher-tg-actions iskra-button-label')){
  if(!el.textContent.trim()||el.closest(':disabled'))continue
  const ancestors=[];for(let n=el;n;n=n.parentElement)ancestors.unshift(n)
  let bg=[255,255,255,1];for(const n of ancestors)bg=blend(rgba(getComputedStyle(n).backgroundColor),bg)
  const color=blend(rgba(getComputedStyle(el).color),bg),a=lum(color),b=lum(bg)
  texts.push({text:el.textContent.trim().slice(0,65),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),foreground:color,background:bg})
 }
 const controls=[...document.querySelectorAll('.teacher-tg-class [role="combobox"],.teacher-tg-class input,.teacher-tg-class textarea,.teacher-tg-class .tgg-reset,.teacher-tg-actions button,.teacher-tg-actions a')].filter(el=>el.getBoundingClientRect().height>0).map(el=>{const r=el.getBoundingClientRect(),css=getComputedStyle(el);return{label:el.getAttribute('aria-label')||el.textContent.trim().slice(0,40),w:r.width,h:r.height,font:parseFloat(css.fontSize),x:r.x,y:r.y,tag:el.tagName,field:el.getAttribute('role')==='combobox'}})
 const scroller=document.querySelector('[data-teacher-tg-soft-scroll]');return{texts,controls,platform:document.documentElement.dataset.platform,softEdges:document.querySelectorAll('[data-soft-edge]').length,softScroll:scroller?{h:scroller.clientHeight,total:scroller.scrollHeight,mask:getComputedStyle(scroller).maskImage}:null}
})}
try{
for(const[platform,w,h]of[['pc',1440,900],['pc-low',1280,720],['iphone-small',320,680],['iphone',390,844],['ipad',820,1180],['ipad-wide',1180,820],['android',412,915]])for(const theme of ['light','dark']){
 const context=await browser.newContext({viewport:{width:w,height:h},hasTouch:!platform.startsWith('pc'),userAgent:platform.startsWith('iphone')?ua.iphone:platform.startsWith('ipad')?ua.ipad:platform==='android'?ua.android:undefined,reducedMotion:'reduce'}),page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());await page.goto(base+'/?theme='+theme);await page.waitForFunction(()=>document.querySelector('[role="combobox"][aria-label="Материал для группы"]')?.getAttribute('data-option-count')==='3')
 await chooseClassOption(page,'Материал для группы','l_'+groupA)
 await page.getByLabel('Комментарий к материалу').fill('Длинный комментарий с переносом. '.repeat(12))
 let m=await metrics(page);for(const t of m.texts)if(t.contrast<4.5)failures.push({platform,theme,problem:'contrast',...t});for(const c of m.controls)if(c.h<44||(!platform.startsWith('pc')&&(c.field||['INPUT','TEXTAREA'].includes(c.tag))&&c.font<16))failures.push({platform,theme,problem:'target/font',...c})
 // Cycle the complete form by keyboard. Focus must never leave its dialog.
 await page.getByLabel('Группа Искры').focus();for(let i=0;i<14;i++){await page.keyboard.press('Tab');assert(await page.evaluate(()=>!!document.activeElement.closest('[role="dialog"]')),'Tab escaped '+platform)}
 await page.getByRole('button',{name:'Предпросмотр',exact:true}).click()
 const dialog=page.locator('[role="dialog"]').last(),actions=page.locator('.teacher-tg-actions'),before=await actions.boundingBox()
 const points=[];for(const point of [0,.5,1]){await page.locator('.teacher-tg-class').evaluate((el,p)=>{let area=el;while(area&&!(/auto|scroll/.test(getComputedStyle(area).overflowY)&&area.scrollHeight>area.clientHeight+2))area=area.parentElement;if(area){area.scrollTop=(area.scrollHeight-area.clientHeight)*p;area.dispatchEvent(new Event('scroll'))}},point);await page.waitForTimeout(80);const after=await actions.boundingBox();assert(Math.abs(after.y-before.y)<1,'actions moved with scroll '+platform);points.push({point,actions:after});}
 m=await metrics(page);for(const t of m.texts)if(t.contrast<4.5)failures.push({platform,theme,problem:'preview contrast',...t})
 assert.equal(await dialog.locator('.stk-snow').count(),0)
 if(platform.startsWith('ipad')){assert.equal(await actions.getAttribute('class'),'teacher-tg-actions is-ipad');assert.equal(await dialog.getByRole('button',{name:'Закрыть',exact:true}).count(),1);assert(m.softScroll);assert.equal(m.softScroll.mask,'none');if(m.softScroll.total>m.softScroll.h+2)assert(m.softEdges>0)}
 if(platform.startsWith('iphone')||platform==='android')assert.equal(await dialog.getByRole('button',{name:'Закрыть',exact:true}).count(),0)
 await page.screenshot({path:`${out}/${platform}-${theme}-preview.png`})
 await page.getByRole('button',{name:'Отправить в общий чат',exact:true}).click();await page.getByText('Сообщение отправлено в общий чат.',{exact:true}).waitFor();assert.equal(await page.locator('.teacher-tg-status.is-success').count(),1)
 const success=await metrics(page);for(const t of success.texts)if(t.contrast<4.5)failures.push({platform,theme,problem:'success contrast',...t})
 // 200% desktop layout simulation halves the CSS viewport; native pinch zoom remains untested.
 let zoom={notTested:'Physical browser/pinch zoom'};if(platform.startsWith('pc')){await page.setViewportSize({width:Math.round(w/2),height:Math.round(h/2)});await page.waitForTimeout(700);zoom=await actions.boundingBox();assert(zoom.x>=-1&&zoom.x+zoom.width<=w/2+1,'zoom layout horizontal '+platform);assert(zoom.y>=-1&&zoom.y+zoom.height<=h/2+1,'zoom layout vertical '+platform+' '+JSON.stringify(zoom))}
 await page.screenshot({path:`${out}/${platform}-${theme}-zoom.png`});assert.deepEqual(errors,[])
 results.push({platform,theme,metrics:m,scroll:points,zoom,status:'PASS'});await context.close()
}
writeFileSync(out+'/results.json',JSON.stringify({results,failures},null,2));assert.deepEqual(failures,[]);console.log(`Telegram design rules: ${results.length} platform/theme checks; contrast, targets, focus, pinned actions, Loop labels, iOS edges, status and desktop 200% layout passed`)
}finally{await browser.close();await new Promise(r=>server.close(r))}
