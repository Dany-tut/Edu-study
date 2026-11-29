import assert from 'node:assert/strict'
import { chunkToJSON, nodeToChunk } from '../../src/lib/konspektDoc'
import { splitBlocks, BLOCK_TEMPLATES } from '../../src/lib/konspektBlocks'
import { parseKonspekt } from '../../src/lib/konspekt'
import { revealKind } from '../../src/lib/answerReveal'
import { paragraphsToTheory } from '../../src/lib/theoryImages'
import { ACC_LESSONS } from '../../src/data/accounting/accountingLessons'
import { AP_LESSON_CONTENT } from '../../src/data/apChemistryLessons'
import { BIO_CELL_LESSON_CONTENT } from '../../src/data/bioCellLessons'
import { BIO_PREU_LESSON_CONTENT } from '../../src/data/bioPreULessons'
const theories=Object.values({...AP_LESSON_CONTENT,...BIO_CELL_LESSON_CONTENT,...BIO_PREU_LESSON_CONTENT}).map(c=>paragraphsToTheory(c.paragraphs).theory)
theories.push(...ACC_LESSONS.map(({lesson})=>paragraphsToTheory(lesson.content.paragraphs).theory))
theories.push('![Подпись схемы](img:figure-1)\n\n![Подпись модели](img:model-1)\n\n_Курсив_ и **жирный**, ==маркер==, [ссылка](https://example.invalid)')
let exact=0,semantic=0
for(const theory of theories)for(const chunk of splitBlocks(theory)){
 const back=nodeToChunk(chunkToJSON(chunk))
 if(back===chunk){exact++;continue}
 assert.deepEqual(parseKonspekt(back),parseKonspekt(chunk),chunk)
 assert.equal(revealKind(back),revealKind(chunk),chunk)
 semantic++
}
for(const tpl of BLOCK_TEMPLATES.filter(t=>!t.action))assert.doesNotThrow(()=>nodeToChunk(chunkToJSON(tpl.text??'')),tpl.id)
console.log(JSON.stringify({lessons:theories.length,exact,semantic,templates:BLOCK_TEMPLATES.filter(t=>!t.action).length,bad:0}))
