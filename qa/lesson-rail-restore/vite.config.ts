import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
export default defineConfig({cacheDir:'/tmp/iskra-lesson-rail-restore-vite-cache',optimizeDeps:{entries:['qa/lesson-rail-restore/index.html']},plugins:[{name:'fixture-api',enforce:'pre',resolveId(source,importer){if(importer&&!importer.includes('/qa/lesson-rail-restore/supabase.ts')&&/\/supabase(?:\.ts)?$/.test(source))return path.resolve('qa/lesson-rail-restore/supabase.ts')}},react()],define:{__APP_VERSION__:'"qa"',__APP_BUILD__:'0',__APP_COMMIT__:'"557a4466+lesson-rail-restore"'},server:{host:'127.0.0.1',port:18773,strictPort:true}})
