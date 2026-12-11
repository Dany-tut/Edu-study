import {PLATFORM} from '../../lib/platform'
import {useIpadScreenActions} from '../../store/ipadRailActionsStore'
import {useState,type CSSProperties} from 'react'
import {Send} from '../icons/appIcons'
import OpticalText from '../OpticalText'
import {Alert} from '../Alert'
import {btn} from '../../lib/pillStyles'
import {supabase} from '../../lib/supabase'
import {getOwnerId} from '../../lib/owner'
import {useAsyncTask} from '../../lib/useAsyncTask'
import {useT} from '../../lib/i18n'
import TeacherTelegramGroupChat,{type ClassLessonContext} from './TeacherTelegramGroupChat'
import type {TgGroupOption} from './TgGroupLink'

/** Explicit entry: loading the destination never publishes a message. */
export default function TeacherChatAction({context,disabled,style}:{context?:ClassLessonContext;disabled?:boolean;style?:CSSProperties}){
 const t=useT(),[open,setOpen]=useState(false),[groups,setGroups]=useState<TgGroupOption[]>([]),[error,setError]=useState(false)
 const [openedContext,setOpenedContext]=useState<ClassLessonContext>()
 const task=useAsyncTask(15000)
 function start(){
  if(disabled||open)return
  setError(false)
  void task.run(async signal=>{
   const owner=await getOwnerId();if(!owner)throw Error('auth')
   const r=await supabase.from('groups').select('id,name').eq('created_by',owner).eq('is_individual',false).order('name').abortSignal(signal)
   if(r.error)throw r.error
   const options=(r.data??[]) as TgGroupOption[]
   if(context&&!options.some(g=>g.id===context.groupId))throw Error('group unavailable')
   return context?options.filter(g=>g.id===context.groupId):options
  },value=>{setOpenedContext(context);setGroups(value);setOpen(true)},()=>setError(true))
 }
 useIpadScreenActions(PLATFORM==='ipad'?[{id:'class-chat',icon:Send,label:t('В чат'),onClick:start,disabled:disabled||task.busy||open}]:null)
 return <>
  {PLATFORM!=='ipad'&&<button type="button" data-hover="layer" style={{...btn('M','secondary'),minHeight:48,whiteSpace:'normal',...style}} disabled={disabled||task.busy} aria-busy={task.busy} onClick={start}><Send size={18} aria-hidden="true"/><OpticalText as="iskra-button-label">{t(task.busy?'Загрузка…':'Написать в чат группы')}</OpticalText></button>}
  {error&&<Alert tone="danger" text={t('Не удалось открыть чат группы. Попробуй ещё раз.')}/>}
  <TeacherTelegramGroupChat key={openedContext?.scheduleId??'home'} open={open} onClose={()=>setOpen(false)} groups={groups} context={openedContext}/>
 </>
}
