import {useEffect,useRef,useState} from 'react'
import StickerSurface, {useStickerSurface} from '../season/stickers/StickerSurface'
import OpticalText from '../OpticalText'
import {TgBadge} from '../StudentTelegram'
import {supabase} from '../../lib/supabase'
import type {TgGroupOption} from './TgGroupLink'
import {useAsyncTask} from '../../lib/useAsyncTask'
import {useT} from '../../lib/i18n'
import {useScrollFades} from '../../lib/useScrollFades'
import {confirmDialog} from '../ConfirmHost'
import '../studentTelegram.css'
import './teacherTelegramConnection.css'

type Connection={id:string;chat_id:number|null;chat_title:string|null;confirmed_at:string|null;revoked_at:string|null;token:string;expires_at:string}
export default function TeacherTelegramGroupChat({open,onClose,groups}:{open:boolean;onClose:()=>void;groups:TgGroupOption[]}) {
 const kind=useStickerSurface(),root=useRef<HTMLDivElement>(null)
 useScrollFades(root,open,'textarea')
 const t=useT(),[group,setGroup]=useState(''),[connection,setConnection]=useState<Connection|null>(null),[text,setText]=useState(''),[preview,setPreview]=useState(false),[message,setMessage]=useState(''),[sent,setSent]=useState(false)
 const request=useRef(0),postId=useRef(crypto.randomUUID()),task=useAsyncTask(25000)
 useEffect(()=>{if(open){setGroup(groups[0]?.id??'');setText('');setPreview(false);setSent(false);setMessage('');postId.current=crypto.randomUUID()}},[open,groups])
 useEffect(()=>{
  const generation=++request.current;task.cancel();setConnection(null);setMessage('');setText('');setPreview(false);setSent(false);postId.current=crypto.randomUUID()
  if(!open||!group)return
  let active=true
  async function load(){const r=await supabase.from('tg_class_chats').select('id,chat_id,chat_title,confirmed_at,revoked_at,token,expires_at').eq('group_id',group).maybeSingle();if(active&&generation===request.current){if(r.error)setMessage('Не удалось проверить подключение. Попробуй открыть окно ещё раз.');else setConnection(r.data&&!r.data.revoked_at?r.data as Connection:null)}}
  void load();const timer=setInterval(()=>void load(),5000)
  return()=>{active=false;request.current++;clearInterval(timer)}
 },[open,group]) // task.cancel is stable
 const ready=!!connection?.confirmed_at&&!connection.revoked_at
 function action(work:(signal:AbortSignal)=>Promise<unknown>,success:()=>void){setMessage('');void task.run(work,success,()=>setMessage('Не удалось выполнить действие. Проверь подключение и попробуй ещё раз.'))}
 function connect(){setMessage('');void task.run(async()=>{const r=await supabase.rpc('tg_class_connect',{p_group:group});if(r.error||!r.data)throw r.error;return (Array.isArray(r.data)?r.data[0]:r.data) as Connection},setConnection,()=>setMessage('Не удалось выполнить действие. Проверь подключение и попробуй ещё раз.'))}
 function approve(){if(!connection?.chat_id)return;action(async()=>{const r=await supabase.rpc('tg_class_confirm',{p_id:connection.id,p_chat:connection.chat_id});if(r.error||r.data!==true)throw r.error;},()=>setConnection(c=>c?{...c,confirmed_at:new Date().toISOString()}:c))}
 async function disconnect(){if(!connection)return;const generation=request.current;const ok=await confirmDialog({title:t('Отключить общий чат?'),message:t('Личные уведомления учеников продолжат работать.'),confirmLabel:t('Отключить')});if(!ok||request.current!==generation)return;action(async()=>{const r=await supabase.rpc('tg_class_disconnect',{p_id:connection.id});if(r.error||r.data!==true)throw r.error},()=>setConnection(null))}
 function send(){if(!ready||!preview||!text.trim()||!connection)return;setMessage('');void task.run(async()=>{const r=await supabase.functions.invoke('tg-class-post',{body:{id:postId.current,connection:connection.id,chat:connection.chat_id,text:text.trim()}});if(r.error||!r.data?.ok)throw Error('delivery');return r.data},()=>{setSent(true);setMessage('Сообщение отправлено в общий чат.')},()=>setMessage('Не удалось подтвердить отправку. Проверь общий чат перед новой отправкой. Повторный запрос не создаёт дубликат.'))}
 const name=groups.find(g=>g.id===group)?.name??''
 return <StickerSurface open={open} onClose={onClose} label={t('Общий чат Telegram')} width={540}>
  <div ref={root} className={'tgg teacher-tg-class'+(kind==='window'?' is-window':'')}>
   <div className="tgg-head"><TgBadge size={28}/><h2>{t('Общий чат Telegram')}</h2></div>
   <p className="tgg-lead">{t('Преподаватель выбирает сообщение и подтверждает отправку. Оценки и личные разборы остаются в личке.')}</p>
   <label className="teacher-tg-field"><span className="teacher-tg-field-label">{t('Группа Искры')}</span><select value={group} disabled={task.busy} onChange={e=>setGroup(e.target.value)}><option value="" disabled>{t('Выбери группу')}</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
   {!groups.length&&<p className="tgg-lead">{t('Сначала создай группу в Искре.')}</p>}
   {group&&!ready&&<>
    {!connection||new Date(connection.expires_at).getTime()<Date.now()?<button type="button" className="tgg-btn is-accent" disabled={task.busy} onClick={connect}><OpticalText as="iskra-button-label">{t('Получить ссылку для чата')}</OpticalText></button>:<>
     <a className="tgg-btn is-accent" href={`https://t.me/IskraPlatformBot?startgroup=${connection.token}`} target="_blank" rel="noreferrer">{t('Добавить бота в общий чат')}</a>
     <p className="tgg-lead">{t('Выбери чат в Telegram, затем вернись сюда. Ссылка действует 15 минут.')}</p>
     {connection.chat_id&&<div className="tgg-card"><div className="tgg-card-main"><strong>{t('Подключить этот чат?')} «{connection.chat_title}»</strong><span>{t('Группа Искры')}: {name}</span><button type="button" className="tgg-btn is-accent" disabled={task.busy} onClick={approve}><OpticalText as="iskra-button-label">{t('Подтвердить чат')}</OpticalText></button><button type="button" className="tgg-btn" disabled={task.busy} onClick={()=>void disconnect()}><OpticalText as="iskra-button-label">{t('Это другой чат')}</OpticalText></button></div></div>}
    </>}
   </>}
   {ready&&<>
    <p className="tgg-lead">{t('Чат')}: <strong>{connection?.chat_title}</strong></p>
    {!preview&&!sent&&<label className="teacher-tg-field"><span className="teacher-tg-field-label">{t('Сообщение для группы')}</span><textarea aria-label={t('Сообщение для группы')} value={text} maxLength={850} rows={6} placeholder={t('Напиши объявление, задание или краткий итог урока')} onChange={e=>{setText(e.target.value);postId.current=crypto.randomUUID();setMessage('')}}/><span>{text.length} / 850</span></label>}
    {preview&&<div className="teacher-tg-preview"><img src="/telegram/cards/group.jpg" alt=""/><strong>{t('Сообщение преподавателя')}</strong><p>{text.trim()}</p><span>{t('Получатель')}: {connection?.chat_title}</span></div>}
    {!preview&&!sent&&<button type="button" className="tgg-btn is-accent" disabled={!text.trim()} onClick={()=>setPreview(true)}><OpticalText as="iskra-button-label">{t('Предпросмотр')}</OpticalText></button>}
    {preview&&!sent&&<div className="tgg-btns"><button type="button" className="tgg-btn" disabled={task.busy} onClick={()=>setPreview(false)}><OpticalText as="iskra-button-label">{t('Редактировать')}</OpticalText></button><button type="button" className="tgg-btn is-accent" disabled={task.busy} onClick={send}><OpticalText as="iskra-button-label">{t(task.busy?'Отправляем…':'Отправить в общий чат')}</OpticalText></button></div>}
    {sent&&<button type="button" className="tgg-btn" onClick={()=>{setText('');setPreview(false);setSent(false);setMessage('');postId.current=crypto.randomUUID()}}><OpticalText as="iskra-button-label">{t('Новое сообщение')}</OpticalText></button>}
    <button type="button" className="tgg-reset" disabled={task.busy} onClick={()=>void disconnect()}>{t('Отключить общий чат')}</button>
   </>}
   {message&&<p className="stg-error" role="status">{t(message)}</p>}
  </div>
 </StickerSurface>
}
