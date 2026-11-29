import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
export default defineConfig({root:process.cwd(),cacheDir:'/tmp/iskra-structure-placement-vite-cache',optimizeDeps:{entries:['qa/structure-placement/index.html']},plugins:[{name:'qa-transport',enforce:'pre',resolveId(source){if(/(?:^|\/)supabase(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/supabase.ts')}},react()],define:{__APP_VERSION__:'"QA-structure-placement"',__APP_BUILD__:'0',__APP_COMMIT__:'"2075a1c02+structure-placement"'},server:{host:'127.0.0.1',port:18813,strictPort:true}})
