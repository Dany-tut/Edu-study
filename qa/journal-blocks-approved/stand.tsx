import '../../src/lib/platform'
import '../../src/index.css'
import { startTextFades } from '../../src/lib/textFades'
startTextFades()
import '../../src/components/teacher/courseJournal.css'
import '../../src/components/teacher/journalStand/journalStand.css'
import { useState } from 'react'
import {createRoot} from 'react-dom/client'
import AttendanceEditor from '../../src/components/teacher/journalStand/AttendanceEditor'
import KonspektRichEditor from '../../src/components/teacher/konspektRich/KonspektRichEditor'
import { BLOCK_TEMPLATES } from '../../src/lib/konspektBlocks'
import type { JournalCell } from '../../src/lib/courseJournal'
const params=new URLSearchParams(location.search)
document.documentElement.dataset.theme=params.get('theme')??'light'
;(window as any).__qa={calls:[],saved:0,closed:0,committed:[],writes:[],fail:false,defer:false,media:[]}
const names=['Вера Бондарчук','Виктор','Екатерина Панина','Матвей Мингулов','Эрик Арустамян','Анастасия Васильева','Александра Оченьдлиннаяфамилия','Вера Бондарчук']
const existing = '## Клетка\n\nПервый неизменённый абзац.\n\n**Подсказка.** Сохранить исходный текст.'
const complex = [existing, '**Вопрос из работы.** Объясните устройство клетки.', '**Шаг 1.** Найти\n**Шаг 2.** Сопоставить', '`=СУММ(A1:A3)`\nАнгл.: `=SUM(A1:A3)`', '![Схема клетки](img:figure-1)', '![Модель клетки](img:model-1)', '**Проверка себя.** Ответ скрыт'].join('\n\n')
;(window as any).__qa.initialTheory=params.get('text')==='complex'?complex:params.get('text')==='1'?existing:''
;(window as any).__qa.templates=BLOCK_TEMPLATES
const cells=Array.from({length:Number(params.get('count')??5)},(_,i)=>({student:{id:'student-'+i,name:names[i%names.length]},column:{title:'Тип Иглокожие. Практика по беспозвоночным',recording:true},event:{id:'event-A',group_id:'group-A',date:'2026-11-23',time_start:'18:00',lesson_title:'Тип Иглокожие'},present:i===0?true:null,grade:i===0?4:null,work:null} as JournalCell))
function Stand(){const [open,setOpen]=useState(params.get('journal')!=='0');const [theory,setTheory]=useState((window as any).__qa.initialTheory as string);return <main style={{padding:24,background:'var(--color-bg)',minHeight:'100dvh',color:'var(--color-text)'}}>
 <button type="button" onClick={()=>setOpen(true)}>Открыть оценки</button>
 <div style={{maxWidth:700,marginTop:24}}><KonspektRichEditor theory={theory} onTheory={next=>{(window as any).__qa.writes.push(next);setTheory(next)}} placeholder="Объяснение темы, правила, таблицы, разбор ошибок." figureSrc={key=>key==='model-1'?'model:fixture':key==='figure-1'?'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="40"%3E%3Crect width="80" height="40" fill="gray"/%3E%3C/svg%3E':undefined} isModel={src=>src.startsWith('model:')} renderModelThumb={()=> <div>3D fixture</div>} removeFigure={()=>{}} replaceModel={()=>{}} onInsertMedia={(kind,at)=>(window as any).__qa.media.push({kind,at})}/></div>
 {open&&<AttendanceEditor cells={cells} mobile={params.get('mobile')==='1'} transfer={params.get('transfer')==='1'} onClose={()=>{(window as any).__qa.closed++;setOpen(false)}} onSaved={()=>{(window as any).__qa.saved++}} onCommitted={edits=>(window as any).__qa.committed.push(...edits)}/>}
 </main>}
createRoot(document.getElementById('root')!).render(<Stand/>)
