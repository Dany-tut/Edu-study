import {useEffect,useId,useRef,useState,type KeyboardEvent as ReactKeyboardEvent} from 'react'
import {AnimatePresence,MotionConfig} from 'framer-motion'
import {createPortal} from 'react-dom'
import SoftEdge from '../SoftEdge'
import {useOpticalText} from '../../lib/useOpticalText'
import {useBackClose} from '../../lib/overlayStack'
import Modal from '../Modal'
import MobileSheet from '../MobileSheet'
import FadeText from '../FadeText'
import ScrollFade from '../ScrollFade'
import {viewportDropdownPosition,watchDropdownViewport} from '../../lib/dropdownPosition'
import {dropdownSurface,dropdownRow,DROPDOWN_GLASS} from '../../lib/dropdownStyle'
import {Check,ChevronDown,Eye,Send,Pencil,Plus,LogOut,X,Link2} from '../icons/appIcons'
import {PLATFORM,IS_IOS} from '../../lib/platform'
import {useIsDesktop} from '../../lib/useIsDesktop'
import {btn} from '../../lib/pillStyles'
import OpticalText from '../OpticalText'
import {TgBadge} from '../StudentTelegram'
import {supabase} from '../../lib/supabase'
import type {TgGroupOption} from './TgGroupLink'
import {useAsyncTask} from '../../lib/useAsyncTask'
import {useT} from '../../lib/i18n'
import {useScrollFades} from '../../lib/useScrollFades'
import {confirmDialog} from '../ConfirmHost'
import FloatField from '../FloatField'
import {classMaterialTitle,classMaterialDue,type ClassMaterial} from '../../../supabase/functions/_shared/tgClassMaterial'
import '../studentTelegram.css'
import './teacherTelegramConnection.css'

export type ClassLessonContext={scheduleId:string;groupId:string;title:string}
type Connection={id:string;chat_id:number|null;chat_title:string|null;confirmed_at:string|null;revoked_at:string|null;token:string;expires_at:string}
export default function TeacherTelegramGroupChat({open,onClose,groups,mode='compose',context}:{open:boolean;onClose:()=>void;groups:TgGroupOption[];mode?:'compose'|'connection';context?:ClassLessonContext}) {
 const managing=mode==='connection'
 const [contextState,setContextState]=useState<'loading'|'ready'|'missing'|'error'>(context?'loading':'ready')
 const [contextRevision,setContextRevision]=useState(0)
 const isDesktop=useIsDesktop(),isPad=PLATFORM==='ipad',windowed=isPad||isDesktop,root=useRef<HTMLDivElement>(null)
 useScrollFades(root,open,'textarea')
 const t=useT(),[group,setGroup]=useState(''),[connection,setConnection]=useState<Connection|null>(null),[text,setText]=useState(''),[preview,setPreview]=useState(false),[message,setMessage]=useState(''),[sent,setSent]=useState(false)
 const [materials,setMaterials]=useState<ClassMaterial[]>([]),[material,setMaterial]=useState<ClassMaterial|null>(null),[search,setSearch]=useState(''),[materialsBusy,setMaterialsBusy]=useState(false),[materialsError,setMaterialsError]=useState(false),[uncertain,setUncertain]=useState(false)
 const [loadedGroup,setLoadedGroup]=useState(''),[previewTarget,setPreviewTarget]=useState<Connection|null>(null),[materialsRevision,setMaterialsRevision]=useState(0)
 const [softFrame,setSoftFrame]=useState<HTMLElement|null>(null),[softFade,setSoftFade]=useState({top:0,bottom:0})
 const contextResolved=useRef(false),contextMaterial=useRef<ClassMaterial|null>(null)
 const draftGroup=useRef(''),request=useRef(0),postId=useRef(crypto.randomUUID()),task=useAsyncTask(25000)
 useEffect(()=>{if(open&&!group)setGroup(context?.groupId??groups[0]?.id??'')},[open])
 useEffect(()=>{
  const generation=++request.current
  if(!open&&task.busy&&preview){setUncertain(true);setMessage('Не удалось подтвердить отправку. Проверь общий чат. Можно проверить отправку ещё раз: повторный запрос не создаёт дубликат.')}
  task.cancel();setConnection(null);setLoadedGroup('')
  if(draftGroup.current!==`${group}:${context?.scheduleId??''}:${mode}`){
   draftGroup.current=`${group}:${context?.scheduleId??''}:${mode}`;contextResolved.current=false;contextMaterial.current=null;setContextState(context?'loading':'ready');setMessage('');setText('');setPreview(false);setSent(false);setMaterial(null);setMaterials([]);setSearch('');setUncertain(false);postId.current=crypto.randomUUID()
  }
  if(!open||!group)return
  let active=true
  async function load(){const r=await supabase.from('tg_class_chats').select('id,chat_id,chat_title,confirmed_at,revoked_at,token,expires_at').eq('group_id',group).maybeSingle();if(active&&generation===request.current){if(r.error)setMessage('Не удалось проверить подключение. Попробуй открыть окно ещё раз.');else{setLoadedGroup(group);setConnection(previous=>previous?.id===r.data?.id&&previous?.token===r.data?.token&&previous?.confirmed_at&&!r.data?.revoked_at?previous:r.data&&!r.data.revoked_at?r.data as Connection:null)}}}
  void load()
  return()=>{active=false;request.current++}
 },[open,group,context?.scheduleId,mode]) // task.cancel is stable
 useEffect(()=>{if(open&&(!group||!groups.some(item=>item.id===group)))setGroup(context?.groupId??groups[0]?.id??'')},[open,group,groups,context?.groupId])
 const ready=loadedGroup===group&&!!connection?.confirmed_at&&!connection.revoked_at
 useEffect(()=>{
  if(!open||loadedGroup!==group||!connection||connection.confirmed_at||connection.revoked_at||new Date(connection.expires_at).getTime()<=Date.now())return
  let active=true,timer:ReturnType<typeof setTimeout>
  async function poll(){
   const r=await supabase.from('tg_class_chats').select('id,chat_id,chat_title,confirmed_at,revoked_at,token,expires_at').eq('group_id',group).maybeSingle()
   if(!active)return
   if(r.error){setMessage('Не удалось проверить подключение. Попробуй открыть окно ещё раз.');return}
   setConnection(r.data&&!r.data.revoked_at?r.data as Connection:null)
   if(r.data&&!r.data.confirmed_at&&!r.data.revoked_at&&new Date(r.data.expires_at).getTime()>Date.now())timer=setTimeout(()=>void poll(),5000)
  }
  timer=setTimeout(()=>void poll(),5000)
  return()=>{active=false;clearTimeout(timer)}
 },[open,group,loadedGroup,connection?.id,connection?.token,connection?.confirmed_at,connection?.revoked_at])
 useEffect(()=>{
  if(!open||!group||!ready||managing)return
  let active=true
  setMaterialsBusy(true);setMaterialsError(false)
  const timer=setTimeout(()=>{void (async()=>{
   const r=await supabase.rpc('tg_class_materials',{p_group:group,p_search:search})
   if(!active)return
   setMaterialsBusy(false);setMaterialsError(!!r.error);setMaterials(r.error?[]:(r.data??[]) as ClassMaterial[])
  })()},250)
  return()=>{active=false;clearTimeout(timer)}
 },[open,group,ready,search,materialsRevision,managing])
 useEffect(()=>{
  if(!open||!ready||!context||context.groupId!==group||managing||contextResolved.current)return
  let active=true
  setContextState('loading')
  void supabase.rpc('tg_class_schedule_material',{p_schedule:context.scheduleId,p_group:group}).then(r=>{
   if(!active)return
   if(r.error){setContextState('error');return}
   contextResolved.current=true;contextMaterial.current=r.data as ClassMaterial|null;setMaterial(contextMaterial.current);setContextState(r.data?'ready':'missing')
  })
  return()=>{active=false}
 },[open,group,ready,context?.scheduleId,managing,contextRevision])
 function action(work:(signal:AbortSignal)=>Promise<unknown>,success:()=>void){setMessage('');void task.run(work,success,()=>setMessage('Не удалось выполнить действие. Проверь подключение и попробуй ещё раз.'))}
 function connect(){setMessage('');void task.run(async()=>{const r=await supabase.rpc('tg_class_connect',{p_group:group});if(r.error||!r.data)throw r.error;return (Array.isArray(r.data)?r.data[0]:r.data) as Connection},value=>{setLoadedGroup(group);setConnection(value)},()=>setMessage('Не удалось выполнить действие. Проверь подключение и попробуй ещё раз.'))}
 function approve(){if(!connection?.chat_id)return;action(async()=>{const r=await supabase.rpc('tg_class_confirm',{p_id:connection.id,p_chat:connection.chat_id});if(r.error||r.data!==true)throw r.error;},()=>setConnection(c=>c?{...c,confirmed_at:new Date().toISOString()}:c))}
 async function disconnect(){if(!connection)return;const generation=request.current;const ok=await confirmDialog({title:t('Отключить общий чат?'),message:t('Личные уведомления учеников продолжат работать.'),confirmLabel:t('Отключить')});if(!ok||request.current!==generation)return;action(async()=>{const r=await supabase.rpc('tg_class_disconnect',{p_id:connection.id});if(r.error||r.data!==true)throw r.error},()=>setConnection(null))}
 function send(){
  if(!ready||!preview||(!text.trim()&&!material)||!previewTarget)return
  setMessage('')
  void task.run(async signal=>{
   const r=await supabase.functions.invoke('tg-class-post',{
    body:{id:postId.current,connection:previewTarget.id,chat:previewTarget.chat_id,text:text.trim(),material},signal,
   })
   if(r.error||!r.data?.ok){
    const details=r.error?.context instanceof Response?await r.error.context.json().catch(()=>null):r.data
    throw Error(details?.error==='material_changed'?'material_changed':details?.status==='failed'?'delivery_failed':'delivery')
   }
   return r.data
  },()=>{
   setSent(true);setUncertain(false);setMessage('Сообщение отправлено в общий чат.')
  },error=>{
   if(error instanceof Error&&error.message==='material_changed'){
    setPreview(false);setMaterial(null);setSearch('');setMaterialsRevision(v=>v+1)
    setMessage('Материал изменился. Выбери его заново и проверь предпросмотр.')
   }else if(error instanceof Error&&error.message==='delivery_failed'){
    setPreview(false);postId.current=crypto.randomUUID()
    setMessage('Telegram отклонил отправку. Проверь, что бот может писать в чат, затем повтори предпросмотр.')
   }else{
    setUncertain(true)
    setMessage('Не удалось подтвердить отправку. Проверь общий чат. Можно проверить отправку ещё раз: повторный запрос не создаёт дубликат.')
   }
  })
 }

 useEffect(()=>{
  if(!open||!isPad)return
  const scroll=root.current?.closest<HTMLElement>('.no-scrollbar'),frame=scroll?.parentElement
  if(!scroll||!frame)return
  scroll.dataset.teacherTgSoftScroll='';setSoftFrame(frame)
  const measure=()=>{const q=(v:number)=>Math.round(Math.min(1,Math.max(0,v))*20)/20;const top=q(scroll.scrollTop/28),bottom=q((scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop)/28);setSoftFade(old=>old.top===top&&old.bottom===bottom?old:{top,bottom})}
  const observer=new ResizeObserver(measure);observer.observe(scroll);if(root.current)observer.observe(root.current)
  scroll.addEventListener('scroll',measure,{passive:true});const raf=requestAnimationFrame(measure)
  return()=>{cancelAnimationFrame(raf);observer.disconnect();scroll.removeEventListener('scroll',measure);delete scroll.dataset.teacherTgSoftScroll}
 },[open,isPad])
 useEffect(()=>{
  if(!open)return
  let dialog:HTMLElement|null=null,opener=document.activeElement as HTMLElement|null
  const frame=requestAnimationFrame(()=>{dialog=root.current?.closest<HTMLElement>('[role="dialog"]')??null;if(dialog){dialog.setAttribute('aria-label',t('Общий чат Telegram'));dialog.tabIndex=-1;dialog.style.outline='none';dialog.focus({preventScroll:true})}})
  const trap=(e:KeyboardEvent)=>{
   if(e.defaultPrevented||e.key!=='Tab'||!dialog)return
   const dialogs=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]')).filter(el=>el.getBoundingClientRect().height>0)
   if(dialogs[dialogs.length-1]!==dialog)return
   const items=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(el=>el.getBoundingClientRect().height>0)
   const first=items[0],last=items[items.length-1];if(!first||!last)return
   if(!dialog.contains(document.activeElement)||document.activeElement===dialog||(e.shiftKey&&document.activeElement===first)){e.preventDefault();(e.shiftKey?last:first).focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
  document.addEventListener('keydown',trap)
  return()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',trap);if(opener?.isConnected)opener.focus({preventScroll:true})}
 },[open,windowed,t])
 const name=groups.find(g=>g.id===group)?.name??''
 async function startNewDraft(){
  const generation=request.current
  const ok=await confirmDialog({title:t('Начать новое сообщение?'),message:t('Сначала проверь общий чат. Если предыдущая карточка уже пришла, новая отправка создаст ещё одну.'),confirmLabel:t('Начать новое')})
  if(!ok||generation!==request.current)return
  postId.current=crypto.randomUUID();setUncertain(false);setPreview(false);setSent(false);setMessage('')
 }
 const actionStyle=(primary=false)=>isPad?undefined:btn('L',primary?'primary':'secondary',{background:primary?'var(--color-control-accent)':'var(--color-bg-3)',whiteSpace:'normal',...(windowed?{}:{padding:'0 12px',fontSize:14})})
 const offeredMaterials=[...materials]
 for(const pinned of [contextMaterial.current,material])if(pinned&&!offeredMaterials.some(m=>m.key===pinned.key))offeredMaterials.unshift(pinned)
 const pendingConnection=!!connection&&new Date(connection.expires_at).getTime()>=Date.now()
 const primaryAction=group&&!ready?(!pendingConnection?
  <button type="button" data-hover="layer" className="tgg-btn is-accent" style={actionStyle(true)} disabled={task.busy||loadedGroup!==group} onClick={connect} aria-label={t('Получить ссылку для чата')}><Link2 size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Ссылка':'Получить ссылку для чата')}</OpticalText></button>:
  connection?.chat_id?<button type="button" data-hover="layer" className="tgg-btn is-accent" style={actionStyle(true)} disabled={task.busy} onClick={approve} aria-label={t('Подтвердить чат')}><Check size={20}/><OpticalText as="iskra-button-label">{t(isPad||!windowed?'Этот чат':'Подтвердить чат')}</OpticalText></button>:
  <a data-hover="layer" className="tgg-btn is-accent" style={actionStyle(true)} href={`https://t.me/IskraPlatformBot?startgroup=${connection?.token}`} target="_blank" rel="noreferrer" aria-label={t('Добавить бота в общий чат')}><Link2 size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Добавить':'Добавить бота в общий чат')}</OpticalText></a>
 ):managing?null:sent?<button type="button" data-hover="layer" className={'tgg-btn'+(isPad?' is-accent':'')} style={actionStyle()} onClick={()=>{setText('');setPreview(false);setSent(false);setMessage('');postId.current=crypto.randomUUID()}} aria-label={t('Новое сообщение')}><Plus size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Новое':'Новое сообщение')}</OpticalText></button>:
 preview?<button type="button" data-hover="layer" className="tgg-btn is-accent" style={actionStyle(true)} disabled={!ready||task.busy} onClick={send} aria-label={t(task.busy?'Отправляем…':uncertain?'Проверить отправку':'Отправить в общий чат')}><Send size={20}/><OpticalText as="iskra-button-label">{t(task.busy?(isPad?'Ждём':windowed?'Отправляем…':'Отправка'):uncertain?'Проверить':isPad?'Послать':'Отправить')}</OpticalText></button>:
 ready?<button type="button" data-hover="layer" className="tgg-btn is-accent" style={actionStyle(true)} disabled={contextState==='loading'||contextState==='error'||(!text.trim()&&!material)||text.length>(material?500:850)} onClick={()=>{setPreviewTarget(connection);setPreview(true)}} aria-label={t('Предпросмотр')}><Eye size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Просмотр':'Предпросмотр')}</OpticalText></button>:null
 const newDraftAction=uncertain&&<button type="button" data-hover="layer" className="tgg-btn teacher-tg-new-draft" style={actionStyle()} disabled={task.busy} onClick={()=>void startNewDraft()} aria-label={t('Начать новое сообщение')}><Plus size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Новое':'Начать новое сообщение')}</OpticalText></button>
 const footer=<div className={'teacher-tg-actions'+(isPad?' is-ipad':'')}>
  {group&&!ready&&pendingConnection&&connection?.chat_id&&<button type="button" data-hover="layer" className="tgg-btn" style={actionStyle()} disabled={task.busy} onClick={()=>void disconnect()} aria-label={t('Это другой чат')}><X size={20}/><OpticalText as="iskra-button-label">{t(isPad?'Другой':'Это другой чат')}</OpticalText></button>}
  {preview&&!sent&&<button type="button" data-hover="layer" className="tgg-btn" style={actionStyle()} disabled={task.busy||uncertain} onClick={()=>setPreview(false)} aria-label={t('Редактировать')}><Pencil size={20}/><OpticalText as="iskra-button-label">{t(isPad||!windowed?'Править':'Редактировать')}</OpticalText></button>}
  {isPad&&newDraftAction}
  {isPad&&<>{ready&&managing&&<button type="button" data-hover="layer" className="tgg-reset" disabled={task.busy} onClick={()=>void disconnect()} aria-label={t('Отключить общий чат')}><LogOut size={20}/><OpticalText as="iskra-button-label">{t('Чат')}</OpticalText></button>}<button type="button" data-hover="layer" className="tgg-btn" onClick={onClose} aria-label={t('Закрыть')}><X size={20}/><OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText></button></>}
  {primaryAction}
  {!isPad&&newDraftAction}
 </div>
 const content=<div ref={root} className={'tgg teacher-tg-class'+(windowed?' is-window':'')}>
   <p className="tgg-lead">{t(managing?'Подключи Telegram-чат к группе Искры. Отправлять сообщения можно из занятия или с главной — в блоке «Напоминания».':'Преподаватель выбирает сообщение и подтверждает отправку. Оценки и личные разборы остаются в личке.')}</p>
   {context?<div className="tgg-card"><div className="tgg-card-main"><strong>{name}</strong><span>{context.title}</span></div></div>:<ClassSelectField label={t('Группа Искры')} value={group} disabled={task.busy} onChange={setGroup} options={groups.map(g=>({value:g.id,label:g.name}))}/>}
   {!groups.length&&<p className="tgg-lead">{t('Сначала создай группу в Искре.')}</p>}
   {group&&!ready&&connection&&new Date(connection.expires_at).getTime()>=Date.now()&&<>
    <p className="tgg-lead">{t('Выбери чат в Telegram, затем вернись сюда. Ссылка действует 15 минут.')}</p>
    {connection.chat_id&&<div className="tgg-card"><div className="tgg-card-main"><strong>{t('Подключить этот чат?')} «{connection.chat_title}»</strong><span>{t('Группа Искры')}: {name}</span></div></div>}
   </>}
   {ready&&<>
    <p className="tgg-lead">{t('Чат')}: <strong>{connection?.chat_title}</strong></p>
    {!managing&&!preview&&!sent&&<>
     {context&&contextState!=='ready'&&<p className="tgg-lead" role={contextState==='error'?'alert':'status'}>{t(contextState==='loading'?'Проверяем доступность урока…':contextState==='error'?'Не удалось загрузить урок.': 'Этот урок пока недоступен ученикам. Можно отправить объявление без материала.')} {contextState==='error'&&<button type="button" className="tgg-btn" onClick={()=>setContextRevision(v=>v+1)}>{t('Повторить')}</button>}</p>}
     <FloatField label={t('Найти задание или урок')} value={search} maxLength={100} onChange={setSearch}/>
     <ClassSelectField label={t('Материал для группы')} value={material?.key??''} disabled={materialsBusy||contextState==='loading'||contextState==='error'} onChange={value=>{setMaterial(offeredMaterials.find(m=>m.key===value)??null);postId.current=crypto.randomUUID();setMessage('')}} options={[{value:'',label:t('Объявление без материала')},...offeredMaterials.map(m=>({value:m.key,label:classMaterialTitle(m)}))]}/>
     <p className="tgg-lead" role="status">{t(materialsBusy?'Загружаем материалы…':materialsError?'Материалы не загрузились. Измени поиск, чтобы повторить.':materials.length===100?'Показаны 100 последних материалов. Уточни название в поиске.':!materials.length?'Материалов не найдено. Можно отправить объявление.':'Доступны задания этой группы и уроки назначенных ей опубликованных курсов.')}</p>
     <FloatField multiline label={t(material?'Комментарий к материалу':'Сообщение для группы')} value={text} maxLength={material?500:850} rows={4} hint={`${text.length} / ${material?500:850}`} error={text.length>(material?500:850)?t('Сократи комментарий до 500 символов. Введённый текст сохранён.'):undefined} onChange={value=>{setText(value);postId.current=crypto.randomUUID();setMessage('')}}/>
    </>}
    {preview&&<div className="teacher-tg-preview"><img src="/telegram/cards/group.jpg" width={1280} height={720} alt=""/><strong>{classMaterialTitle(material)}</strong>{classMaterialDue(material)&&<p>{classMaterialDue(material)}</p>}{text.trim()&&<p>{text.trim()}</p>}{material&&<><p>{t('Вопросы преподавателю — ответом на эту карточку.')}</p><p>{t(material.view==='work'?'Открыть задание':'Открыть урок')} · {t('Задать вопрос')}</p></>}{!material&&<p>{t('Открыть Искру')}</p>}<span>{t('Получатель')}: {previewTarget?.chat_title}</span></div>}
    {!isPad&&managing&&<button type="button" data-hover="layer" className="tgg-reset" disabled={task.busy} onClick={()=>void disconnect()}>{t('Отключить общий чат')}</button>}
   </>}
   {message&&<p className={'teacher-tg-status'+(sent?' is-success':' is-error')} role={sent?'status':'alert'}>{sent&&<Check size={18} aria-hidden="true"/>}<span>{t(message).replace(/([.!?])\s+/,'$1\n')}</span></p>}
  </div>
 return <MotionConfig reducedMotion="user">{windowed?<><AnimatePresence>{open&&<Modal onClose={onClose} title={t(managing?'Подключение чата Telegram':'Написать в чат группы')} icon={<TgBadge size={28}/>} width={isPad?640:540} footer={footer} cardStyle={{position:'relative',...(isPad?{marginLeft:'auto',marginRight:12,paddingRight:88,height:'min(90dvh,900px)'}:{})}} closeButtonStyle={isPad?{display:'none'}:undefined}>{content}</Modal>}</AnimatePresence>{open&&isPad&&softFrame&&createPortal(<><SoftEdge edge="top" size="28px" strength={softFade.top} zIndex={1}/><SoftEdge edge="bottom" size="28px" strength={softFade.bottom} zIndex={1}/></>,softFrame)}</>:<MobileSheet open={open} onClose={onClose} title={t(managing?'Подключение чата Telegram':'Написать в чат группы')} footer={footer} softEdge={IS_IOS}>{content}</MobileSheet>}</MotionConfig>
}

type ClassOption={value:string;label:string}
function ClassSelectField({label,value,disabled,onChange,options}:{label:string;value:string;disabled?:boolean;onChange:(value:string)=>void;options:ClassOption[]}){
 const id=useId(),labelRef=useRef<HTMLLabelElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null)
 const [open,setOpen]=useState(false),[active,setActive]=useState(0),[position,setPosition]=useState<ReturnType<typeof viewportDropdownPosition>|null>(null)
 const typed=useRef({value:'',at:0}),t=useT()
 useOpticalText(labelRef)
 const selected=options.findIndex(option=>option.value===value)
 const close=()=>setOpen(false)
 useBackClose(open,close)
 function show(index=selected>=0?selected:0){
  if(disabled||!trigger.current||!options.length)return
  setPosition(viewportDropdownPosition(trigger.current.getBoundingClientRect(),Math.min(260,options.length*48+14)))
  setActive(index);setOpen(true)
 }
 function choose(index:number){const option=options[index];if(!option)return;onChange(option.value);close();trigger.current?.focus({preventScroll:true})}
 function key(event:ReactKeyboardEvent<HTMLButtonElement>){
  if(disabled||!options.length)return
  if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();return}
  if(event.key==='Tab'){close();return}
  if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
   event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?options.length-1:!open?(selected>=0?selected:0):(active+(event.key==='ArrowDown'?1:-1)+options.length)%options.length
   if(open)setActive(next);else show(next);return
  }
  if(event.key==='Enter'||event.key===' '){event.preventDefault();if(open)choose(active);else show();return}
  if(event.key.length===1&&!event.metaKey&&!event.ctrlKey&&!event.altKey){
   const now=Date.now();typed.current={value:(now-typed.current.at<700?typed.current.value:'')+event.key.toLowerCase(),at:now}
   const index=options.findIndex(option=>option.label.toLowerCase().startsWith(typed.current.value));if(index>=0){event.preventDefault();if(open)setActive(index);else show(index)}
  }
 }
 useEffect(()=>{
  if(!open)return
  const reposition=(event?:Event)=>{
   if(event?.target instanceof Node&&menu.current?.contains(event.target))return
   const rect=trigger.current?.getBoundingClientRect();if(!rect||rect.bottom<0||rect.top>window.innerHeight){close();return}
   setPosition(viewportDropdownPosition(rect,Math.min(260,options.length*48+14)))
  }
  const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!trigger.current?.contains(target)&&!menu.current?.contains(target))close()}
  document.addEventListener('pointerdown',outside,true);window.addEventListener('scroll',reposition,true);window.addEventListener('resize',reposition)
  const unwatch=watchDropdownViewport(reposition)
  return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('scroll',reposition,true);window.removeEventListener('resize',reposition);unwatch()}
 },[open,options.length])
 useEffect(()=>{if(disabled||!options.length)close();setActive(index=>Math.max(0,Math.min(index,options.length-1)))},[disabled,options.length])
 useEffect(()=>{if(open)menu.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({block:'nearest'})},[open,active])
 const option=options[selected]
 return <div className="ff teacher-tg-select" data-floated="" data-disabled={disabled||!options.length?'':undefined}>
  <div className="ff-box"><label id={id+'-label'} htmlFor={id} ref={labelRef} className="ff-label">{label}</label>
   <button ref={trigger} id={id} type="button" role="combobox" aria-label={label} aria-expanded={open} aria-controls={open?id+'-list':undefined} aria-haspopup="listbox" aria-activedescendant={open?id+'-option-'+active:undefined} disabled={disabled||!options.length} data-value={value} data-option-count={options.length} className="ff-control teacher-tg-select-trigger" onClick={()=>open?close():show()} onKeyDown={key}>
    <FadeText optical opticalAlignment="ink" style={{flex:1,minWidth:0}}>{option?.label??label}</FadeText><ChevronDown size={16} aria-hidden="true" style={{flexShrink:0,transform:open?'rotate(180deg)':undefined}}/>
   </button>
  </div>
  {open&&position&&createPortal(<div ref={menu} className="teacher-tg-select-menu" data-dropdown-menu="" id={id+'-list'} role="listbox" aria-label={label} style={{...dropdownSurface,position:'fixed',zIndex:2600,left:position.left,width:position.width,boxSizing:'border-box',maxHeight:Math.min(274,position.maxHeight),...(position.up?{bottom:position.bottom}:{top:position.top})}}>
   <ScrollFade maxHeight={Math.min(260,Math.max(0,position.maxHeight-14))} bg={DROPDOWN_GLASS} overlayScrollbar>
    <div className="teacher-tg-select-options">{options.map((item,index)=><button key={item.value} type="button" role="option" tabIndex={-1} id={id+'-option-'+index} data-index={index} data-value={item.value} aria-selected={item.value===value} className="teacher-tg-select-option" onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(index)} style={{...dropdownRow(item.value===value,{accent:'var(--color-purple-text)',accentBg:'var(--color-purple-soft)'}),...(active===index&&item.value!==value?{background:'var(--color-bg-3)'}:{})}}>
     <FadeText optical opticalAlignment="ink" lines={2} style={{flex:1,minWidth:0}}>{item.label}</FadeText>{item.value===value&&<Check size={18} aria-hidden="true" style={{flexShrink:0}}/>}
    </button>)}</div>
   </ScrollFade>
   {!options.length&&<p>{t('Ничего не найдено')}</p>}
  </div>,document.body)}
 </div>
}
