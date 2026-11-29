import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import{mkdirSync}from'node:fs'
const evidence=process.env.ISKRA_QA_OUTPUT||'/tmp/course-source-full-height';mkdirSync(evidence,{recursive:true})
const b=await chromium.launch({channel:'msedge',headless:true})
try{for(const [width,height] of [[1440,900],[1280,720]]) for(const theme of ['light','dark']){
 const p=await b.newPage({viewport:{width,height}});p.setDefaultNavigationTimeout(60000);p.setDefaultTimeout(10000)
 await p.addInitScript(t=>localStorage.setItem('theme',t),theme)
 await p.route('**/functions/v1/testly-bridge',route=>route.fulfill({json:{tests:[...Array.from({length:48},(_,i)=>({id:'many-'+i,title:'Тест '+i,questions:3,points:3,minutes:null,manual:false})),{id:'t1',title:'Контрольная Атом',questions:5,points:5,minutes:null,manual:false},{id:'already',title:'Уже добавлен',questions:2,points:2,minutes:null,manual:false}]}}))
 await p.goto((process.env.ISKRA_QA_ORIGIN||'http://127.0.0.1:5187')+'/qa/course-source-inline/')
 const trainer=p.getByRole('button',{name:'Тренажёр',exact:true}),testly=p.getByRole('button',{name:'Тестли',exact:true})
 const palette=p.locator('[data-qa-rail] .no-scrollbar').first();const before=await palette.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop})
 await trainer.click()
 assert.equal(await palette.getAttribute('inert'),'');assert.equal(await palette.isVisible(),false)
 const expanded=p.locator('[data-inline-source-expanded]');const rail=await p.locator('[data-qa-rail]').boundingBox();const box=await expanded.boundingBox();assert.ok(Math.abs(box.y-rail.y)<=2 && Math.abs(box.height-rail.height)<=2,'source must fill the whole rail')
 const checkScroll=async name=>{await p.waitForTimeout(120);
 for(const [edge,ratio]of [['start',0],['middle',.5],['end',1]]){const count=await expanded.evaluate((host,ratio)=>{const el=[...host.querySelectorAll('div')].find(x=>getComputedStyle(x).overflowY==='auto'&&x.scrollHeight>x.clientHeight+2);if(!el)return 0;el.scrollTop=(el.scrollHeight-el.clientHeight)*ratio;return el.clientHeight},ratio);assert.ok(count>rail.height-180,'list must use available rail height');await p.waitForTimeout(100);await p.locator('[data-qa-rail]').screenshot({path:`${evidence}/${theme}-${width}-${name}-${edge}.png`})}}
 await p.getByRole('button',{name:/Задание 1 ·/}).waitFor();await checkScroll('trainer')
 const search=p.getByRole('textbox',{name:'Поиск задания…',exact:true})
 await search.fill('Задание 50')
 await p.getByRole('button',{name:/Задание 50/}).click()
 if(await p.getByLabel('Выбрано').innerText()!=='Задание 50 · Атом')throw Error('wrong task')
 if(await p.getByRole('dialog').count())throw Error('modal opened')
 const collapsed=await testly.boundingBox();if(collapsed.width!==44)throw Error('neighbor not collapsed')
 await testly.click()
 await p.getByRole('button',{name:/Контрольная Атом/}).waitFor();await checkScroll('testly')
 await p.getByRole('textbox',{name:'Найти тест в Тестли',exact:true}).fill('Атом')
 await p.getByRole('button',{name:/Контрольная Атом/}).click()
 if(await p.getByLabel('Выбрано').innerText()!=='test:t1')throw Error('wrong test')
 if(await p.getByRole('dialog').count())throw Error('modal opened')
 await p.getByRole('textbox',{name:'Найти тест в Тестли',exact:true}).fill('')
 if(await p.getByRole('button',{name:/Уже добавлен/}).isEnabled())throw Error('duplicate allowed')
 await trainer.click()
 if(await search.inputValue()!=='Задание 50')throw Error('query lost')
 await search.press('Escape')
 await trainer.waitFor()
 assert.equal(await palette.getAttribute('inert'),null);assert.equal(await palette.evaluate(el=>el.scrollTop),before,'palette scroll restored')
 await p.waitForFunction(()=>document.activeElement?.getAttribute('data-source')==='trainer')
 for(let i=0;i<5;i++){await trainer.click();await testly.click();await trainer.click();await p.getByRole('button',{name:'Закрыть поиск',exact:true}).click()}
 await trainer.click();await search.fill('');await p.waitForTimeout(250)
 await p.locator('main').screenshot({path:`${evidence}/open-${theme}-${width}.png`})
 await p.close()
 console.log('PASS',width,height,theme)
}
}finally{await b.close()}
