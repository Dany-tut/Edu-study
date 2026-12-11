import {useEffect,useState} from 'react'
import {supabase} from '../../lib/supabase'
import {useAsyncTask} from '../../lib/useAsyncTask'
import {clearClassCompose} from '../../lib/tgClassComposeLink'
import {closeTelegramApp} from '../../lib/tgJoin'
import {useT} from '../../lib/i18n'
import {PLATFORM} from '../../lib/platform'
import {btn} from '../../lib/pillStyles'
import IskraMark from '../../components/landing/IskraMark'
import OpticalText from '../../components/OpticalText'
import TeacherTelegramGroupChat from '../../components/teacher/TeacherTelegramGroupChat'
import type {TgGroupOption} from '../../components/teacher/TgGroupLink'

/** Protected by TeacherRouteGate; publication still uses the usual Auth/RLS API. */
export default function TeacherChatMiniAppPage({userId}:{userId:string}){
 const t=useT(),[groups,setGroups]=useState<TgGroupOption[]|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0)
 const task=useAsyncTask(15000)
 useEffect(()=>{
  clearClassCompose();setGroups(null);setError(false)
  void task.run(async signal=>{
   if(!userId)throw Error('auth')
   const r=await supabase.from('groups').select('id,name').eq('created_by',userId).eq('is_individual',false).order('name').abortSignal(signal)
   if(r.error)throw r.error
   return (r.data??[]) as TgGroupOption[]
  },setGroups,()=>setError(true))
  return task.cancel
 },[userId,retry,task.run,task.cancel])
 function close(){
  clearClassCompose()
  if(!closeTelegramApp())window.location.hash='#/teacher'
 }
 // This is a launch surface, not another teacher dashboard. The shared form
 // owns platform controls, scroll edges and the frozen delivery preview.
 return <div style={{minHeight:'100dvh',background:'var(--color-bg)',display:'grid',placeItems:'center',padding:24,color:'var(--color-text)'}}>
  {groups===null&&<section aria-label={t('Отправить в чат')} style={{width:'100%',maxWidth:420}}>
   <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:20}}><IskraMark size={30} tone="deep"/><h1 style={{fontSize:22,margin:0}}>{t('Отправить в чат')}</h1></div>
   <p role={error?'alert':'status'} style={{fontSize:16,lineHeight:1.5}}>{t(error?'Не удалось загрузить группы. Проверь подключение и попробуй ещё раз.':'Загружаем твои группы…')}</p>
   <div className={PLATFORM==='ipad'?'teacher-tg-actions is-ipad':undefined} style={PLATFORM==='ipad'?{position:'fixed'}:{display:'flex',gap:12,flexWrap:'wrap'}}>
    {error&&<button type="button" data-hover="layer" className="tgg-btn is-accent" style={PLATFORM==='ipad'?undefined:btn('M','primary',{minHeight:48})} onClick={()=>setRetry(v=>v+1)}><OpticalText as="iskra-button-label">{t('Повторить')}</OpticalText></button>}
    <button type="button" data-hover="layer" className="tgg-btn" style={PLATFORM==='ipad'?undefined:btn('M','secondary',{minHeight:48})} onClick={close}><OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText></button>
   </div>
  </section>}
  <TeacherTelegramGroupChat open={groups!==null} onClose={close} groups={groups??[]}/>
 </div>
}
