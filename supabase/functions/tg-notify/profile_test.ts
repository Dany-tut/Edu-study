import {assertEquals,assertRejects} from 'jsr:@std/assert@1';
import {configureProfile,BOT_SHORT_DESCRIPTION,BOT_DESCRIPTION} from './profile.ts';
Deno.test('bot profile is bounded, Russian default and ru, contains no testing roles',async()=>{
 const calls:{method:string,body:Record<string,unknown>}[]=[];
 await configureProfile(async(method,body)=>{calls.push({method,body});return{status:200,json:{ok:true}}});
 assertEquals(BOT_SHORT_DESCRIPTION.length<=120,true);assertEquals(BOT_DESCRIPTION.length<=512,true);
 assertEquals(calls.filter(x=>x.method==='setMyShortDescription').map(x=>x.body.language_code),['','ru']);
 assertEquals(calls.filter(x=>x.method==='setMyDescription').map(x=>x.body.description),[BOT_DESCRIPTION,BOT_DESCRIPTION]);
});
Deno.test('failed bot profile update is surfaced',async()=>{await assertRejects(()=>configureProfile(async()=>({status:500,json:{ok:false}})));});
Deno.test('personal debts command preserves defaults and is idempotent',async()=>{
 const saved:Record<string,any>={};
 const tg=async(method:string,body:Record<string,any>)=>{
  const key=body.language_code||'default';
  if(method==='getMyCommands')return {status:200,json:{ok:true,result:body.scope?(saved[key]??[]):body.language_code?[]:[{command:'start',description:'Начать'},{command:'role',description:'Роль'}]}};
  if(method==='setMyCommands')saved[key]=body.commands;
  return {status:200,json:{ok:true}};
 };
 await configureProfile(tg);await configureProfile(tg);
 for(const key of ['default','ru'])assertEquals(saved[key].map((c:any)=>c.command),['start','role','debts']);
});
