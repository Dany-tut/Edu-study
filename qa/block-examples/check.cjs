const {webkit}=require('/Users/dany/Cursor/student-dashboard/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.QA_OUTPUT||'docs/qa/block-examples-20261129';
fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await webkit.launch({headless:true,executablePath:'/Users/dany/.codex/iskra-qa/browser-cache/webkit-2370/pw_run.sh'});const results=[];
try{for(const [width,height] of (process.env.QA_INLINE ? [[600,450]] : [[1440,900],[1024,768],[720,450],[1280,450]]))for(const theme of ['light','dark']){
 const c=await browser.newContext({viewport:{width,height}}),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await p.goto(`http://127.0.0.1:18771/qa/journal-blocks-approved/?journal=0&theme=${theme}`);await p.getByRole('button',{name:'Ещё',exact:true}).click();await p.locator('.bim-example').waitFor();
 await p.evaluate(()=>{window.framesQA=[];window.runningQA=true;function tick(){const rect=s=>{const r=document.querySelector(s)?.getBoundingClientRect();return r&&[r.x,r.y,r.width,r.height]};window.framesQA.push([rect('.bim'),rect('.bim-preview')]);if(window.runningQA)requestAnimationFrame(tick)}requestAnimationFrame(tick)});
 const input=p.locator('.bim').getByRole('textbox',{name:'Поиск блока'});
 const ids=await p.locator('[data-block-option]').evaluateAll(els=>els.map(e=>e.dataset.blockOption));assert.equal(ids.length,17);
 for(const id of ids){const option=p.locator(`[data-block-option="${id}"]`);await option.scrollIntoViewIfNeeded();await option.hover();await p.locator(`[data-example="${id}"]`).waitFor();assert((await p.locator('.bim-example').innerText()).trim().length>15,id);if(id==='image')assert.equal(await p.locator('.bim-example svg[role=img]').count(),1);}
 for(const category of ['Текст','Структура','Excel','Медиа','Все'])await p.locator('.bim-groups').getByRole('button',{name:category,exact:true}).click();
 for(const query of ['неттакогоблока','шаги','а','']){await input.fill(query);await p.waitForTimeout(40)}
 await input.press('ArrowDown');assert.equal(await p.locator('[data-block-option]:focus').count(),1);await p.keyboard.press('End');await p.keyboard.press('Home');
 const frames=await p.evaluate(()=>{window.runningQA=false;return window.framesQA});assert(frames.length>20);const first=frames[0];for(const frame of frames)assert.deepEqual(frame,first,'geometry moved');
 const [menu,preview]=first;for(const rect of [menu,preview]){assert(rect[0]>=0&&rect[1]>=0);assert(rect[0]+rect[2]<=width+1);assert(rect[1]+rect[3]<=height+1)}
 await input.fill('шаги');await p.locator('[data-block-option="steps"]').hover();await p.screenshot({path:`${out}/${width}x${height}-${theme}.png`});
 assert.deepEqual(await p.evaluate(()=>window.__qa.writes),[]);await p.keyboard.press('Escape');await p.locator('.bim').waitFor({state:'detached'});assert.deepEqual(await p.evaluate(()=>window.__qa.writes),[]);assert.deepEqual(errors,[]);
 results.push({width,height,theme,items:ids.length,frames:frames.length,geometry:first,status:'PASS'});console.log('PASS',width,height,theme,frames.length);await c.close();
 }}finally{await browser.close();fs.writeFileSync(`${out}/result.json`,JSON.stringify(results,null,2))}
})().catch(e=>{console.error(e);process.exit(1)});
