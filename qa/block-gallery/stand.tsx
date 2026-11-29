import '../../src/lib/platform'
import '../../src/index.css'
import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {startTextFades} from '../../src/lib/textFades'
import BlockInsertMenu from '../../src/components/teacher/BlockInsertMenu'
import {BLOCK_TEMPLATES} from '../../src/lib/konspektBlocks'
startTextFades()
const params=new URLSearchParams(location.search)
document.documentElement.dataset.theme=params.get('theme')??'light'
;(window as any).__qa={picks:[],closed:0,templates:BLOCK_TEMPLATES}
function Stand(){const [open,setOpen]=useState(true);return <main style={{padding:24}}><button onClick={()=>setOpen(true)}>Открыть меню</button>{open&&<BlockInsertMenu anchor={{left:Number(params.get('left')??250),top:Number(params.get('top')??220)}} onClose={()=>{(window as any).__qa.closed++;setOpen(false)}} onPick={template=>{(window as any).__qa.picks.push({id:template.id,text:template.text,action:template.action,exact:template===BLOCK_TEMPLATES.find(t=>t.id===template.id)});setOpen(false)}}/>}</main>}
createRoot(document.getElementById('root')!).render(<Stand/> )
