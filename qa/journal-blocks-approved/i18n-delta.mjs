import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const list=execFileSync('rg',['--files','src'],{encoding:'utf8'}).trim().split('\n').filter(p=>/\.tsx?$/.test(p))
const changed=new Set(execFileSync('git',['diff','HEAD','--name-only','--','src'],{encoding:'utf8'}).trim().split('\n'))
const tracked=new Set(execFileSync('git',['ls-files','src'],{encoding:'utf8'}).trim().split('\n'))
const get=(file,baseline)=>baseline&&changed.has(file)?execFileSync('git',['show','HEAD:'+file],{encoding:'utf8'}):readFileSync(file,'utf8')
const lit=/\b(t|tr)\(\s*(['"`])((?:[^'"`\\\n]|\\.)*?)\2|(['"`])((?:[^'"`\\\n]|\\.)*?)\4/g
function holes(baseline){const dictionary=new Set([...get('src/lib/i18nEn.ts',baseline).matchAll(/^\s*(['"])((?:[^'"\\]|\\.)*?)\1\s*:/gm)].map(m=>m[2]));const result=new Map();for(const file of list){if(file==='src/lib/i18nEn.ts'||file.startsWith('src/data/')||['src/lib/translit.ts','src/lib/answerMatch.ts','src/lib/pairing.ts','src/lib/i18nContentEn.ts'].includes(file)||baseline&&!tracked.has(file))continue;for(const m of get(file,baseline).matchAll(lit))if(m[1]&&/[А-Яа-яЁё]/.test(m[3])&&!dictionary.has(m[3]))result.set(m[3],file)}return result}
const before=holes(true),after=holes(false);const added=[...after].filter(([key])=>!before.has(key));console.log(JSON.stringify({baseline:before.size,current:after.size,newMissing:added,existingChangedFiles:[...after].filter(([,file])=>changed.has(file))},null,2));if(added.length)process.exitCode=1
