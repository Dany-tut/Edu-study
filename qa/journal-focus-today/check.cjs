const fs = require('node:fs'); const assert = require('node:assert/strict'); const ts = require('typescript');
const path = require('node:path'); const root = process.cwd();
const compile = file => ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const exportsTimeline = {}; new Function('exports',compile('src/components/teacher/journalStand/matrixTimeline.ts'))(exportsTimeline);
const {nearestWorkColumn:n,todayBoundary:b}=exportsTimeline;
for(const [input,result] of [[[], -1],[[null,undefined,''], -1],[['invalid','2026-02-30'], -1],[['2026-12-01'],0],[['2026-12-01','2026-12-01'],0],[['2026-12-03','2026-12-01','2026-12-01'],1],[['invalid','2024-02-29'],1]])assert.equal(n(input),result);
assert.equal(b(['2026-11-29','2026-12-01'],'2026-11-30'),1);
const source=fs.readFileSync('src/components/teacher/journalStand/JournalStand.tsx','utf8');
assert(!source.includes('data-upcoming=')); assert(source.includes('window.reveal(nearestIndex)')); assert(source.includes('Сегодня {today.slice(8, 10)}'));
console.log('PASS nearest deadlines (7), Today gap, production header/jump wiring');
(async()=>{
const {createServer}=await import('vite'); const {chromium,webkit}=require('/Users/dany/Cursor/student-dashboard/node_modules/playwright');
const server=await createServer({configFile:false,root,cacheDir:'/tmp/iskra-journal-focus-vite',server:{host:'127.0.0.1',port:5189,strictPort:true},plugins:[{name:'fixture',configureServer(s){s.middlewares.use('/focus-fixture',(_,res)=>{res.setHeader('Content-Type','text/html');res.end('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/qa/journal-focus-today/stand.tsx"></script></body></html>')})}}],optimizeDeps:{noDiscovery:true,entries:['qa/journal-focus-today/stand.tsx'],include:['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime']}});
await server.listen(); const browsers=[];
try{
for(const [kind,options] of [['pc',{viewport:{width:1440,height:900}}],['android',{viewport:{width:412,height:915},isMobile:true,hasTouch:true}],['iphone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}],['ipad',{viewport:{width:1194,height:834},isMobile:true,hasTouch:true}]]){
 const browser=await (kind==='iphone'||kind==='ipad'?webkit.launch():chromium.launch({channel:'chrome'}));browsers.push(browser);
 for(const theme of ['light','dark']){
  const context=await browser.newContext(options); const page=await context.newPage(); await page.goto('http://127.0.0.1:5189/focus-fixture');await page.locator('.jh-header-link').waitFor(); await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  const target=page.locator('.jh-header-link');
  if(options.hasTouch)await target.tap();else await target.click();
  assert.equal(await page.locator('section').getAttribute('data-focus-input'),'pointer');
  assert.equal(await target.evaluate(e=>getComputedStyle(e).outlineStyle),'none');
  await page.evaluate(()=>{document.querySelector('#outside').focus();document.querySelector('.jh-header-link').focus()});
  assert.equal(await target.evaluate(e=>getComputedStyle(e).outlineStyle),'none');
  await page.screenshot({path:`/tmp/journal-pointer-${kind}-${theme}.png`});
  await page.locator('#outside').focus();await page.keyboard.press('Tab');
  if(kind==='iphone'||kind==='ipad'){await page.keyboard.press('ArrowRight');await target.focus();}
  assert.equal(await page.locator('section').getAttribute('data-focus-input'),'keyboard');
  assert.equal(await target.evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
  assert.equal(await target.evaluate(e=>e===document.activeElement),true);
  await page.screenshot({path:`/tmp/journal-focus-${kind}-${theme}.png`});
  // Keep a detached reference: listeners must no longer mutate its dataset.
  await page.evaluate(()=>{window.detached=document.querySelector('section');window.unmountFixture()});
  await page.mouse.click(2,2);await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>window.detached.dataset.focusInput),undefined);
  await context.close();console.log(`PASS ${kind}/${theme}: pointer, restore, keyboard entry, cleanup`);
 }
 await browser.close();
}
}finally{for(const b of browsers)await b.close();await server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
