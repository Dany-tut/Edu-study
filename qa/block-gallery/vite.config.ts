import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
export default defineConfig({cacheDir:'/tmp/iskra-block-gallery-vite-cache',optimizeDeps:{entries:['qa/block-gallery/index.html','qa/journal-blocks-approved/index.html']},plugins:[{name:'gallery-fixture-api',enforce:'pre',resolveId(source,importer){
 if(importer&&!importer.includes('/qa/journal-blocks-approved/supabase.ts')&&/\/supabase(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/supabase.ts')
 if(importer&&/\/lib\/useGroups(?:\.ts)?$/.test(source))return path.resolve('qa/journal-blocks-approved/groups.ts')
}},react()],define:{__APP_VERSION__:'"QA-gallery"',__APP_BUILD__:'0',__APP_COMMIT__:'"23f3ddc7+gallery"'},server:{host:'127.0.0.1',port:18787,strictPort:true}})
