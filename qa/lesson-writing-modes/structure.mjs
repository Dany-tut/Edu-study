import assert from 'node:assert/strict'
import {Schema} from '@tiptap/pm/model'
import {EditorState,AllSelection} from '@tiptap/pm/state'
import {history,undo} from '@tiptap/pm/history'
import {createStructurePlugin,structureKey,hiddenSectionRanges} from '../../src/components/teacher/konspektRich/konspektStructure'
const schema=new Schema({nodes:{doc:{content:'kTop+'},kGeneric:{group:'kTop',content:'(kHeading|kText)+'},kHeading:{attrs:{level:{default:2}},content:'text*'},kText:{content:'text*'},kFigure:{group:'kTop',atom:true},text:{group:'inline'}}})
const h=(text,level=2)=>schema.node('kHeading',{level},schema.text(text)),p=text=>schema.node('kText',null,schema.text(text)),g=children=>schema.node('kGeneric',null,children)
const plugin=createStructurePlugin({publish:()=>{},icon:()=>null,label:()=>'',summary:()=>''})
let state=EditorState.create({schema,doc:schema.node('doc',null,[g([h('A'),p('BodyA'),h('Same',3),p('SubA')]),schema.node('kFigure'),g([h('B'),p('BodyB'),h('Same',3),p('SubB')])]),plugins:[plugin]})
const doc=state.doc,source=JSON.stringify(doc.toJSON()),snapshot=structureKey.getState(state)
assert.equal(snapshot.headings.length,4);assert.equal(new Set(snapshot.headings.map(h=>h.id)).size,4);assert.equal(snapshot.headings[1].parent,snapshot.headings[0].id);assert.equal(snapshot.headings[3].parent,snapshot.headings[2].id)
state=state.apply(state.tr.setMeta(structureKey,{toggle:snapshot.headings[0].id}));assert.strictEqual(state.doc,doc);assert.equal(JSON.stringify(state.doc.toJSON()),source);let ranges=hiddenSectionRanges(structureKey.getState(state));assert.equal(ranges.length,1);assert.equal(ranges[0].to,snapshot.headings[2].pos);assert(ranges[0].from<snapshot.headings[1].pos)
const decorations=plugin.props.decorations(state);assert(decorations.find().some(d=>d.type.attrs?.class==='kx-section-hidden'))
const oldId=snapshot.headings[0].id;state=state.apply(state.tr.insertText('renamed ',snapshot.headings[0].pos+1));assert.equal(structureKey.getState(state).headings[0].id,oldId);assert(structureKey.getState(state).collapsed.has(oldId))
state=state.apply(state.tr.setMeta(structureKey,{reveal:snapshot.headings[1].id}));assert.equal(hiddenSectionRanges(structureKey.getState(state)).length,0)
state=state.apply(state.tr.setMeta(structureKey,{all:true}));assert.equal(hiddenSectionRanges(structureKey.getState(state)).length,2)
state=state.apply(state.tr.setMeta(structureKey,{all:false}));assert.equal(hiddenSectionRanges(structureKey.getState(state)).length,0)
const folded=state.apply(state.tr.setMeta(structureKey,{all:true}));const revealed=folded.applyTransaction(folded.tr.setSelection(new AllSelection(folded.doc))).state;assert.equal(structureKey.getState(revealed).collapsed.size,0);assert.strictEqual(revealed.doc,folded.doc)
const large=EditorState.create({schema,doc:schema.node('doc',null,Array.from({length:1000},(_,i)=>g([h('Heading '+i),p('Body '+i)]))),plugins:[createStructurePlugin({publish:()=>{},icon:()=>null,label:()=>'',summary:()=>''})]})
const largeFolded=large.apply(large.tr.setMeta(structureKey,{all:true}));assert.equal(structureKey.getState(largeFolded).headings.length,1000);assert.equal(hiddenSectionRanges(structureKey.getState(largeFolded)).length,1000)
console.log('PASS structure: same-block/cross-block H2/H3, duplicate titles, media range, UI doc identity, rename mapping, nested reveal, fold-all, 1000 headings')

let edited=EditorState.create({schema,doc,plugins:[history(),createStructurePlugin({publish:()=>{},icon:()=>null,label:()=>'',summary:()=>''})]});const original=structureKey.getState(edited);edited=edited.apply(edited.tr.setMeta(structureKey,{toggle:original.headings[1].id}).setMeta('addToHistory',false));const target=original.headings[1];edited=edited.apply(edited.tr.delete(target.pos,target.pos+target.size));assert.equal(structureKey.getState(edited).headings.length,3);assert(!structureKey.getState(edited).collapsed.has(target.id));assert(undo(edited,tr=>{edited=edited.apply(tr)}));assert.equal(JSON.stringify(edited.doc.toJSON()),source);assert.equal(structureKey.getState(edited).headings.length,4);assert.equal(structureKey.getState(edited).headings[2].id,original.headings[2].id);console.log('PASS delete/undo heading: exact document and unaffected sibling identity, no stale folded IDs')
