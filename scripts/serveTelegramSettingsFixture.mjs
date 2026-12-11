// Read-only fixture server: production components, synthetic teacher groups and links.
import {build} from 'esbuild'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
const entry=`import React from 'react';import{createRoot}from'react-dom/client';import TeacherTelegramConnection from './src/components/teacher/TeacherTelegramConnection';import './src/index.css';
document.documentElement.dataset.theme=new URLSearchParams(location.search).get('theme')||'light';
createRoot(document.getElementById('root')).render(<main style={{maxWidth:650,margin:'24px auto',padding:16}}><h1>Настройки</h1><TeacherTelegramConnection/></main>);`
const api=`export const SUPABASE_URL='http://fixture.invalid';export const SUPABASE_KEY='fixture';const wait=ms=>new Promise(r=>setTimeout(r,ms));export const supabase={auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}})},from:()=>({select:()=>({eq:()=>({eq:()=>({order:()=>({abortSignal:async()=>({data:[{id:'a',name:'Группа А — химия'},{id:'b',name:'Группа Б — английский'}]})})})})})}),functions:{invoke:async(_,o)=>{const id=o.body.all_students?'all':o.body.group_id;await wait(id==='a'?1500:80);return{data:{url:'https://t.me/IskraPlatformBot?start=fixture-'+id}}}},rpc:async(_,o)=>{const id=o.p_group||'all';await wait(id==='a'?1500:80);return{data:[{student_id:id,name:id==='a'?'Ученица группы А':id==='b'?'Ученик группы Б':'Все ученики',linked:true,username:null}]}}};`
const b=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'app.js',define:{'import.meta.env':'{}'},plugins:[{name:'fixture-data',setup(b){
 b.onResolve({filter:/lib\/supabase$|^\.\/supabase$/},()=>({path:'api',namespace:'fixture'}));
 b.onResolve({filter:/lib\/owner$/},()=>({path:'owner',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='api'?api:'export const getOwnerId=async()=>"fixture-teacher";export const getSessionUser=async()=>({id:"fixture-teacher"});',loader:'js'}));
}}]});
const assets=Object.fromEntries(b.outputFiles.map(f=>[f.path.endsWith('.css')?'/app.css':'/app.js',f.contents]));
const server=createServer((req,res)=>{const path=new URL(req.url,'http://fixture').pathname;res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8');res.end(assets[path]||'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>')});server.listen(8794,'127.0.0.1',()=>console.log('Telegram settings fixture: http://127.0.0.1:8794 (no production network)'));
