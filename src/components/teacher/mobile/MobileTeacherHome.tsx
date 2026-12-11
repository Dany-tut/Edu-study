import OpticalText from '../../OpticalText'
import FadeText from '../../FadeText'
import { useState, useEffect, useMemo } from 'react'
import TeacherSchedule from '../schedule/TeacherSchedule'
import TeacherLessonReadiness from '../widgets/TeacherLessonReadiness'
import { motion } from 'framer-motion'
import {
  ClipboardCheck, Users, ChevronRight, BookOpen, Link2, Copy, Check,
  Wallet, Play, PartyPopper, Send, ArrowRight, CircleCheck, Clock,
} from '../../icons/appIcons'
import MobileScreen from '../../MobileScreen'
import MobileSheet from '../../MobileSheet'
import { GlassPill } from '../../mobileChrome'
import { PAIR } from '../../../lib/mobileTokens'
import { tactile } from '../../../lib/feedback'
import { copyToClipboard } from '../../../lib/clipboard'
import { contactHref } from '../../../lib/contactLink'
import { useHomeData } from '../../../lib/useHomeData'
import { useHardSubmissions } from '../../../lib/useHomework'
import { useFinanceSummary } from '../../../lib/useFinances'
import { useJournalPending } from '../../../lib/useGroups'
import { loadTestAssignments, type TestAssignment } from '../../../data/diagnosticData'
import { DEMO_TEACHER_HOME, type TeacherHomeModel, type AttentionItem, type AttentionTagKind } from '../../../data/teacherHomeDemo'
import type { ScheduleItem, Student, Group } from '../../../data/teacherMockData'
import type { MTab } from './MobileTeacherNav'
import { StudentSheet } from './MobileTeacherStudents'
import { DEMO_GROUPS, DEMO_STUDENTS_BY_GROUP } from '../../../data/teacherDevDemo'
import { useT, t, useTc } from '../../../lib/i18n'
import { isMySubject } from '../../../lib/subjects'
import { useTeacherAccess } from '../../../lib/teacherAccess'
import { Alert } from '../../Alert'
import { TaskliIcon } from '../../icons/TaskliIcon'

const BASE_URL = window.location.origin + window.location.pathname
// subject — предмет реестра для «Моих предметов»; у «Мышления» его нет, она общая.
const DIAG_SUBJECTS: { id: string; label: string; subject?: string }[] = [
  { id: 'biology', label: 'Биология', subject: 'biology' },
  { id: 'chemistry', label: 'Химия', subject: 'chemistry' },
  { id: 'logic', label: 'Мышление' },
  { id: 'ap-chem-ru', label: 'AP Химия RU', subject: 'chemistry' },
  { id: 'ap-chem-en', label: 'AP Chemistry EN', subject: 'chemistry' },
  { id: 'eng-placement', label: 'Английский — уровень', subject: 'english' },
  { id: 'eng-restore', label: 'Английский — восстановление B2', subject: 'english' },
  { id: 'kor-placement', label: 'Корейский — уровень', subject: 'korean' },
]
const diagLink = (subject: string, assignmentId?: string) =>
  `${BASE_URL}#/diagnostic?subject=${subject}${assignmentId ? `&assignment=${assignmentId}` : ''}`

const rub = (n: number) => `${n.toLocaleString('ru-RU')} ₽`
const firstName = (full: string) => full.trim().split(/\s+/)[0] || full
const initialsOf = (full: string) => {
  const parts = full.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '•'
}

// ─── tag colour map for "требуют внимания" ───────────────────────────────────
const TAG_COLORS: Record<AttentionTagKind, { bg: string; text: string; avBg: string; avText: string }> = {
  danger:  { bg: 'var(--color-red-soft)',    text: 'var(--color-red-text)',    avBg: 'var(--color-red-soft)',    avText: 'var(--color-red-text)' },
  warning: { bg: 'var(--color-yellow-soft)', text: 'var(--color-yellow-text)', avBg: 'var(--color-yellow-soft)', avText: 'var(--color-yellow-text)' },
  neutral: { bg: 'var(--color-bg-3)',        text: 'var(--color-muted)',       avBg: 'var(--color-bg-3)',        avText: 'var(--color-muted)' },
  success: { bg: 'var(--color-green-soft)',  text: 'var(--color-green-text)',  avBg: 'var(--color-green-soft)',  avText: 'var(--color-green-text)' },
}

// ─── date helpers ────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const diffDays = (a: string, b: string) =>
  Math.round((new Date(a).getTime() - new Date(b).getTime()) / 86400000)

// Derive the "требуют внимания" list from real students: overdue payment,
// weak homework, or poor attendance — worst first, capped at 3.
function deriveAttention(students: any[]): AttentionItem[] {
  const items: (AttentionItem & { rank: number })[] = []
  for (const s of students) {
    let picked: (AttentionItem & { rank: number }) | null = null
    if (s.paymentDue && diffDays(s.paymentDue, TODAY) < 0) {
      picked = {
        id: s.id, name: s.name, initials: initialsOf(s.name), contact: s.telegramLink || undefined, tagKind: 'danger', rank: 0,
        tag: t('долг'), sub: `${Math.abs(diffDays(s.paymentDue, TODAY))} ${t('дн. просрочки')}${s.debt ? ` · ${rub(s.debt)}` : ''}`,
      }
    } else if ((s.hwScore ?? 100) > 0 && (s.hwScore ?? 100) < 50) {
      picked = {
        id: s.id, name: s.name, initials: initialsOf(s.name), contact: s.telegramLink || undefined, tagKind: 'warning', rank: 1,
        tag: `${t('балл')} ${s.hwScore}`, sub: t('низкий результат по ДЗ'),
      }
    } else if ((s.attendance ?? 100) > 0 && (s.attendance ?? 100) < 70) {
      picked = {
        id: s.id, name: s.name, initials: initialsOf(s.name), contact: s.telegramLink || undefined, tagKind: 'warning', rank: 2,
        tag: t('пропуски'), sub: `${t('посещаемость')} ${s.attendance}%`,
      }
    }
    if (picked) items.push(picked)
  }
  return items.sort((a, b) => a.rank - b.rank).slice(0, 3)
}

// ─── section label ───────────────────────────────────────────────────────────
function SectionLabel({ children, action, onAction }: {
  children: React.ReactNode; action?: string; onAction?: () => void
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px', marginBottom: 2 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{children}</span>
      {action && (
        <button data-hover="layer" onClick={() => { tactile(); onAction?.() }} className="cursor-pointer" style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-accent)' }}>
          <OpticalText as="iskra-button-label">{action}</OpticalText> <TaskliIcon name="continue" size={13} style={{ display: 'inline-block', verticalAlign: '-0.12em' }} />
        </button>
      )}
    </div>
  )
}

// ─── confetti for the calm state ─────────────────────────────────────────────
const CONFETTI_COLORS = ['#5a4fcf', '#1d9e75', '#efb01e', '#e2554a', '#3789dd', '#d4537e']
function Confetti() {
  const pieces = useMemo(() =>
    Array.from({ length: 42 }, (_, i) => ({
      left: 5 + Math.random() * 90,
      w: 6 + Math.random() * 5,
      h: 10 + Math.random() * 8,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      dur: 1.7 + Math.random() * 1.4,
      delay: Math.random() * 0.7,
    })), [])
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 3 }} aria-hidden>
      {pieces.map((p, i) => (
        <span key={i} style={{
          position: 'absolute', top: -16, left: `${p.left}%`, width: p.w, height: p.h,
          background: p.color, borderRadius: 2,
          animation: `mth-confetti-fall ${p.dur}s ${p.delay}s cubic-bezier(0.4,0.2,0.6,1) forwards`,
        }} />
      ))}
    </div>
  )
}

// Русская форма по числу: 1 работа, 3 работы, 5 работ.
function ru(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many
}

// ─── hero (what's on fire) ───────────────────────────────────────────────────
function Hero({ state, review, hard, oldestDays, onOpen }: {
  state: 'overdue' | 'fresh' | 'calm'
  review: number; hard: number; oldestDays: number | null
  onOpen: () => void
}) {
  const t = useT()
  if (state === 'calm') {
    return (
      <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 20, background: PAIR.success.bg, padding: '22px 16px', textAlign: 'center' }}>
        <Confetti />
        <div style={{ position: 'relative', zIndex: 4 }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--color-bg-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
            <PartyPopper size={24} style={{ color: PAIR.success.text }} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: PAIR.success.text }}>{t('Всё проверено — инбокс пуст')}</div>
          <div style={{ fontSize: 13, fontWeight: 500, color: PAIR.success.text, opacity: 0.85, marginTop: 4, lineHeight: 1.4 }}>
            {t('Ни одной работы в очереди. Спокойный день ✨')}
          </div>
        </div>
      </div>
    )
  }
  const danger = state === 'overdue'
  const pair = danger ? PAIR.error : PAIR.focus
  const counts = `${hard} ${t(ru(hard, 'сложная', 'сложных', 'сложных'))} · ${review - hard} ${t(ru(review - hard, 'обычная', 'обычных', 'обычных'))}`
  const sub = danger
    ? oldestDays ? `${counts} · ${t('старейшая ждёт')} ${oldestDays} ${t('дн.')}` : counts
    : `${counts} — ${t('свежие, без просрочки')}`
  return (
    <div style={{ borderRadius: 20, background: pair.bg, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--color-bg-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <TaskliIcon name="review" size={20} tone={danger ? 'attention' : 'accent'} style={{ color: pair.text }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: pair.text, lineHeight: 1.3 }}>{review} {t(ru(review, 'работа ждёт проверки', 'работы ждут проверки', 'работ ждут проверки'))}</div>
          <div style={{ fontSize: 12, fontWeight: 500, color: pair.text, opacity: 0.82, marginTop: 2 }}>{sub}</div>
        </div>
      </div>
      <motion.button data-hover="layer"
        whileTap={{ scale: 0.98 }}
        onClick={() => { tactile(); onOpen() }}
        className="cursor-pointer"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', marginTop: 12, padding: '12px', borderRadius: 12, background: pair.text, color: '#fff', fontSize: 14, fontWeight: 700 }}
      >
        <TaskliIcon name="continue" size={16} style={{ color: '#fff' }} /> <OpticalText as="iskra-button-label">{t('Проверить сейчас')}</OpticalText>
      </motion.button>
    </div>
  )
}

// ─── money strip ─────────────────────────────────────────────────────────────
function MoneyStrip({ received, debt, debtorCount, plannedLessons, onOpen }: {
  received: number; debt: number; debtorCount: number; plannedLessons: number; onOpen: () => void
}) {
  const t = useT()
  return (
    <motion.button data-hover="layer"
      whileTap={{ scale: 0.99 }}
      onClick={() => { tactile(); onOpen() }}
      className="cursor-pointer"
      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '12px 12px', borderRadius: 16, background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)' }}
    >
      <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--color-green-soft)', color: 'var(--color-green-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Wallet size={18} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Доход за месяц')} · {rub(received)}</div>
        <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 1 }}>
          {plannedLessons > 0 ? `${t('ещё')} ${plannedLessons} ${t('занятий по расписанию')}` : t('нет запланированных занятий')}
        </div>
      </div>
      {debt > 0 && (
        <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 20, background: 'var(--color-red-soft)', color: 'var(--color-red-text)' }}>
          {debtorCount} {debtorCount === 1 ? t('долг') : debtorCount < 5 ? t('долга') : t('долгов')} {rub(debt)}
        </span>
      )}
    </motion.button>
  )
}

// ─── schedule ────────────────────────────────────────────────────────────────
const statusDot: Record<ScheduleItem['status'], string> = {
  completed: 'var(--color-green-text)',
  live: 'var(--color-accent)',
  upcoming: 'var(--color-border-strong)',
}

function NextLessonCard({ item, onOpen }: { item: ScheduleItem; onOpen: () => void }) {
  const t = useT()
  return (
    <div style={{ borderRadius: 16, background: 'var(--color-bg-2)', border: '1.5px solid var(--color-purple-soft)', padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--color-accent)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
            {item.time} · {item.groupName}
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: 'var(--color-purple-soft)', color: 'var(--color-purple-text)' }}>
              {item.status === 'live' ? t('идёт') : t('ближайший')}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>
            {item.topic}{item.studentCount > 1 ? ` · ${item.studentCount} ${t('учеников')}` : ''}
          </div>
        </div>
      </div>
      {/* «Материалы» рядом была без обработчика с июля — кнопка, которая ничего
          не делает. В мобильном кабинете экрана материалов нет; убрана. */}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <motion.button data-hover="layer" whileTap={{ scale: 0.97 }} onClick={() => { tactile(); onOpen() }} className="cursor-pointer" style={{ height: 40, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 16px', borderRadius: 12, background: 'var(--grad-purple)', color: '#fff', fontSize: 13, fontWeight: 700}}>
          <TaskliIcon name="open" size={14} style={{ color: '#fff' }} /> <OpticalText as="iskra-button-label">{t('Открыть')}</OpticalText>
        </motion.button>
      </div>
    </div>
  )
}

function ScheduleRow({ item, last }: { item: ScheduleItem; last: boolean }) {
  const t = useT()
  const done = item.status === 'completed'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: last ? 'none' : '1px solid var(--color-border-soft)' }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusDot[item.status], flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{item.time} · {item.groupName}</div>
        <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 1 }}>
          {done ? t('проведён') : item.topic}
        </div>
      </div>
      {done
        ? <TaskliIcon name="done" size={16} tone="success" />
        : <TaskliIcon name={item.status === 'live' ? 'now' : 'schedule'} size={16} tone={item.status === 'live' ? 'now' : 'neutral'} />}
    </div>
  )
}

// ─── attention row ───────────────────────────────────────────────────────────
function AttentionRow({ item, last, onRemind, onOpen }: {
  item: AttentionItem; last: boolean; onRemind: () => void; onOpen: () => void
}) {
  const c = TAG_COLORS[item.tagKind]
  const t = useT()
  const { tn } = useTc()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: last ? 'none' : '1px solid var(--color-border-soft)' }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', background: c.avBg, color: c.avText, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{item.initials}</div>
      <button data-hover="layer" onClick={() => { tactile(); onOpen() }} className="cursor-pointer text-left" style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: 6 }}>
          {tn(item.name)}
          <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: c.bg, color: c.text, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <TaskliIcon name="attention" size={12} tone={item.tagKind === 'danger' ? 'attention' : 'returned'} />
            {item.tag}
          </span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 1 }}>{item.sub}</div>
      </button>
      <button data-hover="layer" onClick={() => { tactile(); onRemind() }} aria-label={t('Напомнить в Telegram')} className="cursor-pointer flex-shrink-0" style={{ width: 30, height: 30, borderRadius: 9, background: 'var(--color-bg-3)', color: 'var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--color-border-soft)' }}>
        <TaskliIcon name="message" size={16} tone="accent" />
      </button>
    </div>
  )
}

function LinkRow({ label, sub, url }: { label: string; sub?: string; url: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    tactile()
    void copyToClipboard(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }
  return (
    <button data-hover="layer" onClick={copy} className="flex items-center cursor-pointer text-left" style={{ gap: 12, width: '100%', padding: '12px 12px', borderRadius: 14, background: 'var(--color-bg-3)', border: '1px solid var(--color-border-soft)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <FadeText style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{label}</FadeText>
        {sub && <FadeText style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>{sub}</FadeText>}
      </div>
      <span className="flex items-center flex-shrink-0" style={{ gap: 6, padding: '8px 12px', borderRadius: 999, background: copied ? 'var(--color-green-soft)' : 'var(--grad-purple)', color: copied ? 'var(--color-green-text)' : '#fff', fontSize: 12, fontWeight: 700, transition: 'background 0.15s' }}>
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? t('Готово') : t('Копировать')}
      </span>
    </button>
  )
}

export default function MobileTeacherHome({ onNavigate }: { onNavigate: (tab: MTab) => void }) {
  const t = useT()
  const { tc, tn } = useTc()
  const home = useHomeData()
  const { submissions } = useHardSubmissions()
  const finance = useFinanceSummary()
  const journalPending = useJournalPending(null)

  const [linksOpen, setLinksOpen] = useState(false)
  const [telegramDock, setTelegramDock] = useState<HTMLDivElement | null>(null)
  // Tapping an "требуют внимания" row opens that student's card in place — not
  // the whole Ученики tab. Keep the last selection mounted so the sheet can play
  // its close animation after `open` flips to false.
  const [attSel, setAttSel] = useState<{ student: Student; group: Group } | null>(null)
  const [attOpen, setAttOpen] = useState(false)

  // Resolve an attention item's student id → full Student + its Group. Real data
  // first (production); fall back to the DEV demo dataset so the preview works too.
  function openStudentCard(id: string) {
    let student = home.allStudents.find((s: Student) => s.id === id) ?? null
    let group = student ? home.groups.find((g: Group) => g.id === student!.groupId) ?? null : null
    if ((!student || !group) && import.meta.env.DEV) {
      for (const list of Object.values(DEMO_STUDENTS_BY_GROUP)) {
        const hit = list.find(s => s.id === id)
        if (hit) { student = hit; group = DEMO_GROUPS.find(g => g.id === hit.groupId) ?? null; break }
      }
    }
    if (student && group) { setAttSel({ student, group }); setAttOpen(true) }
    else onNavigate('students') // fallback: no match → old behaviour
  }
  const [assignments, setAssignments] = useState<TestAssignment[]>([])
  useEffect(() => { loadTestAssignments().then(setAssignments).catch(() => {}) }, [])
  const activeAssignments = assignments.filter(a => !a.closed)

  const hardReview = submissions.filter(s => s.status === 'submitted').length

  // Build the display model from real hooks; in local dev, when there's no
  // logged-in teacher and everything is empty, fall back to the demo so the
  // screen can be polished with realistic content. Real data always wins.
  const realEmpty = home.totalStudents === 0 && home.pendingCount === 0 && home.todaySchedule.length === 0
  const useDemo = import.meta.env.DEV && realEmpty

  const model: TeacherHomeModel = useDemo ? DEMO_TEACHER_HOME : {
    name: '',
    totalReview: home.pendingCount,
    hardReview,
    studentTotal: home.totalStudents,
    groupCount: home.groups.filter(g => !g.isIndividual).length,
    journalPending: journalPending.length,
    money: {
      received: finance.received,
      debt: finance.debt,
      debtorCount: home.allStudents.filter((s: any) => s.debt && s.debt > 0).length,
      forecast: finance.forecast,
      plannedLessons: home.todaySchedule.filter(s => s.status === 'upcoming').length,
    },
    schedule: home.todaySchedule,
    attention: deriveAttention(home.allStudents),
  }

  const heroState: 'overdue' | 'fresh' | 'calm' =
    model.totalReview === 0 ? 'calm'
    : model.attention.some(a => a.tagKind === 'danger') ? 'overdue'
    : 'fresh'
  // Возраст старейшей сложной работы — по настоящей дате сдачи. Здесь стояла
  // константа 2, и в проде «старейшая ждёт 2 дн.» висело при любой очереди.
  const oldestDays = useDemo ? 2 : (() => {
    const times = submissions.filter(s => s.status === 'submitted' && s.updatedAt).map(s => Date.parse(s.updatedAt)).filter(n => !Number.isNaN(n))
    if (!times.length) return null
    return Math.max(1, Math.floor((Date.now() - Math.min(...times)) / 86_400_000))
  })()

  const nextLesson = model.schedule.find(s => s.status === 'live')
    ?? model.schedule.find(s => s.status === 'upcoming')
  const restSchedule = model.schedule.filter(s => s.id !== nextLesson?.id)

  const topZone = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <GlassPill>
        <span style={{ fontWeight: 700 }}>{model.name ? `${t('Привет')}, ${tn(model.name)}` : t('Кабинет учителя')}</span>
      </GlassPill>
      <GlassPill>
        <Users size={16} style={{ color: 'var(--color-accent)' }} /> {model.studentTotal}
      </GlassPill>
    </div>
  )

  return (
    <MobileScreen topZone={topZone} glassHeader={{ leading: model.name ? `${t('Привет')}, ${tn(model.name)}` : t('Кабинет учителя'), trailingText: String(model.studentTotal), trailingSymbol: 'person.2' }} topPad={72} scrollKey="t-home" bottomDockRaise={80} bottomDock={!linksOpen ? <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {model.totalReview > 0 ? <button data-hover="layer"
        onClick={() => { tactile(); onNavigate('review') }}
        style={{ width: '100%', minHeight: 48, borderRadius: 14, border: 'none', background: 'var(--grad-purple)', color: '#fff', fontSize: 15, fontWeight: 700 }}
      ><OpticalText as="iskra-button-label">{t('Проверить сейчас')}</OpticalText></button> : <button data-hover="layer"
          onClick={() => { tactile(); setLinksOpen(true) }}
          className="flex items-center cursor-pointer text-left"
          style={{ gap: 12, width: '100%', padding: '12px 14px', borderRadius: 16, background: PAIR.success.bg }}
        >
          <Link2 size={18} style={{ color: PAIR.success.text, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: PAIR.success.text }}>{t('Ссылки на тесты')}</span>
            <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: PAIR.success.text, opacity: 0.82, marginTop: 2 }}>{t('скопировать ученикам — диагностики и назначения')}</span>
          </span>
          <ChevronRight size={18} style={{ color: PAIR.success.text, opacity: 0.7, flexShrink: 0 }} />
        </button>}
      {!useDemo && <div ref={setTelegramDock} className="teacher-preparation-telegram-dock" />}
    </div> : undefined}>
      <style>{`@keyframes mth-confetti-fall{0%{transform:translateY(0) rotate(0);opacity:1}100%{transform:translateY(240px) rotate(560deg);opacity:0}}`}</style>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* 1 — what's on fire */}
        <Hero
          state={heroState}
          review={model.totalReview}
          hard={model.hardReview}
          oldestDays={oldestDays}
          onOpen={() => onNavigate('review')}
        />

        {/* 2 — money */}
        <MoneyStrip
          received={model.money.received}
          debt={model.money.debt}
          debtorCount={model.money.debtorCount}
          plannedLessons={model.money.plannedLessons}
          onOpen={() => onNavigate('students')}
        />

        {/* 3 — расписание: та же живая лента, что была отдельной вкладкой «Неделя».
             Зажал занятие и тащишь на день / зажал и отпустил — меню переноса. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>{t('Расписание')}</SectionLabel>
          <TeacherSchedule mobile onAttendance={() => onNavigate('gradebook')} />
          {!useDemo && <TeacherLessonReadiness telegramDock={telegramDock} />}
        </div>

        {/* журнал не заполнен */}
        {model.journalPending > 0 && (
          <Alert
            tone="warning"
            title={`${t('Журнал не заполнен')}.`}
            text={`${model.journalPending} ${t(ru(model.journalPending, 'урок ждёт отметки', 'урока ждут отметки', 'уроков ждут отметки'))}`}
            action={{ label: t('Заполнить'), onClick: () => { tactile(); onNavigate('gradebook') } }}
          />
        )}

        {/* 4 — attention */}
        {model.attention.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SectionLabel action={t('все')} onAction={() => onNavigate('students')}>{t('Требуют внимания')}</SectionLabel>
            <div style={{ borderRadius: 16, background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)', padding: '4px 12px' }}>
              {model.attention.map((a, i) => (
                <AttentionRow
                  key={a.id}
                  item={a}
                  last={i === model.attention.length - 1}
                  onOpen={() => openStudentCard(a.id)}
                  onRemind={() => {
                    // Есть контакт ученика → открываем чат в Telegram/VK; иначе — карточка ученика.
                    if (a.contact) window.open(contactHref(a.contact), '_blank', 'noopener')
                    else onNavigate('students')
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {model.totalReview > 0 && (<button data-hover="layer"
          onClick={() => { tactile(); setLinksOpen(true) }}
          className="flex items-center cursor-pointer text-left"
          style={{ gap: 12, width: '100%', padding: '12px 14px', borderRadius: 16, background: PAIR.success.bg }}
        >
          <Link2 size={18} style={{ color: PAIR.success.text, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: PAIR.success.text }}>{t('Ссылки на тесты')}</span>
            <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: PAIR.success.text, opacity: 0.82, marginTop: 2 }}>{t('скопировать ученикам — диагностики и назначения')}</span>
          </span>
          <ChevronRight size={18} style={{ color: PAIR.success.text, opacity: 0.7, flexShrink: 0 }} />
        </button>)}

        {/* desktop-only hint */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 16, background: 'var(--color-bg-3)', border: '1px solid var(--color-border-soft)' }}>
          <BookOpen size={18} style={{ color: 'var(--color-muted)', flexShrink: 0 }} />
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-muted)', lineHeight: 1.3 }}>
            {t('Полный конструктор курсов, тренажёров и редактор уроков — на компьютере.')}
          </span>
        </div>
      </div>

      {/* Test links sheet */}
      <MobileSheet open={linksOpen} onClose={() => setLinksOpen(false)} title={t('Ссылки на тесты')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 8 }}>
          {activeAssignments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{t('Активные назначения')}</div>
              {activeAssignments.map(a => (
                <LinkRow key={a.id} label={tc(a.title)} sub={`${a.assignType === 'trial' ? t('Пробник') : t('Тест')}${a.dueDate ? ` · ${t('до')} ${a.dueDate}` : ''}`} url={diagLink(a.subject, a.id)} />
              ))}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{t('Диагностики по предметам')}</div>
            {DIAG_SUBJECTS.filter(s => !s.subject || isMySubject(s.subject, useTeacherAccess.getState().subjects)).map(s => (
              <LinkRow key={s.id} label={t(s.label)} sub={t('открытая диагностика')} url={diagLink(s.id)} />
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.4, padding: '0 2px' }}>
            {t('Ссылку можно отправить ученику в любом мессенджере — он откроет тест по ней.')}
          </div>
        </div>
      </MobileSheet>

      {/* Student card opened from the "требуют внимания" list */}
      {attSel && (
        <StudentSheet
          student={attSel.student}
          group={attSel.group}
          open={attOpen}
          onClose={() => setAttOpen(false)}
        />
      )}
    </MobileScreen>
  )
}
