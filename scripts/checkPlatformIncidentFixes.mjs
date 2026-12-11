import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
const output = 'node_modules/.cache/checkPlatformIncidentFixes.mjs'
let authEvent, insideAuth = false, session = null, pending = [], writes = []
let state
const store = init => {
  state = init()
  const hook = selector => selector(state)
  hook.getState = () => state
  hook.setState = patch => { state = { ...state, ...patch } }
  return hook
}
globalThis.__pinStore = store
globalThis.__pinClient = {
  auth: {
    onAuthStateChange(cb) { authEvent = cb },
    async getSession() { assert.equal(insideAuth, false, 'No Auth API inside Auth callback'); return {data:{session}} },
  },
  from() {
    const q = {
      select() { return q }, eq(...args) { q.owner = args[1]; return q }, order() { return q },
      then(resolve) { pending.push({owner:q.owner, resolve}) },
      delete() { return q }, in() { writes.push(q.owner); return Promise.resolve({}) },
      insert(rows) { writes.push(rows[0].teacher_id); return Promise.resolve({}) },
    }; return q
  },
  async rpc() { writes.push('reorder'); return {} },
}
await build({entryPoints:['src/lib/pinnedStudents.ts'],bundle:true,platform:'node',format:'esm',outfile:output,
  plugins:[{name:'isolated',setup(b) {
    b.onResolve({filter:/^(react|zustand|\.\/supabase)$/},a=>({path:a.path,namespace:'isolated'}))
    b.onLoad({filter:/.*/,namespace:'isolated'},a=>({contents:a.path==='react'
      ? 'export const useEffect = f => f(); export const useRef = v => ({current:v}); export const useState = v => [v,()=>{}]'
      : a.path==='zustand' ? 'export const create = globalThis.__pinStore'
      : 'export const supabase = globalThis.__pinClient'}))
  }}],logLevel:'silent'})
const {usePinnedStudents} = await import(pathToFileURL(process.cwd()+'/'+output))
const tick = () => new Promise(r=>setTimeout(r,5))
function auth(event,id) {
  session = id ? {user:{id,role:'authenticated',app_metadata:{}}} : null
  insideAuth = true; authEvent(event,session); insideAuth = false
}
auth('INITIAL_SESSION','A'); await tick()
assert.equal(pending.length,1); assert.equal(pending[0].owner,'A')
auth('SIGNED_IN','A'); auth('TOKEN_REFRESHED','A'); await tick()
assert.equal(pending.length,1,'Refocus/refresh must not repeat a pinned-students request')
auth('SIGNED_IN','B'); assert.deepEqual(state.keys,[]); await tick()
assert.equal(pending.length,2)
pending[0].resolve({data:[{person_key:'private-A'}]}); await tick()
assert.deepEqual(state.keys,[],'Late A response cannot enter B state')
pending[1].resolve({data:[{person_key:'B-1'}]}); await tick()
assert.deepEqual(state.keys,['B-1']); assert.equal(state.owner,'B')
usePinnedStudents().toggle('B-2')
auth('SIGNED_IN','C'); await tick()
assert.deepEqual(writes,[],'Queued B mutation cannot execute with C credentials')
pending[2].resolve({data:[{person_key:'C-1'}]}); await tick()
usePinnedStudents().toggle('C-2'); await tick()
assert.deepEqual(writes,['C','reorder'],'Normal mutation stays in its owner scope')
assert.deepEqual(state.keys,['C-1','C-2'])
auth('SIGNED_IN','D'); await tick()
const originalError = console.error; console.error = () => {}
pending[3].resolve({error:{message:'timeout'}}); await tick(); console.error = originalError
assert.equal(state.loaded,true)
usePinnedStudents(); await tick()
assert.equal(pending.length,5,'Reopening after timeout must retry instead of caching a failed read forever')
pending[4].resolve({data:[{person_key:'D-1'}]}); await tick()
assert.deepEqual(state.keys,['D-1'])
auth('SIGNED_OUT',null); assert.deepEqual(state.keys,[])
// Don't await the signed-out localStorage fallback; no browser storage is present.
await build({entryPoints:['src/lib/courseScheduleDate.ts'],bundle:true,platform:'node',format:'esm',outfile:output+'.date.mjs',logLevel:'silent'})
const {courseScheduleDate} = await import(pathToFileURL(process.cwd()+'/'+output+'.date.mjs'))
for (const [input,expected] of [['2026-11-01','2026-11-01'],['01.11.2026','2026-11-01'],['29.02.2024','2024-02-29']]) assert.equal(courseScheduleDate(input),expected)
for (const input of ['undefined-undefined-2026-11-01','31.02.2026','2026-13-01','29.02.2025','','1.11.2026']) assert.throws(()=>courseScheduleDate(input))
await build({entryPoints:['src/lib/courseScheduleSync.ts'],bundle:true,platform:'node',format:'esm',outfile:output+'.slots.mjs',logLevel:'silent'})
const {planCourseSchedule} = await import(pathToFileURL(process.cwd()+'/'+output+'.slots.mjs'))
const saved = {id:'slot-with-attendance',lesson_id:'lesson',group_id:'group',student_id:null,node_type:'lesson',date:'2026-11-01',time_start:'10:00',time_end:'11:00',subject:'subject',lesson_title:'title',lesson_number:0}
for (const input of ['01.11.2026','2026-11-01']) {
  const {id,...desired} = saved
  assert.deepEqual(planCourseSchedule([saved],[{...desired,date:courseScheduleDate(input)}]),{insert:[],update:[],removeBeforeWrite:[],remove:[]},'A date format change must preserve the existing attendance slot')
}
const page = await readFile('src/pages/teacher/TeacherCourseEditorPage.tsx','utf8')
assert.ok(page.includes('date: courseScheduleDate(date)'))
assert.ok(!page.includes('date: dotToIso(date)'))
console.log('PASS: pinned Auth callback/refocus/account switches/late reads/queued writes; ISO+dotted schedule and invalid-date rejection')
