import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {RightPanelLessons} from '../../src/pages/teacher/TeacherCourseEditorPage'
import CourseTaskSources from '../../src/components/teacher/CourseTaskSources'
const initial={id:'fixture',title:'QA',subject:'Биология',lessons:[],modules:[]}
function Stand(){const[course,setCourse]=useState(initial);(window as any).__course=course;return <main style={{display:'flex',gap:20,padding:12}}><section data-left style={{width:248,padding:12,border:'1px solid transparent'}}><CourseTaskSources addedTestlyIds={new Set()} onPickTask={()=>{}} onPickTestly={()=>{}} onPickExam={()=>{}}/></section><section data-right style={{width:288,height:520,display:'flex',flexDirection:'column'}}><RightPanelLessons course={course as never} setCourse={setCourse as never} selectedLessonId={null} onSelectLesson={()=>{}} openLessonShortIds={new Set()} lessonShortIdById={{}}/></section></main>}
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')??'light'
createRoot(document.getElementById('root')!).render(<Stand/>)
