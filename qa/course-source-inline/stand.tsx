import '../../src/lib/polyfills'
import '../../src/index.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HomeworkLeftPanel, type CELesson } from '../../src/pages/teacher/TeacherCourseEditorPage'
import { useTaskBank } from '../../src/store/taskBankStore'
import { useTestlyModule } from '../../src/lib/testlyModule'
import { startTextFades } from '../../src/lib/textFades'
document.documentElement.dataset.theme = localStorage.getItem('theme') ?? 'light'
startTextFades()
useTaskBank.setState({ tasks: Array.from({length: 50}, (_,i) => ({id:i+1,subject:'chemistry',section:'Раздел',topic:'Тема',part:1,line:1,source:'fixture',question:`Задание ${i+1} · Атом`,answer:'1',solution:'',difficulty:'easy'})), load:async()=>{},loadCourseSet:async()=>{} })
useTestlyModule.setState({ connected:true,loaded:true,teacherId:'fixture',load:async()=>{} })
function App(){
 const [selected,setSelected]=useState(''),[tab,setTab]=useState('main')
 const [lesson,setLesson]=useState<CELesson>({id:'qa-source',number:1,title:'QA source A',description:'',hwTasks:[{id:'prior',type:'testly',isHard:false,label:'Тестли',question:'Уже добавлен',testly:{id:'already',title:'Уже добавлен',questions:2,points:2}}]})
 return <><main data-qa-rail style={{width:248,height:'calc(100dvh - 48px)',margin:24,display:'flex'}}>
  <HomeworkLeftPanel lesson={lesson} onPatchLesson={(id, patch) => setLesson(current => current.id === id ? patch(current) : current)} hwTab={tab} setHwTab={setTab} courseSubject="Химия" courseLessonIds={[]}
   onUpdate={next=>{setLesson(next);const last=next.hwTasks?.at(-1);setSelected(last?.testly ? 'test:'+last.testly.id : last?.question ?? '')}} />
 </main><output aria-label="Выбрано" style={{position:'fixed',top:24,left:300}}>{selected}</output></>
}
createRoot(document.getElementById('root')!).render(<App />)
