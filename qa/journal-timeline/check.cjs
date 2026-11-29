const {webkit}=require('/Users/dany/Cursor/student-dashboard/node_modules/playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const out='docs/qa/journal-timeline-20261129';
(async()=>{const browser=await webkit.launch({headless:true,executablePath:'/Users/dany/.codex/iskra-qa/browser-cache/webkit-2370/pw_run.sh'}),results=[];
try{for(const [width,height] of [[1440,900],[1280,832],[1024,700]])for(const theme of ['light','dark']){
 const p=await browser.newPage({viewport:{width,height}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await p.goto(`http://127.0.0.1:18779/qa/journal-timeline/?theme=${theme}`);await p.locator('.js-grid-content').waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(150);
 assert.deepEqual(errors,[]);assert.equal(await p.locator('.js-today-label').count(),1);assert.equal(await p.locator('thead th[data-today-edge]').getAttribute('aria-colindex'),'6');
 const geometry=()=>p.evaluate(()=>{const r=s=>{const e=document.querySelector(s),b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};return [r('thead'),r('tbody tr'),r('thead th:nth-child(2)'),r('.js-today-line')]});const expected=await geometry();
 await p.evaluate(()=>{window.framesQA=[];window.runningQA=true;function tick(){const selectors=['thead','tbody tr','thead th:nth-child(2)','.js-today-line'];window.framesQA.push(selectors.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return[r.x,r.y,r.width,r.height]}));if(window.runningQA)requestAnimationFrame(tick)}requestAnimationFrame(tick)});
 for(let i=0;i<4;i++){await p.getByRole('button',{name:'Состав A/B',exact:true}).click();await p.getByRole('button',{name:'Посещаемость',exact:true}).click();await p.getByRole('button',{name:'Работы',exact:true}).click();assert.deepEqual(await geometry(),expected)}
 const frames=await p.evaluate(()=>{window.runningQA=false;return window.framesQA});for(const frame of frames)assert.deepEqual(frame,expected,'matrix jumped');
 const titles=await p.locator('.js-col-title').evaluateAll(es=>es.map(e=>{const text=e.querySelector('.js-work-title-text')??e;return{height:text.clientHeight,scroll:text.scrollHeight,mask:getComputedStyle(text).maskImage,text:text.textContent}}));assert(titles.some(x=>x.scroll>x.height&&x.height===30&&x.mask!=='none'),JSON.stringify(titles));
 const edges=[];for(const [x,y] of [[0,0],[300,150],[10000,10000]]){await p.locator('.js-matrix-scroll').evaluate((el,[x,y])=>{el.scrollLeft=x;el.scrollTop=y},[x,y]);await p.waitForTimeout(50);edges.push(await p.locator('.js-matrix-viewport').getAttribute('data-edges'))}
 assert(edges[0].includes('right')&&!edges[0].includes('left'));assert(edges[1].includes('left')&&edges[1].includes('right'));assert(edges[2].includes('left')&&!edges[2].includes('right'));
 await p.locator('.js-matrix-scroll').evaluate(el=>{el.scrollLeft=400;el.scrollTop=0});await p.screenshot({path:`${out}/${width}-${theme}.png`});results.push({width,height,theme,frames:frames.length,geometry:expected,edges,status:'PASS'});console.log('PASS',width,theme,frames.length);await p.close();
 }}finally{await browser.close();fs.writeFileSync(out+'/result.json',JSON.stringify(results,null,2))}
})().catch(e=>{console.error(e);process.exit(1)})
