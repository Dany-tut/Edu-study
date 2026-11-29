import React from 'react'
import { createRoot } from 'react-dom/client'
import AdminTestData from '../../src/components/teacher/AdminTestData'
import TestDataCalendarTask from '../../src/components/teacher/TestDataCalendarTask'
import { useTeacher } from '../../src/store/teacherStore'
import '../../src/index.css'

function Stand() {
  const page = useTeacher(s => s.activePage)
  return <main style={{ maxWidth: 1080, padding: 24, margin: '0 auto' }}>
    {page === 'admin' ? <AdminTestData /> : <><h1>Тестовая неделя</h1><TestDataCalendarTask start="2026-12-06" /></>}
  </main>
}
if (import.meta.env.DEV) {
  useTeacher.setState({ activePage: 'home', tasksLoaded: true, tasks: [{ id: 'fixture-task', typeId: 'iskra-test-data-refresh', typeLabel: 'Тестовые данные', typeBg: null, typeColor: null, title: 'Обновить тестовый календарь', date: '2026-12-06', time: '10:00', comment: '', done: false }] })
  createRoot(document.getElementById('root')!).render(<Stand />)
}
