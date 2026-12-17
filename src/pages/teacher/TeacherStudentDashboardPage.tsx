import OpticalText from '../../components/OpticalText'
import StudentDetailsEditor from '../../components/teacher/StudentDetailsEditor'
import { btn } from '../../lib/pillStyles'
import { profileReadLifetime } from '../../lib/profileReadLifetime'
import { textFadeStyle } from '../../lib/textFades'
import { SubjectMark } from '../../components/icons/SubjectMark'
import { useState, useCallback, useEffect, useRef } from 'react'
import { isSchoolStudent, ICON_GAP } from '../../lib/subjects'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft, Phone, Send, User, TrendingUp, ClipboardCheck, Clock,
  Award, Target, XCircle, CheckCircle2, Layers, BookOpen, Dumbbell,
  Star, Calendar, BarChart3, Download, CreditCard, MessageSquare,
  CheckCheck, AlertCircle, Percent, FlaskConical, Atom, Brain, ChevronDown, Pencil,
} from '../../components/icons/appIcons'
import { useTeacher } from '../../store/teacherStore'
import { useGroups, useAllStudents } from '../../lib/useGroups'
import { contactHref, contactLabel } from '../../lib/contactLink'
import type { Student, Group } from '../../data/teacherMockData'
import { loadAnonResults, type AnonDiagResult } from '../../data/diagnosticData'
import {
  fetchStudentActiveCourses, type StudentCourseInfo,
  fetchStudentHwHistory, type StudentHwItem,
  fetchStudentLessonHistory, type StudentLessonItem,
  fetchStudentScoreDynamics,
  fetchStudentTrainerSections, type TrainerSection,
  fetchStudentWrongTasks, type WrongTask,
  fetchStudentActivity,
  fetchStudentSessionDays,
} from '../../lib/db'
import { useT, t, useTc, tn } from '../../lib/i18n'
import BackCircle from '../../components/BackCircle'
import { AvatarPhotoFill } from '../../components/AvatarPhoto'
import './studentProfile.css'
import { useScrollFades } from '../../lib/useScrollFades'
import { useIsDesktop } from '../../lib/useIsDesktop'
import StudentTgLink from '../../components/teacher/StudentTgLink'
import { TestlySummaryCard } from '../../components/teacher/TestlySummary'
import { PLATFORM } from '../../lib/platform'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function nameInitials(name: string) {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
}
function Avatar({ student, size = 56 }: { student: Student; size?: number }) {
  return (
    <div className="student-profile-avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.32 }}>
      {nameInitials(tn(student.name))}
      <AvatarPhotoFill path={student.avatarPath} />
    </div>
  )
}

function SectionHeader({ icon: Icon, label, accent }: { icon: React.FC<{ size?: number; style?: React.CSSProperties }>; label: string; accent?: string }) {
  return (
    <h2 className="student-profile-section-title">
      <Icon size={16} style={{ color: accent ?? 'var(--color-text-3)', flexShrink: 0 }} />
      <span>{label}</span>
    </h2>
  )
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      minWidth: 0, padding: 22, borderRadius: 20,
      background: 'var(--color-bg-card, rgba(var(--glass-rgb), 0.96))',
      border: '1px solid var(--color-border-soft)',
      boxShadow: 'var(--shadow-1)',
      ...style,
    }}>
      {children}
    </div>
  )
}

function ScoreBar({ label, icon: Icon, value, color, bg }: { label: string; icon: React.FC<{ size?: number; strokeWidth?: number; style?: React.CSSProperties }>; value: number; color: string; bg: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--color-bg)', borderRadius: 12 }}>
      <div style={{ width: 28, height: 28, borderRadius: 8, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={13} strokeWidth={2} style={{ color }} />
      </div>
      <span style={{ fontSize: 13, color: 'var(--color-text)', flex: 1 }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ width: 80, height: 5, borderRadius: 999, background: 'var(--color-bg-5)', overflow: 'hidden' }}>
          <motion.div initial={{ width: 0 }} animate={{ width: `${value}%` }} transition={{ duration: 0.38, delay: 0.1 }}
            style={{ height: '100%', background: color, borderRadius: 999 }} />
        </div>
        <span style={{ fontSize: 13, fontWeight: 700, color, minWidth: 32, textAlign: 'right' }}>{value}%</span>
      </div>
    </div>
  )
}

function SectionRow({ section, correct, total }: { section: string; correct: number; total: number }) {
  const pct = total ? correct / total : 0
  const color = pct >= 0.7 ? 'var(--color-green-text)' : pct >= 0.4 ? '#FAC775' : '#F09595'
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{section}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color, flexShrink: 0, marginLeft: 8 }}>{correct}/{total} · {Math.round(pct * 100)}%</span>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: 'var(--color-bg-5)', overflow: 'hidden', display: 'flex' }}>
        <motion.div initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.38, delay: 0.1 }}
          style={{ height: '100%', background: color, flexShrink: 0 }} />
        <motion.div initial={{ width: 0 }} animate={{ width: `${((total - correct) / total) * 100}%` }} transition={{ duration: 0.38, delay: 0.1 }}
          style={{ height: '100%', background: '#F4B3B344', flexShrink: 0 }} />
      </div>
    </div>
  )
}

// ─── PDF export via browser print ─────────────────────────────────────────────
// Renders the card into an isolated off-screen iframe and prints only that, so
// the live page is never hidden/mutated (which used to blank the preview and
// leak the plain-text card onto the page).
export function printStudentCard(studentName: string) {
  const el = document.getElementById('student-dashboard-print')
  if (!el) return

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (!doc) { iframe.remove(); return }

  doc.open()
  doc.write(
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<style>@page{margin:16mm 14mm;size:A4}` +
    `body{font-family:system-ui,-apple-system,sans-serif;color:#111;margin:0}</style>` +
    `</head><body>${el.innerHTML}</body></html>`
  )
  doc.close()
  doc.title = t('Карточка') + ' — ' + studentName
  doc.querySelectorAll('details').forEach(section => { section.open = true })

  let done = false
  const cleanup = () => { if (done) return; done = true; setTimeout(() => iframe.remove(), 100) }

  const win = iframe.contentWindow!
  win.onafterprint = cleanup
  // Give the iframe a tick to lay out, then print just its content.
  setTimeout(() => { win.focus(); win.print() }, 50)
  // Safety net if onafterprint never fires (some browsers).
  setTimeout(cleanup, 60000)
}

// ─── Diagnostic pill row ──────────────────────────────────────────────────────
function DiagnosticPillRow({ results }: { results: AnonDiagResult[] }) {
  const t = useT()
  const [expanded, setExpanded] = useState<string | null>(null)

  function getAccent(r: AnonDiagResult) {
    if (r.subject === 'logic') return '#f59e0b'
    if (r.subject === 'biology') return '#22c55e'
    return '#7c3aed'
  }
  function getSoft(r: AnonDiagResult) {
    if (r.subject === 'logic') return 'rgba(245,166,35,0.12)'
    if (r.subject === 'biology') return 'rgba(34,197,94,0.12)'
    return 'rgba(124,58,237,0.12)'
  }
  function getLabel(r: AnonDiagResult) {
    if (r.subject === 'logic') return t('Скрининг мышления')
    if (r.subject === 'biology') return t('Биология')
    return t('Химия')
  }
  function getIconComp(r: AnonDiagResult) {
    if (r.subject === 'logic') return Brain
    if (r.subject === 'biology') return FlaskConical
    return Atom
  }
  function getPct(r: AnonDiagResult) {
    const secs = Object.entries(r.results)
    const total = secs.reduce((a, [, v]) => a + v.total, 0)
    const correct = secs.reduce((a, [, v]) => a + v.correct, 0)
    return total ? Math.round((correct / total) * 100) : 0
  }

  const expandedResult = results.find(r => r.id === expanded) ?? null

  return (
    <div style={{ marginBottom: 20 }}>
      {/* Pills row */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        padding: '10px 14px', borderRadius: 16,
        background: 'transparent',
      }}>
        {results.map(r => {
          const accent = getAccent(r)
          const pct = getPct(r)
          const pctColor = pct >= 70 ? 'var(--color-green-text)' : pct >= 40 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
          const label = getLabel(r)
          const Icon = getIconComp(r)
          const date = new Date(r.timestamp).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' })
          const isOpen = expanded === r.id
          return (
            <motion.button
              key={r.id}
              onClick={() => setExpanded(isOpen ? null : r.id)}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '8px 14px', borderRadius: 999,
                border: `1.5px solid ${isOpen ? accent + '70' : accent + '35'}`,
                background: isOpen ? `${accent}1C` : `${accent}0D`,
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <Icon size={14} style={{ color: accent, flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{label}</span>
              <span style={{ fontSize: 11, color: 'var(--color-text-3)' }}>{date}</span>
              <span style={{ fontSize: 15, fontWeight: 800, color: pctColor, marginLeft: 2 }}>{pct}%</span>
              <ChevronDown size={12} style={{ color: 'var(--color-text-3)', transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.22s', flexShrink: 0 }} />
            </motion.button>
          )
        })}
      </div>

      {/* Expanded detail panel */}
      <AnimatePresence mode="wait">
        {expandedResult && (() => {
          const r = expandedResult
          const accent = getAccent(r)
          const soft = getSoft(r)
          const isLogic = r.subject === 'logic'
          const sections = Object.entries(r.results)
          const sortedSections = isLogic
            ? [...sections].sort((a, b) => {
                const pa = a[1].total ? a[1].correct / a[1].total : 0
                const pb = b[1].total ? b[1].correct / b[1].total : 0
                return pb - pa
              })
            : sections
          const topSection = isLogic ? sortedSections[0] : null
          const pct = getPct(r)
          const pctColor = pct >= 70 ? 'var(--color-green-text)' : pct >= 40 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
          const Icon = getIconComp(r)
          const label = getLabel(r)
          const date = new Date(r.timestamp).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' })
          return (
            <motion.div
              key={r.id}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
              style={{ overflow: 'hidden' }}
            >
              <div style={{ marginTop: 8, borderRadius: 16, border: `1px solid ${accent}30`, overflow: 'hidden' }}>
                {/* Header */}
                <div style={{ padding: '14px 18px', background: soft, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 38, height: 38, borderRadius: 11, background: `${accent}25`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={18} style={{ color: accent }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{label}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginTop: 1 }}>
                      {date}
                      {isLogic && topSection && (
                        <span style={{ marginLeft: 8, color: accent, fontWeight: 600 }}>· {t('сильнее:')} {topSection[0]}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: pctColor, letterSpacing: -1 }}>{pct}%</div>
                </div>
                {/* Section bars grid */}
                <div style={{ padding: '14px 18px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {sortedSections.map(([sec, { correct: c, total: t }]) => {
                    const p = t ? Math.round((c / t) * 100) : 0
                    const col = p >= 70 ? 'var(--color-green-text)' : p >= 40 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
                    return (
                      <div key={sec}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ fontSize: 12, color: 'var(--color-text-2)', fontWeight: 500, overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap', maxWidth: '75%' }}>{sec}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: col, flexShrink: 0 }}>{c}/{t}</span>
                        </div>
                        <div style={{ height: 5, borderRadius: 999, background: 'var(--color-bg-5)', overflow: 'hidden' }}>
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${p}%` }}
                            transition={{ duration: 0.38, delay: 0.1 }}
                            style={{ height: '100%', borderRadius: 999, background: col }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </motion.div>
          )
        })()}
      </AnimatePresence>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
interface ProfileOptions {
  workPanel?: React.ReactNode
  onBack?: () => void
  backLabel?: string
}

export default function TeacherStudentDashboardPage(props: ProfileOptions = {}) {
  const selectedStudentId = useTeacher(s => s.selectedStudentId)
  const selectedGroupId = useTeacher(s => s.selectedGroupId)
  const { groups } = useGroups()
  const students = useAllStudents()
  return <StudentDashboardReport key={selectedStudentId} {...props}
    student={students.find(s => s.id === selectedStudentId)}
    group={groups.find(g => g.id === selectedGroupId)} />
}

export function StudentDashboardReport({ student: initialStudent, group: assignedGroup, workPanel, onBack, backLabel, inDrawer, exampleCourses }: ProfileOptions & {
  student?: Student
  group?: Group
  inDrawer?: boolean
  exampleCourses?: StudentCourseInfo[]
}) {
  const t = useT()
  const { tc, tn } = useTc()
  const setActivePage = useTeacher(s => s.setActivePage)
  const isDesktop = useIsDesktop()
  const example = exampleCourses !== undefined
  const [editing, setEditing] = useState(false)
  const allStudents = useAllStudents()
  const student = !example && !inDrawer
    ? allStudents.find(item => item.id === initialStudent?.id) ?? initialStudent
    : initialStudent
  const selectedStudentId = student?.id
  const cachedTrainerStats = useTeacher(s => s.studentTrainerStats)
  const studentTrainerStats = workPanel ? null : cachedTrainerStats

  const group = assignedGroup ?? { id: '', name: t('Пока без занятий'), subject: '' as Group['subject'], icon: '', level: '', color: '#9B6DFF', colorSoft: '#EFE0FF', startDate: '', studentCount: 0, lessonsCompleted: 0, totalLessons: 0 }

  const profileGroupLabel = group.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === student?.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ? '' : group.name

  const profileScroll = useRef<HTMLDivElement>(null)
  useScrollFades(profileScroll, !inDrawer && !!student)
  const [docked, setDocked] = useState(false)
  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setDocked((e.currentTarget as HTMLElement).scrollTop > 72)
  }, [])

  const [diagResults, setDiagResults] = useState<AnonDiagResult[]>([])
  useEffect(() => {
    if (example || !selectedStudentId) return
    loadAnonResults().then(all => setDiagResults(all.filter(r => r.linkedStudentId === selectedStudentId)))
  }, [selectedStudentId, example])

  const [loadedCourses, setStudentCourses] = useState<StudentCourseInfo[]>([])
  const studentCourses = exampleCourses ?? loadedCourses
  useEffect(() => {
    if (example || !student?.id) return
    fetchStudentActiveCourses(student.id, student.groupId ?? '').then(setStudentCourses)
  }, [example, student?.id, student?.groupId])

  const [hwHistory, setHwHistory] = useState<StudentHwItem[]>([])
  const [lessonHistory, setLessonHistory] = useState<StudentLessonItem[]>([])
  const [scoreDynamics, setScoreDynamics] = useState<number[]>([])
  const [trainerSections, setTrainerSections] = useState<TrainerSection[]>([])
  const [wrongTasks, setWrongTasks] = useState<WrongTask[]>([])
  const [activityHeat, setActivityHeat] = useState<number[]>(Array(28).fill(0))
  const [sessionDays, setSessionDays] = useState(0)

  useEffect(() => {
    if (example || !student?.id) return
    const sid = student.id
    const gid = student.groupId ?? ''
    if (!workPanel) fetchStudentHwHistory(sid).then(setHwHistory)
    fetchStudentLessonHistory(sid, gid).then(setLessonHistory)
    if (!workPanel) fetchStudentScoreDynamics(sid).then(setScoreDynamics)
  }, [example, student?.id, student?.groupId])

  useEffect(() => {
    if (example || !student?.id) return
    const sid = student.id
    const aid = student.authUserId
    return profileReadLifetime(signal => {
      fetchStudentTrainerSections(sid, aid, signal).then(value => { if (!signal.aborted) setTrainerSections(value) })
      fetchStudentWrongTasks(sid, aid, signal).then(value => { if (!signal.aborted) setWrongTasks(value) })
      fetchStudentActivity(sid, aid, signal).then(value => { if (!signal.aborted) setActivityHeat(value) })
      fetchStudentSessionDays(sid, aid, signal).then(value => { if (!signal.aborted) setSessionDays(value) })
    })
  }, [example, student?.id, student?.authUserId])

  const [diagExpanded, setDiagExpanded] = useState(true)

  if (!student || !group) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-muted)' }}>
        {t('Ученик не найден')}
      </div>
    )
  }

  const totalTrainer = studentTrainerStats?.totalCount ?? trainerSections.reduce((a, s) => a + s.total, 0)
  const correctTrainer = studentTrainerStats?.doneCount ?? trainerSections.reduce((a, s) => a + s.correct, 0)
  const wrongTrainer = studentTrainerStats?.wrongCount ?? (totalTrainer - correctTrainer)
  const completedHw = hwHistory.filter(h => !h.returned)
  // Use computed values from real DB activity; fall back to manually-set student fields
  const hwAvg = completedHw.length > 0
    ? completedHw.reduce((a, h) => a + (h.score / h.maxScore) * 100, 0) / completedHw.length
    : student.hwScore
  const attendedCount = lessonHistory.filter(l => l.attended).length
  const realAttendance = lessonHistory.length > 0
    ? Math.round((attendedCount / lessonHistory.length) * 100)
    : student.attendance

  // Student has meaningful activity beyond diagnostics
  const hasStats = hwAvg > 0 || student.testScore > 0 || realAttendance > 0 || student.trialScore != null || correctTrainer > 0

  const coursesCard = (
    <Card>
      <SectionHeader icon={BookOpen} label={t('Активные курсы')} accent={group.color} />
      {studentCourses.length === 0 ? (
        <div className="student-profile-empty">{t('Активных курсов пока нет.')}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {studentCourses.map(c => {
            const pct = c.totalLessons > 0 ? c.completedLessons / c.totalLessons : 0
            const pctColor = pct >= 0.7 ? 'var(--color-green-text)' : pct >= 0.4 ? 'var(--color-yellow-text)' : group.color
            return (
              <div key={c.id} style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--color-bg)', border: `1px solid ${group.color}20` }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', marginBottom: 2 }}>{tc(c.title)}</div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>{tc(c.subject)}</div>
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 800, color: pctColor, flexShrink: 0 }}>
                    {Math.round(pct * 100)}%
                  </span>
                </div>
                <div style={{ height: 6, background: 'var(--color-bg-5)', borderRadius: 99, overflow: 'hidden', marginBottom: 4 }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct * 100}%` }}
                    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    style={{ height: '100%', background: pctColor, borderRadius: 99 }}
                  />
                </div>
                <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>
                  {c.completedLessons} {t('из')} {c.totalLessons} {t('уроков пройдено')}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )

  const activityCard = (
    <Card>
      <SectionHeader icon={Star} label={t(workPanel ? 'Активность тренажёра (28 дней)' : 'Активность (28 дней)')} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
        {activityHeat.map((heat, i) => {
          const bg = heat === 0 ? 'var(--color-bg-5)' : heat === 1 ? 'rgba(52,200,119,0.18)' : heat === 2 ? 'rgba(52,200,119,0.45)' : 'var(--color-green-text)'
          return <div key={i} style={{ height: 22, borderRadius: 5, background: bg }} />
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
        <span style={{ fontSize: 10, color: 'var(--color-muted)' }}>{t('Меньше')}</span>
        {['var(--color-bg-5)', 'rgba(52,200,119,0.18)', 'rgba(52,200,119,0.45)', 'var(--color-green-text)'].map(c => (
          <div key={c} style={{ width: 12, height: 12, borderRadius: 3, background: c }} />
        ))}
        <span style={{ fontSize: 10, color: 'var(--color-muted)' }}>{t('Больше')}</span>
      </div>
    </Card>
  )

  const dockGlass: React.CSSProperties = {
    border: '1px solid var(--color-border-glass)',
    background: 'rgba(var(--glass-rgb), 0.86)',
    backdropFilter: 'var(--blur-glass)',
    WebkitBackdropFilter: 'var(--blur-glass)',
    boxShadow: 'var(--shadow-lg)',
    fontFamily: 'inherit',
  }

  return (
    <>
      {/* ── Docked pill row (fixed top, appears on scroll) ─────────────── */}
      {!inDrawer && <div className="docked-pills-row student-profile-dock">
        <AnimatePresence>
          {docked && (
            <motion.div
              key="student-dock"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: [0, 6, -3.5, 1.5, -0.5, 0] }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.38, ease: [0.34, 1.56, 0.64, 1] }}
              className="student-profile-dock-row"
            >
              <BackCircle onClick={onBack ?? (() => setActivePage('groups'))} label="Назад" style={isDesktop ? undefined : { width: 44, height: 44 }} />

              <div style={{
                flexShrink: 1, minWidth: 0, maxWidth: 260, overflow: 'hidden',
                 whiteSpace: 'nowrap',
                padding: '10px 16px', borderRadius: 999, ...dockGlass,
                fontSize: 14, fontWeight: 700, color: 'var(--color-text)', pointerEvents: 'auto',
              }}>
              <span data-text-fade="1" style={{ display: 'block', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}>{tn(student.name)}</span>
            </div>

              <div style={{ flexGrow: 1 }} />

              <motion.button
                whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}
                className="student-profile-dock-download"
                aria-label={t('Скачать PDF')}
                title={t('Скачать PDF')}
                onClick={() => printStudentCard(tn(student.name))}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
                  borderRadius: 999, ...dockGlass,
                  color: group.color, fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  pointerEvents: 'auto', border: `1px solid ${group.color}40`,
                }}
              >
                <Download size={14} strokeWidth={2} /> <span>{t('Скачать PDF')}</span>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>}

      <motion.div
        ref={profileScroll}
        onScroll={inDrawer ? undefined : onScroll}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
        style={inDrawer ? undefined : { flex: 1, overflowY: 'auto', marginTop: -100, paddingTop: 100, minHeight: 0 }}
      >
      {/* Hidden print container */}
      <div id="student-dashboard-print" style={{ display: 'none', fontFamily: 'system-ui, sans-serif', color: '#111' }}>
        <h1 style={{ fontSize: 24, marginBottom: 4 }}>{tn(student.name)}</h1>
        {workPanel}
        <p style={{ color: '#666', marginBottom: 16 }}>{t('Группа:')} {group.name} · <SubjectMark subject={group.subject} size={14} />{ICON_GAP}{tc(group.subject)}{isSchoolStudent(student) && <> · {t('Цель:')} {student.desiredScore} {t('баллов')}</>}</p>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 20 }}>
          <tbody>
            {[
              [t('Телефон'), student.phone],
              student.telegramLink ? [contactLabel(student.telegramLink).startsWith('VK') ? 'VK' : 'Telegram', contactLabel(student.telegramLink)] : null,
              [t('Начало занятий'), student.startedAt],
              [t('Последний вход'), student.lastVisit],
              workPanel ? null : [t('ДЗ (средний балл)'), `${Math.round(hwAvg)}%`],
              [t('Тесты'), `${student.testScore}%`],
              student.trialScore != null ? [t('Пробник'), `${student.trialScore}%`] : null,
              workPanel ? null : [t('Посещаемость'), `${realAttendance}%`],
              [t('Тренажёр: верно'), `${correctTrainer} ${t('из')} ${totalTrainer}`],
              [t('Тренажёр: ошибок'), String(wrongTrainer)],
            ].filter(Boolean).map((row, i) => (
              <tr key={i} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '6px 8px', color: '#666', width: 180 }}>{row![0]}</td>
                <td style={{ padding: '6px 8px', fontWeight: 600 }}>{row![1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 style={{ fontSize: 15, marginBottom: 8 }}>{t('Тренажёр — по разделам')}</h2>
        {trainerSections.map(s => (
          <div key={s.section} style={{ marginBottom: 6 }}>
            <span>{s.section}: </span>
            <strong>{s.correct}/{s.total} ({Math.round(s.correct / s.total * 100)}%)</strong>
          </div>
        ))}
        {!workPanel && <h2 style={{ fontSize: 15, marginBottom: 8, marginTop: 16 }}>{t('История домашних работ')}</h2>}
        {hwHistory.map((h, i) => (
          <div key={i} style={{ marginBottom: 4 }}>
            {tc(h.title)} · {h.date} — {h.returned ? t('Возвращено') : `${h.score}/${h.maxScore}`}
          </div>
        ))}
        <p style={{ color: '#999', fontSize: 11, marginTop: 24 }}>{t('Сформировано автоматически')} · {new Date().toLocaleDateString('ru-RU')}</p>
      </div>

      <div className={'student-profile-content' + (inDrawer ? ' is-in-drawer' : '')}>

        {/* ── In-flow toolbar (fades when docked) ─────────────────────── */}
        {!inDrawer && <motion.div
          animate={{ opacity: docked ? 0 : 1 }}
          transition={{ duration: 0.15 }}
          style={{ paddingTop: 24, marginBottom: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', pointerEvents: docked ? 'none' : 'auto' }}
        >
          <button
            onClick={onBack ?? (() => setActivePage('groups'))}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 16px 8px 12px', borderRadius: 999, border: '1px solid var(--color-border-glass)', background: 'rgba(var(--glass-rgb), 0.80)', cursor: 'pointer', color: 'var(--color-text-3)', fontSize: 13, fontWeight: 600, backdropFilter: 'var(--blur-glass)', transition: 'color 0.15s', fontFamily: 'inherit' }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--color-text)' }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--color-text-3)' }}
          >
            <ArrowLeft size={14} />
            <OpticalText as="iskra-button-label">{t(backLabel ?? 'Назад к группам')}</OpticalText>
          </button>
          <button data-hover="layer"
            onClick={() => printStudentCard(tn(student.name))}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 18px 8px 14px', borderRadius: 999, border: `1px solid ${group.color}40`, background: 'rgba(var(--glass-rgb), 0.80)', cursor: 'pointer', color: group.color, fontSize: 13, fontWeight: 600, backdropFilter: 'var(--blur-glass)', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s', fontFamily: 'inherit' }}
          >
            <Download size={14} />
            <OpticalText as="iskra-button-label">{t('Скачать PDF')}</OpticalText>
          </button>
        </motion.div>}

        {/* The profile owns identity; the work report below owns goals and course progress. */}
        {(!inDrawer || student.startedAt || student.lastVisit || !workPanel || student.phone || student.telegramLink || student.parentContact) && (
          <section className="student-profile-hero" data-in-drawer={inDrawer || undefined}>
            <div className="student-profile-identity">
              {!inDrawer && <Avatar student={student} />}
              <div className="student-profile-person">
                {!inDrawer && <div className="student-profile-name-row">
                  <h1>{tn(student.name)}</h1>
                  {!example && isDesktop && <button data-hover="layer" type="button"
                    style={btn('S', 'quiet')} onClick={() => setEditing(true)}>
                    <Pencil size={14} aria-hidden /> <OpticalText as="iskra-button-label">{t('Редактировать')}</OpticalText>
                  </button>}
                </div>}
                {!inDrawer && (profileGroupLabel || group.subject || student.schoolClass) && (
                  <div className="student-profile-context">
                    {profileGroupLabel && <span>{profileGroupLabel}</span>}
                    {student.schoolClass && <span>{t('Класс')}: {student.schoolClass}</span>}
                    {group.subject && <span><SubjectMark subject={group.subject} size={14} />{ICON_GAP}{tc(group.subject)}</span>}
                  </div>
                )}
                <div className="student-profile-meta">
                  {student.startedAt && <span>{t('c')} {student.startedAt}</span>}
                  {student.lastVisit && <span>{t('Последний вход')}: {student.lastVisit}</span>}
                  {!workPanel && isSchoolStudent(student) && <span>{t('Цель:')} <b>{student.desiredScore > 0 ? student.desiredScore + ' ' + t('б.') : t('Не задана')}</b></span>}
                </div>
              </div>
            </div>
            <div className="student-profile-contacts">
              {student.phone && <a data-hover="layer" href={`tel:${student.phone}`} title={student.phone}><Phone size={18} /></a>}
              {student.telegramLink && <a data-hover="layer" href={contactHref(student.telegramLink)} target="_blank" rel="noreferrer" title={contactLabel(student.telegramLink)}><Send size={18} /></a>}
              {student.parentContact && <a data-hover="layer" href={`tel:${student.parentContact}`} title={`${t('Родитель:')} ${student.parentContact}`}><User size={18} /></a>}
            </div>
          </section>
        )}
        {editing && <StudentDetailsEditor key={student.id} student={student} onClose={() => setEditing(false)} />}
        <StudentTgLink studentId={student.id} />

        {/* ── Priority: diagnostics-only student → show diag first ─────── */}
        {!hasStats && diagResults.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Target size={14} style={{ color: 'var(--color-accent)' }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('Результаты диагностики')}</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-accent)', background: 'var(--color-purple-soft)', borderRadius: 7, padding: '1px 8px' }}>{diagResults.length}</span>
            </div>
            <DiagnosticPillRow results={diagResults} />
          </div>
        )}

        {workPanel}
        {/* Сводка из Тестли (вариант A, Figma стр. 50): после работ Искры, перед KPI. */}
        {!example && <TestlySummaryCard studentId={student.id} touch={PLATFORM !== 'pc'} narrow={!!inDrawer} />}
        {/* ── KPI summary row ───────────────────────────────────────────── */}
        <div className="student-profile-kpis" style={{
          display: 'grid', gridTemplateColumns: inDrawer ? 'repeat(auto-fit, minmax(98px, 1fr))' : workPanel ? 'repeat(3, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(98px, 1fr))', gap: inDrawer ? 6 : 12,
          marginBottom: (hasStats && diagResults.length > 0) ? 0 : 20,
          opacity: !hasStats && diagResults.length > 0 ? 0.45 : 1,
          transition: 'opacity 0.22s',
        }}>
          {[
            { icon: ClipboardCheck, label: t('ДЗ'), value: `${Math.round(hwAvg)}%`, color: 'var(--color-green-text)', bg: 'var(--color-green-soft)' },
            { icon: TrendingUp,     label: t('Тесты'), value: `${student.testScore}%`, color: 'var(--color-purple)', bg: 'rgba(185,143,255,0.14)' },
            { icon: Award,          label: t('Пробник'), value: student.trialScore != null ? `${student.trialScore}%` : '—', color: 'var(--color-yellow-text)', bg: 'rgba(245,166,35,0.12)' },
            { icon: Clock,          label: t('Посещаемость'), value: `${realAttendance}%`, color: realAttendance >= 90 ? 'var(--color-green-text)' : realAttendance >= 70 ? 'var(--color-yellow-text)' : 'var(--color-red-text)', bg: realAttendance >= 90 ? 'var(--color-green-soft)' : realAttendance >= 70 ? 'rgba(245,166,35,0.12)' : 'var(--color-red-soft)' },
            { icon: Target,         label: t('Тренажёр'), value: `${correctTrainer}/${totalTrainer}`, color: '#6D9BFF', bg: 'rgba(109,155,255,0.14)' },
          ].filter(item => !workPanel || (item.icon !== ClipboardCheck && item.icon !== Clock)).map(({ icon: Icon, label, value, color, bg }) => (
            <div key={label} className="student-profile-kpi" style={{ borderRadius: 16, background: bg, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="student-profile-kpi-label">
                <Icon size={13} style={{ color }} />
                <span style={{ fontSize: 11, color, opacity: 0.85, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
              </div>
              <span style={{ fontSize: 24, fontWeight: 800, color, lineHeight: 1 }}>{value}</span>
            </div>
          ))}
        </div>

        {/* ── Diagnostics second row (collapsible, shown only when student has stats) ── */}
        {hasStats && diagResults.length > 0 && (
          <>
            {/* Chevron divider toggle */}
            <motion.button
              onClick={() => setDiagExpanded(v => !v)}
              whileHover={{ opacity: 0.85 }}
              whileTap={{ scale: 0.98 }}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                padding: '8px 0', background: 'none', border: 'none', cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              <div style={{ flex: 1, height: 1, background: 'var(--color-border-soft)' }} />
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '4px 12px', borderRadius: 999,
                background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)',
              }}>
                <Target size={12} style={{ color: 'var(--color-accent)' }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', whiteSpace: 'nowrap' }}>
                  {t('Диагностика')} · {diagResults.length}
                </span>
                <motion.div
                  animate={{ rotate: diagExpanded ? 180 : 0 }}
                  transition={{ duration: 0.22 }}
                  style={{ display: 'flex', alignItems: 'center' }}
                >
                  <ChevronDown size={14} style={{ color: 'var(--color-text-3)' }} />
                </motion.div>
              </div>
              <div style={{ flex: 1, height: 1, background: 'var(--color-border-soft)' }} />
            </motion.button>

            <AnimatePresence initial={false}>
              {diagExpanded && (
                <motion.div
                  key="diag-row"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                  style={{ overflow: 'hidden' }}
                >
                  <div style={{ paddingTop: 8, paddingBottom: 4 }}>
                    <DiagnosticPillRow results={diagResults} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}

        {/* ── Two-column grid ───────────────────────────────────────────── */}
        <div className="student-profile-grid">

          {/* LEFT */}
          <div className="student-profile-column">

            {!workPanel && <>
            {/* Показатели */}
            <Card>
              <SectionHeader icon={BarChart3} label={t('Показатели')} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <ScoreBar label={t('Домашние задания')} icon={ClipboardCheck} value={Math.round(hwAvg)} color="var(--color-green-text)" bg="rgba(95,214,138,0.14)" />
                <ScoreBar label={t('Тесты')} icon={TrendingUp} value={student.testScore} color="var(--color-purple)" bg="rgba(185,143,255,0.14)" />
                {student.trialScore != null && <ScoreBar label={t('Пробный экзамен')} icon={Award} value={student.trialScore} color="var(--color-yellow-text)" bg="rgba(245,166,35,0.12)" />}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--color-bg)', borderRadius: 12 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: realAttendance >= 90 ? 'rgba(95,214,138,0.14)' : realAttendance >= 70 ? 'rgba(245,166,35,0.12)' : 'rgba(244,139,145,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Clock size={14} strokeWidth={2} style={{ color: realAttendance >= 90 ? 'var(--color-green-text)' : realAttendance >= 70 ? 'var(--color-yellow-text)' : 'var(--color-red-text)' }} />
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--color-text)', flex: 1 }}>{t('Посещаемость')}</span>
                  <span style={{ fontSize: 16, fontWeight: 700, color: realAttendance >= 90 ? 'var(--color-green-text)' : realAttendance >= 70 ? 'var(--color-yellow-text)' : 'var(--color-red-text)' }}>{realAttendance}%</span>
                </div>
              </div>
            </Card>

            {/* Динамика балла */}
            <Card>
              <SectionHeader icon={Percent} label={t('Динамика балла')} />
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 64 }}>
                {scoreDynamics.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '16px 0', textAlign: 'center' }}>{t('Нет данных по оценкам')}</div>
              ) : scoreDynamics.map((val, i) => {
                  const h = (val / 100) * 64
                  const isLast = i === scoreDynamics.length - 1
                  return (
                    <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: h }}
                        transition={{ duration: 0.38, delay: i * 0.04 }}
                        style={{ width: '100%', borderRadius: 4, background: isLast ? group.color : group.color + '66', flexShrink: 0 }}
                      />
                      <span style={{ fontSize: 10, color: isLast ? 'var(--color-text)' : 'var(--color-muted)', fontWeight: isLast ? 700 : 400 }}>{val}</span>
                    </div>
                  )
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 10, color: 'var(--color-muted)' }}>{t('Нач. занятий')}</span>
                <span style={{ fontSize: 10, color: 'var(--color-muted)' }}>{t('Сейчас')}</span>
              </div>
            </Card>

            {/* История ДЗ */}
            <Card>
              <SectionHeader icon={BookOpen} label={t('История домашних работ')} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {hwHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '8px 0' }}>{t('Нет сданных домашних работ')}</div>
                )}
                {hwHistory.map((hw, i) => {
                  const pct = hw.returned ? 0 : Math.round((hw.score / hw.maxScore) * 100)
                  const color = hw.returned ? 'var(--color-red-text)' : pct >= 80 ? 'var(--color-green-text)' : pct >= 50 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--color-bg)' }}>
                      <div style={{ width: 24, height: 24, borderRadius: '50%', background: hw.returned ? 'var(--color-red-soft)' : pct === 100 ? 'var(--color-green-soft)' : 'var(--color-bg-5)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {hw.returned ? <AlertCircle size={12} style={{ color: 'var(--color-red-text)' }} /> : pct === 100 ? <CheckCheck size={12} style={{ color: 'var(--color-green-text)' }} /> : <CheckCircle2 size={12} style={{ color: 'var(--color-muted)' }} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{tc(hw.title)}</div>
                        <div style={{ fontSize: 10, color: 'var(--color-muted)', marginTop: 1 }}>{hw.date}</div>
                      </div>
                      <span style={{ padding: '4px 8px', borderRadius: 8, background: hw.returned ? 'var(--color-red-soft)' : pct >= 80 ? '#E8F7EF' : '#FFF3D6', color, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                        {hw.returned ? t('Возврат') : `${hw.score}/${hw.maxScore}`}
                      </span>
                    </div>
                  )
                })}
              </div>
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12, background: 'var(--color-bg-5)' }}>
                <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Средний балл за ДЗ')}</span>
                <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 700, color: hwAvg >= 80 ? 'var(--color-green-text)' : hwAvg >= 60 ? 'var(--color-yellow-text)' : 'var(--color-red-text)' }}>{Math.round(hwAvg)}%</span>
              </div>
            </Card>

            {/* История занятий */}
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <SectionHeader icon={Calendar} label={t('История занятий')} />
                <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{t('Посетил')} {attendedCount}/{lessonHistory.length}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {lessonHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '8px 0' }}>{t('Нет данных о посещаемости')}</div>
                )}
                {lessonHistory.map((l, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, background: l.attended ? 'var(--color-bg)' : 'var(--color-red-soft)' }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: l.attended ? 'var(--color-green-text)' : 'var(--color-red-text)', flexShrink: 0 }} />
                    <span style={{ fontSize: 12, color: 'var(--color-text)', flex: 1 }}>{l.topic}</span>
                    <span style={{ fontSize: 11, color: 'var(--color-muted)', flexShrink: 0 }}>{l.date}</span>
                  </div>
                ))}
              </div>
            </Card>

            </>}
            {workPanel && <>{coursesCard}{activityCard}</>}

            {/* Оплата и заметки */}
            {(student.paymentDue || student.debt || student.comment) && (
              <Card>
                {(student.paymentDue || student.debt) && (
                  <div style={{ marginBottom: student.comment ? 16 : 0 }}>
                    <SectionHeader icon={CreditCard} label={t('Оплата')} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {student.paymentDue && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border-soft)' }}>
                          <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Следующий платёж')}</span>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>{student.paymentDue}</span>
                        </div>
                      )}
                      {student.paymentAmount && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border-soft)' }}>
                          <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Сумма')}</span>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>{student.paymentAmount?.toLocaleString('ru')} ₽</span>
                        </div>
                      )}
                      {student.debt != null && student.debt > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 10, background: 'var(--color-red-soft)' }}>
                          <span style={{ fontSize: 12, color: 'var(--color-red-text)', fontWeight: 600 }}>{t('Долг')}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-red-text)' }}>{student.debt.toLocaleString('ru')} ₽</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {student.comment && (
                  <div>
                    <SectionHeader icon={MessageSquare} label={t('Заметки')} />
                    <p style={{ fontSize: 13, color: 'var(--color-text-3)', lineHeight: 1.6, margin: 0, background: 'var(--color-bg)', padding: '10px 12px', borderRadius: 10 }}>{student.comment}</p>
                  </div>
                )}
              </Card>
            )}
          </div>

          {/* RIGHT */}
          <div className="student-profile-column">

            {!workPanel && coursesCard}

            {/* Тренажёр сводка */}
            <Card>
              <SectionHeader icon={Dumbbell} label={t('Тренажёр — сводка')} />
              <div className="student-profile-trainer-stats">
                {[
                  { val: totalTrainer, label: t('Задач'), color: 'var(--color-text)', bg: 'var(--color-bg)' },
                  { val: correctTrainer, label: t('Верно'), color: 'var(--color-green-text)', bg: 'var(--color-green-soft)' },
                  { val: wrongTrainer, label: t('Ошибок'), color: 'var(--color-red-text)', bg: 'var(--color-red-soft)' },
                  { val: sessionDays, label: t('Занятий'), color: 'var(--color-purple)', bg: 'rgba(185,143,255,0.14)' },
                ].map(({ val, label, color, bg }) => (
                  <div key={label} style={{ padding: '10px 12px', borderRadius: 14, background: bg, textAlign: 'center' }}>
                    <div style={{ fontSize: 24, fontWeight: 700, color, lineHeight: 1 }}>{val}</div>
                    <div style={{ fontSize: 10, color, opacity: 0.7, marginTop: 4 }}>{label}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {trainerSections.length === 0 && (
                  <div className="student-profile-empty">{t('Пока нет результатов тренажёра.')}</div>
                )}
                {trainerSections.map(s => <SectionRow key={s.section} {...s} />)}
              </div>
            </Card>

            {/* Задания с ошибками */}
            <Card>
              <SectionHeader icon={XCircle} label={t('Задания с ошибками')} accent="var(--color-red-text)" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {wrongTasks.length === 0 && (
                  <div className="student-profile-empty">{t(totalTrainer > 0 ? 'Заданий с ошибками пока нет.' : 'Пока нет результатов тренажёра.')}</div>
                )}
                {wrongTasks.map(wt => (
                  <div key={wt.id}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--color-red-soft)', border: '1px solid rgba(244,139,145,0.25)', cursor: 'pointer' }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(244,139,145,0.18)' }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'var(--color-red-soft)' }}>
                    <span style={{ padding: '2px 8px', borderRadius: 7, fontSize: 11, fontWeight: 700, background: 'rgba(244,139,145,0.35)', color: 'var(--color-red-text)', flexShrink: 0 }}>#{wt.id}</span>
                    <span style={{ fontSize: 12, color: 'var(--color-text)', flex: 1 }}>{wt.topic}</span>
                    <span style={{ fontSize: 11, color: 'var(--color-text-3)', flexShrink: 0 }}>{t('Линия')} {wt.line}</span>
                    <CheckCircle2 size={14} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
                  </div>
                ))}
              </div>
            </Card>

            {!workPanel && activityCard}

            {/* Слабые темы */}
            <Card>
              <SectionHeader icon={Layers} label={t('Слабые темы для проработки')} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {trainerSections.filter(s => s.total > 0 && s.correct / s.total < 0.5).map(s => {
                  const pct = Math.round((s.correct / s.total) * 100)
                  return (
                    <div key={s.section} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 12, background: pct < 30 ? 'var(--color-red-soft)' : 'rgba(245,166,35,0.12)', border: `1px solid ${pct < 30 ? 'rgba(244,139,145,0.3)' : 'rgba(245,166,35,0.3)'}` }}>
                      <AlertCircle size={13} style={{ color: pct < 30 ? 'var(--color-red-text)' : 'var(--color-yellow-text)', flexShrink: 0 }} />
                      <span style={{ fontSize: 12, color: 'var(--color-text)', flex: 1 }}>{s.section}</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: pct < 30 ? 'var(--color-red-text)' : 'var(--color-yellow-text)' }}>{pct}%</span>
                    </div>
                  )
                })}
                {!trainerSections.some(s => s.total > 0) && <div className="student-profile-empty">{t('Для определения слабых тем пока недостаточно данных.')}</div>}
                {totalTrainer > 0 && trainerSections.some(s => s.total > 0) && trainerSections.filter(s => s.total > 0 && s.correct / s.total < 0.5).length === 0 && (
                  <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--color-green-soft)', fontSize: 12, color: 'var(--color-green-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} style={{ flexShrink: 0 }} /> {t('По текущим результатам слабые темы не выявлены.')}
                  </div>
                )}
              </div>
            </Card>

          </div>
        </div>
      </div>
    </motion.div>
    </>
  )
}
