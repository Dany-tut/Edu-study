import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
export default defineConfig({cacheDir:'/tmp/iskra-writing-modes-vite-cache',optimizeDeps:{entries:['qa/lesson-writing-modes/index.html']},plugins:[{name:'writing-fixture-api',enforce:'pre',resolveId(source,importer){
 if(importer&&!importer.includes('/qa/journal-blocks-approved/supabase.ts')&&/\/supabase(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/supabase.ts')
}},react()],define:{__APP_VERSION__:'"QA-writing-modes"',__APP_BUILD__:'0',__APP_COMMIT__:'"7baf904c+writing-modes"'},server:{host:'127.0.0.1',port:18803,strictPort:true}})
