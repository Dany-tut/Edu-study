// Runs against an isolated in-memory PostgreSQL, never the linked project.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
try {
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql as $$select case when current_setting('fixture.staff',true)='true' then '11111111-1111-1111-1111-111111111111'::uuid end$$;
 create function public.mfa_ok() returns boolean language sql as $$select coalesce(current_setting('fixture.mfa',true),'true')='true'$$;
 create function public.is_staff() returns boolean language sql as $$select coalesce(current_setting('fixture.staff',true),'false')='true'$$;
 create table public.custom_diag_tests(id text primary key,label text not null,accent text,icon_key text,subject text);
 create table public.diag_questions(id text primary key, subject text, section text, text text, options jsonb, correct int, payload jsonb, position int);
 create table fixture_write_count(n int); insert into fixture_write_count values(0);
 create function count_fixture_write() returns trigger language plpgsql as $$begin update public.fixture_write_count set n=n+1; return new; end$$;
 create trigger fixture_write after update on diag_questions for each row execute function count_fixture_write();
 create table public.diag_results(id uuid default gen_random_uuid(),owner_token text,name text,subject text,results jsonb,answers jsonb,linked_student_id uuid,student_id uuid,assignment_id uuid,score_pct int,answered int,total int,completed boolean default false);
 create unique index diag_owner_token on public.diag_results(owner_token) where owner_token is not null;
 create table public.test_assignments(id uuid primary key,subject text,assign_type text,student_ids uuid[],group_ids uuid[]);
 create table public.students(id uuid primary key,group_id uuid,test_score int,trial_score int);
 create function public.my_student_ids() returns uuid[] language sql as $$select '{}'::uuid[]$$;
 create function public.diag_correct_label(q public.diag_questions) returns text language sql immutable as $$select q.options->>q.correct$$;
 `)
 const legacy = await fs.readFile('supabase/migrations/0111_diag_server_grading.sql','utf8')
 const start = legacy.indexOf('create or replace function public.diag_norm_term')
 await db.exec(legacy.slice(start,legacy.indexOf('$$;',start)+3))
 await db.exec(`insert into diag_questions values('legacy','old','A','Legacy','["wrong","right"]',1,'{"future":{"keep":true}}',0)`)
 await db.exec(await fs.readFile('supabase/migrations/20261130064955_canonical_task_grading.sql','utf8'))
 assert.deepEqual((await db.query(`select payload from diag_questions where id='legacy'`)).rows[0].payload,{future:{keep:true}})
 const privileges=(await db.query(`select has_function_privilege('anon','public.record_diag_task_checks(text,jsonb)','execute') as anon,has_function_privilege('service_role','public.record_diag_task_checks(text,jsonb)','execute') as service`)).rows[0]
 assert.deepEqual(privileges,{anon:false,service:true})
 const task={id:'numeric',type:'numeric',label:'Число',isHard:false,question:'Mass',answer:'69.94',numTolerance:.1}
 const answer=JSON.stringify({v:'task-1',revision:'fixture',value:'70.0 г'})
 await db.query(`insert into diag_questions values('numeric','canonical','A','Mass','[]',0,$1,0)`,[JSON.stringify({task})])
 const publicRow=(await db.query(`select * from get_diag_questions('canonical')`)).rows[0]
 assert.deepEqual(publicRow.payload.task,{publicView:true})
 const save=async(token,subject,answers,complete=true)=>(await db.query(`select public.save_diag_progress($1,'Fixture',$2,null,$3,null,null,null,null,null,$4) as value`,[token,subject,JSON.stringify(answers),complete])).rows[0].value
 await assert.rejects(()=>save('fixture-before-check','canonical',{numeric:answer}),/Answer has not been checked/)
 await db.query(`select record_diag_task_checks('canonical',$1)`,[JSON.stringify([{id:'numeric',task,answer,auto:true,correct:true}])])
 const clientExtra=JSON.stringify({v:'task-1',value:'ungraded',_server:{automatic:false}})
 const correct=await save('fixture-correct-answer','canonical',{numeric:answer,clientExtra})
 const extras=(await db.query(`select answers->>'clientExtra' as extra from diag_results where owner_token='fixture-correct-answer'`)).rows[0]
 assert.deepEqual(JSON.parse(extras.extra),{v:'task-1',value:'ungraded'},'only the server supplies review state')
 assert.equal(correct.score_pct,100)
 assert.equal(correct.completed,true)
 const retry=await save('fixture-correct-answer','canonical',{numeric:'tampered'})
 assert.equal(retry.score_pct,100,'completed attempt must be immutable')
 const manual={id:'manual',type:'imageDescribe',label:'Описание',isHard:false,question:'Describe'}
 const manualAnswer=JSON.stringify({v:'task-1',value:'A cat'})
 await db.query(`insert into diag_questions values('manual','manual','A','Describe','[]',0,$1,0)`,[JSON.stringify({task:manual})])
 await db.query(`select record_diag_task_checks('manual',$1)`,[JSON.stringify([{id:'manual',task:manual,answer:manualAnswer,auto:false,correct:false}])])
 const pending=await save('fixture-manual-review','manual',{manual:manualAnswer})
 assert.equal(pending.review_required,true)
 assert.equal(pending.score_pct,null)
 const manualId=(await db.query(`select id from diag_results where owner_token='fixture-manual-review'`)).rows[0].id
 await assert.rejects(()=>db.query(`select review_diag_task_answer($1,'manual',true)`,[manualId]),/Teacher access required/)
 await db.exec(`set fixture.staff='true'`)
 const reviewed=(await db.query(`select review_diag_task_answer($1,'manual',true) as value`,[manualId])).rows[0].value
 assert.equal(reviewed.score_pct,100)
 assert.equal(JSON.parse(reviewed.answers.manual)._server.reviews.length,1)
 const revised=(await db.query(`select review_diag_task_answer($1,'manual',false) as value`,[manualId])).rows[0].value
 assert.equal(revised.score_pct,0)
 assert.equal(JSON.parse(revised.answers.manual)._server.reviews.length,2)
 assert.equal((await save('fixture-manual-review','manual',{manual:manualAnswer})).score_pct,0,'student retry must not overwrite teacher review')
 const old=await save('fixture-old-choice','old',{legacy:1})
 assert.equal(old.score_pct,100)
 const changed={...task,answer:'71'}
 await db.query(`update diag_questions set payload=$1 where id='numeric'`,[JSON.stringify({task:changed})])
 assert.equal((await save('fixture-correct-answer','canonical',{numeric:answer})).score_pct,100,'teacher edit must not regrade completed snapshot')
 await assert.rejects(()=>save('fixture-stale-answer','canonical',{numeric:answer}),/Answer has not been checked/)
 await assert.rejects(()=>db.query(`select record_diag_task_checks('canonical',$1)`,[JSON.stringify([{id:'numeric',task,answer,auto:true,correct:true}])]),/Task changed/)
 const load=async(subject)=>(await db.query(`select load_diag_authoring($1) as value`,[subject])).rows[0].value
 const write=async(subject,questions,version,metadata=null)=>(await db.query(`select save_diag_authoring($1,$2,$3,$4) as value`,[subject,JSON.stringify(questions),version,metadata && JSON.stringify(metadata)])).rows[0].value
 const before=await load('old')
 const authored=[{id:'legacy',section:'A',text:'Updated',options:['a','b'],correct:1,future:{keep:true},task:{...task,id:'legacy'}}]
 await assert.rejects(()=>db.query(`select save_diag_authoring('old',null,$1,null)`,[before.version]),/Invalid test/)
 assert.equal((await load('old')).version,before.version,'SQL NULL must never clear questions')
 await assert.rejects(()=>write('old',null,before.version),/Invalid test/)
 await assert.rejects(()=>write('old',[{...authored[0],id:''}],before.version),/Missing question ID/)
 await assert.rejects(()=>write('old',[{id:'legacy',text:'Partial'}],before.version),/Incomplete question/)
 assert.equal((await load('old')).version,before.version,'invalid input must preserve the whole test')
 const after=await write('old',authored,before.version)
 assert.notEqual(after.version,before.version)
 assert.deepEqual(after.questions[0].payload.future,{keep:true})
 const countBefore=(await db.query('select n from fixture_write_count')).rows[0].n
 const compact=authored.map(({future,...question})=>question)
 const merged=await write('old',compact,after.version)
 assert.deepEqual(merged.questions[0].payload.future,{keep:true},'absent extension metadata must not erase loaded fields')
 assert.equal((await db.query('select n from fixture_write_count')).rows[0].n,countBefore,'saving identical content must not rewrite unchanged user rows')
 await assert.rejects(()=>write('old',[],before.version),/Test changed/)
 assert.equal((await load('old')).questions.length,1,'stale writer must not delete rows')
 await assert.rejects(()=>write('new',[...authored],null,{label:'New'}),/another test/)
 assert.equal((await db.query(`select * from custom_diag_tests where id='new'`)).rows.length,0)
 await assert.rejects(()=>write('old',[{...authored[0],correct:'invalid'}],after.version,{label:'Partial'}))
 assert.equal((await load('old')).version,after.version,'failed question save must rollback metadata and questions')
 assert.equal((await db.query(`select * from custom_diag_tests where id='old'`)).rows.length,0)
 const meta = {label:'Fixture test',accent:'test',icon_key:'book',subject:'old'}
 const withMeta = await write('old',compact,after.version,meta)
 assert.notEqual(withMeta.version,after.version,'Metadata is part of the authoring version')
 await assert.rejects(()=>write('old',compact,after.version,{...meta,label:'Stale'}),/Test changed/)
 await assert.rejects(()=>write('old',compact,null,meta),/Test changed/)
 assert.equal((await load('old')).metadata.label,meta.label)
 await db.exec(`set fixture.mfa='false'`)
 await assert.rejects(()=>load('old'),/Teacher access required/)
 await assert.rejects(()=>write('old',compact,withMeta.version),/Teacher access required/)
 await assert.rejects(()=>db.query(`select review_diag_task_answer(gen_random_uuid(),'fixture',true)`),/Teacher access required/)
 await db.exec(`set fixture.mfa='true';set fixture.staff='false'`)
 await assert.rejects(()=>load('old'),/Teacher access required/)
 console.log('Isolated PostgreSQL: migration, grants, no key disclosure, server attestation, manual review, immutable submission, legacy grading and stale-task rejection passed.')
} finally { await db.close() }
