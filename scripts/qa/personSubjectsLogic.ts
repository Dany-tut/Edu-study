import assert from 'node:assert/strict'
import { studentPeople, personRosterRows, studentGoalLabel } from '../../src/lib/studentPersonRoster'
import { journalSubjectSlots, journalPersonRows } from '../../src/lib/journalSubjectScope'
import type { Student, Group } from '../../src/data/teacherMockData'
import type { CourseJournalData } from '../../src/lib/courseJournal'
import type { WorkSlot } from '../../src/components/teacher/journalStand/studentWorks'
const base: Student = {id:'a',personId:'p',groupId:'chem',name:'Тимур',phone:'',startedAt:'',lastVisit:'',hwScore:20,testScore:30,trialScore:null,desiredScore:30,attendance:100,subjects:['Химия']}
const groups = [{id:'chem',subject:'Химия',level:'ОГЭ'}, {id:'bio',subject:'Биология',level:'ЕГЭ'}] as Group[]
const people=studentPeople([base,{...base,id:'b',groupId:'bio',subject:'Биология',subjects:['Биология'],desiredScore:90},{...base,id:'c',personId:'other'}],groups)
assert.equal(people.length,2,'Namesakes must remain separate')
assert.equal(people[0].cards.length,2)
assert.deepEqual(people[0].directions.map(d=>[d.subject,d.level,d.desiredScore]),[['Химия','ОГЭ',30],['Биология','ЕГЭ',90]])
assert.equal(personRosterRows(people,'Биология')[0].id,'b')
assert.equal(personRosterRows(people,'Биология').length,1)
assert.equal(personRosterRows(people).length,2)
assert.deepEqual(people[0].cards.map(c=>c.id),['a','b'],'Underlying IDs are not rewritten')
const unassigned=studentPeople([{...base,groupId:'',subjects:['Химия','Биология'],desiredScore:80}],[])[0]
assert.equal(unassigned.directions.length,2)
assert.ok(unassigned.directions.every(d=>d.level===''&&d.desiredScore===null),'Do not turn one ambiguous legacy score into two goals')
assert.equal(studentGoalLabel('ОГЭ'),'Желаемый балл ОГЭ')
assert.equal(studentGoalLabel('ЕГЭ'),'Желаемый балл ЕГЭ')
assert.equal(studentGoalLabel(''),'Желаемый балл')
const data={courses:[{id:'c',subject:'Химия'},{id:'b',subject:'Биология'}],groups,events:[]} as unknown as CourseJournalData
const slots=[{ref:'chem',course:'c'},{ref:'bio',course:'b'},{ref:'outside',course:'outside',lesson:{events:[{id:'one',subject:'Химия'},{id:'two',subject:'Биология'}]}}] as unknown as WorkSlot[]
const chemistry=journalSubjectSlots(data,slots,'Химия')
assert.deepEqual(chemistry.map(s=>s.ref),['chem','outside'])
assert.deepEqual(chemistry[1].lesson!.events.map(e=>e.id),['one'])
assert.equal(slots[2].lesson!.events.length,2,'Filter never mutates the loaded journal')
assert.equal(journalSubjectSlots(data,slots,''),slots)
console.log('PASS: person identity, namesakes, subject enrolment selection, unassigned subjects, goals, real journal cell filtering, immutability')

const chem = { id: 'gc', subject: 'Химия', level: 'ОГЭ' } as Group
const bio = { id: 'gb', subject: 'Биология', level: 'ОГЭ' } as Group
const memberships = [{ student: { ...base, id: 'sc', personId: 'p', groupId: chem.id, subject: chem.subject } }, { student: { ...base, id: 'sb', personId: 'p', groupId: bio.id, subject: bio.subject } }]
assert.deepEqual(journalPersonRows(memberships, [chem,bio], bio.id, '').entries.map(e=>e.student.id), ['sb'], 'Deduplication must not hide the second enrolment when its group is selected')
assert.deepEqual(journalPersonRows(memberships, [chem,bio], null, 'Биология').entries.map(e=>e.student.id), ['sb'])
const legacy = studentPeople([{ ...base, groupId: chem.id, subject: 'Химия' }], [{ ...chem, tracks: [{subject:'Биология',level:'ОГЭ'}] }])[0]
assert.deepEqual(legacy.directions.map(d=>d.subject), ['Химия','Биология'])
console.log('PASS: journal group boundary and legacy multi-subject directions')
