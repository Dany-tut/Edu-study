import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../../src/pages/teacher/TeacherCourseEditorPage.tsx', import.meta.url), 'utf8')
const pick = (from, to) => {
  const start = source.indexOf(from)
  const end = source.indexOf(to, start)
  assert.ok(start >= 0 && end > start, from)
  return source.slice(start, end)
}

const fixture = `
let course = { lessons: [{ id: 'a', title: 'Before', theory: 'Before', extraHw: [
  {id:'keep',tasks:[{id:'task'}]}, {id:'drop',tasks:[{id:'other'}]},
] }] }
const lesson = course.lessons[0]
const setCourse = update => { course = update(course) }
${pick('  const patchLesson: PatchLesson', '  function updateTaskPhoto')}
const onPatchLesson = patchLesson
const uploadLessonFile = () => new Promise(resolve => { releaseUpload=resolve })
const optimizePhoto = () => new Promise(resolve => { releasePhoto=resolve })
const confirmDialog = () => new Promise(resolve => { confirmRemoval=resolve })
let releaseUpload, releasePhoto, confirmRemoval
const busySlot = null, setBusySlot=()=>{}, setSlotErr=()=>{}, setHwTab=()=>{}, t=x=>x
const withSlotFiles = (files, slot, add) => ({...files,[slot]:add})
const appendTheoryImage = (theory, images, src) => ({theory:theory+' plus image',images:[...images,src]})
const placeLast = text=>text, insertAt={current:null}, MAIN_HW='main'
${pick('  async function applyFiles(', '\n  // Снимаем файл')}
${pick('  function add(file: File)', '\n  /**\n   * 3D-модель')}
${pick('  async function removeExtra(', '\n  const btnBase:')}
return {applyFiles,add,removeExtra,patchLesson,get:()=>course.lessons[0],
 upload: value=>releaseUpload(value), photo:value=>releasePhoto(value), confirm:()=>confirmRemoval(true)}
`
const { outputText } = ts.transpileModule(fixture, {compilerOptions:{target:ts.ScriptTarget.ES2022}})
const state = new Function(outputText)()
const removal = state.removeExtra(state.get().extraHw[1], 'Extra')
const upload = state.applyFiles('materials', [{}])
state.add({})
state.patchLesson('a', current => ({
  ...current, title:'After', theory:'New theory',
  extraHw: current.extraHw.map(extra => extra.id === 'keep' ? { ...extra,tasks:[{id:'task',image:'task-image'}] } : extra),
}))
state.upload('material')
await upload
state.photo('image')
await Promise.resolve()
state.confirm()
await removal
assert.equal(state.get().title, 'After')
assert.equal(state.get().theory, 'New theory plus image')
assert.deepEqual(state.get().theoryImages, ['image'])
assert.deepEqual(state.get().files, {materials:['material']})
assert.deepEqual(state.get().extraHw, [{id:'keep',tasks:[{id:'task',image:'task-image'}]}])
console.log('PASS late uploads and homework confirmation preserve edits made while pending')
