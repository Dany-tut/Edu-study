import assert from 'node:assert/strict'
import { TASK_TYPES, makeTask, gradeTask } from '../src/data/taskTypes.ts'
import { exportBankTask, importBankTask, restoreBankTaskDraft } from '../src/lib/bankTaskImport.ts'
import { taskWidgetItem, widgetTask, quizQuestionsFromWidgets, saveWidgetEditor } from '../src/lib/widgetTasks.ts'

const metadata = { nf: { theme: 'keep-me' }, language: 'en', unknownFutureField: { nested: [1, 2] } }
let count = 0
for (const type of Object.keys(TASK_TYPES)) {
  const task = { ...makeTask(type, false, `fixture-${type}`), question: `Fixture ${type}`, altAnswers: ['alternate'], unit: 'г', numTolerance: 0.25,
    afterNote: 'Keep the explanation', imageSize: 70, customFutureField: { deep: ['preserve'] } }
  const snapshot = JSON.stringify(task)
  const row = { id: 999, subject: 'english', section: 'A', topic: 'B', part: 1, line: 1, source: 'fixture', question: '', answer: '', solution: '', difficulty: 'easy', ...exportBankTask(task, { payload: metadata }) }
  const stored = JSON.parse(JSON.stringify(row))
  const restored = importBankTask(stored, task.id)
  assert.deepEqual(restored, { ...task, bankId: row.id }, `${type}: bank round trip`)
  assert.deepEqual(stored.payload.nf, metadata.nf)
  assert.deepEqual(stored.payload.unknownFutureField, metadata.unknownFutureField)
  assert.deepEqual(widgetTask(JSON.parse(JSON.stringify(taskWidgetItem(task)))), task, `${type}: widget round trip`)
  assert.equal(JSON.stringify(task), snapshot, `${type}: source must not mutate`)
  count++
}
const reversed = importBankTask({ id: 1, subject: 'chemistry', section: '', topic: '', part: 1, line: 1, source: 'fixture', question: 'Match', answerType: 'matching', answer: 'А2 Б1', solution: '', difficulty: 'easy', matchLeft: ['A', 'B'], matchRight: ['one', 'two'] }, 'reverse')
assert.equal(gradeTask(reversed, { A: 'two', B: 'one' }).correct, true)
assert.equal(gradeTask(reversed, { A: 'one', B: 'two' }).correct, false)
const multi = { ...makeTask('multi'), choices: ['a', 'b', 'c'], correctChoices: [0, 2] }
assert.equal(gradeTask(multi, [2, 0]).correct, true)
assert.equal(gradeTask(multi, [0]).correct, false)
const numeric = { ...makeTask('numeric'), answer: '69,94', numTolerance: 0.1 }
assert.equal(gradeTask(numeric, '70.0 г').correct, true)
assert.equal(gradeTask(numeric, '71').correct, false)
const fill = { ...makeTask('fill'), answer: 'electron', altAnswers: ['электрон'] }
assert.equal(gradeTask(fill, 'ЭЛЕКТРОН').correct, true)
assert.equal(gradeTask(fill, 'proton').correct, false)
assert.equal(gradeTask(makeTask('extended'), 'My reasoning').auto, false)
console.log(`Task parity: ${count} bank/widget round trips, legacy reversed matching, multi order, numeric tolerance, alternate answers and manual review passed.`)

const { fixtures, correctAnswers } = await import('../qa/task-types/fixtures.ts')
const { projectPublicTask, publicTaskAnswer, restorePublicTaskAnswer } = await import('../src/lib/publicTask.ts')
const { diagQuestionPayload, diagnosticTask } = await import('../src/lib/diagnosticTaskPayload.ts')
const server = await import(process.cwd() + '/supabase/functions/_shared/taskGrader.generated.mjs')
const manual = new Set(['whiteboard', 'speaking', 'imageDescribe', 'imageCompare'])
for (const task of fixtures) {
  const answer = correctAnswers[task.type]
  const result = gradeTask(task, answer ?? null)
  assert.deepEqual(server.gradeTask(task, answer ?? null), result, `${task.type}: server parity`)
  if (manual.has(task.type)) assert.equal(result.auto, false, `${task.type}: manual review`)
  else { assert.equal(result.correct, true, `${task.type}: independent correct answer`); assert.equal(gradeTask(task,null).correct,false,`${task.type}: absent answer must not pass`); assert.deepEqual(server.gradeTask(task,null),gradeTask(task,null)) }
  const tokens = (task.sequenceItems ?? []).map((_, index) => `opaque-${index}`)
  const publicView = projectPublicTask(task, tokens, 'revision')
  assert.equal(publicView.publicView, true)
  assert.equal(publicView.publicRevision, 'revision')
  assert.equal(publicView.afterNote, undefined)
  assert.equal(publicView.altAnswers, undefined)
  assert.equal(publicView.correctChoices, undefined)
  assert.equal(publicView.back, undefined)
  if (task.type === 'sequence' || task.type === 'blockOrder') {
    const given = task.sequenceItems.map(item => publicView.sequenceItems.indexOf(item))
    const restored = restorePublicTaskAnswer(task, publicTaskAnswer(publicView, given), tokens)
    assert.equal(gradeTask(task, restored).correct, true)
    assert.equal(restorePublicTaskAnswer(task, '{"order":["tampered"]}', tokens), null)
  }
  const question = { id: task.id, section: 'Section', text: task.question, options: task.choices ?? [], correct: 0, task, customExtension: { keep: true } }
  const saved = JSON.parse(JSON.stringify({ id: question.id, section: question.section, text: question.text, options: question.options, correct: 0, ...diagQuestionPayload(question) }))
  assert.deepEqual(diagnosticTask(saved), task, `${task.type}: diagnostic round trip`)
  assert.deepEqual(saved.customExtension, { keep: true })
}
assert.ok(Object.values(projectPublicTask(fixtures.find(task => task.type === 'crossword')).publicCrossword.cells).every(value => value === '·'))
assert.equal(projectPublicTask(fixtures.find(task => task.type === 'tableFill')).table.rows[0][1], '')
assert.equal(projectPublicTask(fixtures.find(task => task.type === 'screenHotspot')).hotspot.targets.length, 0)
console.log('All independent fixture answers, JSON maps, server parity, diagnostics round trips and public key projection passed.')

const draft=restoreBankTaskDraft({...numeric,id:'draft',isHard:false,label:'Number',question:'Keep',future:{keep:true}},'numeric',key=>({numAnswer:'0',numTol:0,numDecimal:false,numpad:false}[key] ?? null))
assert.equal(draft.answer,'0'); assert.equal(draft.numTolerance,0);assert.equal(draft.decimal,false);assert.equal(draft.numpad,false);assert.equal(draft.question,'Keep');assert.deepEqual(draft.future,{keep:true})
const draftMatch=restoreBankTaskDraft(reversed,'matching',key=>({matchLeft:['A','B'],matchRight:['one','two'],matchMap:[1,0]}[key] ?? null))
assert.deepEqual(draftMatch.pairs,[{left:'A',right:'two'},{left:'B',right:'one'}])
console.log('Old session draft migration preserves zero/false, reversed matches and unknown fields.')

const widgetRows=[{id:'w',title:'Quiz',type:'quiz',items:[taskWidgetItem(fixtures[0]),taskWidgetItem(fixtures[1])]}]
const versions=await quizQuestionsFromWidgets(widgetRows)
assert.equal(versions.length,2)
assert.equal((await quizQuestionsFromWidgets(structuredClone(widgetRows)))[0].id,versions[0].id)
widgetRows[0].items[0].task.question='New revision'
assert.notEqual((await quizQuestionsFromWidgets(widgetRows))[0].id,versions[0].id,'edited widget must not reuse old attempt draft')

const hardSource={...makeTask('extended',true,'hard-origin'),question:'Hard task',futureField:{keep:true}}
const hardRow={id:876,subject:'english',question:'',answer:'',...exportBankTask(hardSource)}
assert.equal(importBankTask(hardRow,'hard-restored').isHard,true,'editing must preserve hard flag')
assert.equal(importBankTask(hardRow,'normal-import',false).isHard,false,'explicit context override remains available')
const partialRow={id:877,question:'Legacy prompt',answer:'Б',questionImage:'data:image/png;base64,fixture',questionImageSize:0,questionTable:{headers:['A'],rows:[['kept']]},choices:[{id:'a',text:'wrong',correct:false},{id:'b',text:'right',correct:true}],payload:{task:{id:'partial',type:'single',isHard:false,label:'One'}}}
const partial=importBankTask(partialRow,'partial')
assert.equal(partial.question,'Legacy prompt');assert.equal(partial.image,partialRow.questionImage);assert.equal(partial.imageSize,0);assert.deepEqual(partial.table,partialRow.questionTable);assert.deepEqual(partial.correctChoices,[1])
const saveScope={current:1};let acknowledge;const savedRows=[];const closed=[]
const firstSave=saveWidgetEditor(saveScope,()=>new Promise(resolve=>{acknowledge=resolve}),value=>savedRows.push(value),()=>closed.push('A'))
saveScope.current=2;acknowledge({id:'A'});await firstSave
assert.deepEqual(savedRows,[{id:'A'}]);assert.deepEqual(closed,[],'late A must not close B')
await saveWidgetEditor(saveScope,async()=>({id:'B'}),value=>savedRows.push(value),()=>closed.push('B'))
assert.deepEqual(closed,['B'])
await assert.rejects(()=>saveWidgetEditor(saveScope,async()=>{throw new Error('network')},value=>savedRows.push(value),()=>closed.push('failed')))
assert.deepEqual(closed,['B'],'failed save must leave current editor open')
console.log('Hard flags, legacy condition fallback and stale-editor acknowledgement isolation passed.')
