import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1280,height:720}}],['iphone',{...devices['iPhone 13'],viewport:{width:320,height:568}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:820,height:1180}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
const evidence=[]
try{
 for(const [platform,options]of matrix)for(const theme of ['light','dark']){
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();let fail=true,saved
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  const task={id:'fixture-numeric',type:'numeric',isHard:false,label:'Число',question:'Исходное число',answer:'10',numTolerance:.1,unit:'г'}
  await context.route('**/*',r=>{
   const url=r.request().url()
   if(url.includes('/rpc/load_diag_authoring'))return r.fulfill({json:{version:'v1',questions:[{id:task.id,section:'A',text:task.question,options:[],correct:0,payload:{task}}]}})
   if(url.includes('/rpc/save_diag_authoring')){saved=r.request().postDataJSON();return r.fulfill(fail?{status:409,json:{message:'Test changed'}}:{json:{version:'v2',questions:[]}})}
   return url.startsWith('http://127.0.0.1:5195')||/^(data|blob):/.test(url)?r.continue():r.fulfill({json:[]})
  })
  await page.goto(`http://127.0.0.1:5195/qa/task-types/index.html?view=widget-creator&many=12&theme=${theme}`,{waitUntil:'domcontentloaded'})
  const edit=page.getByRole('button',{name:'Редактировать задание',exact:true});await edit.first().waitFor({timeout:60000});assert.equal(await edit.count(),12,'questions after sixth must remain reachable')
  await edit.last().click();const prompt=page.locator('.course-task-editor textarea').first();await page.waitForFunction(()=>document.querySelector('.course-task-editor textarea')?.value==='Вопрос 12')
  await prompt.fill('Вопрос 12 · исправлен · длинная строка для проверки переноса и сохранения')
  await page.getByRole('button',{name:'Сохранить вопрос',exact:true}).click();assert.equal(await edit.count(),12,'edit must not append duplicate')
  await page.getByRole('button',{name:'Удалить вопрос 12',exact:true}).click();assert.equal(await edit.count(),11)
  await page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true}).first().click();await page.getByTestId('creator-saved').waitFor()
  const widget=await page.evaluate(()=>window.__taskParity.creatorSaved);assert.equal(widget.items.length,11)
  await page.evaluate(q=>window.__taskVisualNavigate(q),`view=diag&type=numeric&theme=${theme}`)
  if(platform!=='pc')await page.getByRole('button',{name:'Вопросы',exact:true}).click()
  await page.getByRole('button').filter({hasText:'Исходное число'}).last().click()
  await page.locator('.course-task-editor[data-task-type=numeric]').waitFor()
  if(platform!=='pc')assert.equal(await page.locator('.diag-task-settings').isVisible(),false,'settings must not push task below the viewport')
  await page.locator('.course-task-editor textarea').first().fill('Изменённое число')
  const save=page.getByRole('button',{name:platform==='pc'?'Сохранить вопрос':'Сохранить',exact:true}).filter({visible:true}).first()
  await save.click();await page.waitForTimeout(180);assert.ok(await page.locator('.course-task-editor').count());assert.equal(await page.locator('.course-task-editor textarea').first().inputValue(),'Изменённое число')
  fail=false;await save.click();await page.locator('.course-task-editor').waitFor({state:'detached'})
  assert.equal(saved.p_questions[0].task.question,'Изменённое число');assert.equal(saved.p_version,'v1')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
  assert.deepEqual(errors,[])
  evidence.push({platform,theme,all12QuestionsReachable:true,editAndDelete:true,saved11:true,diagnosticDraftSurvivesFailure:true,acknowledgedSave:true,noOverflow:true})
  console.log(`${platform}/${theme}: twelve questions, edit/delete/save, diagnostic controls and failure/retry passed`)
  await fs.writeFile('docs/qa/task-types-20261129/visual/interaction-results.json',JSON.stringify(evidence,null,2));await context.close()
 }
}finally{await browser.close()}
