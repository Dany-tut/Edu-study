import { build } from 'esbuild'
import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'

// Real product renderer; isolated from account/auth/data loading. No app build.
const root = process.cwd(), dir = resolve('node_modules/.cache/accounting-downloads-fixture')
mkdirSync(dir, { recursive: true })
await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
import React from 'react'; import {createRoot} from 'react-dom/client';
import AccountingFileLinks from './src/components/AccountingFileLinks';
import Prose from './src/components/Prose';
import KonspektPara from './src/components/konspekt/KonspektBlocks';
import {parseKonspekt} from './src/lib/konspekt';
const p=new URLSearchParams(location.search);document.documentElement.dataset.platform=p.get('platform')||'pc';document.documentElement.dataset.theme=p.get('theme')||'light';
const text='**Шаг 1.** Скачайте praktikum-ishodnyj.xlsx из материалов этого урока.\\n**Шаг 2.** Откройте файл и выберите «Файл → Сохранить как».\\n**Шаг 3.** Сохраните копию под именем «Мои упражнения.xlsx» — дальше работайте только в ней.';
const archive='**Шаг 1.** Для импорта возьмите vygruzka_2026-01.xlsx.';
const rt=(text,key,style)=><div key={key} style={{fontSize:'inherit',lineHeight:1.6,...style}}><Prose text={text}/></div>;
function App(){const [other,setOther]=React.useState(false);return <AccountingFileLinks lessonId={other?'biocell-1':'acc-ru-1'}><article><h1>Как пользоваться практикумом</h1><section id="steps"><KonspektPara pid="steps" blocks={parseKonspekt(text)} rt={rt}/></section><h2>Файл из архива</h2><section id="archive"><KonspektPara pid="archive" blocks={parseKonspekt(archive)} rt={rt}/></section><section id="formula"><Prose text={'\u0060=СУММ(A1:A4)\u0060'}/></section><button id="other" onClick={()=>setOther(!other)}>Сменить курс</button></article></AccountingFileLinks>}
createRoot(document.getElementById('root')).render(<App/>);
` }, bundle: true, platform: 'browser', format: 'esm', outfile: resolve(dir, 'fixture.js'),
  define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"http://127.0.0.1:9","VITE_SUPABASE_PUBLISHABLE_KEY":"fixture"}' }, logLevel: 'error' })
const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/index.css"><link rel="stylesheet" href="/fixture.css"><style>body{margin:0;padding:24px;background:var(--color-bg);color:var(--color-text);font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif}article{padding:28px;max-width:900px;margin:auto;background:var(--color-bg-card);border:1px solid var(--color-border-soft);border-radius:24px;font-size:17px}h1{font-size:23px;margin:0 0 24px}h2{font-size:18px;margin:28px 0 18px}#formula,#other{margin-top:24px}@media(max-width:600px){body{padding:12px}article{padding:20px 16px;font-size:16px}}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const files = { '/fixture.js': [resolve(dir, 'fixture.js'), 'text/javascript'], '/fixture.css': [resolve(dir, 'fixture.css'), 'text/css'], '/index.css': [resolve('src/index.css'), 'text/css'] }
  try {
    if (url.pathname === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(html.replace('<style>', '<style>.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}'))
      return
    }
    if (url.pathname.startsWith('/courses/accounting/')) {
      const name = basename(url.pathname)
      if (!/^[a-z0-9-]+\.(xlsx|xls|zip)$/.test(name)) { res.writeHead(404); res.end(); return }
      const body = readFileSync(resolve('public/courses/accounting', name))
      res.setHeader('Content-Type', name.endsWith('.zip') ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`); res.end(body); return
    }
    const file = files[url.pathname]
    if (!file) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', file[1]); res.end(readFileSync(file[0]))
  } catch { res.writeHead(404); res.end() }
})
server.listen(5198, '127.0.0.1', () => console.log('Accounting renderer fixture http://127.0.0.1:5198'))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)))
