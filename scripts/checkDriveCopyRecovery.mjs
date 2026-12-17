// Run the editor's actual save paths against a deterministic, read-only fixture.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { recordingCopy, recordingRemux, copiedSource, followCourseCopy, rebindDraftRecordings, singleCopyCandidate } from '../src/lib/recordingCopy.ts'
import { baselineCanDriveDelta } from '../src/lib/courseConfirmedBaseline.ts'
import { buildWholeWitnessChapterArgs } from '../src/lib/courseChapterWriteArgs.ts'
import { advanceConfirmedChapter, prepareConfirmedChapterDispatch } from '../src/lib/courseChapterConfirmed.ts'
import { enqueueChapterSave } from '../src/lib/chapterSaveQueue.ts'
import { rebaseChapterLessons } from '../src/lib/chapterVariants.ts'
import { courseContentSnapshot } from '../src/lib/courseContentDelta.ts'
import { prepareFullPreservedSnapshot } from '../src/lib/courseFullPreservation.ts'
import { isDriveFileLink } from '../src/lib/videoSource.ts'
import { openCourseRecovery, rebaseCourseAfterVideoUpdate, applyCourseDraftIntent, courseDraftIntent } from '../src/lib/courseDraftRecovery.ts'

const page = readFileSync('src/pages/teacher/TeacherCourseEditorPage.tsx', 'utf8')
function extract(start, end) {
  const from = page.indexOf(start), to = page.indexOf(end, from)
  assert.ok(from !== -1 && to > from)
  return stripTypeScriptTypes(page.slice(from, to))
}
const chapterCode = extract('  async function confirmedRecordingCopy(', '  function syncAccessToSupabase(')
const fullCode = extract('    async function resolveSaveConflict(', '    let courseDbId: string | undefined')
const ownerId = '00000000-0000-4000-8000-000000000001', courseId = '00000000-0000-4000-8000-000000000002'
const scope = { ownerId, authEpoch: 1 }, shortId = 'course', lesson = 'lesson-a'
const id = '00000000-0000-4000-8000-000000000003'
const drive = 'https://drive.google.com/file/d/sample-drive-id/view'
const media = 'https://pub-7fc0bdb31ef8477cb024b613af34e1d8.r2.dev/rec/copy.mp4'
const receipt = {lesson_short_id:lesson,kind:'single',status:'applied',expected_old_url:drive,media_url:media}
const copy = recordingCopy(receipt, lesson, drive)
assert.deepEqual(copy, {lesson,from:drive,to:media})
assert.deepEqual(recordingCopy(receipt, lesson, media), copy)
for (const patch of [{kind:'folder'}, {lesson_short_id:'b'}, {status:'copying'}, {media_url:null}]) {
  assert.equal(recordingCopy({...receipt,...patch},lesson,drive), null)
}
assert.equal(recordingCopy(receipt,lesson,drive+'-different'),null)
const stamp = n => '2026-12-16T12:37:0'+n+'.000001Z'
const slides = [{ seconds:0,time:'00:00',label:'Corrected',originalTitle:'Original' }]
const chapters = { active:'slides', source:drive,revision:7,text:[],slides }
const speech = {source:drive,segments:[{start:0,end:2,text:'Corrected words'}],forStudents:true}
function snapshot(n,url) {
  const row = { id,short_id:lesson,module_id:null,title:'A',youtube_url:url,timecodes:[],content:{} }
  return { source:'matched-load',courseId,ownerId,courseShortId:shortId, stamp:stamp(n),
    token:{scope,courseShortId:shortId},modules:[],lessons:[{id,shortId:lesson,moduleId:null,updatedAt:stamp(n)}],
    serialized:{course:{title:'Course'},modules:[],lessons:[row],rawLessons:{[lesson]:row}} }
}
const before = snapshot(1,drive), after = snapshot(2,media)
assert.deepEqual(singleCopyCandidate(before,after),{id,shortId:lesson,from:drive,to:media})
for (const mutate of [
  b=>b.serialized.lessons[0].title='Changed',
  b=>b.serialized.lessons[0].timecodes=slides,
  b=>b.serialized.course.title='Other edit',
  b=>b.ownerId='Other',
  b=>b.lessons[0].id='Other',
  b=>b.token.scope.authEpoch++,
]) {
  const other = structuredClone(after)
  mutate(other)
  assert.equal(singleCopyCandidate(before,other),null)
}
const editor = { id:shortId,dbCourseId:shortId,serverStamp:before.stamp,lessons:[{id:lesson,videoUrl:drive}],modules:[] }
const fresh = { ...editor,serverStamp:after.stamp,lessons:[{id:lesson,videoUrl:media}] }
const withSpeech = { ...editor, lessons:[{id:lesson,videoUrl:drive,transcript:speech,chapterVariants:chapters,timecodes:slides}] }
assert.equal(followCourseCopy({...editor,lessons:[{id:lesson,videoUrl:'other'}]},copy),null)
async function run({full=false,missing=false,secondConflict=false,late=false}={}) {
  const local = full ? withSpeech : editor
  const live = {current:local}, confirmedChapters = {current:new Map()}, confirmedContent = {current:before}
  const calls=[], conflicts=[]
  const env = {
    confirmedContent, confirmedChapters, verifiedCopy:{}, draftSource:{current:editor}, freshEditor:{current:editor},
    recoveryBlocked:{current:false}, latestCourse:live, baselineStamp:{current:before.stamp}, readScope:{current:scope},
    latestSnapshot:{}, draftSeq:{current:1}, unsaved:{current:false}, chapterProjection:{current:new WeakSet()},
    shortId, c:local, edited:local, rebaseSource:local, editorOwner:ownerId, courseEditorOwner:()=>ownerId,
    publicationPending:false,lessonShortIdById:{[lesson]:lesson}, saveChain:{current:Promise.resolve()},
    singleCopyCandidate,followCourseCopy,copiedSource,baselineCanDriveDelta,enqueueChapterSave,rebaseChapterLessons,
    rebaseCourseAfterVideoUpdate,applyCourseDraftIntent,courseDraftIntent,buildWholeWitnessChapterArgs,
    prepareConfirmedChapterDispatch,advanceConfirmedChapter,isDriveFileLink,
    readVideoRefresh:async()=>({baseline:after,fresh}),
    verifyRecordingCopy:async(uuid,ref,from,to)=>{
      assert.deepEqual([uuid,ref,from,to],[id,lesson,drive,media])
      if(late) live.current={...local,title:'Later'}
      return missing?null:copy
    },
    reconcileCourse:fn=>{live.current=fn(live.current)},setCourse:fn=>{live.current=fn(live.current)},
    rebaseChapters:course=>({...course,lessons:rebaseChapterLessons(course.lessons,confirmedChapters.current)}),
    trackEvent:()=>{},courseSaveReason:()=> 'conflict',setConflict:v=>conflicts.push(v),buildConflict:async()=>true,
    syncCourseNow:async next=>{calls.push(next);return true},
    supabase:{rpc:async(name,args)=>{
      calls.push(args)
      assert.equal(name,'save_course_chapters_whole')
      if(calls.length===1||secondConflict)return {error:{code:'PT409',message:'ISKRA_COURSE_CONFLICT:'+stamp(2)}}
      const {timecodes,chapter_variants}=args.p_chapter_payload
      const row={id,short_id:lesson,updated_at:stamp(3)}
      return {data:{course_id:courseId,full_snapshot_confirmed:true,stamp:stamp(3),module_witness:[],
        lesson_witness:[{...row,module_id:null}],applied_chapters:{...row,youtube_url:media,timecodes,chapter_variants}}}
    }}
  }
  const handlers = Function(...Object.keys(env),chapterCode+'\n'+fullCode+'\nreturn {saveChaptersOnly,resolveSaveConflict}')(...Object.values(env))
  const result = full ? handlers.resolveSaveConflict(stamp(2),'PT409') : handlers.saveChaptersOnly(lesson,chapters)
  if (missing || secondConflict) {
    if(full) assert.equal(await result,false)
    else await assert.rejects(result,/conflict/)
    assert.equal(conflicts.length,1)
    if (!full) {
      assert.equal(conflicts[0].pendingChapters.lessonId,lesson)
      assert.deepEqual(conflicts[0].pendingChapters.value.slides,slides)
      assert.equal(live.current.lessons[0].chapterVariants,undefined)
    }
    assert.equal(calls.length,full?0:secondConflict?2:1)
  } else if (late) {
    assert.equal(await result,false)
    assert.equal(live.current.title,'Later')
    assert.equal(confirmedContent.current,before)
  } else {
    assert.equal(await result,true)
    assert.equal(conflicts.length,0)
    if (full) {
      assert.equal(calls.length,1)
      assert.deepEqual(calls[0].lessons[0].transcript,{...speech,source:media})
      const modules = [{id:'00000000-0000-4000-8000-000000000004',label:'Module',lessonIds:[lesson]}]
      const project = c => courseContentSnapshot({...c,modules,lessons:[{...c.lessons[0],persistedShortId:lesson,title:'Lesson'}]},after.lessons)
      const saved = project(fresh)
      saved.rawLessons = {[lesson]:structuredClone(saved.lessons[0])}
      const full = prepareFullPreservedSnapshot({...after,serialized:saved,modules:saved.modules},project(calls[0]),scope)
      assert.ok(full)
      const row = full.snapshot.lessons[0]
      assert.deepEqual(row.content.transcript,{...speech,source:media})
      assert.deepEqual(row.chapter_variants,{...chapters,source:media})
      assert.equal(row.timecodes[0].label,slides[0].label)
    } else {
      assert.deepEqual(calls.map(c=>[c.p_baseline,c.p_chapter_payload.source]),[[stamp(1),drive],[stamp(2),media]])
      assert.equal(confirmedContent.current.stamp,stamp(3))
    }
    assert.deepEqual(live.current.lessons[0].chapterVariants,{...chapters,source:media})
    assert.equal(live.current.lessons[0].videoUrl,media)
    assert.deepEqual(env.verifiedCopy.current,copy)
  }
}
for(const full of [false,true]) {
  await run({full}); await run({full,missing:true}); await run({full,late:true})
}
await run({secondConflict:true})
console.log('PASS Drive import: single verified 409 retry, exact chapter ACK, speech, stale responses, missing proof and genuine conflicts')

// With an unrelated remote change the editor must open review. After “keep
// mine”, verify the precise URL pair before projecting the local recording.
const reviewCode = extract('  async function applyReviewedConflict(', '  // ── Записи курса')
for (const mode of ['valid', 'unverified', 'late', 'replaced', 'chapters']) {
  const review = {scope,stamp:after.stamp}, conflict = {current:review}
  if(mode==='chapters') review.pendingChapters={lessonId:lesson,value:chapters}
  const remote = {...fresh, description:'Remote edit'}
  if(mode==='replaced') remote.lessons=[{...remote.lessons[0],videoUrl:'https://example.org/another.mp4'}]
  let written, failed
  const env = {
    t:s=>s,readScope:{current:scope},latestCourse:{current:mode==='chapters'?editor:withSpeech},rebaseChapterLessons,liveConflict:conflict,reviewRead:{current:null},
    saveChain:{current:Promise.resolve()},readSequence:{current:1},setApplyingReview:()=>{},heavyCourseFields:'',
    loadCourseEditorMetadata:async()=>({}),supabase:{from:()=>({select:()=>({eq:()=>({abortSignal:()=>({single:async()=>({data:{}})})})})})},
    matchedEditorRead:()=>({baseline:after,fresh:remote}),editorMetadataRead:()=>({}),stampKey:s=>s,
    applyCourseDraftIntent,courseDraftIntent,followCourseCopy,rebindDraftRecordings,verifiedCopy:{},draftSource:{current:editor},
    verifyRecordingCopy:async(uuid,ref,from,to)=>{
      assert.deepEqual([uuid,ref,from],[id,lesson,drive])
      if(mode==='late') env.latestCourse.current={...withSpeech,title:'newer edit'}
      return mode==='unverified'||to!==media?null:copy
    },
    confirmedContent:{current:before},freshEditor:{},recovering:{},recoveryBlocked:{},reviewedContentOverwrite:{},baselineStamp:{},
    confirmedChapters:{current:new Map()},reconcileCourse:()=>{},writeDraft:()=>{},draftKey:'x',persistedSnapshot:v=>v,
    setConflict:v=>{conflict.current=v},runAutosave:async v=>{written=v;return true},
    classifyCourseSaveFailure:e=>{assert.equal(e.code,'ISKRA_DATA_PRESERVATION');return 'preservation'},
    failureDetail:{},noteSaveFailure:message=>{failed=message},
  }
  const applyReview = Function(...Object.keys(env),reviewCode+'\nreturn applyReviewedConflict')(...Object.values(env))
  const valid = mode==='valid' || mode==='chapters'
  assert.equal(await applyReview(review),valid)
  if (valid) {
    assert.equal(written.description,'Remote edit')
    assert.deepEqual(written.lessons[0].transcript,mode==='chapters'?undefined:{...speech,source:media})
    assert.deepEqual(written.lessons[0].timecodes,slides)
    assert.deepEqual(written.lessons[0].chapterVariants,{...chapters,source:media})
    assert.deepEqual(env.verifiedCopy.current,copy)
  } else {
    assert.ok(failed)
    assert.equal(written,undefined)
    assert.equal(env.confirmedContent.current,before)
    assert.equal(env.latestCourse.current.lessons[0].transcript,speech)
  }
}
console.log('PASS keep mine: edited speech, chapter labels and a concurrent description survive, unverified/late changes blocked')
const stored = JSON.parse(JSON.stringify({...withSpeech,editorRecovery:{revision:2,intent:courseDraftIntent(editor,withSpeech)}}))
const opened = openCourseRecovery(fresh,stored)
const merged = applyCourseDraftIntent(fresh,opened.course,opened.recoveryIntent)
assert.equal(merged.lessons[0].videoUrl,media)
assert.equal(merged.lessons[0].transcript.source,drive)
const restored = await rebindDraftRecordings(opened.course,merged,after,async()=>copy)
assert.equal(restored.course.lessons[0].transcript.source,media)
assert.deepEqual(restored.course.lessons[0].transcript.segments,speech.segments)
assert.deepEqual(restored.course.lessons[0].chapterVariants,{...chapters,source:media})
assert.equal(await rebindDraftRecordings(opened.course,merged,after,async()=>null),null)
assert.equal(await rebindDraftRecordings(opened.course,merged,after,async()=>({...copy,lesson:'other'})),null)
assert.equal(stored.lessons[0].transcript.source,drive)
console.log('PASS reloaded course draft retains recognition and corrections, unknown recording remains recoverable')

// The previous and corrected MP4 contain the same audio/video packets.
const corrected=media.replace('copy.mp4','indexed.mp4')
const proof={kind:'single',status:'applied',media_url:corrected,
  media_meta:{remux_equivalence:{from:media,to:corrected,sha256:'a'.repeat(64)}}}
const repaired=recordingRemux(proof,lesson,media,corrected)
assert.deepEqual(repaired,{lesson,from:media,to:corrected})
assert.equal(recordingRemux({...proof,status:'copying'},lesson,media,corrected),null)
assert.equal(recordingRemux({...proof,media_meta:{}},lesson,media,corrected),null)
assert.equal(recordingRemux(proof,lesson,media,corrected+'-different'),null)

const staleR2={...editor,lessons:[{id:lesson,videoUrl:media,transcript:{...speech,source:media},
  chapterVariants:{...chapters,source:media},timecodes:slides}]}
const freshR2={...fresh,lessons:[{id:lesson,videoUrl:corrected,title:'Server title'}]}
const draftIntent=courseDraftIntent({...editor,lessons:[{id:lesson,videoUrl:media}]},staleR2)
const withIntent=applyCourseDraftIntent(freshR2,staleR2,draftIntent)
const verified=await rebindDraftRecordings(staleR2,withIntent,snapshot(2,corrected),async()=>repaired)
assert.equal(verified.course.lessons[0].transcript.source,corrected)
assert.equal(verified.course.lessons[0].chapterVariants.source,corrected)
assert.equal(verified.course.lessons[0].timecodes[0].label,'Corrected')
assert.equal(verified.course.lessons[0].title,'Server title')
assert.equal(await rebindDraftRecordings(staleR2,withIntent,snapshot(2,corrected),async()=>null),null)

const retryCode=extract('  async function refreshBlockedDraft(', '  async function confirmedRecordingCopy(')
async function retryRecovery({late=false,pairReady=true,proofReady=true}={}) {
  const local={...staleR2,lessons:[{...staleR2.lessons[0],title:'Typed after the failure'}]}
  const latestCourse={current:local},retryingRecovery={current:null},recoveryBlocked={current:true},
    recoveryReadRequired={current:true}
  let adopted=null
  const env={retryingRecovery,recoveryBlocked,recoveryReadRequired,latestCourse,draftSeq:{current:3},
    readScope:{current:scope},recoveryStart:{current:staleR2},liveConflict:{current:null},
    courseEditorOwner:()=>ownerId,editorOwner:ownerId,saveChain:{current:Promise.resolve()},
    readVideoRefresh:async()=>pairReady?{fresh:freshR2,baseline:snapshot(2,corrected)}:null,
    draftSource:{current:null},recoveryIntent:draftIntent,courseDraftIntent,applyCourseDraftIntent,rebindDraftRecordings,
    verifyRecordingCopy:async()=>{if(late)latestCourse.current={...local,title:'Typed during verification'};return proofReady?repaired:null},
    adoptVideoRefresh:(_pair,c)=>adopted=c,
  }
  const retry=Function(...Object.keys(env),retryCode+'\nreturn refreshBlockedDraft')(...Object.values(env))
  const result=await retry(local,shortId)
  if(late||!pairReady||!proofReady){assert.equal(result,null);assert.equal(adopted,null);assert.equal(recoveryBlocked.current,true)}
  else{
    assert.equal(adopted.lessons[0].title,'Typed after the failure')
    assert.equal(adopted.lessons[0].transcript.source,corrected)
    assert.equal(adopted.lessons[0].chapterVariants.source,corrected)
    assert.equal(recoveryReadRequired.current,false)
  }
}
await retryRecovery()
await retryRecovery({late:true})
await retryRecovery({pairReady:false})
await retryRecovery({proofReady:false})
console.log('PASS re-read after preservation stop; lossless remux carries chapters and transcript; missing proof and late edits stay local')
