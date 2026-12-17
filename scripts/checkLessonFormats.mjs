// Проверка миграции 20261217103629_lesson_formats.sql на PGlite (без прода):
// node scripts/checkLessonFormats.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
const { PGlite } = await import(process.env.ISKRA_PGLITE_MODULE ?? '@electric-sql/pglite')
const db = new PGlite()
const rows = (q, p = []) => db.query(q, p).then(x => x.rows)
const one = async (q, p = []) => Object.values((await rows(q, p))[0])[0]
const [actor, outsider, solo, soloCard, group, groupKid, legacyCourse] = Array.from({ length: 7 }, () => randomUUID())
try {
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select current_setting('qa.actor')::uuid $$;
    create table courses(id uuid primary key default gen_random_uuid(),short_id text unique,created_by uuid,kind text default 'course',title text default '',
      created_at timestamptz default now(),updated_at timestamptz default now(),subject text default '',level text default '',description text default '',
      status text default 'draft',color text default '#B98FFF',bg text default '#EFE0FF',number_start int default 1,
      group_ids uuid[] not null default '{}',student_ids uuid[] not null default '{}');
    create table course_modules(id uuid primary key default gen_random_uuid(),course_id uuid references courses,label text default '',position int default 0);
    create table lessons(id uuid primary key default gen_random_uuid(),course_id uuid not null references courses,
      module_id uuid references course_modules,short_id text unique,title text not null default '',position int not null default 0,lesson_number int,
      kind text not null default 'lesson',scheduled_date text,scheduled_time text,scheduled_duration int,lesson_sched_manual boolean not null default false);
    create table groups(id uuid primary key,created_by uuid,name text,subject text,level text,color text,color_soft text,is_individual boolean default false);
    create table students(id uuid primary key,group_id uuid references groups,created_by uuid);
    create table course_enrollments(course_id uuid references courses,student_id text,access_mode text,created_by uuid,primary key(course_id,student_id));
    create table schedule_lessons(id uuid primary key default gen_random_uuid(),lesson_id uuid references lessons,group_id uuid references groups,
      student_id uuid references students,node_type text,date date not null,time_start text not null,time_end text not null,subject text,
      lesson_title text not null default '',lesson_number int,status text not null default 'upcoming',
      constraint schedule_lessons_group_id_date_time_start_key unique(group_id,date,time_start));
    grant usage on schema auth to authenticated;
    grant select,insert,update,delete on all tables in schema public to authenticated;
    alter table courses enable row level security;
    create policy owner on courses to authenticated using(created_by=auth.uid()) with check(created_by=auth.uid());
    alter table groups enable row level security;
    create policy owner on groups to authenticated using(created_by=auth.uid());
  `)
  await db.query("select set_config('qa.actor',$1,false)", [actor])
  await db.query(`insert into groups values($1,$2,'Тимур','Биология','ЕГЭ','#2E7D5B','#DFF3E8',true),
    ($3,$2,'Хим ЕГЭ 2027','Химия','ЕГЭ','#7B5CFF','#ECE6FF',false),($4,$5,'Чужая','Химия','ОГЭ',null,null,false)`,
    [soloCard, actor, group, randomUUID(), outsider])
  await db.query('insert into students values($1,$2,$3),($4,$5,$3)', [solo, soloCard, actor, groupKid, group])
  // Пустой слот группы — как 77 слотов «Хим/Био 2027» на проде.
  await db.query(`insert into schedule_lessons(group_id,node_type,date,time_start,time_end,subject,lesson_title,status)
    values($1,'lesson','2026-12-23','18:00','19:30','Химия','5. Алканы','upcoming')`, [group])
  const migration = readFileSync('supabase/migrations/20261217103629_lesson_formats.sql', 'utf8')
  await db.exec(migration)
  await db.exec(migration) // повторный прогон не падает
  await db.exec('set role authenticated')

  const call = (args) => one('select public.lesson_quick_add($1,$2,$3,$4,$5,$6,$7,$8)', args)

  // 1 на 1: первая запись создаёт папку «Биология ЕГЭ», вторая пишет в неё же.
  const a = await call([null, solo, '2026-12-24', '18:00', null, null, null, null])
  assert.equal(a.created_course, true)
  assert.equal(a.course_title, 'Биология ЕГЭ')
  assert.equal(a.lesson_number, 0)
  const b = await call([null, solo, '2026-12-26', '18:00', '19:00', 'Клетка', null, null])
  assert.equal(b.course_id, a.course_id)
  assert.equal(b.created_course, false)
  assert.equal(b.lesson_number, 1)
  assert.equal(b.lesson_short_id, a.course_short_id + '-1')
  const course = (await rows('select * from courses where id=$1', [a.course_id]))[0]
  assert.equal(course.format, 'individual'); assert.equal(course.status, 'published')
  assert.deepEqual(course.student_ids, [solo]); assert.deepEqual(course.group_ids, [])
  assert.equal(await one('select access_mode from course_enrollments where course_id=$1 and student_id=$2', [a.course_id, solo]), 'by_date')
  const slotA = (await rows('select * from schedule_lessons where id=$1', [a.schedule_id]))[0]
  assert.equal(slotA.student_id, solo); assert.equal(slotA.group_id, null)
  assert.equal(slotA.time_end, '19:00'); assert.equal(slotA.lesson_id, a.lesson_id)
  const lessonA = (await rows('select * from lessons where id=$1', [a.lesson_id]))[0]
  assert.equal(lessonA.scheduled_date, '24.12.2026'); assert.equal(lessonA.scheduled_duration, 60)
  assert.equal(lessonA.title, ''); assert.equal(lessonA.lesson_sched_manual, true)

  // Тот же час у ученика уже занят уроком — отказ, ничего не добавлено.
  const before = await one('select count(*)::int from lessons')
  await assert.rejects(call([null, solo, '2026-12-24', '18:00', null, null, null, null]), /ISKRA_SLOT_TAKEN/)
  assert.equal(await one('select count(*)::int from lessons'), before)

  // Серия: вт+чт 18:00 до 31.12, 24 и 26 уже есть — пропускаются.
  const s = await one('select public.lesson_series_add($1,$2,$3,$4,$5,$6,$7,$8)',
    [null, solo, [2, 4], '18:00', '19:00', '2026-12-18', '2026-12-31', null])
  assert.equal(s.created, 3) // вт 22, вт 29, чт 31; чт 24 уже есть
  assert.equal(s.course_id, a.course_id)
  assert.deepEqual(s.items.map(i => i.date), ['2026-12-22', '2026-12-29', '2026-12-31'])
  const dates = (await rows(`select date::text d from schedule_lessons where student_id=$1 order by date`, [solo])).map(r => r.d)
  assert.deepEqual(dates, ['2026-12-22', '2026-12-24', '2026-12-26', '2026-12-29', '2026-12-31'])

  // Группа: «Собрать урок» на пустом слоте — урок в новом групповом курсе, слот тот же.
  const slot = await one('select id from schedule_lessons where group_id=$1', [group])
  const g = await call([null, null, null, null, null, null, null, slot])
  assert.equal(g.schedule_id, slot)
  assert.equal(await one('select lesson_id from schedule_lessons where id=$1', [slot]), g.lesson_id)
  assert.equal(await one('select title from lessons where id=$1', [g.lesson_id]), 'Алканы')
  const gc = (await rows('select * from courses where id=$1', [g.course_id]))[0]
  assert.equal(gc.format, 'group'); assert.deepEqual(gc.group_ids, [group])
  assert.equal(await one('select count(*)::int from course_enrollments where course_id=$1', [g.course_id]), 1)
  await assert.rejects(call([null, null, null, null, null, null, null, slot]), /ISKRA_SLOT_HAS_LESSON/)
  // Второй урок группы идёт в тот же курс.
  const g2 = await call([group, null, '2026-12-25', '18:00', null, 'Алкены', null, null])
  assert.equal(g2.course_id, g.course_id); assert.equal(g2.lesson_number, 1)

  // Чужая цель и чужой курс — отказ.
  const foreignGroup = await one("select id from groups where name='Чужая'").catch(() => null)
  await assert.rejects(call([randomUUID(), null, '2026-12-24', '18:00', null, null, null, null]), /ISKRA_TARGET_NOT_OWNED/)
  await assert.rejects(call([null, solo, '2026-12-27', '18:00', null, null, g.course_id, null]), /ISKRA_COURSE_NOT_FOR_TARGET/)
  await assert.rejects(call([group, solo, '2026-12-27', '18:00', null, null, null, null]), /ISKRA_TARGET_REQUIRED/)
  await assert.rejects(call([null, solo, '2026-12-27', null, null, null, null, null]), /ISKRA_TIME_REQUIRED/)
  void foreignGroup

  // Прежний курс ровно на этого ученика по предмету подхватывается, не создаётся второй.
  await db.exec('reset role')
  const other = randomUUID(), otherCard = randomUUID()
  await db.query(`insert into groups values($1,$2,'Аня','Химия','ОГЭ',null,null,true)`, [otherCard, actor])
  await db.query('insert into students values($1,$2,$3)', [other, otherCard, actor])
  await db.query(`insert into courses(id,short_id,created_by,title,subject,status,student_ids) values($1,'anya-chem',$2,'Аня — химия','Химия','published',array[$3::uuid])`, [legacyCourse, actor, other])
  await db.exec('set role authenticated')
  const l = await call([null, other, '2026-12-24', '17:00', null, null, null, null])
  assert.equal(l.course_id, legacyCourse); assert.equal(l.created_course, false)
  assert.equal(await one('select format from courses where id=$1', [legacyCourse]), null) // прежний курс не тронут
  assert.equal(await one('select title from courses where id=$1', [legacyCourse]), 'Аня — химия')

  // Урок без даты (поток в записи / план без расписания) — без строки календаря.
  const nd = await call([null, other, null, null, null, 'Повторение', null, null])
  assert.equal(nd.schedule_id, null)

  console.log('lesson formats: ok')
} finally {
  await db.close()
}
