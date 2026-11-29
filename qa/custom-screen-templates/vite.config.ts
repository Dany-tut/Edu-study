import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export default defineConfig({
  plugins: [react()],
  cacheDir: join(tmpdir(), 'iskra-screen-templates-vite'),
  optimizeDeps: { entries: ['qa/custom-screen-templates/index.html'] },
  define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://screen-templates.test'), 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('fixture-public-key') },
  server: { host: '127.0.0.1', port: 5189, strictPort: true },
})
