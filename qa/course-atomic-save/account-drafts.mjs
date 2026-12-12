import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(), loader: 'tsx', contents: `
      import React, {useState} from 'react'
      import {createRoot} from 'react-dom/client'
      import {courseEditorOwner, readCourseEditorSession, writeCourseEditorSession, courseEditorDraftNamespace} from './src/lib/courseEditorStorage'
      import {homeworkStorageKey} from './src/lib/homeworkReset'
      import {hardSolutionDraftKey, useHardSolutionDraft, updateHardSolutionDraft, acknowledgeHardSolutionDraft} from './src/lib/hardSolutionDraft'
      import {getStudentSession, setStudentSession} from './src/lib/studentSession'
      let active
      function App(){
        const [selected,setSelected]=useState(['teacher-a','lesson','task-a',null])
        const storageKey=hardSolutionDraftKey(JSON.stringify([selected[0],'course',selected[1]]),selected[2],selected[3])
        const draft=useHardSolutionDraft(storageKey)
        active={draft,storageKey,setSelected}
        return null
      }
      createRoot(document.getElementById('root')).render(<App/>)
      window.api={
        pick:(owner,lesson,task,event=null)=>active.setSelected([owner,lesson,task,event]),
        value:()=>active?.draft,
        write:patch=>updateHardSolutionDraft(active.storageKey,current=>({...current,...patch})),
        ack:id=>acknowledgeHardSolutionDraft(active.storageKey,id),
        addRaw:()=>updateHardSolutionDraft(active.storageKey,current=>({...current,
          pendingFiles:[{id:'file',file:new File(['pending-file'],'answer.txt')}],
          pendingVoice:new Blob(['pending-voice'],{type:'audio/webm'}),
        })),
        raw:async()=>[await active.draft.pendingFiles[0].file.text(),await active.draft.pendingVoice.text()],
        setTeacher:id=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({user:{id}})),
        teacher:()=>courseEditorOwner(),
        session:()=>readCourseEditorSession(courseEditorOwner()),
        saveSession:value=>writeCourseEditorSession(courseEditorOwner(),value),
        sessionDraft:()=>courseEditorDraftNamespace(courseEditorOwner(),'course'),
        setStudent:id=>setStudentSession({id,name:'fixture',groupId:''}),
        basic:value=>value===undefined ? localStorage.getItem(homeworkStorageKey('lesson')) : localStorage.setItem(homeworkStorageKey('lesson'),value),
      }
    `,
  }, bundle: true, write: false, format: 'iife',
  define: {'import.meta.env':JSON.stringify({
    VITE_SUPABASE_URL:'https://fixture.invalid', VITE_SUPABASE_PUBLISHABLE_KEY:'fixture',
  })},
})
const server = createServer((req,res) => res.end('<div id="root"></div>'))
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const url = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {})
const context = await browser.newContext()
const page = await context.newPage()
page.on('pageerror',error=>console.error(error.message))
await page.route('https://fixture.invalid/**',route=>route.abort())
try {
  const setup = async () => {
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    await page.waitForFunction(()=>!!window.api?.value())
  }
  await page.goto(url)
  await setup()
  const routing = await page.evaluate(() => {
    const a=window.api
    localStorage.setItem('sb-foreign-auth-token','{"user":{"id":"foreign"}}')
    sessionStorage.setItem('ce-session','legacy unsafe')
    a.setTeacher('teacher-a')
    a.saveSession('teacher A draft')
    const aKey=a.sessionDraft()
    a.setTeacher('teacher-b')
    const b=[a.teacher(),a.session(),a.sessionDraft()]
    a.setTeacher('teacher-a')
    a.setStudent('student-a')
    localStorage.setItem('student-dashboard:homework:lesson','legacy answer')
    a.basic('student A answer')
    a.setStudent('student-b')
    const other=a.basic()
    a.setStudent('student-a')
    return {aKey,b,a:a.session(),other,student:a.basic()}
  })
  assert.equal(routing.a,'teacher A draft')
  assert.deepEqual(routing.b.slice(0,2),['teacher-b',null])
  assert.notEqual(routing.aKey,routing.b[2])
  assert.equal(routing.other,null)
  assert.equal(routing.student,'student A answer')

  const payload={answer:'solution', photos:['data:image/test'], board:'board', voice:'media/voice',
    files:[{path:'files/a',name:'a',size:42}], roundId:'same-round'}
  assert.equal(await page.evaluate(p=>window.api.write(p),payload),true)
  for (const keys of [['teacher-b','lesson','task-a'],['teacher-a','lesson','task-b'],['teacher-a','lesson','task-a','new-review']]) {
    await page.evaluate(args=>window.api.pick(...args),keys)
    await page.waitForFunction(()=>window.api.value()?.answer==='')
  }
  await page.reload()
  await setup()
  assert.deepEqual(await page.evaluate(()=>window.api.value()),payload)
  await page.evaluate(()=>window.api.ack('old-round'))
  assert.deepEqual(await page.evaluate(()=>window.api.value()),payload)
  assert.equal(await page.evaluate(()=>window.api.ack('same-round')),true)
  await page.reload()
  await setup()
  assert.equal(await page.evaluate(()=>window.api.value().answer),'')
  assert.equal(await page.evaluate(()=>window.api.addRaw()),true)
  await page.reload()
  await setup()
  assert.deepEqual(await page.evaluate(()=>window.api.raw()),['pending-file','pending-voice'])
  const otherTab = await context.newPage()
  await otherTab.goto(url)
  await otherTab.addScriptTag({content:bundle.outputFiles[0].text})
  await otherTab.waitForFunction(()=>!!window.api?.value())
  await page.evaluate(()=>window.api.write({answer:'old submission',roundId:'old'}))
  await otherTab.evaluate(()=>window.api.write({answer:'new independent draft',roundId:'new'}))
  assert.equal(await page.evaluate(()=>window.api.ack('old')),false,'late ACK does not delete another tab’s draft')
  await page.reload()
  await setup()
  assert.equal(await page.evaluate(()=>window.api.value().answer),'new independent draft')
  console.log('PASS Chrome: account-scoped teacher and student drafts, hard fields across reload/task/round, exact acknowledgement')
} finally {
  await browser.close()
  await new Promise(resolve=>server.close(resolve))
}
