import '../../src/lib/polyfills'
import '../../src/index.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import CourseTaskSources from '../../src/components/teacher/CourseTaskSources'
import { useTaskBank } from '../../src/store/taskBankStore'
import { useTestlyModule } from '../../src/lib/testlyModule'
import { startTextFades } from '../../src/lib/textFades'
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'light'
startTextFades()
useTaskBank.setState({ tasks: Array.from({length: 50}, (_,i) => ({id:i+1,subject:'chemistry',section:'Раздел',topic:'Тема',part:1,line:1,source:'fixture',question:`Задание ${i+1} · Атом`,answer:'1',solution:'',difficulty:'easy'})), load:async()=>{},loadCourseSet:async()=>{} })
useTestlyModule.setState({ connected:true,loaded:true,teacherId:'fixture',load:async()=>{} })
function App(){const [selected,setSelected]=useState('');return <main style={{width:248,margin:24,padding:12,border:'1px solid var(--color-border)',borderRadius:20}}>
  <CourseTaskSources addedTestlyIds={new Set(['already'])} onPickTask={x=>setSelected('task:'+x.id)} onPickTestly={x=>setSelected('test:'+x.id)} onPickExam={()=>setSelected('fipi')} />
  <output aria-label="Выбрано">{selected}</output>
</main>}
createRoot(document.getElementById('root')!).render(<App />)
