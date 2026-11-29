import assert from 'node:assert/strict'
import { todayBoundary } from '../../src/components/teacher/journalStand/matrixTimeline'
assert.equal(todayBoundary(['2026-11-28','2026-11-30'],'2026-11-29'),1)
assert.equal(todayBoundary(['2026-11-28','2026-11-29','2026-11-29','2026-11-30'],'2026-11-29'),1)
assert.equal(todayBoundary(['2026-11-30','2026-12-02'],'2026-11-29'),0)
assert.equal(todayBoundary(['2026-11-25','2026-11-28'],'2026-11-29'),2)
assert.equal(todayBoundary(['2026-11-28',null,undefined],'2026-11-29'),1)
assert.equal(todayBoundary([null,undefined,'invalid','2026-02-30'],'2026-11-29'),null)
assert.equal(todayBoundary([],'2026-11-29'),null)
assert.equal(todayBoundary(['2026-11-28'],'invalid'),null)
const dates=['2026-02-28','2026-03-01'];assert.equal(todayBoundary(dates,'2026-03-01'),1);assert.deepEqual(dates,['2026-02-28','2026-03-01'])
assert.equal(todayBoundary(['2024-02-29','2024-03-01'],'2024-02-29'),0)
assert.equal(todayBoundary(Array.from({length:1100},(_,i)=>i<1001?'2026-11-28':'2026-11-30'),'2026-11-29'),1001)
console.log('PASS 11 timeline cases: exact day, gap, end edges, absent/invalid dates, leap day and virtualized columns')
