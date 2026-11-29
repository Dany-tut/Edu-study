import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {chromium,devices} from 'playwright'
const out='docs/qa/journal-two-lines-20261129';const results=[]
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1440,height:900}}],['pc-narrow',{viewport:{width:720,height:450}}],['iphone',{...devices['iPhone 13'],viewport:{width:390,height:844}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
try{for(const[platform,options]of matrix)for(const theme of ['light','dark'])for(const students of [1,6]){
 const context=await browser.newContext({...options,deviceScaleFactor:1}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(60000)
 await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:5397')||/^(data|blob):/.test(r.request().url())?r.continue():r.fulfill({json:[]}))
 await page.goto(`http://127.0.0.1:5397/qa/journal-two-lines/index.html?theme=${theme}&students=${students}`,{waitUntil:'domcontentloaded'});await page.locator('.js-col-title').first().waitFor();await page.evaluate(()=>document.fonts.ready);assert.equal(await page.locator('table').getAttribute('aria-colcount'),'51','all 50 distinct fixture columns must exist');assert.equal(await page.locator('tbody tr').count(),students)
 const isPc=platform.startsWith('pc');let baselineDetected=false
 if(isPc&&theme==='light'&&students===1){const bad=await page.addStyleTag({content:'.js-grid-content[data-pc-matrix] .js-head-slots,.js-grid-content[data-pc-matrix] thead th[aria-colindex]:not(:first-child) .js-head-slots{grid-template-rows:28px minmax(54px,auto) 14px}.js-grid-content[data-pc-matrix] :is(.js-col-title,.js-work-title-text){max-height:none!important;overflow:visible!important;--iskra-text-fade-lines:0!important}'});baselineDetected=await page.locator('.js-col-title').evaluateAll(els=>els.some(e=>e.getBoundingClientRect().height>36.5));assert.ok(baselineDetected,'negative control must detect original three-line defect');await page.screenshot({path:`${out}/${platform}-before.png`});await bad.evaluate(e=>e.remove())}
 const tabs=page.locator('.js-tabs button');let workY
 for(const tab of ['Работы','Посещаемость','Работы','Посещаемость']){
  await tabs.filter({hasText:tab}).click();await page.waitForTimeout(120)
  assert.equal(await page.locator('.js-matrix > .js-pending-lessons,.js-matrix > p.cj-note').count(),0,'instruction and pending list must not consume table space')
  const frame=page.locator('.js-matrix-scroll');await frame.evaluate(el=>{el.scrollLeft=0;el.scrollTop=0});await page.waitForTimeout(80)
  const measurements=await frame.evaluate(async el=>{const samples=[];const max=el.scrollWidth-el.clientWidth;for(let n=0;n<=36;n++){el.scrollLeft=max*n/36;await new Promise(requestAnimationFrame);const head=el.querySelector('thead').getBoundingClientRect(),row=el.querySelector('tbody tr')?.getBoundingClientRect();samples.push({height:head.height,rowY:row?.y});}return samples})
  {assert.ok(Math.max(...measurements.map(s=>s.height))-Math.min(...measurements.map(s=>s.height))<1,'virtualized columns must not change header height');assert.ok(Math.max(...measurements.map(s=>s.rowY))-Math.min(...measurements.map(s=>s.rowY))<1,'rows must not jump horizontally');const sizes=await page.locator('.js-col-title').evaluateAll(els=>els.map(e=>({h:e.getBoundingClientRect().height,line:parseFloat(getComputedStyle(e).lineHeight)})));assert.ok(sizes.every(s=>s.h<=s.line*2+.5));const fade=await page.locator('.js-work-title-text').evaluateAll(els=>els.filter(e=>e.scrollHeight>e.clientHeight+1).map(e=>getComputedStyle(e).maskImage));assert.ok(fade.length&&fade.every(mask=>mask!=='none'),'long title must fade');if(platform==='pc'){const y=await frame.evaluate(e=>e.getBoundingClientRect().y);if(workY===undefined)workY=y;assert.ok(Math.abs(y-workY)<1,'tab switch must preserve matrix top')}}
 }
 await page.locator('.js-matrix-scroll').evaluate(el=>{el.scrollLeft=0});await page.waitForTimeout(150)
 const title=page.locator('thead .js-col-title.jh-header-link').first();if(await title.count()){await title.click();assert.match(await page.locator('#opened').textContent(),/^attendance:/);assert.ok((await title.getAttribute('title'))?.length,'full title retained for tooltip')}
 const count=page.locator('.js-tabs .js-pending-count');assert.equal(await count.textContent(),'3')
 await page.getByRole('button',{name:platform==='ipad'?'Отметки':'О посещаемости',exact:true}).click();await page.getByRole('dialog').waitFor();assert.ok(await page.getByText('Незаполненная посещаемость · 3',{exact:true}).isVisible());assert.ok(await page.getByText('Тестовая группа',{exact:false}).count()>=3);await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'})
 if(students===6)await page.screenshot({path:`${out}/${platform}-${theme}-after.png`})
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'page must not overflow');assert.deepEqual(errors,[])
 results.push({platform,theme,students,titleTwoLines:true,headerStable:true,noExtraTableBlock:true,countAndHelp:true,titleClick:true,negativeControl:baselineDetected});console.log(`${platform}/${theme}/${students}: PASS`);await fs.writeFile(`${out}/results.json`,JSON.stringify(results,null,2));await context.close()
}}finally{await browser.close()}
