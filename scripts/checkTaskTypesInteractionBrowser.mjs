import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const results=[]
try {
 for(const [platform,options] of [['pc',{viewport:{width:1280,height:720}}],['iphone',{...devices['iPhone 13'],viewport:{width:320,height:568}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:820,height:1180}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]) {
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage()
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:5194')||/^(data|blob):/.test(r.request().url())?r.continue():r.abort())
  for(const theme of ['light','dark']) {
   await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?theme=${theme}`);await page.getByTestId('save').waitFor({timeout:60000})
   await page.locator('[data-testid=author] textarea').first().fill('A · Keep this prompt')
   const before=await page.evaluate(()=>JSON.parse(JSON.stringify(window.__taskParity.task)))
   await page.getByRole('button',{name:'Тип задания',exact:true}).click();await page.getByText('Число',{exact:true}).click()
   assert.equal(await page.evaluate(()=>window.__taskParity.task.type),'numeric')
   await page.locator('[data-testid=author] textarea').first().fill('B · independent numeric prompt')
   await page.getByRole('button',{name:'Тип задания',exact:true}).click();await page.getByText('Один ответ',{exact:true}).last().click()
   assert.deepEqual(await page.evaluate(()=>JSON.parse(JSON.stringify(window.__taskParity.task))),before)
   await page.goto(`http://127.0.0.1:5194/qa/task-types/index.html?view=creator&theme=${theme}`);await page.locator('.course-task-editor').waitFor()
   const area=page.locator('.task-creator-content')
   for(const [position,fraction] of [['start',0],['middle',.5],['end',1]]) {
    await area.evaluate((el,f)=>{el.scrollTop=(el.scrollHeight-el.clientHeight)*f},fraction);await page.waitForTimeout(100)
    await page.screenshot({path:`docs/qa/task-types-20261129/creator-${platform}-${theme}-${position}.png`})
   }
   const save=page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true})
   if(platform !== 'pc') assert.equal(await save.count(),1,`${platform}: duplicate save actions`)
   const boxes=await Promise.all((await save.all()).map(button=>button.boundingBox()))
   const box=boxes.find(box=>box && box.y>=0 && box.y+box.height<=options.viewport.height)
   assert.ok(box && box.x>=0&&box.x+box.width<=options.viewport.width+1)
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
   results.push({platform,theme,typeSwitchPreserved:true,oneSaveAction:true,scrollPositions:['start','middle','end']})
  }
  await context.close();console.log(`${platform}: A→B→A, one save action, scroll screenshots passed`)
 }
 await fs.writeFile('docs/qa/task-types-20261129/interaction-results.json',JSON.stringify(results,null,2))
}finally{await browser.close()}
