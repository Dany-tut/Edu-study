import { chromium, devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const out = 'docs/qa/task-types-20261129'
await fs.mkdir(out,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
const evidence=[]
try {
 for(const [platform,options] of matrix)for(const theme of ['light','dark']){
  const context=await browser.newContext({...options,deviceScaleFactor:1})
  const page=await context.newPage();const failures=[]
  page.on('pageerror',error=>failures.push(error.message))
  await page.route('**/*',route=>{const url=route.request().url();return url.startsWith('http://127.0.0.1:5194')||url.startsWith('data:')||url.startsWith('blob:')?route.continue():route.abort()})
  await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?theme=${theme}`)
  await page.getByTestId('save').waitFor({timeout:60000})
  const types=await page.evaluate(()=>window.__taskParity.fixtures.map(task=>task.type))
  assert.equal(await page.getByTestId('platform').textContent(),platform)
  for(const type of types){
   const url=`http://127.0.0.1:5194/qa/task-types/index.html?theme=${theme}&type=${type}`
   await page.goto(url);await page.getByTestId('save').waitFor()
   await page.locator('[data-testid=student] .task-answer-control').waitFor()
   await page.waitForTimeout(80)
   assert.ok(await page.locator('[data-testid=student] .task-answer-control').evaluate(element=>element.children.length)>0,`${platform}/${theme}/${type}: empty solver`)
   const prompt=page.locator('[data-testid=author] textarea').first()
   if(type!=='testly'&&await prompt.count())await prompt.fill(`B · ${type} · Сохранность содержимого Ёжик 123`)
   const before=await page.evaluate(()=>JSON.parse(JSON.stringify(window.__taskParity.task)))
   await page.getByTestId('save').click()
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('qa.task-types.saved')).payload.task),before)
   await page.goto(url+'&reload=1');await page.getByTestId('save').waitFor()
   const restored=await page.evaluate(()=>{const {bankId,...task}=window.__taskParity.task;return JSON.parse(JSON.stringify(task))})
   assert.deepEqual(restored,before,`${platform}/${theme}/${type}: browser round trip`)
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)
   assert.equal(overflow,false,`${platform}/${theme}/${type}: horizontal page overflow`)
   if(type==='single'){
    await page.locator('[data-testid=student]').getByRole('button',{name:'Электрон',exact:true}).click();await page.getByTestId('check').click()
    assert.match(await page.getByTestId('status').textContent(),/"correct":true/)
    await page.screenshot({path:`${out}/${platform}-${theme}-single.png`,fullPage:false})
   }
   evidence.push({platform,theme,type,roundTrip:true,solver:true})
  }
  assert.deepEqual(failures,[],`${platform}/${theme}: runtime errors`)
  console.log(`${platform}/${theme}: ${types.length} types rendered and saved/reopened`)
  await context.close()
 }
 await fs.writeFile(`${out}/browser-results.json`,JSON.stringify(evidence,null,2))
}finally{await browser.close()}
