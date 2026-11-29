import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {RightPanelLessons} from '../../src/pages/teacher/TeacherCourseEditorPage'
const initial={id:'fixture',title:'QA',subject:'Биология',lessons:Array.from({length:40},(_,i)=>({id:'qa-'+i,title:'Урок '+i,number:i+1})),modules:[]}
function Stand(){const[course,setCourse]=useState(initial);(window as any).__setCount=(n:number)=>setCourse(c=>({...c,lessons:initial.lessons.slice(0,n)}));return <section data-right style={{width:288,height:520,display:'flex',flexDirection:'column',margin:16,borderRadius:18,background:'var(--color-bg-card)'}}><RightPanelLessons course={course as never} setCourse={setCourse as never} selectedLessonId={null} onSelectLesson={()=>{}} openLessonShortIds={new Set()} lessonShortIdById={{}}/></section>}
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')??'light'
createRoot(document.getElementById('root')!).render(<Stand/>)
