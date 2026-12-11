import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import TeacherLessonReadiness from '../../src/components/teacher/widgets/TeacherLessonReadiness'
import { useIpadRailActions } from '../../src/store/ipadRailActionsStore'

function Stand() {
  const [dock, setDock] = useState<HTMLDivElement | null>(null)
  const rail = useIpadRailActions(s => s.actions)
  return <>
    <div style={{ margin: 'min(35vh, 200px) 12px 0', maxWidth: 420, height: 236 }}>
      <TeacherLessonReadiness standalone telegramDock={dock} />
    </div>
    <div ref={setDock} className="teacher-preparation-telegram-dock" style={{ position: 'fixed', bottom: 12, right: 12 }} />
    <aside style={{ position: 'fixed', right: 12, bottom: 90 }}>
      {rail.map(action => <button key={action.id} disabled={action.disabled} aria-label={action.label} onClick={action.onClick}>{action.label}</button>)}
    </aside>
  </>
}
createRoot(document.getElementById('root')!).render(<Stand />)
