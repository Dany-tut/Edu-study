import { chromium } from 'playwright';
import fs from 'node:fs';
const out=process.cwd()+'/docs/qa/constructor-width-20261129';
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const page=await browser.newPage();const results=[];
for(const [width,height] of [[1440,900],[1280,720],[1180,820]])for(const dark of [false,true]){
await page.setViewportSize({width,height});
await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:${dark?'#101012':'#f5f5fa'};color:${dark?'#eee':'#222'};font:15px system-ui}.layout{display:flex;padding:20px;gap:14px;height:100vh}.rail{width:248px;flex-shrink:0;background:${dark?'#19191c':'#ececf2'};border-radius:18px}.center{flex:1;min-width:0}.header{padding:10px 16px 12px}.tabs{height:42px;background:#8883;border-radius:12px;padding:10px}.scroller{padding:20px 16px}.card{border:1px solid #777;border-radius:14px;padding:16px;margin-bottom:12px}</style><div class=layout><aside class=rail></aside><main class=center><header class=header><div class=tabs>Урок · Запись · Домашки</div></header>${['Урок','Домашки — из курса','Домашки — добавленные задания','Запись'].map(t=>`<section class=scroller><div class=card>${t}</div></section>`).join('')}</main><aside class=rail></aside></div>`);
const bounds=await page.evaluate(()=>{const t=document.querySelector('.tabs').getBoundingClientRect();return [...document.querySelectorAll('.card')].map(e=>{const b=e.getBoundingClientRect();return {left:b.left,right:b.right,expectedLeft:t.left,expectedRight:t.right}})});
if(bounds.some(b=>b.left!==b.expectedLeft||b.right!==b.expectedRight))throw Error('alignment mismatch');
await page.screenshot({path:`${out}/${width}-${dark?'dark':'light'}.png`});results.push({width,height,dark,bounds});
}
fs.writeFileSync(`${out}/geometry.json`,JSON.stringify(results,null,2));await browser.close();
