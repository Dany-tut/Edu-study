import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
process.env.VITE_SUPABASE_URL='http://127.0.0.1:9'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='test-data-fixture'
const out=process.env.ISKRA_QA_OUTPUT||'/tmp/iskra-admin-test-data-browser'
mkdirSync(out,{recursive:true})
const server=await createServer({cacheDir:'node_modules/.cache/test-data-vite',optimizeDeps:{entries:['qa/test-data/index.html']},server:{host:'127.0.0.1',port:5196,strictPort:true,hmr:false,watch:{ignored:['**/*']}}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true})
const results=[], errors=[]
try {
 for(const [platform,width,height] of [['pc',1440,900],['pc',1280,720],['iphone',390,844],['iphone',320,568],['ipad',820,1180],['ipad',1180,820],['android',412,915]]) {
  for(const theme of ['light','dark']) {
   const context=await browser.newContext({viewport:{width,height}})
   const page=await context.newPage()
   page.on('pageerror',error=>errors.push(error.message))
   let status=null, creates=0, reads=0, failRead=false, failWrite=false
   const ready={id:'fixture',until:'2026-12-18',nextRefresh:'2026-12-06',refreshedAt:'2026-11-29T10:00:00Z',students:24,groups:4,courses:4,lessons:132,homework:84,progress:240,attendance:288,calendar:84}
   await page.route('**/rest/v1/**',async route=>{
    const url=route.request().url()
    if(url.includes('/rpc/admin_test_data_status')) {
     reads++
     if(failRead)return route.fulfill({status:500,json:{message:'fixture unavailable'}})
     return route.fulfill({json:status})
    }
    if(url.includes('/rpc/admin_refresh_test_data')) {
     creates++
     await new Promise(resolve=>setTimeout(resolve,160))
     if(failWrite)return route.fulfill({status:500,json:{message:'fixture failed'}})
     status=ready
     return route.fulfill({json:{id:ready.id,until:ready.until,nextRefresh:ready.nextRefresh}})
    }
    return route.fulfill({json:[]})
   })
   await page.goto('http://127.0.0.1:5196/qa/test-data/',{waitUntil:'domcontentloaded'})
   await page.evaluate(({theme,platform})=>{document.documentElement.dataset.theme=theme;document.documentElement.dataset.platform=platform},{theme,platform})
   await page.getByRole('button',{name:/Обновить тестовый календарь/}).click()
   const create=page.getByRole('button',{name:'Создать тестовый набор',exact:true})
   await create.waitFor()
   await page.waitForFunction(()=>!document.querySelector('.admin-test-data-primary')?.disabled)
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('admin_tab')),'test-data')
   await create.focus();await page.keyboard.press('Enter')
   await page.getByRole('button',{name:'Обновить на 20 дней',exact:true}).waitFor()
   assert.equal(creates,1)
   assert.ok((await page.locator('.admin-test-data').innerText()).includes('240'))
   const update=page.getByRole('button',{name:'Обновить на 20 дней',exact:true})
   // Dispatch two clicks synchronously: the handler ref must serialize them even before rerender.
   await update.evaluate(button=>{button.click();button.click()})
   await page.getByRole('status').filter({hasText:'Тестовый набор обновлён'}).waitFor()
   assert.equal(creates,2,'Only one request from the double click')
   await page.waitForTimeout(80)
   assert(reads<=5,'No effect-driven request loop')
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal page overflow')
   assert((await update.boundingBox()).height>=44)
   await page.screenshot({path:`${out}/${platform}-${width}-${theme}.png`,fullPage:true})
   for(const fraction of [0,.5,1])await page.evaluate(f=>scrollTo(0,(document.documentElement.scrollHeight-innerHeight)*f),fraction)
   failWrite=true
   await update.click()
   await page.getByText('Не удалось подтвердить обновление. Повтори попытку: повторный запуск не создаёт дублей.',{exact:true}).waitFor()
   assert.ok((await page.locator('.admin-test-data').innerText()).includes('240'))
   failWrite=false;await update.click()
   await page.getByRole('status').filter({hasText:'Тестовый набор обновлён'}).waitFor()
   results.push({platform,width,height,theme,creates,reads,passed:true})
   if(platform==='pc' && width===1440 && theme==='light') {
     failRead=true; await page.reload();
     await page.getByRole('button',{name:/Обновить тестовый календарь/}).click();
     await page.getByText('Не удалось загрузить тестовый набор. Повтори попытку.',{exact:true}).waitFor();
     assert.equal(await page.locator('.admin-test-data-primary').isDisabled(),true);
     failRead=false;await page.getByRole('button',{name:'Перечитать',exact:true}).click();
     await page.getByRole('button',{name:'Обновить на 20 дней',exact:true}).waitFor();
   }
   await context.close()
  }
 }
 assert.deepEqual(errors,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,errors},null,2))
 console.log(`PASS: ${results.length} fixture UI combinations; calendar navigation, empty/create/loaded, keyboard, fast double click, refresh, error/retry, retained data, request-loop guard, layout and themes. Evidence: ${out}`)
} finally {await browser.close();await server.close()}
