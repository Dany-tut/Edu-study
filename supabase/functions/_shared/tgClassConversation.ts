import {classMaterialDue,classMaterialUrl,type ClassMaterial} from './tgClassMaterial.ts';

type Rpc = {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error?:unknown}>};
type Send = (method:string,body:unknown)=>Promise<unknown>;
const groupChat=(chat:any)=>['group','supergroup'].includes(chat?.type)&&Number.isSafeInteger(chat?.id)&&chat.id<0;

/** Only deliberate interaction with our own sent group cards. No LLM or DM sends. */
export async function handleClassCallback(cb:any,sb:Rpc,tg:Send) {
  if(typeof cb.data!=='string'||!cb.data.startsWith('cq|'))return false;
  let answer='Карточка устарела. Попроси преподавателя отправить материал заново.';
  if(groupChat(cb.message?.chat)&&Number.isSafeInteger(cb.message?.message_id)) {
    const {data,error}=await sb.rpc('tg_class_post_context',{p_chat:cb.message.chat.id,p_message:cb.message.message_id});
    const context=data as {id:string;material:ClassMaterial}|null;
    if(!error&&context?.material&&cb.data==='cq|'+context.id)
      answer='Выбери «Ответить» у этой карточки и напиши вопрос. Его увидят преподаватель и участники чата. Личный разбор открывай в Искре.';
  }
  await tg('answerCallbackQuery',{callback_query_id:cb.id,text:answer,show_alert:true});
  return true;
}

export async function handleClassReply(msg:any,sb:Rpc,tg:Send,base:string) {
  if(!groupChat(msg.chat)||!Number.isSafeInteger(msg.reply_to_message?.message_id))return;
  const text=String(msg.text??'').trim().toLowerCase();
  const deadline=/^(?:\/deadline(?:@iskraplatformbot)?|срок\??|какой срок\??|когда сдавать\??|до когда\??)$/.test(text);
  const personal=/^(?:мой результат|моя оценка|мой разбор)\??$/.test(text);
  if(!deadline&&!personal)return;
  const {data,error}=await sb.rpc('tg_class_post_context',{p_chat:msg.chat.id,p_message:msg.reply_to_message.message_id});
  const context=data as {material:ClassMaterial}|null;
  if(error||!context?.material)return;
  const material=context.material;
  await tg('sendMessage',{
    chat_id:msg.chat.id,
    ...(msg.message_thread_id?{message_thread_id:msg.message_thread_id}:{}),
    reply_parameters:{message_id:msg.message_id},
    text:personal?'Твой результат и разбор доступны в личном кабинете Искры.':classMaterialDue(material)||'Это материал урока, отдельный срок сдачи не задан.',
    reply_markup:{inline_keyboard:[[{text:personal?'Открыть свою работу':material.view==='work'?'Открыть задание':'Открыть урок',url:classMaterialUrl(base,personal?{...material,view:'work'}:material)}]]},
  });
}
