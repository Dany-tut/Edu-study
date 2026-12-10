// node shoot.mjs [cards.html|prod.html] [outdir] — рендер обложек 1280×720 + проверка висячих строк.
import { chromium } from '/Users/dany/Cursor/student-dashboard/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
const file = process.argv[2] ?? 'cards.html', out = process.argv[3] ?? '.';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await p.goto('file://' + process.cwd() + '/' + file); await p.waitForTimeout(800);
// Висячие строки: строка текста из одного слова, когда строк больше одной.
const issues = await p.evaluate(() => {
  const bad = [];
  for (const el of document.querySelectorAll('.c h1, .c .s, .c .chip, .c .f')) {
    const words = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const re = /\S+/g; let m; while ((m = re.exec(n.data))) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); words.push({ t: m[0], y: Math.round(r.getBoundingClientRect().top) }); } }
    const lines = new Map(); for (const x of words) lines.set(x.y, [...(lines.get(x.y) ?? []), x.t]);
    const arr = [...lines.values()];
    if (arr.length > 1) arr.forEach((l, i) => { if (i > 0 && /^[—–]$/.test(l[0])) bad.push(el.closest('.c').id + ': строка начинается с тире'); if (l.length === 1 || (l.length === 2 && /^[—–-]$/.test(l[0]))) bad.push(el.closest('.c').id + ': «' + l.join(' ') + '» (строка ' + (i + 1) + ')'); });
    const r = el.getBoundingClientRect(); if (r.right > (el.tagName === 'H1' ? 700 : 1240)) bad.push(el.closest('.c').id + ': вылезает за край');
  }
  return bad;
});
console.log(issues.length ? 'ВИСЯЧИЕ:\n' + issues.join('\n') : 'висячих строк нет');
for (const id of await p.$$eval('.c', els => els.map(e => e.id))) await p.locator('#' + id).screenshot({ path: `${out}/${id}.png` });
await b.close();
