import {chromium,devices} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1280,height:720}}],['iphone',{...devices['iPhone 13'],viewport:{width:320,height:568}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:820,height:1180}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
const results=[]
try {
 for(const [platform,options] of matrix) {
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5194')||/^(data|blob):/.test(route.request().url())?route.continue():route.abort())
  for(const theme of ['light','dark']) {
   await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?theme=${theme}`);await page.getByTestId('save').waitFor({timeout:60000})
   const types=await page.evaluate(()=>window.__taskParity.fixtures.map(t=>t.type))
   for(const type of types) {
    await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?theme=${theme}&type=${type}&public=1`)
    await page.locator('[data-testid=student] .task-answer-control').waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`${platform}/${theme}/${type} public overflow`)
   }
   // Real creator layout at reduced window sizes; all actions remain reachable.
   await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?view=creator&theme=${theme}`)
   await page.locator('.course-task-editor').waitFor()
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`${platform}/${theme} creator overflow`)
   const area=page.locator('.task-creator-content')
   for(const fraction of [0,.5,1])await area.evaluate((el,f)=>{el.scrollTop=(el.scrollHeight-el.clientHeight)*f},fraction)
   const save=page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true}).first();assert.ok(await save.count())
   await page.screenshot({path:`docs/qa/task-types-20261129/creator-${platform}-${theme}.png`})
   results.push({platform,theme,publicTypes:types.length,smallCreator:true})
  }
  assert.deepEqual(errors,[])
  await context.close();console.log(`${platform}: public controls and small-window creator passed`)
 }
 await fs.writeFile('docs/qa/task-types-20261129/extra-browser-results.json',JSON.stringify(results,null,2))
}finally{await browser.close()}
