// Read-only private summary. Telegram-native message, independent from HTML widgets.
export type DebtWork = { student:string;ref:string;title:string;course_title:string;due:string|null;
 status:string;score:number|null;best_score:number|null;grading:Record<string,any> };
export type DebtSnapshot = {linked:boolean;today:string;items:DebtWork[]};
export type Debt = DebtWork & {reason:'missing'|'returned'|'retake';overdue:boolean};
const esc=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function reason(w:DebtWork): Debt['reason']|null {
 const a=w.grading??{}, rows=Array.isArray(a.rows)?a.rows:[];
 const threshold=typeof a.recommendationScore==='number'?Math.max(0,Math.min(100,a.recommendationScore)):80;
 if(w.status==='returned')return 'returned';
 // While the teacher/external grader is working, no action is due from the learner.
 const manual=a.reviewRequired===true||rows.some((r:any)=>r.type==='testly'&&r.testly?.pending===true
  ||r.type!=='testly'&&['review','skip'].includes(r.verdict));
 const pending=!a.draft&&manual&&!a.reviewedAt&&w.status!=='completed';
 if(pending)return null;
 const incomplete=rows.some((r:any)=>r.type==='testly'&&(!r.testly||r.testly.returned
  ||!Number.isFinite(r.testly.got)||!Number.isFinite(r.testly.max)||r.testly.max<=0));
 const known=a.v==='basic-1'&&rows.length>0&&rows.every((r:any)=>typeof r.type==='string');
 const grade=!a.draft&&!pending&&(a.reviewedAt||(known&&!incomplete)||w.status==='completed')?w.score:null;
 const best=Math.max(w.best_score??-1,grade??-1);
 if(best>=threshold)return null;
 if(w.status==='submitted'&&grade===null)return null;
 if(w.status==='completed'&&grade===null)return null;
 if(best>=0)return 'retake';
 if(['locked','submitted','completed'].includes(w.status))return null;
 return 'missing';
}
export function currentDebts(s:DebtSnapshot):Debt[]{
 if(!s.linked)return [];
 const seen=new Set<string>();const debts:Debt[]=[];
 for(const w of s.items){const key=w.student+':'+w.ref;if(seen.has(key))continue;seen.add(key);const r=reason(w);if(r)debts.push({...w,reason:r,overdue:!!w.due&&w.due<s.today})}
 const rank=(d:Debt)=>d.reason==='returned'?0:d.reason==='retake'?1:d.overdue?2:3;
 return debts.sort((a,b)=>rank(a)-rank(b)||(a.due??'9999').localeCompare(b.due??'9999')||a.title.localeCompare(b.title)||a.student.localeCompare(b.student)||a.ref.localeCompare(b.ref));
}
export function debtMessage(s:DebtSnapshot,page=0,app='https://iskra-study.ru'){
 const debts=currentDebts(s),size=5,last=Math.max(0,Math.ceil(debts.length/size)-1);page=Math.min(Math.max(0,Math.floor(page)||0),last);
 const counts={missing:0,returned:0,retake:0};for(const d of debts)counts[d.reason]++;
 const lines=['<b>Мои долги</b>'];
 if(!s.linked)lines.push('Сначала подключи свой аккаунт Искры по ссылке от преподавателя.');
 else if(!debts.length)lines.push('Всё сдано! Сейчас долгов нет. 🎉','Работы на проверке сюда не входят.');
 else lines.push(`Не сдано: ${counts.missing} · Доработать: ${counts.returned} · Пересдать: ${counts.retake}`);
 const buttons:Array<Array<{text:string;url?:string;callback_data?:string}>>=[];
 for(const [i,d] of debts.slice(page*size,(page+1)*size).entries()){
  const n=page*size+i+1,label=d.reason==='returned'?'На доработку':d.reason==='retake'?'Нужна пересдача':'Не сдано';
  lines.push('',`<b>${n}. ${esc(Array.from(d.title).slice(0,120).join(''))}</b>`,
   esc(label+(d.overdue?' · просрочено':'')+(d.due?' · до '+d.due.slice(8,10)+'.'+d.due.slice(5,7):'')),
   ...(d.course_title?[esc(Array.from(d.course_title).slice(0,80).join(''))]:[]));
  const query=new URLSearchParams({open:d.ref,view:'work',student:d.student});
  const button={text:`${n}. ${d.reason==='returned'?'Исправить':d.reason==='retake'?'Пересдать':'ДЗ'}`,url:`${app}/?${query}`};
  if(i%2===0)buttons.push([button]);else buttons[buttons.length-1].push(button);
 }
 if(debts.length>size)lines.push('',`Страница ${page+1} из ${last+1} · всего ${debts.length}`);
 const nav=[];if(page>0)nav.push({text:'← Назад',callback_data:`debts:${page-1}`});
 if(page<last)nav.push({text:'Дальше →',callback_data:`debts:${page+1}`});
 if(nav.length)buttons.push(nav);
 buttons.push([...(s.linked?[{text:'Обновить',callback_data:`debts:${page}`}]:[]),{text:'Искра ↗',url:`${app}/?open=home`}]);
 return {text:lines.join('\n'),parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:buttons}};
}
export async function showDebts(sb:any,tg:(method:string,body:any)=>Promise<Response|null>,chat:number,page=0,message?:number){
 const {data,error}=await sb.rpc('tg_debts_list',{p_chat:chat});
 if(error||!data){if(!message)await tg('sendMessage',{chat_id:chat,text:'Не удалось загрузить долги. Попробуй /debts ещё раз.'});return false}
 const app=(Deno.env.get('TG_LINK_BASE')??'https://iskra-study.ru').replace(/\/$/,'');
 const body={chat_id:chat,...debtMessage(data,page,app)};
 const result=await tg(message?'editMessageText':'sendMessage',message?{...body,message_id:message}:{...body,disable_notification:true});
 if(!result)return false;const json=await result.json().catch(()=>({}));return json.ok===true||String(json.description).includes('message is not modified');
}
