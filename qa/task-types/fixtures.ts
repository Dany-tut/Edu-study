import { TASK_TYPES, makeTask, testlyAnswer, EMBED_DONE, type TaskPayload, type TaskAnswer } from '../../src/data/taskTypes'
import { buildCrossword } from '../../src/lib/crossword'
import { formatVideoAnswer } from '../../src/lib/videoAnswer'
const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="100"%3E%3Crect width="200" height="100" fill="%237c62dd"/%3E%3C/svg%3E'
const shared = { question: 'A · Внимательно прочитай условие задания и выполни действие. Длинная строка для проверки переноса.', lang: 'en' }
const specs: Partial<Record<string, Partial<TaskPayload>>> = {
 single: { choices: ['Электрон', 'Протон', 'Нейтрон'], correctChoices: [0] },
 multi: { choices: ['Кислород', 'Водород', 'Железо'], correctChoices: [0, 1] },
 fill: { answer: 'electron', altAnswers: ['электрон'] }, numeric: { answer: '69,94', numTolerance: .1, unit: 'г' },
 extended: { answer: 'Reference reasoning' }, matching: { pairs: [{ left: 'A', right: 'two' }, { left: 'B', right: 'one' }] },
 sequence: { sequenceItems: ['Сначала', 'Потом', 'В конце'] }, tableFill: { table: { headers: ['A','B'], rows: [['left','right']], emptyCells: { '0,1': true } } },
 wordBank: { sentence: 'I like tea', distractors: ['coffee'] }, listenType: { answer: 'hello', ttsText: 'hello' }, listenBank: { sentence: 'I like tea', ttsText: 'I like tea' },
 minimalPair: { pairA: 'ship', pairB: 'sheep', correctPair: 'B' }, speaking: { responseSeconds: 15 },
 imageDescribe: { images: [image], responseMode: 'write' }, imageCompare: { images: [image,image], responseMode: 'write' },
 pattern: { pattern: 'He …', patternItems: [{ cue: 'run', answer: 'He runs' }] },
 trace: { chamo: 'ㄱ' }, buildSyllable: { syllable: '가' }, unscramble: { answer: '안녕' }, blockOrder: { sequenceItems: ['A','B','C'] },
 charBank: { answer: '안녕', distractors: ['가'] }, jamoType: { answer: '가나' },
 dialogGap: { dialog: [{ speaker: 'A', text: 'Hi!' },{ speaker: 'B', text: '____' }], answer: 'hello', distractors: ['bye'] },
 wordDrop: { gaps: [{ text: 'I ____ every day.', answer: 'run' }, { text: 'We ____ tea.', answer: 'drink' }] },
 crossword: { clues: [{ clue: 'Pet', answer: 'cat' }, { clue: 'Vehicle', answer: 'car' }] }, flashcard: { front: 'cat', back: 'кот' },
 videoWatch: { videoUrl: '/qa/task-types/fixture.mp4', videoWatchSeconds: 5 },
 trueFalse: { statements: [{ text: 'Sky is blue', verdict: 'T' }, { text: 'Earth is flat', verdict: 'F' }] },
 dropdownGap: { gapText: 'I ____ tea.', gapChoices: [{ options: ['like','likes'], correct: 0 }] },
 columnSort: { columns: ['Animals','Fruit'], sortItems: [{ text: 'Cat', column: 0 }, { text: 'Apple', column: 1 }] },
 embed: { embedUrl: 'https://wordwall.net/embed/example' },
 screenHotspot: { hotspot: { image: { kind: 'upload', src: image, alt: 'Fixture' }, natural: {w:200,h:100}, targets: [{id:'target',label:'Цель',x:.2,y:.2,w:.4,h:.4}],attempts:2 } },
 excelTrainer: { trainer: { sheets: [{ name: 'Лист1', blocks: [{at:'A1',rows:[[1],[2]]}] }], editable: ['A1:A2'], fix: { cell: 'B1', broken: '=A1', answer: '=СУММ(A1:A2)', datasets: [{A1:1,A2:2}] } } },
 testly: { testly: { id: 'fixture-testly', title: 'Тестли · пример' } as TaskPayload['testly'] },
}
export const fixtures: TaskPayload[] = Object.keys(TASK_TYPES).map(id => ({ ...makeTask(id as keyof typeof TASK_TYPES, false, `fixture-${id}`), ...shared, ...specs[id] }))
export const correctAnswers: Record<string, TaskAnswer> = {
 single: 0, multi: [1,0], fill: 'ЭЛЕКТРОН', numeric: '70.0 г', extended: 'Reference reasoning', matching: {A:'two',B:'one'}, sequence: [0,1,2], tableFill: {'0,1':'right'}, whiteboard: 'My drawing',
 wordBank: ['I','like','tea'], listenType: 'hello', listenBank: ['I','like','tea'], minimalPair: 'B', speaking: 'voice-file.webm', imageDescribe: 'A rectangle', imageCompare: 'Both are purple',
 pattern: JSON.stringify({'0':'He runs'}), trace: 'done', buildSyllable: 'ㄱ,ㅏ', unscramble: '안녕', blockOrder: [0,1,2], charBank: '안녕', jamoType: 'ㄱ,ㅏ,ㄴ,ㅏ', dialogGap: 'hello',
 wordDrop: JSON.stringify({'0':'run','1':'drink'}), flashcard: 'кот', trueFalse: JSON.stringify({'0':'T','1':'F'}), dropdownGap: JSON.stringify({'0':'0'}), columnSort: JSON.stringify({'0':'0','1':'1'}),
 embed: EMBED_DONE, screenHotspot: JSON.stringify({taps:[{x:.3,y:.3,zoom:1,min:0}]}), excelTrainer: JSON.stringify({formula:'=СУММ(A1:A2)'}),
 testly: testlyAnswer('2026-11-29T00:00:00Z',{got:2,max:2,pending:false}),
}
correctAnswers.crossword = JSON.stringify(buildCrossword(specs.crossword!.clues!).cells)
correctAnswers.videoWatch = formatVideoAnswer({watched:10,position:10,duration:10,ranges:[[0,10]]})
