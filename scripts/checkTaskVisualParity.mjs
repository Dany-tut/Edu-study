import { chromium,devices } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const out=process.env.VISUAL_OUT??'docs/qa/task-types-20261129/visual';await fs.mkdir(out,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
const matrix=[['pc',{viewport:{width:1440,height:900}}],['iphone',{...devices['iPhone 13'],viewport:{width:402,height:874}}],['ipad',{...devices['iPad Pro 11'],viewport:{width:1180,height:820}}],['android',{...devices['Pixel 7'],viewport:{width:412,height:915}}]]
if(process.env.VISUAL_NARROW)matrix.splice(0,matrix.length,['pc',{viewport:{width:720,height:450}}])
const evidence=[];const failures=[]
function measure(root){
 const r=root.getBoundingClientRect();const round=x=>Math.round(x*2)/2
 return Array.from(root.querySelectorAll('input,textarea,select,button')).filter(el=>el.getBoundingClientRect().height>0).map(el=>{const style=getComputedStyle(el),box=el.getBoundingClientRect();return {tag:el.tagName,type:el.type,placeholder:el.placeholder??'',value:el.value,font:style.fontFamily,size:style.fontSize,weight:style.fontWeight,line:style.lineHeight,padding:style.padding,border:style.border,bg:style.backgroundColor,color:style.color,radius:style.borderRadius,outline:style.outline,shadow:style.boxShadow,width:round(box.width),height:round(box.height),x:round(box.x-r.x),y:round(box.y-r.y)}})
}
try{
 for(const [platform,options]of (process.env.VISUAL_PILOT?matrix.slice(0,1):matrix))for(const theme of (process.env.VISUAL_PILOT?['light']:['light','dark'])){
  const context=await browser.newContext({...options,deviceScaleFactor:1});const page=await context.newPage();const ref=await context.newPage();page.setDefaultTimeout(15000);ref.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(20000);ref.setDefaultNavigationTimeout(20000);let fixture
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.message)});ref.on('pageerror',e=>{errors.push(e.message);console.log('REF ERROR',e.message)})
  await context.route('**/*',r=>{
   if(r.request().url().includes('/rpc/load_diag_authoring'))return r.fulfill({json:{version:'visual-v1',questions:[{id:fixture.id,section:'A',text:fixture.question,options:fixture.choices??[],correct:0,payload:{task:fixture}}]}})
   return r.request().url().startsWith('http://127.0.0.1:5195')||/^(data|blob):/.test(r.request().url())?r.continue():r.fulfill({json:[]})
  })
  await page.goto(`http://127.0.0.1:5195/qa/task-types/index.html?theme=${theme}`,{waitUntil:'domcontentloaded'});await page.getByTestId('save').waitFor({timeout:60000})
  await ref.goto(`http://127.0.0.1:5195/qa/task-types/index.html?view=reference&theme=${theme}`,{waitUntil:'domcontentloaded'});await ref.locator('.course-task-editor').waitFor()
  const fixtures=await page.evaluate(()=>window.__taskParity.fixtures)
  if(process.env.VISUAL_SMOKE)fixtures.splice(1)
  if(process.env.VISUAL_TYPES){const wanted=process.env.VISUAL_TYPES.split(',');fixtures.splice(0,fixtures.length,...fixtures.filter(task=>wanted.includes(task.type)))}
  for(fixture of fixtures){
   console.log('TYPE',platform,theme,fixture.type)
   for(const [surface,view]of [['bank','creator'],['widget','widget-creator'],['diagnostic','diag'],['homework','homework-editor']]){
    await page.evaluate(query=>window.__taskVisualNavigate(query),`view=${view}&type=${fixture.type}&theme=${theme}`)
    await page.locator(`[data-visual-view="${view}"][data-visual-type="${fixture.type}"]`).waitFor()
    if(surface==='widget')await page.getByRole('button',{name:'Редактировать задание',exact:true}).click()
    if(surface==='diagnostic'){if(platform!=='pc')await page.getByRole('button',{name:'Вопросы',exact:true}).click();await page.getByRole('button').filter({hasText:fixture.question}).last().click()}
    const card=page.locator(`.course-task-editor[data-task-type="${fixture.type}"]`).first();await card.waitFor();if(fixture.type==='screenHotspot')await card.locator('.hs-editor').waitFor();if(fixture.type==='excelTrainer')await card.locator('textarea[rows="10"]').waitFor();await page.waitForTimeout(280)
    const width=await card.evaluate(el=>el.getBoundingClientRect().width)
    await ref.evaluate(query=>window.__taskVisualNavigate(query),`view=reference&type=${fixture.type}&theme=${theme}&width=${width}${surface==='bank'?'&bank=1':surface==='homework'?'&delete=1':''}`)
    await ref.locator(`[data-visual-type="${fixture.type}"] .course-task-editor[data-task-type="${fixture.type}"]`).waitFor();if(fixture.type==='screenHotspot')await ref.locator('.course-task-editor .hs-editor').waitFor();if(fixture.type==='excelTrainer')await ref.locator('.course-task-editor textarea[rows="10"]').waitFor();await ref.waitForTimeout(280)
    await page.mouse.move(options.viewport.width-1,options.viewport.height-1);await ref.mouse.move(options.viewport.width-1,options.viewport.height-1)
    const actual=await card.evaluate(measure);const expected=await ref.locator('.course-task-editor').evaluate(measure)
    try{assert.deepEqual(actual,expected)}catch{failures.push({platform,theme,type:fixture.type,surface,actual,expected})}
    let focusMatch=null
    const field=card.locator('textarea,input:not([type=file]),select').filter({visible:true}).first();const referenceField=ref.locator('.course-task-editor').locator('textarea,input:not([type=file]),select').filter({visible:true}).first()
    if(await field.count()){await field.focus();await referenceField.focus();await page.waitForTimeout(160);const focused=await card.evaluate(measure),referenceFocused=await ref.locator('.course-task-editor').evaluate(measure);focusMatch=JSON.stringify(focused)===JSON.stringify(referenceFocused);if(!focusMatch)failures.push({platform,theme,type:fixture.type,surface,state:'focus',actual:focused,expected:referenceFocused});await field.evaluate(el=>el.blur());await referenceField.evaluate(el=>el.blur());await page.waitForTimeout(160)}
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)
    if(overflow)failures.push({platform,theme,type:fixture.type,surface,overflow})
    evidence.push({platform,theme,type:fixture.type,surface,fields:actual.length,focusMatch,match:JSON.stringify(actual)===JSON.stringify(expected),overflow})
    if(surface==='widget')await card.screenshot({path:`${out}/${platform}-${theme}-${fixture.type}.png`,timeout:15000})
    if(fixture.type==='single')await page.screenshot({path:`${out}/screen-${platform}-${theme}-${surface}.png`})
   }
   await fs.writeFile(`${out}/results.json`,JSON.stringify(evidence,null,2));await fs.writeFile(`${out}/deviations.json`,JSON.stringify(failures,null,2))
  }
  if(errors.length)failures.push({platform,theme,errors})
  console.log(`${platform}/${theme}: ${fixtures.length} types × 4 real surfaces; ${failures.length} total deviations`)
  await fs.writeFile(`${out}/results.json`,JSON.stringify(evidence,null,2));await fs.writeFile(`${out}/deviations.json`,JSON.stringify(failures,null,2))
  console.log('Closing context',platform,theme);await context.close();console.log('Closed context',platform,theme)
 }
}finally{await browser.close()}
assert.equal(failures.length,0,'Visual deviations: inspect visual/deviations.json')
