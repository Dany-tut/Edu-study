type TelegramCall=(method:string,body:unknown)=>Promise<Response|null>;

/** The link carries an action, never a user identity or publication authority. */
export function classComposeUrl(base:string):string {
 const url=new URL(base);
 url.pathname='/';url.search='';url.hash='';
 url.searchParams.set('tgcompose','1');
 return url.toString();
}

export async function handleClassComposeCommand(update:any,tg:TelegramCall,base:string):Promise<boolean>{
 const message=update.message,text=String(message?.text??'').trim();
 const compose=/^\/(?:post|chat)(?:@\w+)?\s*$/i.test(text)||text==='Отправить в чат'||/^\/start(?:@\w+)?\s+post\s*$/i.test(text);
 const menu=/^\/(?:start|menu)(?:@\w+)?\s*$/i.test(text);
 if(!message||(!compose&&!menu))return false;
 const chat=message.chat;
 // Commands copied to a class must not disclose private actions or reach the inbox.
 if(chat?.type!=='private'||chat.id<=0||message.from?.id!==chat.id)return true;
 const rows:any[][]=[];
 if(menu)rows.push([{text:'Открыть Искру',web_app:{url:new URL('/',base).toString()}}]);
 rows.push([{text:'Отправить в чат',web_app:{url:classComposeUrl(base)}}]);
 if(menu)rows.push([{text:'Мои долги',callback_data:'debts:0'}]);
 await tg('sendMessage',{chat_id:chat.id,text:compose
  ?'Открой форму Искры: выбери свою группу, напиши сообщение и проверь предпросмотр. Отправка — только после твоего подтверждения. Понадобится вход в аккаунт преподавателя.'
  :'Привет! Это Искра. Открой свой кабинет или посмотри долги. Преподаватель может отправить сообщение в подключённый чат группы через Mini App.',
  reply_markup:{inline_keyboard:rows}});
 return true;
}
