import '../../src/lib/polyfills'
import '../../src/index.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import ExampleGroups from '../../src/components/teacher/journalStand/ExampleGroups'
import { StudentPanel } from '../../src/pages/teacher/TeacherGroupsPage'
import { journalDemo } from '../../src/data/courseJournalDemo'
import { startTextFades } from '../../src/lib/textFades'
startTextFades()
function Panel() {
  const data = journalDemo(), student = data.students[0], group = data.groups[0]
  const [action, setAction] = useState('')
  return <main style={{ display: 'flex', height: '100dvh', maxWidth: 344, marginInline: 'auto' }}>
    <StudentPanel student={student} group={group} onClose={() => setAction('close')} onDelete={async () => { setAction('delete') }}
      onOpenFullCard={() => setAction('profile')} onAddHomework={() => setAction('homework')} onAddToGroup={() => setAction('group')}
      onSaveComment={async () => true} onResetPassword={async () => ''} />
    <output aria-label="Последнее действие" style={{ position:'fixed', top:0, left:0 }}>{action}</output>
  </main>
}
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('panel') ? <Panel /> : <ExampleGroups />)
