import assert from 'node:assert/strict'
import {homeworkNavigationGroups} from '../../src/components/HomeworkStudyNavigation'
const items=Array.from({length:60},(_,i)=>({id:'q-'+i,label:'Same title',answered:false}))
assert.deepEqual(homeworkNavigationGroups([],[],String),[])
assert.equal(homeworkNavigationGroups(items.slice(0,1),[],String)[0].title,undefined)
const groups=homeworkNavigationGroups(items,[0,5,13,20,40],n=>'Part '+n)
assert.deepEqual(groups.flatMap(g=>g.items.map(q=>q.id)),items.map(q=>q.id))
assert.deepEqual(groups.map(g=>g.items[0].id),['q-0','q-5','q-13','q-20','q-40'])
assert.equal(new Set(groups.flatMap(g=>g.items.map(q=>q.id))).size,60)
console.log('PASS empty/single/60 same-label IDs and authored boundary mapping; no duplication')
