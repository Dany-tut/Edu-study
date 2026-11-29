import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
export default defineConfig({cacheDir:'/tmp/iskra-journal-blocks-approved-vite-cache',optimizeDeps:{entries:['qa/journal-blocks-approved/index.html']},plugins:[{name:'qa-only-api',enforce:'pre',resolveId(source,importer){
 if(importer&&!importer.includes('/qa/journal-blocks-approved/supabase.ts')&&/\/supabase(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/supabase.ts')
 if(importer&&/\/lib\/useGroups(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/groups.ts')
}},react()],define:{__APP_VERSION__:'"QA-approved"',__APP_BUILD__:'0',__APP_COMMIT__:'"c8f263c8+approved"'},server:{host:'127.0.0.1',port:18771,strictPort:true}})
