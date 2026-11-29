import { OPEN_TEST_DATA_EVENT } from '../../../lib/adminTestData'
import { useState, useEffect } from 'react'
import MobileTeacherNav, { type MTab } from './MobileTeacherNav'
import MobileTeacherDay from './MobileTeacherDay'
import MobileTeacherCalendar from './MobileTeacherCalendar'
import MobileTeacherStudents from './MobileTeacherStudents'
import MobileTeacherGradebook from './MobileTeacherGradebook'
import MobileTeacherProfile from './MobileTeacherProfile'
import MobileTeacherParentReports from './MobileTeacherParentReports'
import MobileTeacherStorefront from './MobileTeacherStorefront'
import { useFeature } from '../../../lib/teacherFeatures'
import { useTeacherAccess, type TeacherTabId } from '../../../lib/teacherAccess'
import { useDeskStore } from '../../../store/deskStore'
import { useTeacher } from '../../../store/teacherStore'
import { PLATFORM } from '../../../lib/platform'
import NotificationSheet from '../../NotificationSheet'
import './mobileTeacher.css'

// Each mobile tab maps to a desktop nav tab for access checks (profile is always
// available). Hiding the matching desktop tab hides the mobile one too.
const MTAB_TAB: Record<MTab, TeacherTabId | null> = {
  home: 'home',
  calendar: 'home',
  students: 'groups',
  review: 'gradebook',
  gradebook: 'gradebook',
  profile: null,
}

// ─────────────────────────────────────────────────────────────────────────────
// MobileTeacherApp — the MOBILE-ONLY teacher shell. Mounted only below the lg
// breakpoint by TeacherDashboardPage; the desktop teacher layout is untouched.
// Owns its own tab state (separate from the desktop TeacherPage enum) so the
// two layouts never interfere.
// ─────────────────────────────────────────────────────────────────────────────

export default function MobileTeacherApp({ widgetsReady }: { widgetsReady: boolean }) {
  const libraryOpen = useDeskStore(s => s.showWidgetLibrary)
  const [tab, setTab] = useState<MTab>(() => {
    const page = useTeacher.getState().activePage
    if (page === 'gradebook') return 'gradebook'
    return page === 'admin' || (PLATFORM === 'iphone' && page === 'profile-settings') ? 'profile' : 'home'
  })
  const teacherPage = useTeacher(s => s.activePage)
  const pendingJournal = useTeacher(s => s.pendingGradebookLessonId)
  useEffect(() => {
    if (teacherPage === 'gradebook' || pendingJournal) setTab('gradebook')
    else if (teacherPage === 'admin' || teacherPage === 'profile-settings') setTab('profile')
    else if (teacherPage === 'groups') setTab('students')
  }, [teacherPage, pendingJournal])
  useEffect(() => {
    const open = () => setTab('profile')
    window.addEventListener(OPEN_TEST_DATA_EVENT, open)
    return () => window.removeEventListener(OPEN_TEST_DATA_EVENT, open)
  }, [])
  const [notifOpen, setNotifOpen] = useState(false)
  // «Отчёты родителям» — экран поверх вкладки «Ещё», только при включённой функции.
  const reportsOn = useFeature('parent_report')
  const [reportsOpen, setReportsOpen] = useState(() => useTeacher.getState().activePage === 'parent-reports')
  const showReports = reportsOn && reportsOpen && tab === 'profile'
  useEffect(() => { if (teacherPage === 'parent-reports') { setReportsOpen(true); setTab('profile') } }, [teacherPage])
  const [storefrontOpen, setStorefrontOpen] = useState(() => useTeacher.getState().activePage === 'storefront')
  const showStorefront = storefrontOpen && tab === 'profile'
  useEffect(() => { if (teacherPage === 'storefront') { setStorefrontOpen(true); setTab('profile') } }, [teacherPage])
  const closeStorefront = () => { setStorefrontOpen(false); if (useTeacher.getState().activePage === 'storefront') useTeacher.getState().setActivePage('home') }
  const closeReports = () => { setReportsOpen(false); if (useTeacher.getState().activePage === 'parent-reports') useTeacher.getState().setActivePage('home') }
  const [dayDetailOpen, setDayDetailOpen] = useState(false)
  const [reviewDetailOpen, setReviewDetailOpen] = useState(false)

  // Admin-configured access — hide revoked tabs (mirrors the desktop gating).
  const canTab = useTeacherAccess(s => s.canTab)
  useTeacherAccess(s => s.hiddenTabs)
  const isHidden = (t: MTab) => { const d = MTAB_TAB[t]; return d !== null && !canTab(d) }

  // If the active tab was revoked, fall back to the first allowed one (profile
  // is always available, so there is always a target).
  useEffect(() => {
    if (!isHidden(tab)) return
    const first = (['home', 'calendar', 'students', 'gradebook', 'profile'] as MTab[]).find(t => !isHidden(t) && (PLATFORM !== 'iphone' || t !== 'calendar'))
    setTab(first ?? 'profile')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, canTab])

  return (
    <div inert={libraryOpen} className="mobile-teacher-app lg:hidden">
      {tab === 'home'      && <MobileTeacherDay onNavigate={next => setTab(next === 'review' ? 'gradebook' : next)} onDetailChange={setDayDetailOpen} onOpenNotifications={() => setNotifOpen(true)} />}
      {PLATFORM !== 'iphone' && tab === 'calendar' && <MobileTeacherCalendar />}
      {tab === 'students'  && <MobileTeacherStudents />}

      {tab === 'gradebook' && <MobileTeacherGradebook onBack={() => setTab('profile')} />}
      {tab === 'profile'   && !showReports && !showStorefront && <MobileTeacherProfile onOpenStorefront={() => setStorefrontOpen(true)} onOpenReports={reportsOn ? () => setReportsOpen(true) : undefined} onOpenWidgets={widgetsReady && !isHidden('home') ? () => useDeskStore.getState().setShowWidgetLibrary(true) : undefined} onOpenJournal={!isHidden('gradebook') ? () => setTab('gradebook') : undefined} onOpenNotifications={() => setNotifOpen(true)} />}

      {showReports && <MobileTeacherParentReports onBack={closeReports} />}
      {showStorefront && <MobileTeacherStorefront onBack={closeStorefront} />}

      <NotificationSheet native={PLATFORM === 'iphone' && tab === 'home'} open={notifOpen} onClose={() => setNotifOpen(false)} />
      {/* iPad (§1.1): нижней навигации айфона нет — её заменяет капсула справа
          (TeacherIpadRail). iPhone/Android — без изменений. */}
      {PLATFORM !== 'ipad' && !(tab === 'home' && dayDetailOpen) && <MobileTeacherNav active={tab} onChange={setTab} hidden={(['home','calendar','students','gradebook','profile'] as MTab[]).filter(item => isHidden(item) || (PLATFORM === 'iphone' && item === 'calendar'))} />}
    </div>
  )
}
