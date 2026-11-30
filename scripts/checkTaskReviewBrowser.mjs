import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const evidence=[]
try{
 for(const [platform,options]of [['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]){
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();let fail=true;const attempts=[]
  await page.route('**/*',async route=>{
   const url=route.request().url()
   if(url.includes('/rpc/load_diag_authoring'))return route.fulfill({json:{version:'v1',questions:[]}})
   if(url.includes('/rpc/review_diag_task_answer'))return route.fulfill(fail?{status:500,json:{message:'failure'}}:{json:{id:'r1',name:'Fixture',subject:'fixture',created_at:'2026-11-29T00:00:00Z',results:{A:{correct:1,total:1}},answers:{deleted:JSON.stringify({v:'task-1',value:'A cat',display:'A cat',_server:{correct:true,automatic:true,prompt:'Original prompt',type:'imageDescribe',section:'A'}})},completed:true,answered:1,total:1,score_pct:100}})
   if(url.includes('/rest/v1/lesson_progress')){attempts.push(route.request().postDataJSON());return route.fulfill(fail?{status:503,json:{message:'fixture failure'}}:{status:201,json:[]})}
   return url.startsWith('http://127.0.0.1:5194')||/^(data|blob):/.test(url)?route.continue():route.abort()
  })
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html?view=review')
  await page.getByRole('button',{name:'Зачесть',exact:true}).click({timeout:60000})
  await page.getByRole('alert').filter({hasText:'Оценка не сохранена'}).waitFor()
  assert.ok(await page.getByText('Original prompt',{exact:true}).count(),'deleted question snapshot missing')
  fail=false;await page.getByRole('button',{name:'Зачесть',exact:true}).click()
  await page.getByRole('button',{name:'Зачесть',exact:true}).waitFor({state:'detached'})
  await page.getByRole('button',{name:'Все вопросы',exact:true}).click()
  assert.ok(await page.getByText('A cat',{exact:false}).count(),'reviewed answer missing')
  fail=true
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html?view=widget')
  await page.getByRole('button',{name:'Электрон',exact:true}).click();await page.getByRole('button',{name:'Проверить',exact:true}).click()
  await page.getByRole('alert').filter({hasText:'Ответ не сохранён'}).waitFor()
  fail=false;await page.getByRole('button',{name:'Проверить',exact:true}).click();await page.getByRole('status').waitFor()
  assert.equal(attempts.length,2);assert.equal(attempts[0].lesson_ref,attempts[1].lesson_ref);assert.equal(attempts[0].attachments.attemptId,attempts[1].attachments.attemptId)
  assert.ok(attempts[0].lesson_ref.startsWith('widget:'))
  await page.getByRole('button',{name:'Протон',exact:true}).click();await page.getByRole('button',{name:'Проверить',exact:true}).click();await page.waitForTimeout(150)
  assert.notEqual(attempts[2].lesson_ref,attempts[1].lesson_ref,'new answer must preserve previous submission')
  await page.goto('http://127.0.0.1:5194/qa/task-types/index.html?view=widget-quiz')
  await page.getByRole('button',{name:'Электрон',exact:true}).click()
  await page.getByRole('button',{name:'Дальше',exact:true}).click()
  await page.getByRole('button',{name:'Назад',exact:true}).click()
  assert.ok(await page.getByRole('button',{name:'Электрон',exact:true}).count())
  await page.getByRole('button',{name:'Проверить',exact:true}).click()
  await page.getByRole('status').waitFor()
  assert.ok(attempts.at(-1).lesson_ref.includes('multi-'),'question navigation lost authored answer')
  evidence.push({platform,multipleWidgetQuestions:true,manualReviewFailureRetry:true,deletedPromptSnapshot:true,widgetFailureRetry:true,independentAttempts:true})
  console.log(`${platform}: manual review and widget failure/retry/immutable attempt passed`);await context.close()
 }
 await fs.writeFile('docs/qa/task-types-20261129/review-results.json',JSON.stringify(evidence,null,2))
}finally{await browser.close()}
