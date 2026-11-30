import '../../src/lib/polyfills'
import '../../src/index.css'
import {useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Matrix, initial} from '../../src/components/teacher/journalStand/JournalStand'
import {journalDemo} from '../../src/data/courseJournalDemo'
import {buildStandIndex,scopeSlots,studentWorks,workStats} from '../../src/components/teacher/journalStand/studentWorks'
import {startTextFades} from '../../src/lib/textFades'
import AttendanceEditor from '../../src/components/teacher/journalStand/AttendanceEditor'
import NativeTitleTooltips from '../../src/components/NativeTitleTooltips'
import {useTheme} from '../../src/store/themeStore'
import {useIpadRailActions} from '../../src/store/ipadRailActionsStore'
const cardMode=new URLSearchParams(location.search).has('card')
const theme=new URLSearchParams(location.search).get('theme')==='dark'?'dark':'light'
useTheme.setState({theme});document.documentElement.dataset.theme=theme;startTextFades()
const data=journalDemo(),today='2026-11-29',course=data.courses[0],template=data.lessons.find(l=>l.course_id===course.id)!
data.students=data.students.slice(0,Number(new URLSearchParams(location.search).get('students')??6));data.work=[];data.assignments=[];data.legacy=[];data.marks=[];data.attempts=[]
const long='Субстантивация: ~는 것, ~기, ~(으)ㅁ · часть ';const cause='Причина точнее: 때문에, 덕분에, 탓에 · часть '
data.lessons=Array.from({length:50},(_,n)=>({...template,id:'long-'+n,short_id:7000+n,position:n,lesson_number:n+1,title:n%5===4?'Короткое':(n%2?cause:long)+(n+1)+' · Разбор упражнения и практические примеры',scheduled_date:'2026-11-'+String(1+n%28).padStart(2,'0'),scheduled_time:'12:00',hwTask:[{type:'single'}],extraHw:[]}))
data.events=data.lessons.map(l=>({id:'event-'+l.id,lesson_id:l.id,node_type:'lesson',group_id:data.students[0]?.groupId??null,student_id:null,date:l.scheduled_date,time_start:'12:00',time_end:'13:00',lesson_title:l.title,subject:course.subject,status:'scheduled'}))
const pending=data.events.slice(0,3).map(e=>({scheduleId:e.id,date:e.date!,timeStart:'12:00',scopeName:'Тестовая группа',title:e.lesson_title!}))
function Rail(){const actions=useIpadRailActions(s=>s.actions);return document.documentElement.dataset.platform==='ipad'?<aside data-testid="rail" style={{position:'fixed',right:0,top:'30%',display:'grid',zIndex:20}}>{actions.map(a=><button key={a.id} onClick={a.onClick}>{a.label}</button>)}</aside>:null}
function Fixture(){
 const [selected,setSelected]=useState({...initial,course:course.id,tab:'Работы' as const}),[opened,setOpened]=useState('')
 const position=useRef({top:0,left:0}),index=useMemo(()=>buildStandIndex(data),[]),slots=useMemo(()=>scopeSlots(index,{course:course.id,module:''}),[index])
 const entries=useMemo(()=>data.students.map(student=>{const works=studentWorks(data,index,student,slots,today);return{student,works,stats:workStats(works,today)}}),[index,slots])
 return <><NativeTitleTooltips/><main style={{height:'100dvh',display:'flex',padding:'12px',boxSizing:'border-box'}}><Matrix entries={entries} slots={slots} selected={selected} set={value=>setSelected(previous=>({...previous,...value}))} position={position} groups={data.groups} picker={<span>Все модули</span>} groupLabel="Тест" scopeLabel="Корейский" today={today} pendingAttendance={pending} lessonPayment={cardMode ? () => null : undefined}
  canOpenFinances={cardMode}
  testLessonPayment={student => (['paid','due','debt'] as const)[data.students.indexOf(student) % 3]}
  renderInlineMarks={cell => cell.event && <AttendanceEditor cells={[cell]} inline onClose={()=>{}} onSaved={()=>setOpened('marks-saved')}/>}
  onOpenAttendance={cells=>setOpened('attendance:'+cells.length)} onOpenAssignment={ref=>setOpened(ref)} onOpenWork={(_,ref)=>setOpened(ref)} renderReport={(_,works)=>works}/></main><output id="opened" hidden>{opened}</output><Rail/></>
}
createRoot(document.getElementById('root')!).render(<Fixture/>)
