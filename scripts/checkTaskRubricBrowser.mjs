import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
try{
 for(const [platform,options]of [['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]){
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage()
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:5194')||/^(data|blob):/.test(r.request().url())?r.continue():r.abort())
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html?view=creator&rubric=1')
  await page.getByRole('spinbutton',{name:'Баллы 1',exact:true}).fill('3',{timeout:60000})
  await page.getByPlaceholder('Почему этот ответ верный…').fill('Updated explanation')
  await page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true}).first().click()
  await page.getByTestId('creator-saved').waitFor()
  const saved=await page.evaluate(()=>window.__taskParity.creatorSaved)
  assert.equal(saved.choices[0].points,3);assert.equal(saved.maxPoints,3);assert.equal(saved.payload.task.afterNote,'Updated explanation');assert.equal(saved.solution,'Updated explanation')
  console.log(`${platform}: edited choice weights, maximum and canonical explanation persisted`);await context.close()
 }
}finally{await browser.close()}
