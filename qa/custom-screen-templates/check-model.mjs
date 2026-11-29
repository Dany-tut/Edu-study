import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const temporary = mkdtempSync(join(tmpdir(), 'iskra-simple-screen-'))
for (const name of ['simpleScreen', 'screenHotspotScreen', 'screenHotspot']) await build({ entryPoints: [`src/lib/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile: join(temporary, `${name}.mjs`), logLevel: 'error' })
const load = name => import(pathToFileURL(join(temporary, `${name}.mjs`)))
const { emptySimpleScreen, simpleScreenSpec, isSimpleScreen } = await load('simpleScreen')
const doc = emptySimpleScreen()
doc.title = 'Заказ A'
doc.buttons = [{ id: 'send', label: 'Отправить' }, { id: 'print', label: 'Печать' }]
doc.fields = [{ id: 'client', label: 'Клиент', value: 'Анна' }]
doc.table = { columns: [{ id: 'name', label: 'Товар' }, { id: 'count', label: 'Количество' }], rows: [{ id: 'r1', cells: ['Книга', '2'] }, { id: 'r2', cells: ['Тетрадь', '3'] }] }
assert.ok(isSimpleScreen(doc))
const { hotspotScreen } = await load('screenHotspotScreen')
const { hotspotHit, hotspotIssues } = await load('screenHotspot')
let spec = simpleScreenSpec(doc)
const target = hotspotScreen(spec).elements.find(x => x.id === 'send')
spec.targets = [target]
spec.traps = [hotspotScreen(spec).elements.find(x => x.id === 'print')]
const movedDoc = structuredClone(doc)
movedDoc.buttons.reverse(); movedDoc.buttons[1].label = 'Отправить сейчас'
const moved = simpleScreenSpec(movedDoc, spec)
assert.equal(moved.targets[0].id, 'send'); assert.equal(moved.targets[0].label, 'Отправить сейчас')
assert.notEqual(moved.targets[0].x, spec.targets[0].x)
assert.equal(hotspotHit(moved, { x: moved.targets[0].x + moved.targets[0].w / 2, y: moved.targets[0].y + moved.targets[0].h / 2, zoom: 1 }).kind, 'target')
assert.equal(hotspotIssues(moved).length, 0)
const removed = simpleScreenSpec({ ...movedDoc, buttons: [movedDoc.buttons[0]] }, moved)
assert.equal(removed.targets.length, 0); assert.equal(removed.traps[0].id, 'print')
let cellSpec = simpleScreenSpec(doc)
cellSpec.targets = [hotspotScreen(cellSpec).elements.find(x => x.id === 'r2:count')]
const d = structuredClone(doc); d.table.rows.shift(); d.table.columns.shift(); d.table.rows.forEach(r => r.cells.shift())
const cellMoved = simpleScreenSpec(d, cellSpec)
assert.equal(cellMoved.targets[0].id, 'r2:count'); assert.ok(cellMoved.targets[0].label.includes('3'))
assert.equal(simpleScreenSpec({ ...d, table: undefined }, cellMoved).targets.length, 0)
const copied = simpleScreenSpec(structuredClone(doc)); copied.image.simple.buttons[0].label = 'Другая кнопка'
assert.equal(doc.buttons[0].label, 'Отправить')
const light = hotspotScreen(spec); const dark = hotspotScreen(spec, true)
assert.notEqual(light.src, dark.src); assert.deepEqual(light.elements, dark.elements); assert.deepEqual(light.natural, dark.natural)
assert.equal(simpleScreenSpec(doc).image.kind, 'recon')
for (const invalid of [null, {}, { ...doc, version: 2 }, { ...doc, fields: null }, { ...doc, buttons: [{ id: 'send', label: 'a' }, { id: 'send', label: 'b' }] }, { ...doc, table: { columns: [], rows: [] } }]) assert.equal(isSimpleScreen(invalid), false)
console.log('PASS stable button/cell IDs, rename/reorder/delete, independent copies, legacy image kind, theme geometry, malformed templates')

rmSync(temporary, { recursive: true })
