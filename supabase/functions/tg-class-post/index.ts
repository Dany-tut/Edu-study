import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createClient} from 'jsr:@supabase/supabase-js@2';
import {tgImage} from '../_shared/tgImages.ts';
import {classPostCaption,classMaterialUrl, type ClassMaterial} from '../_shared/tgClassMaterial.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
export const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
if(import.meta.main)Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'method'},405);
 const url=Deno.env.get('SUPABASE_URL')!;
 const user=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:req.headers.get('Authorization')??''}}});
 const {data:auth}=await user.auth.getUser();if(!auth?.user)return json({error:'auth'},401);
 const body=await req.json().catch(()=>null);
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!body||!uuid.test(body.id??'')||!uuid.test(body.connection??'')||(!Number.isSafeInteger(body.chat)||body.chat>=0)||typeof body.text!=='string'||body.text.trim().length>(body.material?500:850)||(!body.material&&!body.text.trim()))return json({error:'message'},400);
 const token=Deno.env.get('TELEGRAM_BOT_TOKEN');if(!token)return json({error:'not_configured'},503);
 const {data,error}=await user.rpc('tg_class_material_post_claim',{p_id:body.id,p_connection:body.connection,p_chat:body.chat,p_text:body.text,p_material:body.material??null});
 const claim=data?.[0];if(error||!claim)return json({error:error?.code==='40001'?'material_changed':'not_connected'},error?.code==='40001'?409:403);
 if(claim.mode!=='send')return json({ok:claim.mode==='sent',status:claim.mode},claim.mode==='sent'?200:409);
 const sb=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const app=(Deno.env.get('TG_LINK_BASE')??'https://iskra-study.ru').replace(/\/$/,'');
 const images=(Deno.env.get('TG_IMAGE_BASE')??'https://edu-study-app.vercel.app').replace(/\/$/,'');
 const material=(claim.material??null) as ClassMaterial|null;
 const buttons:Record<string,string>[][]=[[{text:material?(material.view==='work'?'Открыть задание':'Открыть урок'):'Открыть Искру',url:classMaterialUrl(app,material)}]];
 if(material)buttons.push([{text:'Задать вопрос',callback_data:'cq|'+body.id}]);
 let status='unknown',messageId:number|null=null,err:string|null=null;
 try{
  const response=await fetch(`https://api.telegram.org/bot${token}/sendPhoto`,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify({chat_id:claim.chat_id,photo:tgImage(images,'group'),caption:classPostCaption(body.text,material),parse_mode:'HTML',reply_markup:{inline_keyboard:buttons}})});
  const result=await response.json();
  if(result.ok===true&&result.result?.message_id){status='sent';messageId=result.result.message_id;}
  else{status='failed';err='telegram_'+response.status;}
 }catch{err='delivery_unknown';}
 const marked=await sb.from('tg_class_posts').update({status,message_id:messageId,error:err,sent_at:status==='sent'?new Date().toISOString():null}).eq('id',body.id).eq('created_by',auth.user.id);
 if(marked.error)return json({error:'delivery_unknown'},502);
 return json({ok:status==='sent',status},status==='sent'?200:502);
});
