import {defineConfig,mergeConfig} from 'vite'
import base from './vite.config'
export default mergeConfig(base,defineConfig({cacheDir:'node_modules/.cache/journal-lines-vite',optimizeDeps:{entries:['qa/journal-two-lines/index.html']},server:{hmr:false}}))
