import '../../src/lib/platform'
import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import KonspektRichEditor from '../../src/components/teacher/konspektRich/KonspektRichEditor'
import {BLOCK_TEMPLATES} from '../../src/lib/konspektBlocks'
import {chunkToJSON,nodeToChunk,inlineToText,inlineToJSON} from '../../src/lib/konspektDoc'
import {parseKonspekt} from '../../src/lib/konspekt'
import KonspektPara from '../../src/components/konspekt/KonspektBlocks'
import Prose from '../../src/components/Prose'
const initial=['**Вопрос из работы.** Вопрос про клетку.', '**Когда нужно и что получится.** Важный текст.', '**Что нужно.** Документы.', '## Заголовок', '**Подсказка.** Ответ.', '**Шаг 1.** Первый шаг.\n**Шаг 2.** Второй шаг.', '`=СУММ(A1:A3)`\nАнгл.: `=SUM(A1:A3)`', '![Исходная подпись](img:original)', 'Соседний _нетронутый_ абзац.'].join('\n\n')
const q=(window as any).__qa={initial,writes:[],chunkToJSON,nodeToChunk,inlineToText,inlineToJSON,parseKonspekt,templates:BLOCK_TEMPLATES}
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')??'dark'
function Stand(){const [theory,setTheory]=useState(initial),[generation,reopen]=useState(0);q.theory=theory;return <main style={{padding:24,maxWidth:720}}><button onClick={()=>reopen(generation+1)}>Reopen</button><KonspektRichEditor key={generation} theory={theory} onTheory={next=>{q.writes.push(next);setTheory(next)}} placeholder="Текст" figureSrc={()=>undefined} isModel={()=>false} renderModelThumb={()=>null} removeFigure={()=>{}} replaceModel={()=>{}} onInsertMedia={()=>{}}/><div id="student">{theory.split(/\n\s*\n/).map((chunk,i)=><KonspektPara key={i} pid={String(i)} blocks={parseKonspekt(chunk)??[{k:'text',text:chunk}]} rt={(text,key,style)=><div key={key} style={style}><Prose text={text}/></div>}/>)}</div></main>}
createRoot(document.getElementById('root')!).render(<Stand/> )
