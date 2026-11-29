import {chromium} from 'playwright'
const b=await chromium.launch({channel:'msedge',headless:true})
const combinations=[[1440,900,'pc'],[1280,720,'pc'],[390,844,'iphone'],[320,740,'iphone'],[820,1180,'ipad'],[1180,820,'ipad'],[412,915,'android']]
try {for(const [width,height,platform] of combinations)for(const theme of ['light','dark']){
 const p=await b.newPage({viewport:{width,height},userAgent:platform==='android'?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36':undefined})
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(t=>localStorage.setItem('theme',t),theme)
 await p.route('**/functions/v1/testly-bridge',route=>route.fulfill({json:{tests:[]}}))
 await p.goto(`http://127.0.0.1:5187/qa/no-dashed-ui/?${platform}=1`,{waitUntil:'domcontentloaded'})
 await p.getByRole('button',{name:'Тренажёр',exact:true}).waitFor()
 const assertBorders=async()=>{const dashed=await p.locator('body *').evaluateAll(es=>es.filter(e=>{const s=getComputedStyle(e);return [s.borderTopStyle,s.borderRightStyle,s.borderBottomStyle,s.borderLeftStyle,s.outlineStyle].some(v=>v==='dashed'||v==='dotted')}).map(e=>e.tagName+':'+e.textContent?.slice(0,30)));if(dashed.length)throw Error(JSON.stringify(dashed))}
 await assertBorders()
 await p.getByRole('button',{name:'Тренажёр',exact:true}).click()
 if(platform==='pc'){await p.getByRole('textbox',{name:'Поиск задания…',exact:true}).fill('атом');await p.keyboard.press('Escape')}else await p.keyboard.press('Escape')
 const exercise=p.getByRole('region',{name:'Упражнение'})
 await exercise.getByRole('button',{name:'Первый',exact:true}).and(p.locator('button:enabled')).click();await exercise.getByRole('button',{name:'Второй',exact:true}).and(p.locator('button:enabled')).click()
 if(await exercise.locator('output').innerText()!=='0,1')throw Error('answer changed')
 await exercise.getByRole('button',{name:'Проверить',exact:true}).click();await assertBorders()
 await p.getByRole('button',{name:'Открыть загрузку',exact:true}).click()
 await p.getByRole('dialog').waitFor();await assertBorders();await p.keyboard.press('Escape')
 if(errors.length)throw Error(errors.join('\n'))
 if(width===1440){await p.waitForTimeout(200);await p.screenshot({path:`/tmp/no-dashed-ui-${theme}.png`})}
 console.log('PASS',platform,width,height,theme);await p.close()
}}finally{await b.close()}
