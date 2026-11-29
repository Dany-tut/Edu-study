import '../../src/lib/polyfills'
import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import CourseTaskSources from '../../src/components/teacher/CourseTaskSources'
import BlockOrderSolver from '../../src/components/BlockOrderSolver'
import FeedbackModal from '../../src/components/FeedbackModal'
import TaskTypePreviewCard from '../../src/components/teacher/TaskTypePreviewCard'
import {useTaskBank} from '../../src/store/taskBankStore'
import {useTestlyModule} from '../../src/lib/testlyModule'
import {startTextFades} from '../../src/lib/textFades'
document.documentElement.dataset.theme=localStorage.getItem('theme')??'light'
startTextFades()
useTaskBank.setState({tasks:[],load:async()=>{},loadCourseSet:async()=>{}})
useTestlyModule.setState({connected:true,loaded:true,load:async()=>{}})
function App(){const [value,setValue]=useState(''),[verdict,setVerdict]=useState(false),[feedback,setFeedback]=useState(false);return <main style={{padding:20,display:'grid',gap:20,gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',maxWidth:1100}}>
<section aria-label="Источники" style={{padding:14,borderRadius:20,background:'var(--color-bg-card)'}}><CourseTaskSources addedTestlyIds={new Set()} onPickTask={()=>{}} onPickTestly={()=>{}} onPickExam={()=>{}}/></section>
<section aria-label="Упражнение" style={{padding:14,borderRadius:20,background:'var(--color-bg-card)'}}><BlockOrderSolver items={['Первый','Второй']} value={value} onChange={setValue} showVerdict={verdict}/><output>{value}</output><button onClick={()=>setVerdict(v=>!v)}>Проверить</button></section>
<section><TaskTypePreviewCard type="sequence"/></section>
<section><TaskTypePreviewCard type="screenHotspot"/></section>
<button onClick={()=>setFeedback(true)}>Открыть загрузку</button>
{feedback&&<FeedbackModal role="teacher" onClose={()=>setFeedback(false)}/>}</main>}
createRoot(document.getElementById('root')!).render(<App/>);
