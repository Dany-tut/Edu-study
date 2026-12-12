// Логика монтажа записи урока: поиск пауз, пересчёт времени, план плеера,
// хранение громкости. Без браузера и сервера.
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, detectPauses, editedDuration, mergeSpeaker, playbackPlan, toEditedTime, labelVoices } from '../src/lib/lessonMontage.ts'
import { decodeLevels, readTranscript } from '../src/lib/localTranscription.ts'

const set = { ...DEFAULT_SETTINGS, minPause: 5 }
const spans = [
  { id: 'a', start: 10, end: 20, level: -70, speech: false, motion: 0 },     // тишина, пустой кадр
  { id: 'b', start: 30, end: 60, level: -44, speech: false, motion: 3 },     // решают, пишут на доске
  { id: 'c', start: 70, end: 80, level: -20, speech: false },                // музыка без речи
  { id: 'd', start: 90, end: 92, level: -70 },                               // короче минимума
  { id: 'e', start: 100, end: 120, level: -20, speech: true },               // громко и говорят — не пауза
]

const pauses = detectPauses(spans, set)
assert.deepEqual(pauses.map(p => p.id), ['a', 'b', 'c'], 'короткие и разговорные отрезки — не паузы')
assert.equal(pauses[0].action, 'cut', 'тишина с пустым кадром вырезается')
assert.equal(pauses[1].action, 'speed', 'меняется кадр — ускоряется, а не вырезается')
assert.equal(pauses[1].board, true)
assert.equal(pauses[2].kind, 'nospeech', 'пауза без речи находится при любой громкости')

// Порог от фона: в шумном классе (фон −38) тихая работа на −31 — пауза.
assert.equal(detectPauses([{ id: 'n', start: 0, end: 30, level: -31 }], set, {}, -38).length, 1)
assert.equal(detectPauses([{ id: 'n', start: 0, end: 30, level: -31 }], set).length, 0, 'без фона — абсолютный порог')

// Ручная правка края и решения переживает пересчёт.
const edited = detectPauses(spans, set, { a: { start: 12, action: 'keep' } })
assert.equal(edited[0].start, 12); assert.equal(edited[0].action, 'keep'); assert.equal(edited[0].edited, true)

// Время после монтажа: вырезанное выпадает, ускоренное сжимается.
const p = detectPauses([{ id: 'x', start: 10, end: 20, level: -70 }, { id: 'y', start: 30, end: 70, level: -44 }], { ...set, padding: 0 })
assert.equal(editedDuration(100, p, 4), 100 - 10 - 40 + 10)
assert.equal(toEditedTime(25, p, 4), 15, 'после вырезанного 10 с')
assert.equal(toEditedTime(80, p, 4), 80 - 10 - 30)

// План плеера пуст, пока монтаж не применён.
assert.equal(playbackPlan({ quiet: spans }), undefined)
const plan = playbackPlan({ quiet: spans, settings: set })
assert.deepEqual(plan.skip, [[10.5, 19.5]])
assert.equal(plan.fast.length, 2)

// Голоса: учитель — кто больше говорит; склейка переносит реплики.
const lines = [{ id: 'l1', start: 0, end: 30, text: 'a', speaker: 'v2' }, { id: 'l2', start: 30, end: 31, text: 'b', speaker: 'v1' }]
assert.equal(labelVoices(['v1', 'v2'], lines)[0].id, 'v2')
assert.deepEqual(mergeSpeaker({ speakers: labelVoices(['v1', 'v2'], lines), lines }, 'v1', 'v2').lines.map(l => l.speaker), ['v2', 'v2'])

// Громкость хранится сжато и читается обратно; кривые данные — без монтажа, а не ошибка.
const t = readTranscript({ source: 's', segments: [{ start: 0, end: 1, text: 'x' }], montage: { duration: 3, step: 0.5, levels: [-20.4, -60, -70], floor: -60, quiet: spans } })
assert.deepEqual(decodeLevels(t.montage.levels.data), [-20, -60, -70])
assert.equal(t.montage.floor, -60)
assert.equal(readTranscript({ source: 's', segments: [{ start: 0, end: 1, text: 'x' }], montage: { nope: 1 } }).montage, undefined)

console.log('Lesson montage: pauses (floor, speechless, board), edited time, player plan, voices and level storage passed')

// Шкала ученика: туда и обратно, вырезанное выпадает, потолок скорости учтён.
const { montageTimeline } = await import('../src/lib/lessonMontage.ts')
const tl = montageTimeline({ skip: [[10, 20]], fast: [[30, 70, 4]] }, 100)
assert.equal(tl.total, 100 - 10 - 30)
assert.equal(tl.view(25), 15); assert.equal(tl.view(50), 25)
for (const s of [0, 5, 25, 31, 50, 69, 80, 100]) assert.ok(Math.abs(tl.source(tl.view(s)) - s) < 1e-9, 'обратный пересчёт ' + s)
assert.equal(tl.source(10), 20, 'место вырезанного на шкале — сразу после него')
assert.equal(montageTimeline({ skip: [], fast: [[0, 40, 4]] }, 100, 2).total, 80, 'YouTube ускоряет до ×2')
assert.equal(montageTimeline(undefined, 100), undefined)
console.log('Lesson montage: student timeline mapping passed')

// Итоги урока: доли речи, вопросы и ожидание ответа, монолог, молчащие ученики.
const { lessonStats } = await import('../src/lib/lessonMontage.ts')
const sp = [{ id: 'T', label: 'Учитель', role: 'teacher', tone: 'purple' }, { id: 'A', label: 'Аня', role: 'student', tone: 'blue' }, { id: 'B', label: 'Боря', role: 'student', tone: 'teal' }]
const st = lessonStats([
  { id: '1', start: 0, end: 20, text: 'Начинаем.', speaker: 'T' },
  { id: '2', start: 21, end: 30, text: 'Кто знает ответ?', speaker: 'T' },
  { id: '3', start: 34, end: 40, text: 'Я знаю.', speaker: 'A' },
  { id: '4', start: 50, end: 55, text: 'А почему?', speaker: 'T' },
  { id: '5', start: 120, end: 130, text: 'Дальше.', speaker: 'T' },
], sp, 200)
assert.equal(st.questions, 2); assert.equal(st.answered, 1); assert.equal(st.waitMedian, 4)
assert.equal(st.longestMonologue, 30, 'реплики учителя подряд с зазором < 3 с — один монолог')
assert.deepEqual(st.silentStudents, ['B'])
assert.ok(Math.abs(st.teacherShare - 44 / 50) < 1e-9)
assert.ok(Math.abs(st.silenceShare - 0.75) < 1e-9)
console.log('Lesson montage: lesson stats passed')

// Динамика по урокам курса: короткие итоги и участие учеников по именам.
const { summarizeStats, participation } = await import('../src/lib/lessonMontage.ts')
const sum = summarizeStats(st, sp)
assert.equal(sum.questions, 2); assert.deepEqual(sum.speakers.map(s => s.label), ['Учитель', 'Аня', 'Боря'])
const part = participation([{ stats: sum }, { stats: { ...sum, speakers: [{ label: 'Боря', role: 'student', seconds: 30 }] } }, {}])
assert.equal(part.lessons, 2)
assert.deepEqual(part.students, [{ label: 'Аня', spoke: 1 }, { label: 'Боря', spoke: 1 }])
console.log('Lesson montage: course trend passed')

// ── Монтаж записи до разбора: склейка, подрезка, вырезки (lib/lessonEdit) ──
{
  const E = await import('../src/lib/lessonEdit.ts')
  const oldRecording = E.initialEdit('a.mp4', 60)
  const newRecording = E.initialEdit('b.mp4', 80)
  const switched = { videoUrl: 'b.mp4', edit: oldRecording }
  const appended = E.appendClipToCurrentRecording(switched, newRecording, 'c.mp4', 20)
  assert.deepEqual(E.editFor({ ...switched, edit: E.readEdit(JSON.parse(JSON.stringify(appended))) }).clips.map(clip => clip.url), ['b.mp4', 'c.mp4'])
  assert.equal(E.appendClipToCurrentRecording(switched, oldRecording, 'c.mp4', 20), undefined)
  assert.deepEqual(E.appendClipToCurrentRecording({ ...switched, edit: appended }, newRecording, 'd.mp4', 10).clips.map(clip => clip.url), ['b.mp4', 'c.mp4', 'd.mp4'])

  const base = E.initialEdit(' https://x/1.mp4 ', 100)
  assert.equal(base.clips[0].url, 'https://x/1.mp4')
  assert.equal(E.editWorthSaving(base), false, 'нетронутый монтаж не пишем')
  const two = E.appendClip(base, 'https://x/2.mp4', 50)
  assert.equal(E.editTotal(two), 150)
  assert.deepEqual(E.clipOffsets(two), [0, 100])
  const trimmed = E.setTrim(two, 5, 10)
  assert.deepEqual(trimmed.trim, [5, 10])
  const cut = E.addCut(trimmed, 40, 60)
  assert.deepEqual(E.editSkips(cut), [[0, 5], [40, 60], [140, 150]])
  assert.equal(E.keptDuration(cut), 150 - 5 - 20 - 10)
  assert.equal(E.toKeptTime(70, cut), 70 - 5 - 20, 'время ученика — без срезанного и вырезанного')
  // Пересекающиеся вырезки сливаются, «вернуть» убирает одну.
  const merged = E.addCut(cut, 55, 80)
  assert.deepEqual(merged.cuts, [[40, 80]])
  assert.equal(E.removeCut(merged, 0).cuts, undefined)
  // План плеера: паузы разбора + монтаж, ускоренное внутри вырезанного выпадает.
  const plan2 = E.mergePlan({ skip: [[20, 25]], fast: [[30, 70, 4]] }, cut)
  assert.deepEqual(plan2.skip, [[0, 5], [20, 25], [40, 60], [140, 150]])
  assert.deepEqual(plan2.fast, [[30, 40, 4], [60, 70, 4]])
  assert.equal(E.mergePlan(undefined, base), undefined, 'без монтажа план не меняется')
  // Убрать второй файл: его вырезки уходят, подрезка конца — тоже.
  const withCut2 = E.addCut(cut, 110, 120)
  const removed = E.removeClip(withCut2, 1)
  assert.equal(removed.clips.length, 1)
  assert.deepEqual(removed.cuts, [[40, 60]])
  assert.deepEqual(removed.trim, [5, 0])
  assert.equal(E.removeClip(withCut2, 0), withCut2, 'основную запись не убрать')
  // Перестановка: вырезка едет вместе со своим файлом.
  const three = E.addCut(E.appendClip(two, 'https://x/3.mp4', 30), 155, 160)
  const moved = E.moveClip(three, 2, 1)
  assert.deepEqual(moved.clips.map(c => c.url), ['https://x/1.mp4', 'https://x/3.mp4', 'https://x/2.mp4'])
  assert.deepEqual(moved.cuts, [[105, 110]])
  // Чтение из БД: битое — как будто монтажа нет; чужая запись — не применяется.
  assert.equal(E.readEdit({ clips: [] }), undefined)
  assert.equal(E.readEdit({ clips: [{ id: 'a', url: 'u', duration: -1 }] }), undefined)
  assert.deepEqual(E.readEdit(JSON.parse(JSON.stringify(cut))), cut)
  assert.equal(E.editFor({ videoUrl: 'https://x/other.mp4', edit: cut }), undefined)
  assert.equal(E.editFor({ videoUrl: 'https://x/1.mp4', edit: cut }), cut)
  assert.equal(E.playerClips(base), undefined, 'один файл — обычный плеер')
  assert.equal(E.playerClips(two).length, 2)
  console.log("Lesson edit: glue, trim, cuts, player plan and storage passed")
}

// ── Разбор склеенной записи: ответы модуля по файлам — на общую шкалу ─────
{
  const { mergePartResult } = await import('../src/lib/transcriptParts.ts')
  const p1 = { segments: [{ start: 1, end: 2, text: 'Привет' }], chapters: [{ start: 0, title: 'Интро' }],
    montage: { duration: 100, quiet: [{ id: 'q1', start: 10, end: 20, level: -60 }], floor: -50, levels: [-30, -40], step: 50 },
    voices: { segments: ['v1'], voices: [{ id: 'v1', match: { label: 'Дани', role: 'teacher' } }] } }
  const p2 = { segments: [{ start: 3, end: 4, text: 'Дальше' }, { start: 5, end: 6, text: 'Да' }], chapters: [{ start: 2, title: 'Практика' }],
    montage: { duration: 40, quiet: [{ id: 'q1', start: 1, end: 9, level: -55 }], floor: -48, levels: [-35], step: 50 },
    voices: { segments: ['v1', 'v2'], voices: [{ id: 'v1', match: { label: 'Дани', role: 'teacher' } }, { id: 'v2' }] } }
  const a = mergePartResult(undefined, p1, { url: 'u1', offset: 0, duration: 100 }, 0)
  const b = mergePartResult(a, p2, { url: 'u2', offset: 100, duration: 40 }, 1)
  assert.deepEqual(b.segments.map(x => x.start), [1, 103, 105], 'реплики второго файла — со сдвигом')
  assert.deepEqual(b.chapters.map(x => x.start), [0, 102])
  assert.deepEqual(b.montage.quiet.map(q => [q.id, q.start]), [['q1', 10], ['p2-q1', 101]], 'паузы — свои id, общее время')
  assert.equal(b.montage.duration, 140); assert.equal(b.montage.floor, -50)
  assert.deepEqual(b.montage.levels, [-30, -40, -35])
  assert.deepEqual(b.voices.segments, ['v1', 'v1', 'p2-v2'], 'знакомый голос сливается, новый получает свой id')
  assert.deepEqual(b.voices.voices.map(v => v.id), ['v1', 'p2-v2'])
  console.log('Lesson edit: glued transcription merge passed')
}
