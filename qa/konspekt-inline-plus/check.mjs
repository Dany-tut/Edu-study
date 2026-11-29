import {chromium} from 'playwright';import{createServer}from'node:http';import{readFile}from'node:fs/promises';
const server=createServer(async(req,res)=>{try{const file=req.url.split('?')[0];const data=await readFile('/tmp/konspekt-plus-stand/'+(file==='/'?'index.html':file));res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(data)}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
for(const [width,height] of [[1440,900],[1280,720]])for(const dark of [false,true]){
 await page.setViewportSize({width,height});await page.goto(`http://127.0.0.1:${server.address().port}/${dark?'?dark':''}`);
 await page.locator('.kx-text').first().click();await page.keyboard.press('End');await page.keyboard.press('Enter');
 const plus=page.locator('.kx-inline-add').first();await plus.waitFor();
 if(await page.locator('[data-placeholder="Текст… «/» — выбрать блок"]').count())throw Error('hint remains');
 await page.screenshot({path:`qa/konspekt-inline-plus/${width}-${dark?'dark':'light'}-button.png`});
 const writes=await page.evaluate(()=>JSON.stringify(window.writes));await plus.click();await page.getByRole('dialog').waitFor();
 const anchor=await plus.boundingBox();const popup=await page.getByRole('dialog').boundingBox();if(popup.x<anchor.x-1)throw Error('menu lost anchor');
 if(await page.evaluate(()=>JSON.stringify(window.writes))!==writes)throw Error('opening changed document');
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 await plus.click();await page.getByRole('dialog').getByRole('button',{name:/^Раздел/}).click();
 await page.getByRole('dialog').waitFor({state:'detached'});
 const text=await page.locator('.kx-editor').innerText();if(!text.includes('До вставки')||!text.includes('После вставки'))throw Error('lost neighbours');
 const saved=await page.evaluate(()=>window.writes.at(-1));if(saved.includes('+')||saved.includes('выбрать блок'))throw Error('widget serialized');
 await page.screenshot({path:`qa/konspekt-inline-plus/${width}-${dark?'dark':'light'}.png`});
 console.log('PASS',width,dark?'dark':'light','open, no mutation, Escape, reopen, insert, preserve neighbours');
}
if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();server.close()}
