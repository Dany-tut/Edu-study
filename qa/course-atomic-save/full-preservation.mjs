import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const repo=resolve(process.argv[2]??process.cwd())
const {build}=createRequire(join(repo,'package.json'))('esbuild')
const dir=pathToFileURL(mkdtempSync(join(tmpdir(),'iskra-full-preservation-'))+'/'),out=new URL('full-preserved-snapshot-bundle.mjs',dir)
await build({entryPoints:[resolve(process.env.COURSE_FULL_PRESERVER_ENTRY??join(repo,'src/lib/courseFullPreservation.ts'))],outfile:out.pathname,bundle:true,platform:'node',format:'esm',logLevel:'silent'})
const {prepareFullPreservedSnapshot:prepare}=await import(out)
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,scope={ownerId:id(1),authEpoch:4},stamp='2026-11-22T01:02:03.123456Z'
const tasks=[{id:'a',text:'A',answer:''},{id:'b',text:'B',answer:'B'}]
const lesson=(i)=>({id:id(100+i),short_id:'l'+i,module_id:id(2),title:'Lesson'+i,description:'',position:i,lesson_number:i,timecodes:[{time:'00:01',label:'Chapter',seconds:1}],chapter_variants:{source:'video',active:'text',revision:1,text:[]},content:{paragraphs:[{id:'p',text:'Theory'}],recaps:[{id:'r',text:'Recap'}]},homework:{hwTitle:'',recHwTime:null,hwTasks:structuredClone(tasks),tags:['known']},materials:{files:[]}})
const rows=Array.from({length:80},(_,i)=>lesson(i)),raw=Object.fromEntries(rows.map(l=>[l.short_id,{...structuredClone(l),description:null,homework:{...structuredClone(l.homework),hwTitle:null,recHwTime:'21:45',unknownHomework:{keep:true},hwTasks:[{...tasks[0],hiddenAttr:{keep:'A'}},{id:'raw-hidden',text:'Unrepresented',unknownRaw:4},{...tasks[1],hiddenAttr:{keep:'B'}}]},content:{...structuredClone(l.content),unknownContent:{keep:true},paragraphs:[{id:'p',text:'Theory',hiddenParagraph:'keep'}]}}]))
const base={source:'matched-load',token:{courseShortId:'course',scope,requestId:1},courseShortId:'course',courseId:id(3),ownerId:id(1),stamp,modules:[{id:id(2),label:'Module',position:0}],lessons:rows.map(l=>({id:l.id,shortId:l.short_id,moduleId:id(2),updatedAt:stamp})),serialized:{course:{title:'Course',description:'',status:'draft'},rawCourse:{title:'Course',description:null,status:'draft'},modules:[{id:id(2),label:'Module',position:0}],lessons:rows,rawLessons:raw}}
const after=()=>structuredClone(base.serialized)
let tests=0;const test=(name,fn)=>{fn();tests++}
test('unchanged80rawarrayoriginalorder/attrs preserved',()=>{const r=prepare(base,after(),scope);assert.ok(r);assert.equal(r.arrayDeletes.length,0);assert.deepEqual(r.snapshot.lessons[0].homework,raw.l0.homework);assert.deepEqual(r.snapshot.lessons[79].content,raw.l79.content)})
test('adddeleteandreorder preserveshiddenitem andattrs explicitintent',()=>{const a=after();a.lessons[0].homework.hwTasks=[{...tasks[1],text:'B edited'},{id:'c',text:'New',answer:'C'}];const r=prepare(base,a,scope);assert.ok(r);const list=r.snapshot.lessons[0].homework.hwTasks;assert.deepEqual(list.map(l=>l.id),['raw-hidden','b','c']);assert.deepEqual(list[1].hiddenAttr,{keep:'B'});assert.equal(list[0].unknownRaw,4);assert.deepEqual(r.arrayDeletes,[{lessonId:id(100),lessonShortId:'l0',column:'homework',path:['hwTasks'],id:'a',idType:'string'}]);assert.equal(r.snapshot.lessons[0].homework.recHwTime,'21:45')})
test('reorderonly afterknownorder explicit rawunknownrelative retained',()=>{const b=structuredClone(base);b.serialized.rawLessons.l0.homework.hwTasks.splice(2,0,{id:'raw-hidden2',text:'Unknown2'});const a=structuredClone(b.serialized);a.lessons[0].homework.hwTasks=[tasks[1],tasks[0]];const r=prepare(b,a,scope);assert.ok(r);assert.deepEqual(r.snapshot.lessons[0].homework.hwTasks.map(t=>t.id),['b','raw-hidden','raw-hidden2','a']);assert.equal(r.arrayDeletes.length,0)})
test('IDreplacement explicitdeleteinsert noIDrename',()=>{const a=after();a.lessons[0].homework.hwTasks=[tasks[1],{...tasks[0],id:'new-a'}];const r=prepare(base,a,scope);assert.ok(r);assert.equal(r.arrayDeletes[0].id,'a');assert.equal(r.snapshot.lessons[0].homework.hwTasks[2].id,'new-a');assert.equal(r.snapshot.lessons[0].homework.hwTasks[2].hiddenAttr,undefined)})
test('required raw[A,H,B] exactanchors edit/add/delete/reorder',()=>{for(const [tasksAfter,want]of [[[{...tasks[0],text:'Aedited'},tasks[1]],['a','raw-hidden','b']],[[...tasks,{id:'c',text:'C'}],['a','raw-hidden','b','c']],[[tasks[1]],['raw-hidden','b']],[[tasks[1],tasks[0]],['b','raw-hidden','a']]]){const a=after();a.lessons[0].homework.hwTasks=tasksAfter;const r=prepare(base,a,scope);assert.ok(r);assert.deepEqual(r.snapshot.lessons[0].homework.hwTasks.map(t=>t.id),want)}const a=after();a.lessons[0].homework.hwTasks=[{id:'c',text:'C'},...tasks];assert.equal(prepare(base,a,scope),null)})
test('numeric/string IDs distinct typedprefix andexplicitintenttype',()=>{const b=structuredClone(base);b.serialized.lessons[0].homework.hwTasks=[{id:1,text:'Numeric'},{id:'1',text:'String'}];b.serialized.rawLessons.l0.homework.hwTasks=[{id:1,text:'Numeric',hidden:'numeric'},{id:'hidden',text:'H'},{id:'1',text:'String',hidden:'string'}];const a=structuredClone(b.serialized);a.lessons[0].homework.hwTasks=[{id:'1',text:'String edited'},{id:2,text:'New'}];const r=prepare(b,a,scope);assert.ok(r);assert.deepEqual(r.snapshot.lessons[0].homework.hwTasks.map(t=>t.id),['hidden','1',2]);assert.equal(r.snapshot.lessons[0].homework.hwTasks[1].hidden,'string');assert.equal(r.arrayDeletes[0].id,1);assert.equal(r.arrayDeletes[0].idType,'number');const c=structuredClone(b.serialized);c.lessons[0].homework.hwTasks=[{id:1,text:'Num'},{id:'1',text:'Str'}];assert.ok(prepare(b,c,scope))})
test('rawunknownIDcollision andduplicate/missing/noID BLOCKeditedarray',()=>{for(const list of [[{id:'raw-hidden',text:'Collision'}],[tasks[0],tasks[0]],[{text:'No ID'}]]){const a=after();a.lessons[0].homework.hwTasks=list;assert.equal(prepare(base,a,scope),null)}const b=structuredClone(base);b.serialized.rawLessons.l0.homework.hwTasks=b.serialized.rawLessons.l0.homework.hwTasks.filter(t=>t.id!=='a');const a=structuredClone(b.serialized);a.lessons[0].homework.hwTasks[0].text='Changed';assert.equal(prepare(b,a,scope),null)})
test('paragraphidentity mismatch BLOCK',()=>{const b=structuredClone(base);b.serialized.rawLessons.l0.content.paragraphs[0].id='other-p';const a=structuredClone(b.serialized);a.lessons[0].content.paragraphs[0].text='Changed';assert.equal(prepare(b,a,scope),null)})
test('editedscalararrays requireexactbefore/raw',()=>{const b=structuredClone(base);b.serialized.rawLessons.l0.homework.tags=['known','raw-unrepresented'];const a=structuredClone(b.serialized);a.lessons[0].homework.tags=['different'];assert.equal(prepare(b,a,scope),null);const c=after();c.lessons[0].homework.tags=['different'];assert.ok(prepare(base,c,scope))})
test('nullable/default scalar edits valid unknownsiblings retained',()=>{const a=after();a.course.description='New course description';a.lessons[0].description='New lesson description';a.lessons[0].homework.hwTitle='New homeworktitle';const r=prepare(base,a,scope);assert.ok(r);assert.equal(r.snapshot.course.description,'New course description');assert.equal(r.snapshot.lessons[0].description,'New lesson description');assert.equal(r.snapshot.lessons[0].homework.hwTitle,'New homeworktitle');assert.equal(r.snapshot.lessons[0].homework.recHwTime,'21:45');assert.deepEqual(r.snapshot.lessons[0].homework.unknownHomework,{keep:true});assert.equal(r.snapshot.lessons[1].description,null)})
test('unchanged79 recaps/timecodes retained requestimmutable',()=>{const original=structuredClone(base),a=after(),oldAfter=structuredClone(a);a.lessons[0].homework.hwTasks[0].text='One changed task';const frozen=structuredClone(a),r=prepare(base,a,scope);assert.ok(r);assert.deepEqual(base,original);assert.deepEqual(a,frozen);for(let i=1;i<80;i++){assert.deepEqual(r.snapshot.lessons[i].content,raw['l'+i].content);assert.deepEqual(r.snapshot.lessons[i].homework,raw['l'+i].homework);assert.deepEqual(r.snapshot.lessons[i].timecodes,rows[i].timecodes)}a.lessons[0].homework.hwTasks[0].text='Later edit';assert.equal(r.snapshot.lessons[0].homework.hwTasks[0].text,'One changed task')})
test('unmatched/restored/currentauth scopes andrawmissing BLOCK',()=>{assert.equal(prepare(null,after(),scope),null);assert.equal(prepare({...base,source:'recovered'},after(),scope),null);assert.equal(prepare(base,after(),{...scope,authEpoch:5}),null);const b=structuredClone(base);delete b.serialized.rawLessons.l0;assert.equal(prepare(b,after(),scope),null)})
test('initialize first homework in a confirmed old object only', () => {
 for (const key of ['hwTasks', 'recHwTasks', 'extraHw']) {
  const b = structuredClone(base)
  b.serialized.lessons[0].homework = { [key]: [] }
  b.serialized.rawLessons.l0.homework = { unknownHomework: { keep: true } }
  const a = structuredClone(b.serialized)
  a.lessons[0].homework[key] = [{ id: 'first', text: 'First item' }]
  const result = prepare(b, a, scope)
  assert.deepEqual(result?.snapshot.lessons[0].homework, {
   [key]: a.lessons[0].homework[key], unknownHomework: { keep: true },
  })
  assert.deepEqual(result?.arrayDeletes, [])
  for (const malformed of [null, {}, 'unknown']) {
   b.serialized.rawLessons.l0.homework[key] = malformed
   assert.equal(prepare(b, a, scope), null)
  }
  delete b.serialized.rawLessons.l0.homework[key]
  b.serialized.rawLessons.l0.homework = null
  assert.equal(prepare(b, a, scope), null)
 }
})
writeFileSync(new URL('full-preserved-snapshot-results.json',dir),JSON.stringify({pass:true,tests,lessons:80,productionExecution:false,explicitDeleteIntents:true,hiddenRawIDsRetained:true,actualSharedPrepare:true},null,2)+'\n');console.log('PASS FULL preserved snapshot '+tests+' pure cases/80lessons')
