import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/lib/platform'
import { useTheme } from '../../src/store/themeStore'
import ScreenHotspotEditor from '../../src/components/teacher/ScreenHotspotEditor'
import ConfirmHost from '../../src/components/ConfirmHost'
import type { HotspotSpec } from '../../src/lib/screenHotspot'
import '../../src/index.css'
const q = new URLSearchParams(location.search)
document.documentElement.dataset.platform = q.get('p') ?? 'pc'
if (useTheme.getState().dark !== (q.get('theme') === 'dark')) useTheme.getState().toggle()
function App() {
  const [spec, setSpec] = useState<HotspotSpec>()
  return <main style={{ maxWidth: 1000, margin: '0 auto', padding: 20, color: 'var(--color-text)' }}>
    <h1 style={{ fontSize: 22 }}>Найди на экране</h1>
    <ScreenHotspotEditor value={spec} onChange={setSpec} accent={{ color: 'var(--color-green-text)', bg: 'var(--color-green-soft)', fill: 'var(--color-green-fill)' }} />
    <pre data-testid="spec" style={{ display: 'none' }}>{JSON.stringify(spec)}</pre><ConfirmHost />
  </main>
}
createRoot(document.getElementById('root')!).render(<App />)
