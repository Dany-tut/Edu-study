// Стенд «Уведомления в Telegram» ученика (dev-telegram.html).
//
// ЗАЧЕМ. Карточка и шторка живут в профиле, а он открывается только вошедшему
// ученику. Здесь — те же компоненты с подменённым сервером:
//   ?state=unlinked (по умолчанию) | linked | blocked; ?view=card | row | ask;
//   ?theme=dark; ?p=pc|ipad|iphone|android.
// Тот же стенд для «Отчётов в Taskly»: ?view=taskly | taskly-row | taskly-sheet, ?role=student|teacher.
import './lib/platform'
import { createRoot } from 'react-dom/client'
import { supabase } from './lib/supabase'
import { StudentTelegramSection, StudentTelegramRow } from './components/StudentTelegram'
import LoginMethods from './components/teacher/TeacherLoginMethods'
import TelegramAsk from './components/TelegramAsk'
import { TasklySection, TasklyRow, TasklySheetBody } from './components/TasklyConnect'
import './index.css'

const q = new URLSearchParams(location.search)
if (q.get('theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark')
if (q.get('p')) document.documentElement.dataset.platform = q.get('p')!
const state = q.get('state') ?? 'unlinked'
const view = q.get('view') ?? 'card'

const status = {
  linked: state !== 'unlinked', username: 'masha_k', first_name: 'Маша', linked_at: '2026-12-10T09:00:00Z',
  blocked_at: state === 'blocked' ? '2026-12-10T10:00:00Z' : null, prefs: {},
}
const sb = supabase as unknown as { rpc: unknown; functions: { invoke: unknown } }
sb.rpc = async (name: string) => {
  if (name === 'tg_my_status') return { data: [status], error: null }
  if (name === 'taskly_my_status') return { data: [{ linked: state !== 'unlinked', linked_at: status.linked_at, prefs: {} }], error: null }
  return { data: true, error: null }
}
Object.getPrototypeOf(supabase.functions).invoke = async (name: string) => ({ data: { url: name === 'taskly' ? 'https://taskly-api.example/hub/connect?src=iskra&code=0123456789abcdef0123456789abcdef' : 'https://t.me/iskra_bot?start=0123456789abcdef0123456789abcdef', expires_at: new Date(Date.now() + 9e5).toISOString() }, error: null })

if (view === 'ask') localStorage.removeItem('iskra:tgAsk:v1')

function App() {
  const role = q.get('role') === 'teacher' ? 'teacher' : 'student'
  if (view === 'ask') return <TelegramAsk />
  if (view === 'taskly') return <div className="profile-settings-main" style={{ width: 640, margin: '24px auto' }}><StudentTelegramSection /><TasklySection role={role} /></div>
  if (view === 'taskly-sheet') return <div style={{ maxWidth: 402, margin: '0 auto', padding: 16 }}><TasklySheetBody role={role} /></div>
  if (view === 'taskly-row') return (
    <div style={{ maxWidth: 402, margin: '0 auto', padding: 16 }}>
      <div style={{ background: 'var(--color-bg-2)', borderRadius: 16, overflow: 'hidden' }}>
        <StudentTelegramRow rowHeight={56} /><TasklyRow role={role} rowHeight={56} />
      </div>
    </div>
  )
  if (view === 'row') return (
    <div style={{ maxWidth: 402, margin: '0 auto', padding: 16 }}>
      <div style={{ background: 'var(--color-bg-2)', borderRadius: 16, overflow: 'hidden' }}>
        <StudentTelegramRow rowHeight={56} />
      </div>
    </div>
  )
  return <div className="profile-settings-main" style={{ width: 640, margin: '24px auto' }}><LoginMethods student /><StudentTelegramSection /></div>
}
createRoot(document.getElementById('root')!).render(<App />)
