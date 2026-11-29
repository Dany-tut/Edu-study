import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {RightPanelLessons} from '../../src/pages/teacher/TeacherCourseEditorPage'

const lessons=Array.from({length:47},(_,i)=>({id:'lesson-'+(i+1),title:i===42?'Класс Амфибии':'Урок '+(i+1),number:i+1,videoUrl:i%2?'https://example.invalid/video':undefined}))
const initial={id:'fixture',dbCourseId:'40000000-0000-0000-0000-000000000001',title:'Биология',subject:'Биология',lessons,modules:[{id:'30000000-0000-0000-0000-000000000001',label:'Общая биология',lessonIds:lessons.slice(0,14).map(l=>l.id)},{id:'30000000-0000-0000-0000-000000000002',label:'Ботаника',lessonIds:lessons.slice(14,31).map(l=>l.id)},{id:'30000000-0000-0000-0000-000000000003',label:'Зоология',lessonIds:lessons.slice(31).map(l=>l.id)}]}
function Stand(){
 const [course,setCourse]=useState(initial)
 const [selected,setSelected]=useState(()=>sessionStorage.getItem('rail-fixture:selected')??localStorage.getItem('rail-fixture:selected')??'lesson-43')
 const choose=(id:string)=>{sessionStorage.setItem('rail-fixture:selected',id);localStorage.setItem('rail-fixture:selected',id);setSelected(id)}
 return <main style={{padding:24,display:'flex',gap:24,flexWrap:'wrap',background:'var(--color-bg)',minHeight:'100vh'}}>
  <section style={{width:288,height:500,display:'flex',flexDirection:'column',background:'var(--color-bg-2)',borderRadius:24}}><RightPanelLessons course={course as never} setCourse={setCourse as never} selectedLessonId={selected} onSelectLesson={choose} openLessonShortIds={new Set(lessons.slice(0,43).map(l=>l.id))} lessonShortIdById={Object.fromEntries(lessons.map(l=>[l.id,l.id]))}/></section>

 </main>
}
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')??'light'
createRoot(document.getElementById('root')!).render(<Stand/> )
