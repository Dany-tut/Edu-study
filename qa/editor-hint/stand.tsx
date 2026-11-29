import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import KonspektRichEditor from '../../src/components/teacher/konspektRich/KonspektRichEditor'
import '../../src/index.css'
function Stand(){const [theory,setTheory]=useState('До вставки\n\n\n\nПосле вставки');return <main style={{maxWidth:900,margin:'40px auto'}}><KonspektRichEditor theory={theory} onTheory={next=>{(window as any).writes.push(next);setTheory(next)}} placeholder="Конспект" figureSrc={()=>undefined} isModel={()=>false} renderModelThumb={()=>null} removeFigure={()=>{}} replaceModel={()=>{}} onInsertMedia={()=>{}} /><output id="qa-theory">{JSON.stringify(theory)}</output></main>}
;(window as any).writes=[]
document.documentElement.dataset.theme=location.search.includes('dark')?'dark':'light'
createRoot(document.getElementById('root')!).render(<Stand/>);
