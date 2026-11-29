import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'

mkdirSync('node_modules/.cache', { recursive: true })
for (const native of [false, true]) {
  const result = await build({
    stdin: { contents: `export * from './src/lib/appIcon'; export * from './src/lib/nativeMoreSettings'; export * from '@capacitor/core'`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', write: false,
    define: { 'import.meta.env.VITE_IOS_NATIVE_MORE': '"on"' },
    plugins: [{ name: 'native-fixture', setup(builder) {
      builder.onResolve({ filter: /^@capacitor\/core$|\/i18n$|\/themeStore$/ }, args => ({ path: args.path, namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path === '@capacitor/core' ? `
        export const calls = [], registrations = [];
        export const Capacitor = { isNativePlatform: () => ${native}, getPlatform: () => '${native ? 'ios' : 'web'}' };
        export function registerPlugin(name) { registrations.push(name); return {
          get: async () => ({ supported: true, name: null }),
          set: async options => { calls.push({ set: options }) },
          showMoreSetting: async options => { calls.push(options); return {} }
        } }
      ` : args.path.endsWith('/i18n') ? `export const useLang = { getState: () => ({ lang: 'ru' }) }` : `export const useTheme = { getState: () => ({ dark: false }) }` }))
    } }],
  })
  const file = `native-more-${native}.mjs`
  writeFileSync(`node_modules/.cache/${file}`, result.outputFiles[0].text)
  const mod = await import(`../node_modules/.cache/${file}`)
  assert.deepEqual(mod.registrations, ['AppIcon'], 'Both consumers must share one plugin registration')
  assert.equal(await mod.openNativeMoreSetting('theme', text => text), native)
  if (native) {
    assert.equal(mod.calls[0].setting, 'theme')
    assert.equal(mod.calls[0].selected, 'light')
    assert.deepEqual(mod.calls[0].options.map(option => option.id), ['light', 'dark'])
    await mod.useAppIcon.getState().load()
    assert.equal(mod.useAppIcon.getState().supported, true)
    assert.equal(await mod.useAppIcon.getState().choose('classic'), true)
    assert.deepEqual(mod.calls.at(-1), { set: { name: 'AppIcon-Classic' } })
  } else assert.equal(mod.calls.length, 0, 'Web must not invoke the native bridge')
}
console.log('PASS: single AppIcon registration, native settings and icon methods, web guard')
