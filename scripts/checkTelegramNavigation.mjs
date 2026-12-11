import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
// The production hook/helper run in React. Only data/auth stores are fixtures; no production network.
const stores=`import {create} from 'zustand';
const lessons=[{id:'lesson',title:'Fixture lesson',kind:'lesson',status:'current'},{id:'lesson~rec',title:'Recording',status:'current'},{id:'test',title:'Test',kind:'test',status:'current'},{id:'locked',status:'locked'}];
export const subjects=[{id:'course',ownerStudentId:'student-a',name:'Course',modules:[{id:7,label:'Module',lessons}]}];
export const useStudentData=create(()=>({subjects:[],loaded:false,scopeStudentIds:['student-a']}));
export const useDashboard=create((set)=>({activePage:'home',activeSubjectId:null,activeModuleId:null,currentLessonId:null,currentExtraHwId:null,homeworkInitialTarget:null,
 setActiveSubject:id=>set({activeSubjectId:id}),setActiveModule:id=>set({activeModuleId:id}),setActivePage:id=>set({activePage:id}),
 openLesson:id=>set({activePage:'lesson',currentLessonId:id}),openHomeworkForLesson:(id,target)=>{const parts=id.split('~');const rec=parts[1]==='rec';set({activePage:'homework',currentLessonId:rec?parts.slice(0,2).join('~'):parts[0],currentExtraHwId:parts[rec?2:1]??null,homeworkInitialTarget:target??null})}}));
window.qa={useStudentData,useDashboard,subjects};`
const entry=`import React,{useState,useEffect} from 'react';import{createRoot}from'react-dom/client';
import{useTelegramDeepLink}from'./src/lib/studentTelegram';import{openStudentWork,studentWorkFromLink}from'./src/lib/studentWorkNavigation';
import{useStudentData,useDashboard,subjects}from'fixture-stores';
localStorage.setItem('student_session',JSON.stringify({id:'student-a',name:'Fixture',groupId:''}));
function App(){const[restored,setRestored]=useState(false);useTelegramDeepLink(restored);const state=useDashboard();
useEffect(()=>{useDashboard.getState().setActivePage('home');setRestored(true);const t=setTimeout(()=>useStudentData.setState({subjects,loaded:true}),80);return()=>clearTimeout(t)},[]);
return <><button onClick={()=>{const e=studentWorkFromLink(subjects,'lesson~extra','student-a');openStudentWork(e,useDashboard.getState())}}>Виджет</button><pre id="result">{JSON.stringify(state)}</pre></>}
createRoot(document.getElementById('root')).render(<App/>);`
const built=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',plugins:[{name:'fixtures',setup(b){
 b.onResolve({filter:/fixture-stores|store\/(studentDataStore|dashboardStore)$/},()=>({path:'stores',namespace:'fixtures'}));
 b.onResolve({filter:/\.\/supabase$/},()=>({path:'supabase',namespace:'fixtures'}));
 b.onLoad({filter:/.*/,namespace:'fixtures'},a=>({contents:a.path==='stores'?stores:'export const supabase={};',loader:'js',resolveDir:process.cwd()}));
}}]})
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url.startsWith('/app.js')?'text/javascript':'text/html');res.end(req.url.startsWith('/app.js')?built.outputFiles[0].text:'<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div><script src="/app.js"></script>')})
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`
const browser=await chromium.launch({headless:true,channel:process.env.QA_BROWSER_CHANNEL||undefined});let checks=0;const errors=[]
try{for(const [platform,width,height]of[['PC',1440,900],['iPhone',390,844],['iPad',1194,834],['Android',412,915]])for(const theme of ['light','dark']){
 const context=await browser.newContext({viewport:{width,height},colorScheme:theme});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 async function load(ref,view='work',student='student-a'){await page.goto(`${base}/?open=${encodeURIComponent(ref)}&view=${view}&student=${student}`);await page.waitForFunction(()=>window.qa?.useStudentData.getState().loaded);await page.waitForTimeout(50);checks++;return page.evaluate(()=>JSON.parse(document.querySelector('#result').textContent))}
 let state=await load('lesson~extra');assert.equal(state.activePage,'homework');assert.equal(state.currentLessonId,'lesson');assert.equal(state.currentExtraHwId,'extra');assert.equal(state.activeSubjectId,'course');assert.equal(state.activeModuleId,7);assert(!new URL(page.url()).searchParams.has('open'));
 const telegram=state;await page.goto(base);await page.getByRole('button',{name:'Виджет'}).click();state=await page.evaluate(()=>JSON.parse(document.querySelector('#result').textContent));assert.deepEqual(state,telegram);checks++;
 state=await load('lesson','lesson');assert.equal(state.activePage,'lesson');
 state=await load('lesson~rec');assert.equal(state.currentLessonId,'lesson~rec');
 state=await load('lesson-hard');assert.equal(state.homeworkInitialTarget,'hard');
 state=await load('test');assert.equal(state.activePage,'lesson');
 for(const [ref,student]of[['lesson','student-b'],['missing','student-a'],['locked','student-a']]){state=await load(ref,'work',student);assert.equal(state.activePage,'home');assert.equal(state.currentLessonId,null)}
 await context.close();console.log(`${platform} ${theme}: route and widget targets passed`)
}assert.deepEqual(errors,[]);console.log(`Telegram navigation fixture: ${checks} checks passed; no production API calls`)
}finally{await browser.close();await new Promise(r=>server.close(r))}
