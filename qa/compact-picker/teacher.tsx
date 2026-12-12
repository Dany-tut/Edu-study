import '../../src/lib/platform'
import '../../src/index.css'
import {useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {TextSelection} from '@tiptap/pm/state'
import {CenterLesson,ScheduleCard,RightPanelLessons} from '../../src/pages/teacher/TeacherCourseEditorPage'
import {writingFocusLayout} from '../../src/components/teacher/konspektRich/writingFocusLayout'
import {structureKey} from '../../src/components/teacher/konspektRich/konspektStructure'
import {PLATFORM} from '../../src/lib/platform'
import {startTextFades} from '../../src/lib/textFades'
startTextFades()
const params=new URLSearchParams(location.search)
document.documentElement.dataset.theme=params.get('theme')??'light'
const svg='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="90"%3E%3Crect width="240" height="90" fill="%238970c4"/%3E%3C/svg%3E'
const initialTheory=params.has('empty')?'':[
'## Клетка как система\nПервый абзац внутри одного блока.\n### Клеточная мембрана\nВложенный текст мембраны.',
'Клетка обменивается веществом, энергией и информацией с окружающей средой.',
'![Схема клетки](img:figure-1)',
'**Подсказка.** Структура помогает понять функцию.',
'## Органоиды и функции',
'Митохондрии участвуют в синтезе АТФ.',
'### Клеточная мембрана\nДругое подразделение с одинаковым названием.',
'**Шаг 1.** Прочитайте условие.\n**Шаг 2.** Объясните ответ.',
'`=СУММ(A1:A3)`\nАнгл.: `=SUM(A1:A3)`',
'## Проверка себя',
'**Проверка себя.** Назовите функцию митохондрий.',
...Array.from({length:8},(_,i)=>'Дополнительный абзац '+i+'. Существующий текст сохраняется при переключении режима.')
].join('\n\n')
;(window as any).__qa={writes:[],initialTheory}
function Stand(){const [lesson,setLesson]=useState({id:'writing-fixture',title:'Клетка как система',number:1,description:'Существующее описание',theory:initialTheory,theoryImages:[{key:'figure-1',src:svg,caption:'Схема клетки'}]}),[focus,setFocus]=useState(false),[target,setTarget]=useState<HTMLDivElement|null>(null)
 const originalView=useRef<any>(null),originalDoc=useRef<any>(null)
 ;(window as any).__qa.inspect=()=>{const view=(document.querySelector('.kx-editor') as any)?.editor?.view;if(!view)return null;originalView.current??=view;originalDoc.current??=view.state.doc;const s=structureKey.getState(view.state);return {sameView:originalView.current===view,sameDoc:originalDoc.current===view.state.doc,outline:s?.headings,collapsed:[...(s?.collapsed??[])],json:view.state.doc.toJSON(),selection:view.state.selection.from}}
 ;(window as any).__qa.select=(pos:number)=>{const view=(document.querySelector('.kx-editor') as any).editor.view;view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))))}
 return <main className={`ce-course-editor${focus?' ce-writing-focus':''}`} style={{height:'100dvh',display:'flex',flexDirection:'column',paddingTop:16,paddingRight:16,paddingBottom:16,paddingLeft:16,boxSizing:'border-box',...writingFocusLayout(focus,PLATFORM)}}>
  <header className="ce-course-header">Конструктор · fixture</header>
  {focus&&<div className="ce-focus-header"><span>{lesson.title}</span></div>}
  <div className="ce-course-body" style={{display:'flex',gap:14,flex:1,minHeight:0}}><aside className="ce-course-left" style={{width:248,flexShrink:0,minHeight:0,display:'flex'}}><div className="ce-lesson-rail" style={{height:'100%',width:'100%',display:'flex',flexDirection:'column',minHeight:0}}><div className="ce-format-host"><ScheduleCard scope="lesson" lesson={lesson as never} onUpdate={value=>{(window as any).__qa.writes.push(value.theory);setLesson(value as typeof lesson)}}/></div><div className="ce-structure-target" ref={setTarget}/></div></aside><div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column'}}><CenterLesson lesson={lesson as never} onPatchLesson={(id, patch)=>setLesson(current=>current.id===id ? patch(current as never) as typeof lesson : current)} onUpdate={value=>{(window as any).__qa.writes.push(value.theory);setLesson(value as typeof lesson)}} structureTarget={target} writingFocus={focus} onWritingFocusChange={setFocus}/></div><aside className="ce-course-right" style={{width:288,flexShrink:0,display:'flex',flexDirection:'column',overflow:'hidden'}}><RightPanelLessons course={{id:'fixture-course',title:'Клетка',lessons:[lesson],modules:[{id:'module-a',label:'Модуль',expanded:true,lessonIds:[lesson.id]}]} as never} setCourse={()=>{}} selectedLessonId={lesson.id} onSelectLesson={()=>{}} openLessonShortIds={new Set()} lessonShortIdById={{}}/></aside></div>
 </main>}
export default Stand

createRoot(document.getElementById('root')!).render(<Stand/>)
