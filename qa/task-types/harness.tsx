import { HomeworkTaskEditor } from '../../src/pages/teacher/TeacherHomeworkCreatePage'
import { CourseTaskEditor } from '../../src/pages/teacher/TeacherCourseEditorPage'
import CanonicalWidgetQuiz from '../../src/components/CanonicalWidgetQuiz'
import CanonicalWidgetTask from '../../src/components/CanonicalWidgetTask'
import { CreatorView, DiagnosticEditorFullPage, DiagResultStudentPanel } from '../../src/pages/teacher/TeacherConstructorPage'
import { useTaskBank } from '../../src/store/taskBankStore'
import { useIpadRailActions } from '../../src/store/ipadRailActionsStore'
import '../../src/lib/platform'
import '../../src/index.css'
import { createRoot } from 'react-dom/client'
import { useMemo, useState } from 'react'
import { fixtures, correctAnswers } from './fixtures'
import { exportBankTask, importBankTask } from '../../src/lib/bankTaskImport'
import { gradeTask, type TaskPayload, type TaskAnswer } from '../../src/data/taskTypes'
import TaskAuthoringPanel from '../../src/components/teacher/TaskAuthoringPanel'
import TaskAnswerControl from '../../src/components/TaskAnswerControl'
import { useTheme } from '../../src/store/themeStore'
import { PLATFORM } from '../../src/lib/platform'
import ScrollFade from '../../src/components/ScrollFade'
import { projectPublicTask } from '../../src/lib/publicTask'

if (!import.meta.env.DEV) throw new Error('Fixture is available in development only')
let params = new URLSearchParams(location.search)
let selected = params.get('type') ?? 'single'
let initial = fixtures.find(task => task.type === selected) ?? fixtures[0]
if (params.get('theme') === 'dark') { localStorage.setItem('theme','dark'); document.documentElement.dataset.theme='dark' }
else { localStorage.setItem('theme','light'); document.documentElement.dataset.theme='light' }
useTheme.setState({dark:params.get('theme')==='dark'})
let current: TaskPayload = initial
let currentAnswer: TaskAnswer | undefined
let readCurrent = () => current
const key = 'qa.task-types.saved'
function App() {
 const [task, setTask] = useState<TaskPayload>(() => {
  const saved = localStorage.getItem(key)
  if (params.get('reload') && saved) return importBankTask(JSON.parse(saved), initial.id)
  return initial
 })
 const [answer,setAnswer] = useState<TaskAnswer | undefined>()
 const [status,setStatus]=useState('')
 current=task;currentAnswer=answer;readCurrent=()=>task
 const studentTask = useMemo(() => params.get('public') ? projectPublicTask(task,(task.sequenceItems??[]).map((_,index)=>'opaque'+index),'fixture-revision') : task, [task])
 return <div style={{padding:PLATFORM==='pc'?28:16,background:'var(--color-bg)',minHeight:'100dvh',color:'var(--color-text)'}}>
 <header style={{display:'flex',gap:14,alignItems:'center',marginBottom:18}}><h1 style={{fontSize:22,fontWeight:750,margin:0}}>Искра · типы заданий</h1><span data-testid="platform">{PLATFORM}</span></header>
 <main className="qa-task-grid" style={{display:'grid',gridTemplateColumns:innerWidth>=1024?'1fr 1fr':'1fr',gap:20,maxWidth:1400,margin:'auto'}}>
 <section data-testid="author"><h2 style={{fontSize:16,margin:'0 16px 12px'}}>Редактор курса</h2><TaskAuthoringPanel key={task.id} task={task} onChange={setTask}/><button data-testid="save" data-hover="layer" onClick={()=>{
  const row={id:1,subject:'english',section:'A',topic:'B',part:1,line:1,source:'fixture',question:'',answer:'',solution:'',difficulty:'easy',...exportBankTask(task,{payload:{unrelated:{keep:true}}})}
  localStorage.setItem(key,JSON.stringify(row));setStatus('Сохранено')
 }} style={{minHeight:44,fontSize:16,marginTop:14,padding:'10px 20px',borderRadius:14,background:'var(--color-control-accent)',color:'#fff'}}>Сохранить</button></section>
 <section data-testid="student" style={{minWidth:0}}><h2 style={{fontSize:16,margin:'0 16px 12px'}}>Форма ученика</h2><div style={{padding:16,borderRadius:20,border:'1px solid var(--color-border)',background:'var(--color-bg-2)',minWidth:0}}><p style={{margin:'0 0 16px'}}>{task.question}</p><TaskAnswerControl key={task.id+String(!!params.get('public'))} task={studentTask} value={answer} onChange={setAnswer}/></div><button data-testid="check" data-hover="layer" onClick={()=>setStatus(JSON.stringify(gradeTask(task,answer??null)))} style={{minHeight:44,fontSize:16,marginTop:14,padding:'10px 20px',borderRadius:14,background:'var(--color-control-accent)',color:'#fff'}}>Проверить</button></section>
 </main><output data-testid="status" aria-live="polite">{status}</output>
 </div>
}
function FixtureRail() {
 const actions = useIpadRailActions(state => state.actions)
 return PLATFORM === 'ipad' ? <aside data-testid="fixture-rail" style={{position:'fixed',right:12,top:'35%',padding:6,display:'flex',flexDirection:'column',gap:8,borderRadius:36,background:'var(--color-bg-2)',zIndex:500}}>
  {actions.map(action => <button key={action.id} aria-label={action.label} disabled={action.disabled} onClick={action.onClick} style={{minWidth:56,minHeight:56,borderRadius:28,border:0,background:'var(--color-bg-3)',color:'var(--color-text)'}}><action.icon size={20}/><span style={{display:'block',fontSize:10}}>{action.label}</span></button>)}
 </aside> : null
}
let creatorSaved: unknown
function CreatorFixture() {
 const [done,setDone]=useState(false)
 const bank = useState(() => {
  const rows = params.get('reload') ? JSON.parse(localStorage.getItem('dev-task-bank') ?? '[]') : []
  const row=rows[0] ?? { id:1,subject:'english',section:'A',topic:'B',part:1 as const,line:1,source:'fixture',question:'',answer:'',solution:'',difficulty:'easy' as const,...exportBankTask(initial,{payload:{unrelated:{keep:true}}}) }
  if(params.get('rubric')) { Object.assign(row,{scoreMode:'perOption',maxPoints:2}); row.choices=row.choices?.map((choice,index)=>({...choice,points:index===0?2:0})) }
  localStorage.setItem('dev-task-bank',JSON.stringify([row]))
  for(const key of Object.keys(sessionStorage))if(key.startsWith('draft:taskctor.'))sessionStorage.removeItem(key)
  useTaskBank.setState({tasks:[row],loaded:true})
  return row
 })[0]
 const finish=()=>{creatorSaved=JSON.parse(localStorage.getItem('dev-task-bank')??'[]')[0];setDone(true)}
 if(done)return <pre data-testid="creator-saved">{JSON.stringify(creatorSaved)}</pre>
 return <><CreatorView initialMode={params.get('view') === 'widget-creator' ? 'widget' : 'trainer'} editWidget={params.get('view') === 'widget-creator' ? {id:'fixture-widget',title:'Визуальная сверка',type:params.get('kind')==='qod'?'qod':'quiz',items:Array.from({length:Number(params.get('many')??1)},(_,index)=>({id:initial.id+'-'+index,task:{...initial,id:initial.id+'-'+index,...(params.get('many')?{question:'Вопрос '+(index+1)}:{})},question:params.get('many')?'Вопрос '+(index+1):initial.question})),linkedTrainerId:null,color:'var(--color-accent)',bg:'var(--color-purple-soft)',lastEdited:''} : undefined} editingTask={bank} trainers={[]} widgets={[]} onSaveTrainer={finish} onSaveCourse={()=>{}} onSaveWidget={widget=>{creatorSaved=widget;setDone(true)}} onCancel={finish}/><FixtureRail/></>
}
const reviewAnswer=JSON.stringify({v:'task-1',value:'A cat',display:'A cat',_server:{correct:false,automatic:false,prompt:'Original prompt',type:'imageDescribe',section:'A'}})
function ReviewFixture() {
 return <DiagResultStudentPanel result={{id:'r1',name:'Fixture',subject:'fixture' as never,timestamp:'2026-11-29T00:00:00Z',results:{},answers:{deleted:reviewAnswer},completed:true,answered:1,total:1}} allStudents={[]} onClose={()=>{}} onRefresh={()=>{}}/>
}
function WidgetQuizFixture() {
 return <CanonicalWidgetQuiz dialog questions={fixtures.slice(0,2).map(task=>({id:'multi-'+task.id,title:task.question??task.type,subject:'Fixture',task,answers:[]}))}/>
}
function WidgetFixture() {
 localStorage.setItem('student_session',JSON.stringify({id:'11111111-1111-1111-1111-111111111111',name:'Fixture',groupId:''}))
 return <CanonicalWidgetTask dialog question={{id:'widget-fixture',title:initial.question??'Fixture',subject:'Fixture',task:initial,answers:[]}}/>
}
function HomeworkFixture() {
 const [task,setTask]=useState(initial)
 return <div style={{padding:16}}><HomeworkTaskEditor task={task as never} index={0} onUpdate={update=>setTask(previous=>({...previous,...update}))} onDelete={()=>{}}/></div>
}
function ReferenceFixture() {
 const [task,setTask]=useState(initial)
 return <div style={{width:Number(params.get('width')??600),background:'var(--color-bg)',padding:0}}><CourseTaskEditor onDelete={params.get('delete')?()=>{}:undefined} task={{...task,...(params.get('bank')?{bankId:1}:{})}} onUpdate={setTask} onPhotoChange={image=>setTask({...task,image})}/></div>
}
function DiagnosticFixture() {
 return <><DiagnosticEditorFullPage subject={('fixture-'+initial.id) as never} onClose={()=>{document.body.dataset.closed='true'}} groups={[]} allStudents={[]} assignments={[]} onAssign={async()=>{}} onDeleteAssignment={()=>{}}/><FixtureRail/></>
}
Object.assign(window,{ __taskParity: { fixtures, correctAnswers, get task(){return readCurrent()},get answer(){return currentAnswer}, gradeTask, get creatorSaved(){return creatorSaved} } })
const visualRoot=createRoot(document.getElementById('root')!)
function renderVisual() { visualRoot.render(<div key={params.toString()} data-visual-view={params.get('view')??'app'} data-visual-type={initial.type} style={{height:'100dvh'}}> {params.get('view') === 'homework-editor' ? <HomeworkFixture/> : params.get('view') === 'reference' ? <ReferenceFixture/> : params.get('view') === 'widget-quiz' ? <WidgetQuizFixture/> : params.get('view') === 'widget' ? <WidgetFixture/> : params.get('view') === 'review' ? <ReviewFixture/> : params.get('view') === 'diag' ? <DiagnosticFixture/> : ['creator','widget-creator'].includes(params.get('view')??'') ? <CreatorFixture/> : <App/> }</div>) }

Object.assign(window,{__taskVisualNavigate(query: string){
 params=new URLSearchParams(query);selected=params.get('type')??'single';initial=fixtures.find(task=>task.type===selected)??fixtures[0]
 const dark=params.get('theme')==='dark';localStorage.setItem('theme',dark?'dark':'light');document.documentElement.dataset.theme=dark?'dark':'light';useTheme.setState({dark})
 renderVisual()
}})
renderVisual()
