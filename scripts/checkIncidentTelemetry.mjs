import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
const output = await build({ entryPoints: ['src/lib/incidentTelemetry.ts'], bundle: true, platform: 'node', format: 'esm', write: false })
writeFileSync('node_modules/.cache/incidentTelemetry.mjs', output.outputFiles[0].text)
const m = await import('../node_modules/.cache/incidentTelemetry.mjs')
let clock = 1000, tick
const doc = new EventTarget()
doc.visibilityState = 'visible'; doc.querySelectorAll = () => []; doc.getElementById = () => ({textContent:'Искра',querySelector:()=>null})
globalThis.document = doc; globalThis.location = {hash:'#/teacher'}
globalThis.window = new EventTarget(); globalThis.screen = {width:390,height:844}
Object.defineProperty(globalThis, 'performance', {value:{now:()=>clock},configurable:true})
globalThis.setInterval = fn => {tick=fn}
const events=[]
m.installRuntimeDiagnostics((event,meta) => events.push({event,...meta}))
window.dispatchEvent(new Event('pointerdown'))
clock+=5000;tick();assert.equal(events[0].event,'ui_freeze')
assert.equal(events[0].duration_ms,4000)
doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));clock+=20000;tick()
doc.visibilityState='visible';clock+=1000;tick()
assert.equal(events.length,1,'background resume must not be reported as a freeze')
for(let i=0;i<31;i++){clock+=1000;tick()}
clock+=5000;tick()
assert.equal(events.length,1,'a timer gap in an idle tab (no input for 30 s) must not be reported as a freeze')
doc.querySelectorAll=()=>[{getBoundingClientRect:()=>({width:100,height:20})}]
for(let i=0;i<17;i++){clock+=1000;tick()}
assert.ok(events.some(e=>e.event==='ui_loading_stalled'))
const count=events.length
for(let i=0;i<10;i++){clock+=1000;tick()}
assert.equal(events.length,count,'loading alerts are throttled')
doc.querySelectorAll=()=>[{tagName:'DIV',className:'course-track-loading',getAttribute:k=>k==='aria-label'?'Загрузка…':null,getBoundingClientRect:()=>({width:100,height:20})}]
for(let i=0;i<61;i++){clock+=1000;tick()}
assert.equal(events.at(-1).event,'ui_loading_stalled')
assert.equal(events.at(-1).loader,'div · Загрузка… · course-track-loading','stalled loader is named')
// Render the actual loading components: a synthetic loader alone would miss a
// missing diagnostic marker on the skeletons users see during this incident.
const rendered = await build({ stdin: { contents: `
  import { createElement } from 'react';
  import { renderToStaticMarkup } from 'react-dom/server';
  import Skeleton from './src/components/Skeleton';
  import ConstructorLoadingState from './src/components/teacher/ConstructorLoadingState';
  export const loading = [Skeleton, Skeleton.Text, Skeleton.List, Skeleton.Cards, ConstructorLoadingState]
    .map(component => renderToStaticMarkup(createElement(component)));
`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, packages: 'external', jsx: 'automatic', platform: 'node', format: 'esm', write: false })
writeFileSync('node_modules/.cache/diagnosticLoadingComponents.mjs', rendered.outputFiles[0].text)
const { loading } = await import('../node_modules/.cache/diagnosticLoadingComponents.mjs')
for (const markup of loading) {
  assert.ok(markup.includes('data-diagnostic-loading="true"'), 'Real loading UI must expose its diagnostic marker')
  // A fresh route containing this marker must report a stalled load even though
  // skeleton spans are aria-hidden and the constructor uses role=status.
  location.hash += '/next'
  doc.querySelectorAll = selector => {
    assert.ok(selector.includes('[data-diagnostic-loading="true"]'))
    return [{ tagName: 'SPAN', getBoundingClientRect: () => ({ width: 100, height: 14 }) }]
  }
  clock += 61000; tick()
  const before = events.filter(e => e.event === 'ui_loading_stalled').length
  for (let i = 0; i < 16; i++) { clock += 1000; tick() }
  assert.equal(events.filter(e => e.event === 'ui_loading_stalled').length, before + 1)
  doc.querySelectorAll = () => []
  clock += 1000; tick()
  const settled = events.length
  for (let i = 0; i < 20; i++) { clock += 1000; tick() }
  assert.equal(events.length, settled, 'Completed loading must not keep reporting')
}
console.log('Real Skeleton/constructor loading markers reach the 15-second watchdog and stop after completion')
// The chat mini-app puts its complete UI in Modal/MobileSheet portals.
location.hash = '#/teacher/chat'
doc.getElementById = () => ({textContent:'',querySelector:()=>null})
globalThis.getComputedStyle = () => ({visibility:'visible'})
let dialogs = [{textContent:'Отправить в чат',getBoundingClientRect:()=>({width:420,height:500}),closest:()=>null,querySelector:()=>null}]
doc.querySelectorAll = selector => selector.includes('[role="dialog"]') ? dialogs : []
const blanksBefore = events.filter(e=>e.event==='ui_blank').length
for(let i=0;i<12;i++){clock+=1000;tick()}
assert.equal(events.filter(e=>e.event==='ui_blank').length,blanksBefore,'Visible portal content is not a blank page')
dialogs = [{...dialogs[0],closest:()=>({hidden:true})}]
for(let i=0;i<12;i++){clock+=1000;tick()}
assert.equal(events.filter(e=>e.event==='ui_blank').length,blanksBefore+1,'A hidden portal must not hide a real blank page')
location.hash = '#/teacher/empty-dialog'
dialogs = [{...dialogs[0],textContent:'',closest:()=>null}]
clock+=61000;tick()
for(let i=0;i<12;i++){clock+=1000;tick()}
assert.equal(events.filter(e=>e.event==='ui_blank').length,blanksBefore+2,'An empty dialog is not usable page content')
console.log('Portal dialogs: visible chat content excluded; hidden/empty dialogs still report genuine blank pages')
for(let i=0;i<40;i++)m.rememberDiagnosticEvent('page_view','#/teacher',{password:'SECRET',text:'PRIVATE'})
const context=m.incidentContext()
assert.equal(context.breadcrumbs.length,30)
assert.equal(JSON.stringify(context).includes('SECRET'),false)
assert.equal(JSON.stringify(context).includes('PRIVATE'),false)
assert.ok(context.incident_id)
const client=m.clientDiagnostics()
assert.ok(client.client_platform)
assert.ok(client.client_timezone)
assert.match(client.client_local_time,/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
assert.equal(typeof client.client_utc_offset_min,'number')
assert.equal(JSON.stringify(client).includes('latitude'),false)
assert.equal(JSON.stringify(client).includes('longitude'),false)
console.log('Incident telemetry: visible freeze, background suspension, stuck loading, throttling, breadcrumb bounds/privacy passed, idle-tab gap ignored')
