// Стенд «Курс в записи» (dev-self-paced.html): «Группы → ▶ В записи» и журнал
// курса по модулям на демо-данных, без входа и базы.
//   ?view=groups (по умолчанию) | journal; ?theme=dark.
// Версия — по окну (PLATFORM): iPad покажет действия выбора в капсуле, а без
// TeacherIpadRail их не видно — на стенде проверяется раскладка.
import './lib/platform'
import { createRoot } from 'react-dom/client'
import SelfPacedPanel from './components/teacher/selfPaced/SelfPacedPanel'
import { SelfPacedJournalSection } from './components/teacher/selfPaced/SelfPacedJournal'
import { selfPacedDemo } from './lib/selfPacedDemo'
import './index.css'

const q = new URLSearchParams(location.search)
if (q.get('theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark')
const data = selfPacedDemo()
const view = q.get('view') ?? 'groups'

function Stand() {
  const course = data.courses[0]
  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto', background: 'var(--color-bg-card, var(--color-bg-2))', borderRadius: 24, padding: '16px 8px' }}>
        {view === 'journal'
          ? <SelfPacedJournalSection course={course} learners={data.learners} />
          : <SelfPacedPanel data={data} search="" />}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Stand />)
