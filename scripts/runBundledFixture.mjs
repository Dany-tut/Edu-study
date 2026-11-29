// Run repository TS imports with Vite-style resolution, without backend access.
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const entry = process.argv[2]
if (!/^scripts\/check\w+\.mjs$/.test(entry ?? '')) throw Error('Expected scripts/checkName.mjs')
const dir = mkdtempSync(join(tmpdir(), 'iskra-fixture-'))
try {
  const outfile = join(dir, 'check.mjs')
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm',
    define: { 'import.meta.env': '{}' }, logLevel: 'error',
    plugins: [{ name: 'fixture-backend-boundary', setup(b) {
      b.onResolve({ filter: /\/supabase(?:\.ts)?$/ }, () => ({ path: 'backend', namespace: 'fixture' }))
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
        export const SUPABASE_URL='https://fixture.invalid', SUPABASE_KEY='fixture';
        export const supabase=new Proxy({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}},
          {get(target,key){if(key in target)return target[key];throw Error('Unexpected backend access: '+String(key))}});
      ` }))
    } }],
  })
  await import(pathToFileURL(outfile).href)
} finally { rmSync(dir, { recursive: true, force: true }) }
