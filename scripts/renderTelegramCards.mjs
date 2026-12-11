// Deterministic text overlays on the existing Oгонёк illustrations. No AI artwork changes.
// macOS: node scripts/renderTelegramCards.mjs (SF Pro fonts stay on the host, never shipped).
import {Resvg} from '@resvg/resvg-js'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const fontDir=process.env.TG_FONT_DIR||'/Library/Fonts'
const fonts=[`${fontDir}/SF-Pro-Display-Heavy.otf`,`${fontDir}/SF-Pro-Text-Semibold.otf`]
const cards=[
 ['group','Общий чат',['Для группы'],['Важное от','преподавателя'],'#166e70',.62],
 ['assigned','Домашка',['Новое','задание'],['Срок и задания —','в сообщении ниже'],'#4e3ebe',.55],
 ['submitted','Домашка',['На проверке'],['Работа сдана.','Ждём преподавателя.'],'#4e3ebe',.55],
 ['reminder','Напоминание',['Ещё немного!'],['Домашка ждёт —','закончи сегодня'],'#181246',.6],
 ['graded','Домашка',['Проверено!'],['Оценка — ниже.','Разбор — по кнопке.'],'#b24660',.5],
 ['returned','На доработку',['Почти готово!'],['Учитель подсказал,','что поправить'],'#7054d2',.55],
 ['lesson','Новый урок',['Урок открыт'],['Конспект и задания','уже ждут'],'#166e70',.62],
 ['video','Запись урока',['Запись готова'],['Смотри с любой','главы'],'#181246',.6],
 ['moved','Занятие перенесено',['Новое время'],['Дата и время —','в сообщении ниже'],'#181246',.6],
 ['welcome','Искра в Telegram',['Привет!'],['Здесь будут задания,','оценки и уроки'],'#4e3ebe',.55],
 ['digest','Итог дня',['Твои дела'],['Что сделать завтра —','в сообщении ниже'],'#5040be',.55],
]
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
mkdirSync('public/telegram/cards',{recursive:true});mkdirSync('/tmp/iskra-telegram-card-render',{recursive:true})
// Measure visible glyph bounds, including side bearings, for equal pill padding.
function labelBounds(label){
 const picture=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="100"><text x="32" y="64" fill="white" font-family="SF Pro Text" font-weight="600" font-size="28">${esc(label)}</text></svg>`,{font:{fontFiles:fonts,loadSystemFonts:false}}).render()
 const pixels=picture.pixels;let left=1000,right=0,top=100,bottom=0
 for(let y=0;y<100;y++)for(let x=0;x<1000;x++)if(pixels[(y*1000+x)*4+3]>10){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}
 return{width:right-left+1,height:bottom-top+1,left:left-32,top:top-64}
}
const metadata=[]
for(const[id,label,heading,sub,color,opacity] of cards){
 const art=readFileSync(`design/telegram-bot/card-art/${id==='group'?'lesson':id==='moved'?'reminder':id==='submitted'?'assigned':id}.jpg`).toString('base64')
 const size=heading.length>1?112:id==='welcome'?140:112
 const first=heading.length>1?242:266
 const bounds=labelBounds(label),pillWidth=bounds.width+44
 const pillTextX=94-bounds.left,pillTextY=72+(48-bounds.height)/2-bounds.top
 const head=heading.map((s,i)=>`<text x="72" y="${first+i*96}" font-family="SF Pro Display" font-size="${size}" font-weight="900" letter-spacing="-1.7">${esc(s)}</text>`).join('')
 const secondaryY=heading.length>1?428:382
 const small=sub.map((s,i)=>`<text x="72" y="${secondaryY+i*62}" font-family="SF Pro Text" font-size="50" font-weight="600">${esc(s)}</text>`).join('')
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><defs><linearGradient id="shade" x1="0" y1="0" x2=".66" y2="0"><stop stop-color="${color}" stop-opacity="${opacity}"/><stop offset=".455" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><image href="data:image/jpeg;base64,${art}" width="1280" height="720" preserveAspectRatio="xMidYMid slice"/><rect width="1280" height="720" fill="url(#shade)"/><g fill="white"><rect x="72" y="72" width="${pillWidth}" height="48" rx="24" fill-opacity=".22"/><text x="${pillTextX}" y="${pillTextY}" font-family="SF Pro Text" font-weight="600" font-size="28">${esc(label)}</text>${head}${small}<text x="72" y="652" font-family="SF Pro Text" font-weight="600" font-size="28">Искра</text></g></svg>`
 const out=`/tmp/iskra-telegram-card-render/${id}`
 writeFileSync(out+'.svg',svg)
 writeFileSync(out+'.png',new Resvg(svg,{font:{fontFiles:fonts,loadSystemFonts:false}}).render().asPng())
 execFileSync('sips',['-s','format','jpeg','-s','formatOptions','92',out+'.png','--out',`public/telegram/cards/${id}.jpg`],{stdio:'ignore'})
 metadata.push({id,headingFont:size,headingLineHeight:96,pillPadding:22,secondaryFont:50,headingLines:heading,secondaryLines:sub})
}
writeFileSync('design/telegram-bot/card-layout.json',JSON.stringify(metadata,null,2)+'\n')
console.log('Rendered 11 cards: titles 112–140 px (was 84), secondary 50 px (was 31).')
