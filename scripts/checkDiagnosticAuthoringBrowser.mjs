import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
try {
 for(const [platform,options] of [['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]) {
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();let fail=true;let saved
  const task={id:'n1',type:'numeric',isHard:false,label:'Число',question:'Mass?',answer:'69.94',numTolerance:.1,unit:'г',future:{keep:true}}
  await page.route('**/*',async route=>{
   const url=route.request().url()
   if(url.includes('/rpc/load_diag_authoring'))return route.fulfill({json:{version:'v1',questions:[{id:'n1',section:'A',text:'Mass?',options:[],correct:0,payload:{task,future:{keep:true}}}]}})
   if(url.includes('/rpc/save_diag_authoring')){saved=route.request().postDataJSON();return route.fulfill(fail?{status:409,json:{message:'Test changed; reopen the editor'}}:{json:{version:'v2',questions:[]}})}
   return url.startsWith('http://127.0.0.1:5194')||/^(data|blob):/.test(url)?route.continue():route.abort()
  })
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html?view=diag')
  await page.getByRole('button').filter({hasText:'Mass?'}).last().click({timeout:60000})
  await page.locator('.course-task-editor').waitFor()
  await page.locator('.course-task-editor textarea').first().fill('Saved mass')
  await page.getByRole('button',{name:'Сохранить вопрос',exact:true}).click()
  await page.waitForTimeout(150)
  assert.ok(await page.locator('.course-task-editor').count(),'failed write closed editor')
  assert.equal(await page.locator('.course-task-editor textarea').first().inputValue(),'Saved mass')
  fail=false
  await page.getByRole('button',{name:'Сохранить вопрос',exact:true}).click()
  await page.locator('.course-task-editor').waitFor({state:'detached'})
  assert.equal(saved.p_version,'v1');assert.equal(saved.p_questions[0].task.question,'Saved mass');assert.deepEqual(saved.p_questions[0].task.future,{keep:true});assert.deepEqual(saved.p_questions[0].future,{keep:true})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,`${platform}: diagnostic overflow`)
  console.log(`${platform}: diagnostic failure keeps draft; acknowledged save keeps type, keys and unknown fields`)
  await context.close()
 }
}finally{await browser.close()}
