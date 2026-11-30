import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const results=[]
try{
for(const [platform,options] of [['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13']}],['ipad',{...devices['iPad Pro 11']}],['android',{...devices['Pixel 7']}]]){
 const context=await browser.newContext(options),page=await context.newPage();page.setDefaultTimeout(60000)
 await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:5195')||/^(data|blob):/.test(r.request().url())?r.continue():r.fulfill({json:[]}))
 await page.goto('http://127.0.0.1:5195/qa/task-types/index.html?view=widget-creator&many=2',{waitUntil:'domcontentloaded'})
 const edit=page.getByRole('button',{name:'Редактировать задание',exact:true});await edit.first().click()
 await page.waitForFunction(()=>document.querySelector('.course-task-editor textarea')?.value==='Вопрос 1')
 await page.locator('.course-task-editor textarea').first().fill('Новое условие первого')
 await page.evaluate(()=>{const Original=window.FileReader;window.FileReader=class extends Original{readAsDataURL(file){window.__releasePhoto=()=>super.readAsDataURL(file)}}})
 await page.locator('.course-task-editor input[type=file]').first().setInputFiles({name:'late.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>')})
 await page.waitForFunction(()=>!!window.__releasePhoto)
 await edit.nth(1).click();await page.waitForFunction(()=>document.querySelector('.course-task-editor textarea')?.value==='Вопрос 2')
 await page.evaluate(()=>window.__releasePhoto());await page.waitForTimeout(600)
 assert.equal(await page.locator('.course-task-editor textarea').first().inputValue(),'Вопрос 2')
 assert.equal(await page.locator('.course-task-editor img[src^="data:image"]').count(),0,'late photo must not appear on second question')
 await edit.first().click();await page.waitForFunction(()=>document.querySelector('.course-task-editor textarea')?.value==='Новое условие первого')
 await page.locator('.course-task-editor img[src^="data:image"]').first().waitFor()
 await page.getByRole('button',{name:'Сохранить',exact:true}).filter({visible:true}).first().click();await page.getByTestId('creator-saved').waitFor()
 const widget=await page.evaluate(()=>window.__taskParity.creatorSaved)
 assert.equal(widget.items[0].task.question,'Новое условие первого');assert.ok(widget.items[0].task.image?.startsWith('data:image/svg+xml'));assert.equal(widget.items[1].task.image,undefined)
 results.push({platform,latePhotoOwnedByFirstQuestion:true,latestTextPreserved:true,secondQuestionUnchanged:true});console.log(platform,'late-photo ownership passed');await context.close()
}
}finally{await browser.close()}
await fs.writeFile('docs/qa/task-types-20261129/visual/photo-ownership.json',JSON.stringify(results,null,2))
