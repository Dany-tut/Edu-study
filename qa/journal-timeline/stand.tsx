import '../../src/index.css'
import {useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {LessonMatrix,initial} from '../../src/components/teacher/journalStand/JournalStand'
import {startTextFades} from '../../src/lib/textFades'
const params=new URLSearchParams(location.search)
document.documentElement.dataset.theme=params.get('theme')??'light'
startTextFades()
const count=Number(params.get('count')??12)
const slots=Array.from({length:count},(_,i)=>({ref:'lesson-'+i,title:i%3?'Тип Членистоногие. Класс Ракообразные. Класс Паукообразные. Класс Насекомые':'Класс Птицы',date:params.has('undated')?null:count>40?(i<1001?'2026-11-28':'2026-11-30'):i<4?'2026-11-28':i===4&&!params.has('gap')?'2026-11-29':'2026-11-30',due:null,types:[],required:true,course:'course',module:null,lesson:{lesson:{kind:'lesson'}}}))
function Stand(){const [selected,select]=useState({...initial,tab:'Работы'}),[roster,setRoster]=useState(0),position=useRef({top:0,left:0})
const entries=Array.from({length:12},(_,j)=>({student:{id:`${roster}-${j}`,name:roster?'Наталья Васильева '+j:'Вера Бондарчук '+j},works:slots.filter((_,i)=>!roster||i%2===0).map((slot,i)=>({slot,source:roster&&i%2?'Тестли':'Искра',status:'Просрочено',score:null,threshold:70,submitted:false,present:true,dates:[],points:[],transferred:false,watched:false,studied:false}))}))
return <main style={{height:'100dvh',display:'flex',flexDirection:'column',padding:16,gap:12,boxSizing:'border-box'}}>
<nav>{['Работы','Посещаемость'].map(tab=><button key={tab} onClick={()=>select(s=>({...s,tab} as typeof s))}>{tab}</button>)}<button onClick={()=>setRoster(r=>1-r)}>Состав A/B</button></nav>
<div className="js-matrix" style={{display:'flex',flexDirection:'column',flex:1,minHeight:0}}><LessonMatrix entries={entries as never} slots={slots as never} selected={selected} set={v=>select(s=>({...s,...v}))} today={params.get('today')??'2026-11-29'} position={position} attention={false} onOpenAssignment={()=>{}} onOpenAttendance={()=>{}} /></div>
</main>}
createRoot(document.getElementById('root')!).render(<Stand/> )
