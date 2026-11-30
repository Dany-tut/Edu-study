import { chromium, devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
const evidence=[]
try{
 for(const [platform,options]of matrix){
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:5194')||route.request().url().startsWith('data:')||route.request().url().startsWith('blob:')?route.continue():route.abort())
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html');await page.getByTestId('save').waitFor({timeout:60000})
  const types=await page.evaluate(()=>window.__taskParity.fixtures.map(task=>task.type))
  for(const type of types){
   await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?view=creator&type=${type}&theme=light`)
   await page.locator('.task-creator').waitFor();await page.locator('.course-task-editor').waitFor()
   const before=await page.evaluate(type=>JSON.parse(JSON.stringify(window.__taskParity.fixtures.find(task=>task.type===type))),type)
   const textarea=page.locator('.course-task-editor textarea').first()
   if(type!=='testly'&&await textarea.count()){before.question=`B · ${platform}/${type} · Проверка сохранения`;await textarea.fill(before.question)}
   const save=page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true}).first()
   await save.click();await page.getByTestId('creator-saved').waitFor({timeout:10000})
   const saved=await page.evaluate(()=>window.__taskParity.creatorSaved)
   const {bankId,...actual}=saved.payload.task
   assert.deepEqual(actual,before,`${platform}/${type}: real creator dropped fields`)
   assert.deepEqual(saved.payload.unrelated,{keep:true})
   assert.equal(saved.answerType,type)
   evidence.push({platform,type,creatorSave:true})
  }
  assert.deepEqual(errors,[],`${platform}: runtime errors`)
  console.log(`${platform}: ${types.length} actual CreatorView save paths passed`)
  await context.close()
 }
 await fs.writeFile('docs/qa/task-types-20261129/creator-results.json',JSON.stringify(evidence,null,2))
}finally{await browser.close()}
