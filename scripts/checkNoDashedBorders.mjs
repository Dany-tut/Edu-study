import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import ts from 'typescript'
import postcss from 'postcss'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)])
const failures = []
const properties = /^(?:border(?:Top|Right|Bottom|Left)?(?:Style)?|outline)$/
for (const file of files(root)) {
  if (!/\.(?:tsx?|css)$/.test(file)) continue
  const text = readFileSync(file, 'utf8')
  if (!/\b(?:dashed|dotted)\b/.test(text)) continue
  if (file.endsWith('.css')) {
    postcss.parse(text).walkDecls(decl => {
      if (/^(?:border(?:-(?:top|right|bottom|left))?(?:-style)?|outline)$/.test(decl.prop) && /\b(?:dashed|dotted)\b/.test(decl.value)) failures.push(`${path.relative(root, file)}:${decl.source.start.line}`)
    })
    continue
  }
  if (!/(?:border\w*|outline)\s*:/.test(text)) continue
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  function visit(node) {
    if (ts.isPropertyAssignment(node) && properties.test(node.name.getText(source).replace(/['"]/g, ''))) {
      function inspect(value) {
        if ((ts.isStringLiteralLike(value) || ts.isTemplateHead(value) || ts.isTemplateMiddle(value) || ts.isTemplateTail(value)) && /\b(?:dashed|dotted)\b/.test(value.text)) failures.push(`${path.relative(root, file)}:${source.getLineAndCharacterOfPosition(value.getStart(source)).line + 1}`)
        ts.forEachChild(value, inspect)
      }
      inspect(node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}
if (failures.length) throw new Error(`Пунктирные рамки запрещены UI-правилом SURFACE-01. Используйте мягкую заливку или сплошную границу выделения:\n${failures.join('\n')}`)
console.log('PASS SURFACE-01: no dashed/dotted UI borders in TS/TSX/CSS')
