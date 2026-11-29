import { chromium } from 'playwright'
const b = await chromium.launch({channel:'msedge', headless:true})
const rows=[]
for (const [width,height,platform] of [[1440,900,'pc'],[1280,720,'pc'],[1024,768,'pc'],[1180,820,'ipad'],[820,1180,'ipad'],[390,844,'iphone'],[320,740,'iphone'],[412,915,'android']]) {
  const context=await b.newContext({viewport:{width,height},userAgent:platform==='android'?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36':undefined})
  const p=await context.newPage()
  for (const theme of ['light','dark']) {
    await p.goto(`http://127.0.0.1:5187/qa/journal-table-align/?${platform}=1`)
    await p.getByRole('button',{name:/Посещаемость/}).first().click()
    await p.evaluate(async t=>{const {useTheme}=await import('/src/store/themeStore.ts');if(useTheme.getState().dark !== (t==='dark')) useTheme.getState().toggle()},theme)
    await p.waitForTimeout(200)
    const result=await p.locator('.js-matrix-viewport').evaluate(async e=>{
      const sc=e.querySelector('.js-matrix-scroll'), positions=[]
      for(const fraction of [0,.5,1]){sc.scrollTop=(sc.scrollHeight-sc.clientHeight)*fraction;sc.scrollLeft=(sc.scrollWidth-sc.clientWidth)*fraction;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));positions.push({edges:e.dataset.edges,bottom:getComputedStyle(e.querySelector('.js-fade-bottom')).display, x:sc.scrollLeft,y:sc.scrollTop})}
      return {positions,clipped:[...e.querySelectorAll('.js-col-title')].filter(n=>n.scrollHeight>n.clientHeight+1).map(n=>n.textContent)}
    })
    if(platform==='pc' && (result.clipped.length || result.positions.some(x=>x.bottom!=='none')))throw Error(JSON.stringify(result))
    rows.push({width,height,platform,theme,...result})
    if(width===1440){await p.locator('.js-matrix-scroll').evaluate(e=>{e.scrollTop=0;e.scrollLeft=0});await p.screenshot({path:`/tmp/journal-${theme}.png`})}
  }
  await context.close()
}
const p=await b.newPage({viewport:{width:1440,height:900}})
for(const theme of ['light','dark']){
  await p.goto('http://127.0.0.1:5187/qa/journal-table-align/?panel')
  await p.getByRole('button',{name:'Выдать ДЗ допом',exact:true}).waitFor()
  await p.evaluate(async t=>{const {useTheme}=await import('/src/store/themeStore.ts');if(useTheme.getState().dark !== (t==='dark')) useTheme.getState().toggle()},theme)
  await p.getByRole('button',{name:'Выдать ДЗ допом',exact:true}).click()
  if(await p.getByLabel('Последнее действие').innerText()!=='homework')throw Error('homework callback')
  await p.getByRole('button',{name:'Добавить в группу',exact:true}).click()
  if(await p.getByLabel('Последнее действие').innerText()!=='group')throw Error('group callback')
  const box=await p.locator('.student-panel-actions').evaluate(e=>[...e.children].map(n=>n.getBoundingClientRect().toJSON()))
  if(box.some(n=>n.y!==box[0].y))throw Error('footer alignment')
  await p.waitForTimeout(200);await p.screenshot({path:`/tmp/journal-panel-${theme}.png`});await p.locator('.student-panel-actions').screenshot({path:`/tmp/journal-footer-${theme}.png`})
  await p.getByRole('button',{name:'Удалить ученика',exact:true}).click()
  if(await p.getByRole('button',{name:'Удалить',exact:true}).isEnabled())throw Error('unsafe delete')
  await p.getByRole('button',{name:'Отмена',exact:true}).click()
  await p.getByRole('button',{name:'Удалить ученика',exact:true}).click()
  await p.keyboard.press('Escape')
  await p.getByRole('button',{name:'Удалить ученика',exact:true}).waitFor()
}
console.log(JSON.stringify(rows,null,2));console.log('PASS fixture matrix edges and footer callbacks, cancellation, Escape, delete confirmation');await b.close()
