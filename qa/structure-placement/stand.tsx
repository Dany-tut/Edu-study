import '../../src/lib/platform'
import '../../src/index.css'
import {useState,Suspense,lazy} from 'react'
import {createRoot} from 'react-dom/client'
import {HomeworkStudyOutline,HomeworkStudyTasks,type HomeworkNavigationItem} from '../../src/components/HomeworkStudyNavigation'
import {startTextFades} from '../../src/lib/textFades'
startTextFades()
const params=new URLSearchParams(location.search);document.documentElement.dataset.theme=params.get('theme')||'light'
const count=Number(params.get('count')||'40')
const items=Array.from({length:count},(_,i)=>({id:'question-'+i,label:i===3?'Длинное название раздела: как строение мембраны связано с переносом веществ и регуляцией клеточного обмена'.repeat(3):i%2?'Одинаковое название':'Задание '+(i+1),answered:i%3===0}))
;(window as any).__qa={submit:0,summary:0,jumps:[]}
function Stand(){const [active,setActive]=useState<string|null>(items[0]?.id??null);const groups=Array.from({length:Math.ceil(items.length/5)},(_,i)=>({id:'part-'+i,title:'Часть '+(i+1),items:items.slice(i*5,i*5+5)}));function jump(id:string){setActive(id);(window as any).__qa.jumps.push(id)}return <div className="hw-study-host" style={{height:680,width:params.get('width')||'100%',maxWidth:'100%',padding:16,boxSizing:'border-box',overflow:'hidden'}}><div className="hw-study-layout" style={{display:'grid',gap:16}}><HomeworkStudyOutline groups={groups} activeId={active} onJump={jump}/><main style={{background:'var(--color-bg-card)',padding:20,minWidth:0}}><h2 data-selected>{active}</h2><textarea defaultValue="Существующий ответ" aria-label="Ответ"/></main><HomeworkStudyTasks items={items as HomeworkNavigationItem[]} activeId={active} submitted={params.has('submitted')} onJump={jump} onSubmit={()=>{(window as any).__qa.submit++}} onSummary={()=>{(window as any).__qa.summary++}}/></div></div>}
const TeacherStand=lazy(()=>import('./teacher'))
const HomeworkFlow=lazy(()=>import('../../src/components/HomeworkFlow'))
const questions=Array.from({length:Number(params.get('count')||12)},(_,i)=>({id:'actual-q-'+i,prompt:(i===4?'Очень длинное условие с одинаковым названием '.repeat(10):'Условие задания '+(i+1)),type:i<3?'choice':'fill',options:i<3?[{id:'a',text:'Мембрана'},{id:'b',text:'Ядро'}]:[],correctOptionId:'a',referenceAnswer:'клетка',explanation:'Объяснение для задания '+(i+1)}))
const homework={title:'Домашка по теме «Клетка»',subtitle:'QA',recommendationScore:70,hasHardLevel:false,levels:[{id:'basic',title:'Базовый уровень',shortLabel:'1 уровень',kind:'quiz',motivation:'Практика по теме',dueDate:'2 декабря',questions},{id:'hard',title:'Хард',shortLabel:'2 уровень',kind:'teacher-review',motivation:'',dueDate:''}]}
function FlowStand(){return <div className="qa-flow-scroll" style={{height:720,overflowY:'auto',padding:'24px 32px',background:'var(--color-bg)'}}><Suspense fallback={<p>Loading actual HomeworkFlow</p>}><HomeworkFlow lessonId="qa-structure-placement" lessonTitle="Клетка" subject={params.has('language')?'english':'biology'} homework={homework as never} onBack={()=>{}}/></Suspense></div>}
createRoot(document.getElementById('root')!).render(params.has('teacher')?<Suspense fallback={<p>Loading teacher</p>}><TeacherStand/></Suspense>:params.has('flow')?<FlowStand/>:<Stand/> )
