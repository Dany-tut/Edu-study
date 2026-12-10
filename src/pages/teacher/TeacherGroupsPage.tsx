import OpticalText from '../../components/OpticalText'
import StudentSubjectFilter from '../../components/teacher/StudentSubjectFilter'
import FloatField from '../../components/FloatField'
import StudentPersonSubjects, { StudentPersonHint } from '../../components/teacher/StudentPersonSubjects'
import { studentPeople, personRosterRows, rosterPersonKey, studentGoalLabel, type StudentPerson } from '../../lib/studentPersonRoster'
import { hasStudentPaymentTracking, type RosterPaymentInfo } from '../../lib/rosterPayments'
import { useRosterPanelLayout } from '../../lib/useRosterPanelLayout'
import { useIsDesktop } from '../../lib/useIsDesktop'
import StudentDetailsEditor from '../../components/teacher/StudentDetailsEditor'
import { profileReadLifetime } from '../../lib/profileReadLifetime'
import { textFadeStyle } from '../../lib/textFades'
import { SubjectMark } from '../../components/icons/SubjectMark'
import { useState, useRef, useEffect, useCallback, useId, useMemo, Fragment } from 'react'
import PinStar from '../../components/teacher/PinStar'
import { usePinnedStudents, usePinDrag, splitPinned, mergeVisibleOrder } from '../../lib/pinnedStudents'
import { useScrollFades } from '../../lib/useScrollFades'
import { cardChip, btn } from '../../lib/pillStyles'
import Tooltip from '../../components/Tooltip'
import FadeText from '../../components/FadeText'
import { FIELD, FIELD_LABEL_INSET } from '../../lib/fieldStyle'
import { PLATFORM } from '../../lib/platform'
import { ModalClose } from '../../components/Modal'
import TgGroupLink from '../../components/teacher/TgGroupLink'
import { TgPlane } from '../../components/StudentTelegram'
import { createPortal } from 'react-dom'
import Skeleton from '../../components/Skeleton'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, ChevronUp, ChevronDown, X, Trash2,
  Phone, Send, User, UserPlus,
  TrendingUp, ClipboardCheck, Clock, Award,
  ChevronsUpDown, ExternalLink, Copy, Check,
  BarChart2, Target, BookOpen, XCircle, CheckCircle2, Layers,
  Search, Plus, Pencil,
  Star,
} from '../../components/icons/appIcons'
import TeacherSelect from '../../components/teacher/TeacherSelect'
import StudentSubjectsField from '../../components/teacher/StudentSubjectsField'
import { SUBJECT_ICON_MAP, mySubjectNames, ICON_GAP, resolveSubjectPalette, hasSchoolContext, isSchoolStudent } from '../../lib/subjects'
import { useTeacherAccess } from '../../lib/teacherAccess'
import { defaultStudentSubject, normalizeStudentSubject, normalizeStudentSubjects } from '../../lib/studentSubject'
import { levelOptionsForSubject } from '../../lib/courseLevels'
import { addOwnLevel, levelSelectOpts } from '../../lib/ownLevels'
import NewStudentConfig from '../../components/teacher/NewStudentConfig'
import { useScrollEdges } from '../../components/teacher/journalStand/useScrollEdges'
import '../../components/teacher/journalStand/journalStand.css'
import '../../components/pillTabs.css'
import './teacherRoster.css'
import '../../components/teacher/teacherTable.css'
import CountBadge from '../../components/CountBadge'
import SelfPacedPanel from '../../components/teacher/selfPaced/SelfPacedPanel'
import { loadSelfPaced, type SelfPacedData } from '../../lib/selfPaced'
import GroupStrip, { type TabConfig } from '../../components/teacher/GroupStrip'
import {
  type Group, type GroupTrack, type Student,
} from '../../data/teacherMockData'
import { useGroups, useStudents, useAllStudentsSnapshot, reloadAllStudents, listTeacherCourses, bindGroupToCourse, personKey, type GroupCourseOption } from '../../lib/useGroups'
import { assignedCourseTitles, type StudentCourseAssignment } from '../../lib/studentCourseAssignments'
import { ensureCardFillTask } from '../../lib/cardFillTask'
import { PickStudentModal, PickGroupModal, AddExistingIndividualModal, type PersonLike, type BatchFailure } from '../../components/teacher/AddToGroupModals'
import { supabase } from '../../lib/supabase'
import { usePersistentState, clearDrafts, readDraft } from '../../lib/useDraft'
import { copyToClipboard } from '../../lib/clipboard'
import { OverlayScrollArea, useOverlayScroll } from '../../components/teacher/OverlayScroll'
import { normalizeContact, contactHref, contactLabel } from '../../lib/contactLink'
import { useTeacher } from '../../store/teacherStore'
import { useT, useTc } from '../../lib/i18n'
import { confirmDialog } from '../../components/ConfirmHost'
import { Alert } from '../../components/Alert'
import {
  fetchStudentActiveCourses, type StudentCourseInfo,
  fetchStudentTrainerSections, type TrainerSection,
  fetchStudentWrongTasks, type WrongTask,
  fetchStudentSessionDays,
} from '../../lib/db'
import { AvatarPhotoFill } from '../../components/AvatarPhoto'

// ─── Цвета для выбора группы ─────────────────────────────────────────────────
const GROUP_COLORS = [
  { color: 'var(--color-purple)', soft: '#EFE0FF' },
  { color: '#3F8F6B', soft: '#D6EDE2' },
  { color: '#FF8F6D', soft: '#FFE8DF' },
  { color: '#6D9BFF', soft: '#DCE8FF' },
  { color: '#FFB96D', soft: '#FFF1DC' },
  { color: '#FF6D9B', soft: '#FFE0EC' },
]

// ─── Модалка создания группы ──────────────────────────────────────────────────
function AddGroupModal({ onClose, onSave }: {
  onClose: () => void
  onSave: (g: Omit<Group, 'id' | 'studentCount' | 'lessonsCompleted'>, courseId: string | null) => Promise<{ error: string | null }>
}) {
  const t = useT()
  const { tc } = useTc()
  // Draft-backed: survives a page reload; cleared on save or explicit close.
  const [name, setName] = usePersistentState('groups.addGroup.name', '')
  const [subject, setSubject] = usePersistentState('groups.addGroup.subject', '')
  const [icon, setIcon] = usePersistentState('groups.addGroup.icon', '📚')
  const [level, setLevel] = usePersistentState('groups.addGroup.level', '')
  const [colorIdx, setColorIdx] = usePersistentState('groups.addGroup.colorIdx', 0)
  const [totalLessons, setTotalLessons] = usePersistentState('groups.addGroup.totalLessons', 48)
  const [courseId, setCourseId] = usePersistentState<string>('groups.addGroup.courseId', '')
  const [courses, setCourses] = useState<GroupCourseOption[]>([])
  const [saving, setSaving] = useState(false)
  // Ошибка записи — текстом в окне. Раньше окно молча закрывалось, а форма стиралась.
  const [saveErr, setSaveErr] = useState<string | null>(null)

  // Load the teacher's courses so "Всего уроков" can come from a course instead
  // of being guessed by hand. A group can still be created without a course and
  // attached later.
  useEffect(() => { listTeacherCourses().then(setCourses).catch(() => setCourses([])) }, [])

  const selectedCourse = courses.find(c => c.id === courseId) ?? null
  // When a course is chosen, the lesson count is derived from it (read-only).
  const effectiveTotal = selectedCourse ? selectedCourse.lessonCount : totalLessons

  const subjectIcons = SUBJECT_ICON_MAP

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    setSaveErr(null)
    const c = GROUP_COLORS[colorIdx]
    const { error } = await onSave({
      name: name.trim(),
      subject: subject as Group['subject'],
      icon,
      level,
      color: c.color,
      colorSoft: c.soft,
      startDate: new Date().toLocaleDateString('sv-SE'),
      totalLessons: effectiveTotal,
    }, selectedCourse ? selectedCourse.id : null)
    setSaving(false)
    if (error) { setSaveErr(error); return }
    clearDrafts('groups.addGroup.')
    onClose()
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()}
        className="journal-person-dialog"
        style={{
          background: 'var(--color-bg-input)', borderRadius: 22, padding: 28,
          width: 420, maxWidth:'calc(100vw - 24px)', boxShadow: 'var(--shadow-5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{t('Новая группа')}</span>
          <ModalClose onClose={onClose} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder={t('Название')} style={inputStyle} />

          <TeacherSelect
            value={subject}
            onChange={v => {
              setSubject(v)
              setIcon(subjectIcons[v] ?? '📚')
              // Шкала уровней у нового предмета своя: «ЕГЭ» на корейском или «B1»
              // на химии остались бы висеть мусором — чистим несовместимое.
              if (level && !levelOptionsForSubject(v).includes(level)) setLevel('')
            }}
            placeholder={t('Предмет')}
            options={mySubjectNames(useTeacherAccess.getState().subjects, subject).map(o => ({ value: o, label: t(o) }))}
            triggerStyle={selectTriggerStyle}
          />

          <TeacherSelect
            value={level}
            onChange={setLevel}
            placeholder={t('Уровень')}
            options={levelSelectOpts(subject, t, level)}
            onAddOption={l => addOwnLevel(subject, l)} addLabel={t('Свой уровень')} addPlaceholder={t('Например, «Практикующий бухгалтер»')}
            triggerStyle={selectTriggerStyle}
          />

          {/* Optional course. When set, "Всего уроков" comes from the course (no
              guessing). Without a course the group is created unbound — attach one
              later from the course editor. */}
          <TeacherSelect
            value={selectedCourse ? selectedCourse.title : 'Без курса'}
            onChange={title => {
              const c = courses.find(x => x.title === title)
              setCourseId(c ? c.id : '')
            }}
            placeholder={t('Курс (необязательно)')}
            options={[{ value: 'Без курса', label: t('Без курса') }, ...courses.map(c => ({ value: c.title, label: tc(c.title) }))]}
            triggerStyle={selectTriggerStyle}
          />

          {selectedCourse ? (
            <div style={{ ...inputStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--color-text-2)', background: 'var(--color-bg-3)' }}>
              <span>{t('Всего уроков')}</span>
              <span style={{ fontWeight: 700, color: 'var(--color-text)' }}>
                {selectedCourse.lessonCount} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--color-text-3)' }}>{t('из курса')}</span>
              </span>
            </div>
          ) : (
            <input
              type="number"
              value={totalLessons === 0 ? '' : totalLessons}
              onChange={e => setTotalLessons(e.target.value === '' ? 0 : Number(e.target.value))}
              placeholder={t('Всего уроков')}
              min={1}
              style={inputStyle}
            />
          )}

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#888', marginBottom: 8 }}>{t('Цвет')}</div>
            <div style={{ display: 'flex', gap: 10 }}>
              {GROUP_COLORS.map((c, i) => (
                <div data-hover="layer" key={i} onClick={() => setColorIdx(i)} style={{
                  width: 28, height: 28, borderRadius: '50%', background: c.color,
                  cursor: 'pointer', outline: colorIdx === i ? `3px solid ${c.color}` : 'none',
                  outlineOffset: 2,
                }} />
              ))}
            </div>
          </div>
        </div>

        {saveErr && (
          <Alert tone="danger" text={saveErr} style={{ marginTop: 14 }} />
        )}
        <button data-hover="layer"
          onClick={handleSave}
          disabled={!name.trim() || saving}
          style={{ height: 48,
            marginTop: 22, width: '100%', padding: '0 22px',
            background: 'var(--grad-purple)', opacity: name.trim() ? 1 : 0.45,
            color: '#fff', fontWeight: 700, fontSize: 15,
            border: 'none', borderRadius: 14, cursor: name.trim() ? 'pointer' : 'not-allowed',
          }}
        >
          <OpticalText as="iskra-button-label">{saving ? t('Сохранение...') : t('Создать группу')}</OpticalText>
        </button>
      </motion.div>
    </div>
  )
}

// ─── Модалка добавления ученика ───────────────────────────────────────────────
function AddStudentTypePicker({ groups, hasPeople, onPickGroup, onPickIndividual, onPickExisting, onClose }: {
  groups: Group[]
  hasPeople: boolean
  onPickGroup: () => void
  onPickIndividual: () => void
  onPickExisting: () => void
  onClose: () => void
}) {
  const t = useT()
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()}
        className="journal-person-dialog"
        style={{
          background: 'var(--color-bg-input)', borderRadius: 22, padding: 28,
          width: 380, boxShadow: 'var(--shadow-5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{t('Добавить ученика')}</span>
          <ModalClose onClose={onClose} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button data-hover="layer"
            onClick={onPickIndividual}
            style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px',
              background: 'var(--color-bg-4)', border: '1px solid var(--color-border-medium)',
              borderRadius: 16, cursor: 'pointer', textAlign: 'left',
            }}
          >
            <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <User size={18} color="var(--color-green-text)" />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Добавить ученика')}</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>{t('Карточку можно добавить в группу позже')}</div>
            </div>
          </button>
          <button data-hover="layer"
            onClick={groups.length > 0 ? onPickGroup : undefined}
            disabled={groups.length === 0}
            style={{
              display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px',
              background: 'var(--color-bg-4)', border: '1px solid var(--color-border-medium)',
              borderRadius: 16, cursor: groups.length > 0 ? 'pointer' : 'not-allowed',
              opacity: groups.length === 0 ? 0.45 : 1, textAlign: 'left',
            }}
          >
            <div style={{
              width: 40, height: 40, borderRadius: 12,
              background: 'var(--color-purple-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Users size={18} color="var(--color-accent)" />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Сразу в группу')}</div>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>
                {groups.length === 0 ? t('Сначала создайте группу') : `${groups.length} ${groups.length === 1 ? t('группа') : t('групп')}`}
              </div>
            </div>
          </button>
          {hasPeople && (
            <button data-hover="layer"
              onClick={onPickExisting}
              style={{
                display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px',
                background: 'var(--color-bg-4)', border: '1px solid var(--color-border-medium)',
                borderRadius: 16, cursor: 'pointer', textAlign: 'left',
              }}
            >
              <div style={{
                width: 40, height: 40, borderRadius: 12,
                background: 'var(--color-purple-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <UserPlus size={18} color="var(--color-accent)" />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Существующий человек → 1:1')}</div>
                <div style={{ fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>{t('Второй предмет без новой карточки')}</div>
              </div>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  )
}

export function AddStudentModal({ onClose, onSave, groups, initialGroupId }: {
  onClose: () => void
  onSave: (groupId: string, s: { name: string; subject: string; subjects: string[]; levels?: Record<string, string>; directionGoals?: Record<string, number>; requestId?: string; phone: string; telegramLink: string; parentContact: string; desiredScore: number; paymentAmount: number }) => Promise<{ inviteToken: string | null; studentId: string | null; groupId?: string | null; error: string | null }>
  groups: Group[]
  initialGroupId: string | null
}) {
  const t = useT()
  const { ref: formScroll, onScroll: onFormScroll, maskStyle: formMask } = useOverlayScroll()
  // Draft-backed: survives a page reload; cleared on save or explicit close.
  const [selectedGroup, setSelectedGroup] = usePersistentState<string>('groups.addStudent.v2.group', initialGroupId ?? '')
  const [name, setName] = usePersistentState('groups.addStudent.name', '')
  const teacherSubjects = useTeacherAccess(st => st.subjects)
  const pickedGroup = groups.find(g => g.id === selectedGroup)
  const [subjects, setSubjects] = usePersistentState<string[]>('groups.addStudent.subjects', () =>
    normalizeStudentSubjects([pickedGroup?.subject, readDraft<string>('groups.addStudent.subject') ?? defaultStudentSubject(mySubjectNames(teacherSubjects))]))
  const individual = selectedGroup === '__individual__'
  const [levels, setLevels] = usePersistentState<Record<string, string>>('groups.addStudent.levels', {})
  const [directionGoals, setDirectionGoals] = usePersistentState<Record<string, number>>('groups.addStudent.directionGoals', {})
  const [createdGroupId, setCreatedGroupId] = useState<string | null>(null)
  const [requestId] = usePersistentState('groups.addStudent.requestId', () => crypto.randomUUID())
  const submitting = useRef(false)
  const canSave = !!name.trim() && subjects.length > 0 && (!individual || subjects.every(subject => !!levels[subject]))
  function changeSubjects(values: string[]) {
    setSubjects(values)
    if (pickedGroup && !values.includes(normalizeStudentSubject(pickedGroup.subject) ?? '')) setSelectedGroup('')
  }
  function changeGroup(id: string) {
    setSelectedGroup(id)
    const subject = groups.find(g => g.id === id)?.subject
    if (subject) setSubjects(values => normalizeStudentSubjects([...values, subject]))
  }
  const [phone, setPhone] = usePersistentState('groups.addStudent.phone', '')
  const [telegram, setTelegram] = usePersistentState('groups.addStudent.telegram', '')
  const [parent, setParent] = usePersistentState('groups.addStudent.parent', '')
  const [desiredScore, setDesiredScore] = usePersistentState('groups.addStudent.desiredScore', 0)
  const [paymentAmount, setPaymentAmount] = usePersistentState('groups.addStudent.paymentAmount', 0)
  const [showDetails, setShowDetails] = useState(() => Boolean(phone || telegram || parent || desiredScore || paymentAmount))
  // Взрослые курсы («Бухгалтерия») — без родителя и экзаменационного балла.
  const schoolForm = hasSchoolContext(subjects) || !!parent || desiredScore > 0
  const [saving, setSaving] = useState(false)
  // Ошибка записи — текстом в окне. Раньше окно молча закрывалось, а форма стиралась.
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // form → config (widgets + course) → link. The student row exists from `config`
  // on; the config step and the invite link both operate on it.
  const [step, setStep] = useState<'form' | 'config' | 'link'>('form')
  const [newStudentId, setNewStudentId] = useState<string | null>(null)

  async function handleSave() {
    if (!canSave || saving || submitting.current) return
    submitting.current = true
    setSaving(true)
    setSaveErr(null)
    let result: Awaited<ReturnType<typeof onSave>>
    try {
      result = await onSave(selectedGroup, { name: name.trim(), subject: subjects[0], subjects, levels, directionGoals, requestId, phone, telegramLink: normalizeContact(telegram), parentContact: parent, desiredScore, paymentAmount })
    } catch (error) {
      setSaveErr(error instanceof Error ? error.message : t('Не удалось добавить ученика — попробуйте ещё раз.'))
      return
    } finally {
      submitting.current = false
      setSaving(false)
    }
    const { inviteToken, studentId, error } = result
    // Ученик не создан — форма остаётся, причина (например, лимит тарифа) — текстом.
    if (!studentId) { setSaveErr(error ?? t('Не удалось добавить ученика — попробуйте ещё раз.')); return }
    setCreatedGroupId(result.groupId ?? pickedGroup?.id ?? null)
    clearDrafts('groups.addStudent.')
    if (inviteToken) {
      setInviteLink(`${window.location.origin}${window.location.pathname}#/join?token=${inviteToken}`)
    }
    if (studentId) {
      setNewStudentId(studentId)
      setStep(selectedGroup ? 'config' : 'link')
    } else if (!inviteToken) {
      onClose()
    } else {
      setStep('link')
    }
  }

  async function copyLink() {
    if (!inviteLink) return
    const ok = await copyToClipboard(inviteLink)
    if (!ok) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()}
        className="journal-person-dialog"
        style={{
          background: 'var(--color-bg-input)', borderRadius: 22,
          width: 420, maxWidth:'calc(100vw - 24px)', boxShadow: 'var(--shadow-5)',
          maxHeight: '90dvh', overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* On the config step the footer button stays put and only the list scrolls,
            so the shell must clip instead of scrolling as a whole. */}
        <div style={{
          padding: 28, minHeight: 0,
          ...(step !== 'link'
            ? { overflow: 'hidden', display: 'flex', flexDirection: 'column' }
            : { overflowY: 'auto' }),
        }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexShrink: 0 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{step === 'config' ? t('Настройка ученика') : step === 'link' ? t('Ученик добавлен') : t('Новый ученик')}</span>
          <ModalClose onClose={onClose} style={step === 'form' ? { marginInlineEnd: 2 } : undefined} />
        </div>

        {step === 'config' && newStudentId ? (
          <NewStudentConfig
            studentId={newStudentId}
            groupId={createdGroupId}
            subjects={subjects}
            onDone={() => setStep('link')}
          />
        ) : step === 'link' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: 'var(--color-bg-4)', borderRadius: 14, padding: '14px 16px' }}>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 6, fontWeight: 600 }}>{t('ССЫЛКА ДЛЯ РЕГИСТРАЦИИ')}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text)', wordBreak: 'break-all', lineHeight: 1.5 }}>{inviteLink}</div>
            </div>
            <p style={{ fontSize: 13, color: 'var(--color-muted)', margin: 0 }}>
              {t('Отправьте эту ссылку ученику — он перейдёт по ней и создаст свой аккаунт.')}
            </p>
            <button data-hover="layer" onClick={copyLink} style={btn('L', 'primary', { background: copied ? 'var(--btn-green-bg)' : 'var(--grad-purple)', transition: 'background 0.22s' })}>
              {/* Шкала btn L (48): иконка и подпись в одном flex-ряду, подпись на оптическом центре. */}
              {copied && <Check size={16} strokeWidth={2.5} aria-hidden style={{ flexShrink: 0 }} />}
              <OpticalText as="iskra-button-label">{copied ? t('Скопировано') : t('Скопировать ссылку')}</OpticalText>
            </button>
            <button data-hover="layer"
              onClick={onClose}
              style={{
                width: '100%', padding: '10px 0',
                background: 'transparent', color: 'var(--color-muted)', fontWeight: 600, fontSize: 14,
                border: 'none', cursor: 'pointer',
              }}
            >
              <OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText>
            </button>
          </div>
        ) : (
          <>
        <div ref={formScroll} onScroll={onFormScroll} className="no-scrollbar" style={{ minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', paddingBottom: 12, ...formMask }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={labelStyle}>
            <span style={studentFormLabelInset}>{t('Имя ученика')}</span>
            <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder={t('Как зовут ученика?')}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void handleSave() } }}
              style={studentFormInputStyle} />
          </label>
          <StudentSubjectsField value={subjects} onChange={changeSubjects} disabled={saving} />
          {individual && subjects.map(subject => <div key={subject} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <TeacherSelect value={levels[subject] ?? ''} placeholder={`${subject} · ${t('Уровень')}`} onChange={level => {
              setLevels(previous => ({ ...previous, [subject]: level }))
              setDirectionGoals(previous => ({ ...previous, [subject]: 0 }))
            }} options={levelSelectOpts(subject, t, levels[subject])} onAddOption={l => addOwnLevel(subject, l)} addLabel={t('Свой уровень')} addPlaceholder={t('Например, «Практикующий бухгалтер»')} triggerStyle={{ ...selectTriggerStyle, minHeight: studentFormFieldHeight }} />
            <FloatField label={`${subject} · ${t(studentGoalLabel(levels[subject] ?? ''))}`} type="number" min={0} value={directionGoals[subject] ? String(directionGoals[subject]) : ''}
              onChange={value => setDirectionGoals(previous => ({ ...previous, [subject]: Math.max(0, Number(value) || 0) }))} disabled={saving} />
          </div>)}
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--color-muted)', ...studentFormLabelInset }}>{t(individual ? 'После добавления можно назначать занятия в календаре.' : 'Курсы и занятия назначаются отдельно.')}</p>
          {(
            <label style={labelStyle}>
              <span style={studentFormLabelInset}>{t('Занятия')}</span>
              <TeacherSelect value={selectedGroup} placeholder={t('Пока без занятий')} onChange={changeGroup}
                options={[{ value: '', label: t('Пока без занятий') }, { value: '__individual__', label: t('Занятия 1:1') }, ...groups.map(g => ({ value: g.id, label: g.name, icon: <SubjectMark subject={g.subject} size={16} /> }))]}
                clearable={false} triggerStyle={{ ...selectTriggerStyle, padding: '8px 12px', minHeight: studentFormFieldHeight }} />
            </label>
          )}

          <div style={{ border: '1px solid var(--color-border-soft)', borderRadius: 14, background: 'var(--color-bg-4)', overflow: 'hidden' }}>
            <button data-hover="layer" type="button" aria-expanded={showDetails} onClick={() => setShowDetails(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px', minHeight: studentFormFieldHeight, border: 'none', background: 'transparent', color: 'var(--color-text-2)', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>
              <Phone size={15} strokeWidth={1.8} aria-hidden="true" />
              <OpticalText alignment="ink" style={{ flex: 1 }}>{t('Дополнительно')}</OpticalText>
              <Plus size={14} strokeWidth={2} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--color-text-3)', transform: showDetails ? 'rotate(45deg)' : 'rotate(0)', transition: 'transform 160ms ease' }} />
            </button>
            {showDetails && <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '0 12px 12px' }}>
              <div style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600, ...studentFormLabelInset }}>{t('Контакты')}</div>
              <input value={phone} onChange={e => setPhone(e.target.value)} placeholder={t('Телефон')} style={studentFormInputStyle} />
              <input value={telegram} onChange={e => setTelegram(e.target.value)} placeholder={t('Telegram или VK (@ник или ссылка)')} style={studentFormInputStyle} />
              {schoolForm && <input value={parent} onChange={e => setParent(e.target.value)} placeholder={t('Контакт родителя')} style={studentFormInputStyle} />}
              <div style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600, paddingTop: 4, ...studentFormLabelInset }}>{t(schoolForm ? 'Цель и оплата' : 'Оплата')}</div>
              {schoolForm && !individual && <input
                type="number"
                value={desiredScore === 0 ? '' : desiredScore}
                onChange={e => setDesiredScore(e.target.value === '' ? 0 : Number(e.target.value))}

                placeholder={t('Целевой балл')}
                min={0}
                max={100}
                style={studentFormInputStyle}
              />}
              <input
                type="number"
                value={paymentAmount === 0 ? '' : paymentAmount}
                onChange={e => setPaymentAmount(e.target.value === '' ? 0 : Number(e.target.value))}
                placeholder={t('Стоимость занятия (₽)')}
                min={0}
                style={studentFormInputStyle}
              />
            </div>}
          </div>
        </div>

        {saveErr && (
          <Alert tone="danger" text={saveErr} style={{ marginTop: 14 }} />
        )}
        </div>
        <div style={{ flexShrink: 0, paddingTop: 16 }}>
        <button data-hover="layer"
          onClick={handleSave}
          disabled={!canSave || saving}
          style={btn('L', 'primary', { opacity: canSave ? 1 : 0.45, cursor: canSave && !saving ? 'pointer' : 'not-allowed' })}
        >
          <OpticalText as="iskra-button-label">{saving ? t('Сохранение...') : t('Добавить ученика')}</OpticalText>
        </button>
        </div>
          </>
        )}
        </div>
      </motion.div>
    </div>
  )
}

const studentFormFieldHeight = PLATFORM === 'pc' ? 40 : 48
const studentFormInputStyle: React.CSSProperties = { ...FIELD, minHeight: studentFormFieldHeight }
const studentFormLabelInset: React.CSSProperties = { paddingInline: FIELD_LABEL_INSET }

const labelStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 6,
  fontSize: 12, fontWeight: 600, color: 'var(--color-text-2)',
}
const inputStyle: React.CSSProperties = { ...FIELD }
// Makes a TeacherSelect trigger match the bordered input fields above.
const selectTriggerStyle: React.CSSProperties = {
  padding: '10px 12px', borderRadius: 12,
  border: '1.5px solid var(--color-border-medium)', fontSize: 14,
  background: 'var(--color-bg-4)',
}
const SUBJECT_ICONS = SUBJECT_ICON_MAP

// Первые пять — прежние (индекс черновика формы указывает на них), дальше —
// акценты предметной палитры (lib/subjects.ts): бирюза, роза, сирень, индиго,
// охра, гранат — и графит. Двенадцать: ровно два ряда по шесть.
const INDIV_COLORS = [
  { color: 'var(--color-purple)', soft: '#EFE0FF' },
  { color: '#3F8F6B', soft: '#D6EDE2' },
  { color: '#FF8F6D', soft: '#FFE8DF' },
  { color: '#6D9BFF', soft: '#DCE8FF' },
  { color: '#FFB96D', soft: '#FFF1DC' },
  { color: '#0E9B9B', soft: '#D3F0F0' },
  { color: '#E0567F', soft: '#FBE0E8' },
  { color: '#A25AD4', soft: '#EFE2F8' },
  { color: '#3F51B5', soft: '#E0E3F5' },
  { color: '#C08A3E', soft: '#F5EAD9' },
  { color: '#B3122B', soft: '#F6DCE0' },
  { color: '#64748B', soft: '#E5E9EF' },
]

/**
 * Варианты уровня под предмет + уже выбранный, если его нет в стандартной
 * шкале: «Практикующий бухгалтер» из курса или введённый учителем вручную.
 * Без этого TeacherSelect не находит значение и рисует пустое поле.
 */
function levelSelectOptions(subject: string, current: string, t: (s: string) => string) {
  return levelSelectOpts(subject, t, current)
}
// Свой уровень: строка «Свой вариант» в списке. onChange вызывает сам селект.
const noopAddLevel = () => {}

// ─── Направления (предмет + уровень) с кнопкой «＋» ───────────────────────────
// Первое направление — основное (subject/level колонки группы), остальные —
// массив tracks. Ученик 1:1 может учиться по нескольким предметам/уровням сразу.
function TrackFields({
  subject, level, onSubject, onLevel, tracks, onTracksChange,
}: {
  subject: string; level: string
  onSubject: (v: string) => void; onLevel: (v: string) => void
  tracks: GroupTrack[]; onTracksChange: (t: GroupTrack[]) => void
}) {
  const t = useT()
  const setTrack = (i: number, patch: Partial<GroupTrack>) =>
    onTracksChange(tracks.map((tr, idx) => idx === i ? { ...tr, ...patch } : tr))
  const removeTrack = (i: number) => onTracksChange(tracks.filter((_, idx) => idx !== i))
  const addTrack = () => onTracksChange([...tracks, { subject: '', level: '' }])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Основное направление */}
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <TeacherSelect
            value={subject}
            onChange={v => {
              onSubject(v)
              // Шкала уровней у нового предмета своя — несовместимый выбор чистим.
              if (level && !levelOptionsForSubject(v).includes(level)) onLevel('')
            }}
            placeholder={t('Предмет')}
            options={mySubjectNames(useTeacherAccess.getState().subjects, subject).map(o => ({ value: o, label: t(o) }))}
            triggerStyle={selectTriggerStyle}
          />
        </div>
        <div style={{ flex: 1 }}>
          <TeacherSelect value={level} onChange={onLevel} placeholder={t('Уровень')} options={levelSelectOptions(subject, level, t)} onAddOption={noopAddLevel} addLabel={t('Свой вариант')} addPlaceholder={t('Свой уровень…')} triggerStyle={selectTriggerStyle} />
        </div>
      </div>

      {/* Дополнительные направления */}
      {tracks.map((tr, i) => (
        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <TeacherSelect
              value={tr.subject}
              onChange={v => setTrack(i, {
                subject: v,
                ...(tr.level && !levelOptionsForSubject(v).includes(tr.level) ? { level: '' } : {}),
              })}
              placeholder={t('Предмет')}
              options={mySubjectNames(useTeacherAccess.getState().subjects, tr.subject).map(o => ({ value: o, label: t(o) }))}
              triggerStyle={selectTriggerStyle}
            />
          </div>
          <div style={{ flex: 1 }}>
            <TeacherSelect value={tr.level} onChange={v => setTrack(i, { level: v })} placeholder={t('Уровень')} options={levelSelectOptions(tr.subject, tr.level, t)} onAddOption={noopAddLevel} addLabel={t('Свой вариант')} addPlaceholder={t('Свой уровень…')} triggerStyle={selectTriggerStyle} />
          </div>
          <Tooltip label={t('Убрать направление')}><button data-hover="layer"
            type="button" onClick={() => removeTrack(i)}
            style={{
              width: 32, height: 32, flexShrink: 0, borderRadius: 9, cursor: 'pointer',
              border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-4)',
              color: 'var(--color-red-text)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button></Tooltip>
        </div>
      ))}

      <button data-hover="layer"
        type="button" onClick={addTrack}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          padding: '8px 0', borderRadius: 10, cursor: 'pointer',
          border: '1.5px solid transparent', background: 'var(--color-bg-3)',
          color: 'var(--color-accent)', fontSize: 13, fontWeight: 600,
        }}
      >
        <Plus size={16} /> <OpticalText as="iskra-button-label">{t('Ещё направление')}</OpticalText>
      </button>
    </div>
  )
}

// ─── Модалка добавления индивидуального ученика ──────────────────────────────
export function AddIndividualStudentModal({ onClose, onPickExisting, onSave, initial }: {
  onClose: () => void
  /** Предзаполнение, когда окно открыто не из «Групп» (например, из доступа
   *  к курсу): имя из поиска, предмет и уровень курса. */
  initial?: { name?: string; subject?: string; level?: string }
  /** Switch to picking an existing person instead of creating a fresh one. */
  onPickExisting?: () => void
  onSave: (s: {
    name: string; subject: string; icon: string; level: string; color: string; colorSoft: string;
    phone: string; telegramLink: string; parentContact: string; desiredScore: number; paymentAmount: number;
    tracks: GroupTrack[]
  }) => Promise<{ inviteToken: string | null; studentId: string | null; groupId: string | null; error: string | null }>
}) {
  const t = useT()
  // Draft-backed: survives a page reload; cleared on save or explicit close.
  const [name, setName] = usePersistentState('groups.addIndiv.name', '')
  const [subject, setSubject] = usePersistentState('groups.addIndiv.subject', '')
  const [level, setLevel] = usePersistentState('groups.addIndiv.level', '')
  // Дополнительные направления (предмет+уровень) сверх основного.
  const [tracks, setTracks] = usePersistentState<GroupTrack[]>('groups.addIndiv.tracks', [])
  const [colorIdx, setColorIdx] = usePersistentState('groups.addIndiv.colorIdx', 0)
  const [phone, setPhone] = usePersistentState('groups.addIndiv.phone', '')
  const [telegram, setTelegram] = usePersistentState('groups.addIndiv.telegram', '')
  const [parent, setParent] = usePersistentState('groups.addIndiv.parent', '')
  const [desiredScore, setDesiredScore] = usePersistentState('groups.addIndiv.desiredScore', 0)
  const schoolIndiv = hasSchoolContext([subject, ...tracks.map(tr => tr.subject)]) || !!parent || desiredScore > 0
  const [paymentAmount, setPaymentAmount] = usePersistentState('groups.addIndiv.paymentAmount', 0)
  const [saving, setSaving] = useState(false)
  // Ошибка записи — текстом в окне. Раньше окно молча закрывалось, а форма стиралась.
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [step, setStep] = useState<'form' | 'config' | 'link'>('form')
  const [newStudentId, setNewStudentId] = useState<string | null>(null)
  const [newGroupId, setNewGroupId] = useState<string | null>(null)
  // Предзаполнение — один раз при открытии, поверх старого черновика формы.
  useEffect(() => {
    if (!initial) return
    if (initial.name) setName(initial.name)
    if (initial.subject) setSubject(initial.subject)
    if (initial.level) setLevel(initial.level)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    const c = INDIV_COLORS[colorIdx % INDIV_COLORS.length]
    setSaveErr(null)
    const { inviteToken, studentId, groupId, error } = await onSave({
      name: name.trim(), subject, icon: SUBJECT_ICONS[subject] ?? '📚',
      level, color: c.color, colorSoft: c.soft,
      phone, telegramLink: normalizeContact(telegram), parentContact: parent, desiredScore, paymentAmount,
      tracks: tracks.filter(t => t.subject.trim() || t.level.trim()),
    })
    setSaving(false)
    if (!studentId) { setSaveErr(error ?? t('Не удалось добавить ученика — попробуйте ещё раз.')); return }
    clearDrafts('groups.addIndiv.')
    if (inviteToken) {
      setInviteLink(`${window.location.origin}${window.location.pathname}#/join?token=${inviteToken}`)
    }
    if (studentId) {
      setNewStudentId(studentId)
      setNewGroupId(groupId)
      setStep('config')
    } else if (!inviteToken) {
      onClose()
    } else {
      setStep('link')
    }
  }

  async function copyLink() {
    if (!inviteLink) return
    const ok = await copyToClipboard(inviteLink)
    if (!ok) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()}
        className="journal-person-dialog"
        style={{
          background: 'var(--color-bg-input)', borderRadius: 22,
          width: 420, maxWidth:'calc(100vw - 24px)', boxShadow: 'var(--shadow-5)',
          maxHeight: '90dvh', overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* On the config step the footer button stays put and only the list scrolls,
            so the shell must clip instead of scrolling as a whole. */}
        <div style={{
          padding: 28, minHeight: 0,
          ...(step === 'config'
            ? { overflow: 'hidden', display: 'flex', flexDirection: 'column' }
            : { overflowY: 'auto' }),
        }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexShrink: 0 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{step === 'config' ? t('Настройка ученика') : step === 'link' ? t('Ученик добавлен') : t('Новый ученик')}</span>
          <ModalClose onClose={onClose} />
        </div>

        {step === 'config' && newStudentId ? (
          <NewStudentConfig
            studentId={newStudentId}
            groupId={newGroupId}
            subjects={[subject, ...tracks.map(tr => tr.subject)]}
            onDone={() => setStep('link')}
          />
        ) : step === 'link' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: 'var(--color-bg-4)', borderRadius: 14, padding: '14px 16px' }}>
              <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 6, fontWeight: 600 }}>{t('ССЫЛКА ДЛЯ РЕГИСТРАЦИИ')}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text)', wordBreak: 'break-all', lineHeight: 1.5 }}>{inviteLink}</div>
            </div>
            <button data-hover="layer" onClick={copyLink} style={btn('L', 'primary', { background: copied ? 'var(--btn-green-bg)' : 'var(--grad-purple)', transition: 'background 0.22s' })}>
              {/* Шкала btn L (48): иконка и подпись в одном flex-ряду, подпись на оптическом центре. */}
              {copied && <Check size={16} strokeWidth={2.5} aria-hidden style={{ flexShrink: 0 }} />}
              <OpticalText as="iskra-button-label">{copied ? t('Скопировано') : t('Скопировать ссылку')}</OpticalText>
            </button>
            <button data-hover="layer" onClick={onClose} style={{
              width: '100%', padding: '10px 0',
              background: 'transparent', color: 'var(--color-muted)', fontWeight: 600, fontSize: 14,
              border: 'none', cursor: 'pointer',
            }}><OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText></button>
          </div>
        ) : (
          <>
            {onPickExisting && (
              <button data-hover="layer"
                type="button" onClick={onPickExisting}
                style={{ width: '100%', marginBottom: 14, padding: '10px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--color-bg-4)', border: '1px solid var(--color-border-medium)', borderRadius: 12, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--color-accent)', fontFamily: 'inherit' }}
              >
                <UserPlus size={16} /> <OpticalText as="iskra-button-label">{t('Выбрать из существующих')}</OpticalText>
              </button>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input value={name} onChange={e => setName(e.target.value)} placeholder={t('Имя *')} style={inputStyle} />
              <div style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--color-muted)', marginTop: -6 }}>
                {t('Предмет и уровень можно указать сейчас или настроить позже.')}
              </div>
              <TrackFields
                subject={subject} level={level} onSubject={setSubject} onLevel={setLevel}
                tracks={tracks} onTracksChange={setTracks}
              />
              <input value={phone} onChange={e => setPhone(e.target.value)} placeholder={t('Телефон')} style={inputStyle} />
              <input value={telegram} onChange={e => setTelegram(e.target.value)} placeholder={t('Telegram или VK (@ник или ссылка)')} style={inputStyle} />
              {schoolIndiv && <input value={parent} onChange={e => setParent(e.target.value)} placeholder={t('Контакт родителя')} style={inputStyle} />}
              {schoolIndiv && <input
                type="number"
                value={desiredScore === 0 ? '' : desiredScore}
                onChange={e => setDesiredScore(e.target.value === '' ? 0 : Number(e.target.value))}

                placeholder={t('Целевой балл')}
                min={0}
                max={100}
                style={inputStyle}
              />}
              <input
                type="number"
                value={paymentAmount === 0 ? '' : paymentAmount}
                onChange={e => setPaymentAmount(e.target.value === '' ? 0 : Number(e.target.value))}
                placeholder={t('Стоимость занятия (₽)')} min={0} style={inputStyle}
              />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#888', marginBottom: 8 }}>{t('Цвет')}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 28px)', gap: 12 }}>
                  {INDIV_COLORS.map((c, i) => (
                    <div data-hover="layer" key={i} role="button" aria-label={`${t('Цвет')} ${i + 1}`} onClick={() => setColorIdx(i)} style={{
                      width: 28, height: 28, borderRadius: '50%', background: c.color,
                      cursor: 'pointer', outline: colorIdx === i ? `3px solid ${c.color}` : 'none',
                      outlineOffset: 2,
                    }} />
                  ))}
                </div>
              </div>
            </div>
            {saveErr && (
              <Alert tone="danger" text={saveErr} style={{ marginTop: 14 }} />
            )}
            <button data-hover="layer"
              onClick={handleSave}
              disabled={!name.trim() || saving}
              style={{ height: 48,
                marginTop: 22, width: '100%', padding: '0 22px',
                background: 'var(--grad-purple)', opacity: name.trim() ? 1 : 0.45,
                color: '#fff', fontWeight: 700, fontSize: 15,
                border: 'none', borderRadius: 14, cursor: name.trim() ? 'pointer' : 'not-allowed',
              }}
            >
              <OpticalText as="iskra-button-label">{saving ? t('Сохранение...') : t('Добавить ученика')}</OpticalText>
            </button>
          </>
        )}
        </div>
      </motion.div>
    </div>
  )
}

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.38, delay, ease: [0.22, 1, 0.36, 1] },
})

// ─── Glass card ──────────────────────────────────────────────────────────────
function Card({
  children, style, onClick,
}: { children: React.ReactNode; style?: React.CSSProperties; onClick?: () => void }) {
  return (
    <div data-hover="card"
      onClick={onClick}
      style={{
        background: 'rgba(var(--glass-rgb), 0.88)',
        backdropFilter: 'var(--blur-glass)',
        WebkitBackdropFilter: 'var(--blur-glass)',
        border: '1px solid var(--color-border-glass)',
        borderRadius: 22,
        boxShadow: 'var(--shadow-sm-page)',
        padding: 20,
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/**
 * Кто ещё не завёл настоящий аккаунт.
 *
 * ЗАЧЕМ ОТДЕЛЬНАЯ ПАНЕЛЬ. Ученик без `auth_user_id` ходит в базу под ролью
 * `anon`, и все политики для него — «любой легаси-ученик», то есть по сути «все
 * видят всех». Пока такие есть, публичное чтение курсов, уроков и домашек снять
 * нельзя: на нём и держится их кабинет. Переезд упирается не в код — ссылки
 * готовы у всех, — а в то, что каждому надо эту ссылку ОТПРАВИТЬ. Ссылка при
 * этом лежала по одной, под наведением на аватар в раскрытой группе: чтобы
 * собрать двадцать шесть, нужно было обойти все группы и вспомнить, кого уже
 * звал.
 *
 * ПОЯВЛЯЕТСЯ ТОЛЬКО КОГДА ЕСТЬ КОГО ЗВАТЬ и исчезает сама, когда последний
 * переехал: это не раздел кабинета, а работа с концом.
 */
function DeleteStudentAction({ student, groupName, remove, startEditing = false, onCancel, compact = false, iconOnly = false }: {
  student: Student; groupName: string; remove: () => Promise<void>
  startEditing?: boolean; onCancel?: () => void; compact?: boolean; iconOnly?: boolean
}) {
  const t = useT()
  const [editing, setEditing] = useState(startEditing)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const valid = !!name.trim() && name.trim() === student.name.trim()
  const cancel = () => { setEditing(false); setName(''); setFailed(false); onCancel?.() }
  if (!editing) return <button data-hover="layer" className={iconOnly ? "student-panel-delete" : undefined} aria-label={t('Удалить ученика')} title={t('Удалить ученика')} style={btn('M', 'secondary', compact ? { height: 34, minHeight: 34, borderRadius: 10, fontSize: 13, ...(iconOnly ? { width: 34, padding: 0, color: 'var(--color-red-text)' } : {}) } : undefined)} onClick={() => setEditing(true)}>
    {iconOnly ? <Trash2 size={16} aria-hidden /> : <OpticalText as="iskra-button-label">{t('Удалить ученика')}</OpticalText>}
  </button>
  return <form style={{ display: 'grid', gap: 8, ...(iconOnly ? { gridColumn: '1 / -1' } : {}) }} onKeyDown={e => {
    if (e.key === 'Escape' && !busy) { e.stopPropagation(); cancel() }
  }} onSubmit={async e => {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setFailed(false)
    try { await remove(); cancel() } catch { setFailed(true) } finally { setBusy(false) }
  }}>
    <strong>{student.name} · {groupName}</strong>
    <span>{t('Ученик и его данные по этой карточке исчезнут. Это действие нельзя отменить.')}</span>
    <label>{t('Введите имя ученика для подтверждения')}
      <input autoFocus autoComplete="off" style={{ ...FIELD, width: '100%', fontSize: 16 }} value={name}
        disabled={busy} onChange={e => setName(e.target.value)} />
    </label>
    {failed && <Alert tone="danger" text={t('Не удалось удалить карточку. Обновите список и попробуйте снова.')} />}
    <div style={{ display: 'flex', gap: 8 }}>
      <button data-hover="layer" type="button" style={btn('M', 'secondary')} disabled={busy} onClick={cancel}><OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText></button>
      <button data-hover="layer" type="submit" disabled={!valid || busy} style={{ ...btn('M', 'secondary'), background: 'var(--btn-red-bg)', color: '#fff', opacity: !valid || busy ? 0.5 : 1 }}>
        <OpticalText as="iskra-button-label">{busy ? t('Удаление...') : t('Удалить')}</OpticalText>
      </button>
    </div>
  </form>
}

type PendingAccountsProps = {
  students: Student[]; groups: Group[]; remove: (student: Student) => Promise<void>
}

function PendingAccountsPanel(props: PendingAccountsProps) {
  const [scope, setScope] = useState<string | null>(null)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_, session) => setScope(session?.user.id ?? 'guest'))
    return () => data.subscription.unsubscribe()
  }, [])
  return scope && <PendingAccountsContent key={scope} storageKey={'iskra:pending-banner:' + scope} {...props} />
}

function PendingAccountsContent({ students, groups, remove, storageKey }: PendingAccountsProps & { storageKey: string }) {
  const t = useT()
  const { tn } = useTc()
  const [open, setOpen] = useState(false)
  const [hidden, changeHidden] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'hidden' } catch { return false }
  })
  function setHidden(next: boolean) {
    changeHidden(next)
    try { if (next) localStorage.setItem(storageKey, 'hidden'); else localStorage.removeItem(storageKey) } catch { /* storage unavailable */ }
  }
  const [cardId, setCardId] = useState('')
  const cards = students.filter(s => !s.authUserId)
  const card = cards.find(s => s.id === cardId)
  const groupName = (s: Student) => groups.find(g => g.id === s.groupId)?.name ?? t('Без группы')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [copiedAll, setCopiedAll] = useState(false)
  // Выдача доступа: результат приходит один раз и живёт до перезагрузки —
  // пароли нигде больше не показываются, поэтому список нельзя терять по
  // случайному клику.
  const [issuing, setIssuing] = useState(false)
  const [issued, setIssued] = useState<{ name: string; email: string; password?: string; status: string }[] | null>(null)
  const [issueErr, setIssueErr] = useState('')
  const [copiedIssued, setCopiedIssued] = useState(false)

  // Карточек у одного человека бывает несколько (1:1 по предмету), а ссылка
  // нужна одна: claim_student_account сам подтягивает соседние карточки по
  // person_id. Поэтому людей схлопываем по имени и берём первую карточку.
  const pending = useMemo(() => {
    const seen = new Map<string, Student>()
    for (const s of students) {
      if (s.authUserId || !s.inviteToken) continue
      const key = (s.personId ?? s.name.trim().toLowerCase())
      if (!seen.has(key)) seen.set(key, s)
    }
    return [...seen.values()]
  }, [students])

  // Сколько аккаунтов заведёт кнопка — СЧИТАЕТСЯ ОТДЕЛЬНЫМ ЗАПРОСОМ, а не по
  // `pending`, потому что они расходятся дважды.
  //
  // 1. `students` — это группы, загруженные в кабинет. У админа функция на
  //    сервере снимает фильтр по владельцу и обрабатывает всех; кнопка обещала
  //    2 и завела 25 (03.09.2026).
  // 2. `pending` требует inviteToken — он нужен ССЫЛКЕ, но не выдаче доступа:
  //    ученик без токена в счёт не попадал, а аккаунт ему заводился.
  //
  // Запрос один и тот же для обеих ролей: RLS сама решает, что показать —
  // админу всех, учителю своих. Схлопывание по person_id повторяет то, что
  // делает функция: у 1:1-ученика несколько карточек, а человек один.
  const [issuable, setIssuable] = useState<{ id: string; name: string }[] | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      const { data } = await supabase
        .from('students')
        .select('id, name, person_id')
        .is('auth_user_id', null)
      if (!alive) return
      const seen = new Map<string, { id: string; name: string }>()
      for (const r of (data ?? []) as { id: string; name: string; person_id: string | null }[]) {
        const key = r.person_id ?? r.id
        if (!seen.has(key)) seen.set(key, { id: r.id, name: r.name })
      }
      setIssuable([...seen.values()])
    })()
    return () => { alive = false }
  }, [students])

  const issuableCount = issuable?.length ?? pending.length

  // Окно плашки — в портале по координатам чипа: открывается ПОВЕРХ таблицы и
  // ничего на странице не сдвигает. Высоту и сторону открытия ограничиваем
  // свободным местом окна (OVERLAY-01).
  const chipRef = useRef<HTMLButtonElement>(null)
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null)
  const measure = useCallback(() => {
    const r = chipRef.current?.getBoundingClientRect()
    if (!r) return
    const vw = window.innerWidth, vh = window.innerHeight, gap = 8, edge = 16
    const width = Math.min(400, vw - edge * 2)
    const left = Math.max(edge, Math.min(r.left, vw - width - edge))
    const below = vh - r.bottom - gap - edge, above = r.top - gap - edge
    setPlace(below >= 280 || below >= above
      ? { left, width, top: r.bottom + gap, maxHeight: below }
      : { left, width, bottom: vh - r.top + gap, maxHeight: above })
  }, [])
  useEffect(() => {
    if (!open) return
    measure()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, measure])

  if (!cards.length && !issuableCount && !issued) return null
  const done = !cards.length && !issuableCount
  const createdCount = issued?.filter(a => a.status === 'created').length ?? 0

  const linkFor = (s: Student) =>
    `${window.location.origin}${window.location.pathname}#/join?token=${s.inviteToken}`

  async function copyOne(s: Student) {
    if (!await copyToClipboard(linkFor(s))) return
    setCopiedId(s.id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  async function copyAll() {
    const text = pending.map(s => `${s.name}: ${linkFor(s)}`).join('\n')
    if (!await copyToClipboard(text)) return
    setCopiedAll(true)
    setTimeout(() => setCopiedAll(false), 2500)
  }

  /**
   * Завести аккаунты за учеников.
   *
   * Ссылка-приглашение требует, чтобы каждый сам её открыл и придумал почту с
   * паролем; на детях это означает «половина не дойдёт», и переезд встаёт не по
   * технической причине. Между тем ученику здесь делать нечего: аккаунту нужно
   * только существовать. Функция на сервере создаёт его под service_role и
   * привязывает к карточке — вход дальше идёт настоящей сессией, а не анонимом.
   */
  async function issueAll() {
    setIssuing(true); setIssueErr('')
    try {
      const { data, error } = await supabase.functions.invoke('provision-student-account', { body: { all: true } })
      if (error) throw new Error((data as { error?: string } | null)?.error || error.message)
      setIssued((data as { accounts?: typeof issued }).accounts ?? [])
      reloadAllStudents()
    } catch (e) {
      setIssueErr(e instanceof Error ? e.message : t('Не удалось завести доступ'))
    } finally {
      setIssuing(false)
    }
  }

  async function copyIssued() {
    if (!issued) return
    const text = issued
      .filter(a => a.status === 'created')
      .map(a => `${a.name}\n  логин: ${a.email}\n  пароль: ${a.password}`)
      .join('\n\n')
    if (!await copyToClipboard(text)) return
    setCopiedIssued(true)
    setTimeout(() => setCopiedIssued(false), 2500)
  }

  // Тот же «стеклянный» вид и высота, что у вкладок «Группы/Ученики» рядом.
  const chipStyle: React.CSSProperties = {
    height: 50, boxSizing: 'border-box', borderRadius: 16, flexShrink: 0,
    display: 'flex', alignItems: 'center', gap: 8, padding: hidden ? 0 : '0 14px 0 16px',
    width: hidden ? 50 : undefined, justifyContent: 'center', position: 'relative',
    background: 'rgba(var(--glass-rgb), 0.96)', border: '1px solid var(--color-border-glass)',
    boxShadow: open ? '0 3px 10px rgba(99,84,207,0.18)' : 'var(--shadow-2)',
    color: 'var(--color-text)', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  }
  const label = done ? t('Доступ заведён') : t('Без аккаунта')

  return <>
    <button data-hover="layer" ref={chipRef} type="button" aria-expanded={open} aria-haspopup="dialog"
      aria-label={hidden ? `${label} · ${done ? createdCount : issuableCount}` : undefined}
      title={hidden ? label : undefined}
      onClick={() => setOpen(v => !v)} style={chipStyle}>
      {done
        ? <Check size={18} strokeWidth={2.5} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
        : <UserPlus size={18} strokeWidth={2} style={{ color: 'var(--color-text-2)', flexShrink: 0 }} />}
      {!hidden && <OpticalText alignment="ink" style={{ whiteSpace: 'nowrap' }}>{label}</OpticalText>}
      {!done && <CountBadge count={issuableCount} ring={hidden ? 'rgb(var(--glass-rgb))' : undefined}
        style={hidden ? { position: 'absolute', top: -6, right: -6 } : undefined} />}
      {!hidden && <ChevronDown size={16} strokeWidth={2.2} style={{ color: 'var(--color-text-3)', flexShrink: 0,
        transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s ease' }} />}
    </button>

    {open && place && createPortal(<>
      <div style={{ position: 'fixed', inset: 0, zIndex: 1100 }} onClick={() => setOpen(false)} />
      <motion.div role="dialog" aria-label={t('Ещё без своего аккаунта')}
        initial={{ opacity: 0, y: place.top !== undefined ? -6 : 6 }} animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: 'fixed', zIndex: 1101, left: place.left, width: place.width,
          top: place.top, bottom: place.bottom, maxHeight: Math.max(200, place.maxHeight),
          display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
          background: 'var(--color-bg-input)', borderRadius: 18,
          boxShadow: 'var(--shadow-4)', border: '1px solid var(--color-border-soft)',
        }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 14px 10px 16px', flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>
              {done ? `${t('Заведено')}: ${createdCount}` : `${t('Ещё без своего аккаунта')} · ${issuableCount}`}
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.35, color: 'var(--color-text-3)', marginTop: 2 }}>
              {done
                ? t('Пароли показываются один раз. Скопируйте список — потом их можно только сбросить.')
                : t('Отправьте ученикам приглашения, чтобы они могли войти в свой кабинет')}
            </div>
          </div>
          <ModalClose onClose={() => setOpen(false)} style={{ width: 32, height: 32, borderRadius: 10 }} />
        </div>

        <OverlayScrollArea style={{ flex: '1 1 auto' }} padding="0 16px 14px">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {!done && <>
              {/* Два пути, и главный — первый. Ссылка перекладывает работу на
                  ученика, выдача доступа не требует от него ничего. */}
              <button data-hover="layer" onClick={issueAll} disabled={issuing}
                style={{ height: 40, padding: '0 16px', borderRadius: 12, cursor: issuing ? 'default' : 'pointer',
                  border: 'none', opacity: issuing ? 0.7 : 1, flexShrink: 0,
                  background: 'var(--grad-purple)', color: '#fff', fontSize: 13, fontWeight: 700 }}>
                <OpticalText as="iskra-button-label">{issuing ? t('Завожу…') : `${t('Завести доступ всем')} · ${issuableCount}`}</OpticalText>
              </button>
              {pending.length > 0 && <>
                <button data-hover="layer" onClick={copyAll} style={btn('M', 'secondary')}>
                  <OpticalText as="iskra-button-label">{copiedAll ? t('Скопировано — осталось разослать') : t('Или разослать ссылки, чтобы завели сами')}</OpticalText>
                </button>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {pending.map(s => (
                    <button data-hover="layer" key={s.id} onClick={() => copyOne(s)} title={t('Скопировать ссылку приглашения')}
                      style={{ ...btn('S', 'secondary'), maxWidth: '100%' }}>
                      {copiedId === s.id
                        ? <Check size={14} strokeWidth={2.5} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                        : <Copy size={14} strokeWidth={2} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />}
                      <FadeText>{s.name}</FadeText>
                    </button>
                  ))}
                </div>
              </>}
            </>}

            {issueErr && <Alert tone="danger" text={issueErr} />}

            {issued && (
              <div style={{ borderRadius: 12, padding: 12, background: 'var(--color-bg-3)',
                border: '1px solid var(--color-border-soft)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {!done && <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
                  {t('Заведено')}: {createdCount}
                </div>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {issued.map(a => (
                    <div key={a.email} style={{ fontSize: 12, color: 'var(--color-text-2)', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
                      {a.status === 'created' ? `${tn(a.name)} · ${a.email} · ${a.password}` : `${tn(a.name)} · ${t('не удалось')}`}
                    </div>
                  ))}
                </div>
                <button data-hover="layer" onClick={copyIssued} style={btn('S', 'secondary')}>
                  <OpticalText as="iskra-button-label">{copiedIssued ? t('Скопировано') : t('Скопировать логины и пароли')}</OpticalText>
                </button>
              </div>
            )}

            {cards.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ fontSize: 12, color: 'var(--color-text-3)', margin: '4px 0 2px' }}>{t('Удалить карточку')}</div>
              {cards.map(s => cardId === s.id
                ? <div key={s.id} style={{ padding: '6px 0 8px', fontSize: 13, color: 'var(--color-text-2)' }}>
                    <DeleteStudentAction student={s} groupName={groupName(s)} startEditing onCancel={() => setCardId('')}
                      remove={async () => { await remove(s); setCardId('') }} />
                  </div>
                : <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
                    <FadeText style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--color-text)' }}>
                      {`${s.name} · ${groupName(s)}`}
                    </FadeText>
                    <button data-hover="layer" type="button" aria-label={`${t('Удалить карточку')}: ${s.name}`} title={t('Удалить карточку')}
                      onClick={() => setCardId(s.id)}
                      style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 10, border: 'none', background: 'transparent',
                        color: 'var(--color-red-text)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
                      <Trash2 size={16} strokeWidth={2} />
                    </button>
                  </div>)}
            </div>}
          </div>
        </OverlayScrollArea>

        {/* Подвал вне прокрутки: «Готово» убирает чип совсем, когда делать
            больше нечего; иначе чип можно свернуть до значка. */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '10px 14px 14px', borderTop: '1px solid var(--color-border-soft)', flexShrink: 0 }}>
          {done
            ? <button data-hover="layer" style={btn('S', 'secondary')} onClick={() => { setOpen(false); setIssued(null) }}><OpticalText as="iskra-button-label">{t('Готово')}</OpticalText></button>
            : <button data-hover="layer" style={btn('S', 'secondary')} onClick={() => setHidden(!hidden)}>
                <OpticalText as="iskra-button-label">{hidden ? t('Показывать подпись') : t('Свернуть в значок')}</OpticalText>
              </button>}
        </div>
      </motion.div>
    </>, document.body)}
  </>
}

function ScrollFadeTable({ children }: { children: React.ReactNode }) {
  const { viewport, scroller } = useScrollEdges()
  return (
    <div ref={viewport} className="teacher-roster-viewport">
      <div ref={scroller} className="teacher-roster-scroll">{children}</div>
      {['left', 'right', 'bottom'].map(side => (
        <i key={side} aria-hidden className={'js-scroll-fade js-fade-' + side} />
      ))}
    </div>
  )
}

// Keep course lists compact without losing access to the full assignment text.
function maskRosterPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 9) return phone.trim() ? '***' : ''
  const prefix = phone.trim().startsWith('+') ? '+' : ''
  return `${prefix}${digits[0]} ${digits.slice(1, 4)} *** ${digits.slice(-3)}`
}

function RosterDescription({ text, compact = false }: { text: string; compact?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const t = useT()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setOverflow(el.scrollHeight > el.clientHeight + 1)
    const observer = new ResizeObserver(check)
    observer.observe(el)
    check()
    return () => observer.disconnect()
  }, [text, expanded])
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, marginTop: compact ? 1 : 4, minWidth: 0, fontSize: 11, fontWeight: 400, color: 'var(--color-muted)' }}>
      <span ref={ref} style={{
        flex: 1, minWidth: 0, lineHeight: '16px',
        whiteSpace: 'normal', maxHeight: expanded ? 'none' : 16, overflow: 'hidden', overflowWrap: 'anywhere',
      }}>{text}</span>
      {(overflow || expanded) && <button data-hover="layer"
        type="button" aria-expanded={expanded}
        aria-label={t(expanded ? 'Свернуть' : 'Показать все')}
        onClick={event => { event.stopPropagation(); setExpanded(value => !value) }}
        style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, padding: 0, marginTop: -14, marginBottom: -14, border: 0, borderRadius: 6, background: 'transparent', color: 'var(--color-muted)', cursor: 'pointer', '--hover-inset': '12px' } as React.CSSProperties}
      >{expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>}
    </div>
  )
}

// ─── Group card ───────────────────────────────────────────────────────────────
function GroupCard({
  group, isActive, onClick, onDelete,
}: { group: Group; isActive: boolean; onClick: () => void; onDelete: (e: React.MouseEvent) => void }) {
  const t = useT()
  const progress = Math.round((group.lessonsCompleted / group.totalLessons) * 100)
  const [hovered, setHovered] = useState(false)
  return (
    <motion.div
      whileHover={{ y: -2, boxShadow: 'var(--shadow-4)' }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      data-group-card
      data-compact="false"
      className="group-card"
      style={{
        background: isActive ? `${group.color}14` : 'rgba(var(--glass-rgb), 0.88)',
        backdropFilter: 'var(--blur-glass)',
        WebkitBackdropFilter: 'var(--blur-glass)',
        border: isActive ? `1.5px solid ${group.color}` : '1px solid var(--color-border-glass)',
        borderRadius: 22,
        boxShadow: isActive
          ? `0 0 0 3px ${group.color}33, 0 4px 20px rgba(0,0,0,0.06)`
          : 'var(--shadow-sm-page)',
        cursor: 'pointer',
        flex: '1 1 180px',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Delete button */}
      <AnimatePresence>
        {hovered && (
          <motion.button data-hover="layer"
            key="del"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.15 }}
            onClick={onDelete}
            style={{
              position: 'absolute', top: 8, right: 8,
              width: 24, height: 24, borderRadius: 8,
              background: 'rgba(220,50,50,0.12)',
              border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--color-red-text)', zIndex: 5,
              padding: 0,
            }}
            title={t('Удалить группу')}
          >
            <Trash2 size={14} strokeWidth={2} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Level badge + count */}
      <div className="group-card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={cardChip(group.color)}>
          {t(group.level)}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--color-muted)' }}>
          <Users size={14} strokeWidth={2} />
          <span style={{ fontSize: 12, fontWeight: 600 }}>{group.studentCount}</span>
        </div>
      </div>

      {/* Name */}
      <div className="group-card-name" style={{ fontWeight: 700, color: 'var(--color-text)' }}>
        {group.name}
      </div>

      {/* Date + progress — hidden in compact via CSS */}
      <div className="group-card-details">
        <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 14 }}>
          {t('с')} {group.startDate}
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600 }}>{t('Прогресс')}</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text)' }}>
              {group.lessonsCompleted}/{group.totalLessons}
            </span>
          </div>
          <div style={{ height: 6, background: 'var(--color-bg-5)', borderRadius: 99, overflow: 'hidden' }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              style={{ height: '100%', background: group.color, borderRadius: 99 }}
            />
          </div>
          <div style={{ fontSize: 10, color: 'var(--color-text-3)', marginTop: 4 }}>{progress}% {t('выполнено')}</div>
        </div>
      </div>
    </motion.div>
  )
}

// ─── Sort helpers ─────────────────────────────────────────────────────────────
type SortKey = 'attention' | 'name' | 'lastVisit' | 'hwScore' | 'testScore' | 'trialScore' | 'attendance' | 'lastPayment' | 'debt'
type SortDir = 'asc' | 'desc'
// 'recorded' — ученики курсов в записи (selfPaced): не строки ростера, а своя панель.
type RosterFilter = 'all' | 'debtors' | 'fading' | 'nohw' | 'recorded'

// Days since a "dd.mm.yyyy" date string; large fallback when unparseable/empty.
function daysSinceVisit(v?: string): number {
  if (!v || !v.includes('.')) return 999
  const [d, m, y] = v.split('.').map(Number)
  if (!d || !m || !y) return 999
  const then = new Date(y, m - 1, d).getTime()
  return Math.floor((Date.now() - then) / 86_400_000)
}

// Heuristic "needs attention" score from the fields we already have on Student.
// Higher = more urgent; used for the default sort so problem students float up.
function attentionScore(s: Student): number {
  let score = 0
  const debt = s.debt ?? 0
  if (debt > 0) score += 4 + Math.min(3, debt / 2000)
  if (!hasStudentActivity(s)) return score
  if (s.attendance < 70) score += 3
  else if (s.attendance < 85) score += 1
  if (s.hwScore === 0) score += 3
  else if (s.hwScore < 60) score += 2
  const stale = daysSinceVisit(s.lastVisit)
  if (stale > 14) score += 3
  else if (stale > 7) score += 1.5
  return score
}

function hasStudentActivity(s: Student): boolean {
  return s.hwScore > 0 || s.testScore > 0 || s.trialScore != null || s.attendance > 0
}

const filterPredicate: Record<RosterFilter, (s: Student) => boolean> = {
  all: () => true,
  debtors: s => (s.debt ?? 0) > 0,
  fading: s => (Boolean(s.lastVisit && s.lastVisit !== '—') && daysSinceVisit(s.lastVisit) > 7) || (s.attendance > 0 && s.attendance < 70),
  nohw: s => hasStudentActivity(s) && s.hwScore === 0,
  recorded: () => false,
}

function sortStudents(list: Student[], key: SortKey, dir: SortDir, homeworkScore?: (s: Student) => number | null, paymentInfo?: (s: Student) => RosterPaymentInfo | null) {
  if (key === 'attention') {
    // Always urgent-first regardless of dir toggle; tie-break by name.
    return [...list].sort((a, b) => {
      const diff = attentionScore(b) - attentionScore(a)
      return diff !== 0 ? diff : a.name.localeCompare(b.name, 'ru')
    })
  }
  return [...list].sort((a, b) => {
    let av: number | string = (a as Record<string, unknown>)[key] as number | string ?? -1
    let bv: number | string = (b as Record<string, unknown>)[key] as number | string ?? -1
    if ((key === 'lastPayment' || key === 'debt') && paymentInfo) { av = paymentInfo(a)?.[key] ?? -1; bv = paymentInfo(b)?.[key] ?? -1 }
    if (key === 'hwScore' && homeworkScore) { av = homeworkScore(a) ?? -1; bv = homeworkScore(b) ?? -1 }
    if (typeof av === 'string' && typeof bv === 'string') {
      // dd.mm.yyyy → yyyymmdd for lastVisit; ISO dates sort lexically already
      const toTs = (s: string) => s.includes('.') ? s.split('.').reverse().join('') : s
      av = toTs(av); bv = toTs(bv)
    }
    if (av < bv) return dir === 'asc' ? -1 : 1
    if (av > bv) return dir === 'asc' ? 1 : -1
    return 0
  })
}

// ─── Table header cell ────────────────────────────────────────────────────────
function Th({
  label, sortKey, currentKey, dir, onSort, right, last,
}: {
  label: string; sortKey: SortKey; currentKey: SortKey; dir: SortDir
  onSort: (k: SortKey) => void; right?: boolean; last?: boolean
}) {
  const active = currentKey === sortKey
  return (
    <th
      onClick={() => onSort(sortKey)}
      style={{
        padding: last ? '10px 24px 10px 12px' : '10px 12px',
        textAlign: right ? 'center' : 'left',
        fontSize: 11, fontWeight: 700, color: active ? 'var(--color-accent)' : 'var(--color-text-3)',
        letterSpacing: 0.3, cursor: 'pointer', whiteSpace: 'nowrap',
        userSelect: 'none',
        borderBottom: '1px solid var(--color-border-soft)',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {label}
        {active
          ? dir === 'asc'
            ? <ChevronUp size={12} />
            : <ChevronDown size={12} />
          : <ChevronsUpDown size={12} style={{ opacity: 0.4 }} />
        }
      </span>
    </th>
  )
}

function ScorePill({ value, max = 100 }: { value: number | null; max?: number }) {
  if (value === null) return <span style={{ color: 'var(--color-text-3)', fontSize: 12 }}>—</span>
  const pct = value / max
  const color = pct >= 0.8 ? 'var(--color-green-text)' : pct >= 0.6 ? 'var(--color-yellow-text)' : 'var(--color-red-text)'
  const bg    = pct >= 0.8 ? 'var(--color-green-soft)' : pct >= 0.6 ? 'var(--color-yellow-soft)' : 'var(--color-red-soft)'
  return (
    <span style={{
      display: 'inline-block', minWidth: 34,
      fontSize: 12, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums',
      background: bg, borderRadius: 7, padding: '2px 8px', textAlign: 'center',
    }}>
      {value}
    </span>
  )
}

// ─── Student profile panel ────────────────────────────────────────────────────
function CredentialsSpoiler({ login, password }: { login: string; password: string }) {
  const t = useT()
  const [phase, setPhase] = useState<'hidden' | 'revealed'>('hidden')
  const [copiedField, setCopiedField] = useState<'login' | 'password' | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Auto-hide after 3s of inactivity when revealed
  useEffect(() => {
    if (phase === 'revealed') {
      hideTimer.current = setTimeout(() => setPhase('hidden'), 3000)
    }
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current) }
  }, [phase])

  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current) }, [])

  async function handleCopy(field: 'login' | 'password', value: string) {
    if (!value || !await copyToClipboard(value)) return
    setCopiedField(field)
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    copiedTimer.current = setTimeout(() => setCopiedField(null), 1600)
  }

  const mono: React.CSSProperties = { fontFamily: 'monospace', fontSize: 13, fontWeight: 600 }
  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center',
    gap: 8, padding: '8px 10px', background: 'var(--color-bg)', borderRadius: 10,
  }
  const copyButtonStyle: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 26, height: 26, flexShrink: 0, border: 'none', borderRadius: 7,
    background: 'transparent', cursor: 'pointer', color: 'var(--color-text-3)',
  }
  const shimBar: React.CSSProperties = {
    flex: 1, height: 14, borderRadius: 6,
    background: 'var(--color-bg-5)',
    position: 'relative', overflow: 'hidden',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={rowStyle}>
        <span style={{ fontSize: 11, color: 'var(--color-muted)', minWidth: 48 }}>{t('Логин')}</span>
        {phase === 'revealed'
          ? <span style={{ ...mono, color: 'var(--color-text)', flex: 1, textAlign: 'right', wordBreak: 'break-all' }}>{login}</span>
          : (
            <button className="student-login-spoiler" type="button" onClick={() => setPhase('revealed')} aria-label={t('Показать логин')} style={{ ...shimBar, border: 0, cursor: 'pointer' }} />
          )
        }
        <button data-hover="layer" type="button" onClick={() => void handleCopy('login', login)} disabled={!login} title={copiedField === 'login' ? t('Скопировано') : t('Скопировать логин')} aria-label={copiedField === 'login' ? t('Скопировано') : t('Скопировать логин')} style={{ ...copyButtonStyle, opacity: login ? 1 : 0.4, cursor: login ? 'pointer' : 'default' }}>
          {copiedField === 'login' ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      {password && <div style={rowStyle}>
        <span style={{ fontSize: 11, color: 'var(--color-muted)', minWidth: 48 }}>{t('Пароль')}</span>
        {phase === 'revealed'
          ? <span style={{ ...mono, color: 'var(--color-text)', flex: 1, textAlign: 'right', wordBreak: 'break-all' }}>{password}</span>
          : (
            <button data-hover="layer" type="button" onClick={() => setPhase('revealed')} title={t('Нажмите чтобы показать')} aria-label={t('Показать пароль')} style={{ ...shimBar, border: 0, cursor: 'pointer' }} />
          )
        }
        <button data-hover="layer" type="button" onClick={() => void handleCopy('password', password)} disabled={!password} title={copiedField === 'password' ? t('Скопировано') : t('Скопировать пароль')} aria-label={copiedField === 'password' ? t('Скопировано') : t('Скопировать пароль')} style={{ ...copyButtonStyle, opacity: password ? 1 : 0.4, cursor: password ? 'pointer' : 'default' }}>
          {copiedField === 'password' ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>}
    </div>
  )
}

function StudentAvatar({
  student, group,
}: { student: Student; group: Group }) {
  const t = useT()
  const initials = student.name.split(' ').map(p => p[0]).join('').slice(0, 2)
  const [hovered, setHovered] = useState(false)
  const [copied, setCopied] = useState(false)
  // «Завёл аккаунт» — это auth_user_id, а НЕ заполненный email.
  //
  // По email судить нельзя: у легаси-ученика он тоже заполнен — это его логин
  // для входа по student_login со сравнением пароля в открытом виде. Такой
  // ученик выглядел зарегистрированным, точки «ещё не завёл» у него не было и
  // ссылку-приглашение скопировать было нельзя — при том что переехать на
  // настоящий аккаунт нужно как раз ему. На 27.08.2026 таких трое из 26.
  const isRegistered = !!student.authUserId

  async function copyInvite() {
    if (!student.inviteToken) return
    const link = `${window.location.origin}${window.location.pathname}#/join?token=${student.inviteToken}`
    const ok = await copyToClipboard(link)
    if (!ok) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      style={{ position: 'relative', width: 46, height: 46, flexShrink: 0, cursor: isRegistered ? 'default' : 'pointer' }}
      onMouseEnter={() => !isRegistered && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => !isRegistered && copyInvite()}
      title={isRegistered ? '' : t('Скопировать ссылку приглашения')}
    >
      <div style={{
        position: 'relative', width: 46, height: 46, borderRadius: '50%',
        background: group.color,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 18, fontWeight: 700, color: '#fff',
      }}>
        <div style={{
          position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
          opacity: hovered ? 0 : 1, transition: 'opacity 0.15s',
        }}>
          {initials}
          <AvatarPhotoFill path={student.avatarPath} />
        </div>
        {hovered && copied && <Check size={18} strokeWidth={2.5} aria-hidden />}
      </div>

      {/* Badge: pending registration dot */}
      {!isRegistered && (
        <div style={{
          position: 'absolute', bottom: -2, right: -2,
          width: 12, height: 12, borderRadius: '50%',
          background: '#F5A623', border: '2px solid var(--color-bg)',
        }} title={t('Ещё не зарегистрирован')} />
      )}
    </div>
  )
}

// ─── Mock trainer stats for a student (until Supabase trainer_sessions table) ──

// ─── Full-screen student card ─────────────────────────────────────────────────
function StudentFullCard({ student, group, onClose }: { student: Student; group: Group; onClose: () => void }) {
  const t = useT()
  const { tc, tn } = useTc()
  const [tab, setTab] = useState<'main' | 'trainer'>('main')
  const [trainerSections, setTrainerSections] = useState<TrainerSection[]>([])
  const [wrongTasks, setWrongTasks] = useState<WrongTask[]>([])
  const [sessionDays, setSessionDays] = useState(0)

  useEffect(() => {
    if (tab !== 'trainer') return
    const sid = student.id
    const aid = student.authUserId
    return profileReadLifetime(signal => {
      fetchStudentTrainerSections(sid, aid, signal).then(value => { if (!signal.aborted) setTrainerSections(value) })
      fetchStudentWrongTasks(sid, aid, signal).then(value => { if (!signal.aborted) setWrongTasks(value) })
      fetchStudentSessionDays(sid, aid, signal).then(value => { if (!signal.aborted) setSessionDays(value) })
    })
  }, [student.id, student.authUserId, tab])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 800, maxHeight: '90dvh',
          background: 'var(--color-bg-input)',
          borderRadius: 22, boxShadow: 'var(--shadow-5)',
          border: '1px solid var(--color-border-glass)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ padding: '24px 28px 0', background: group.color + '18', borderBottom: `1px solid ${group.color}33`, flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <StudentAvatar student={student} group={group} />
              <div>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)' }}>{tn(student.name)}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, background: group.color + '33', borderRadius: 7, padding: '2px 8px' }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: group.color }} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text)' }}>{group.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-text-3)' }}>· {group.subject ? <><SubjectMark subject={group.subject} size={14} />{ICON_GAP}{tc(group.subject)}</> : null}</span>
                </div>
              </div>
            </div>
            <button data-hover="layer" onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.06)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)' }}>
              <X size={16} />
            </button>
          </div>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: 0 }}>
            {([['main', BookOpen, 'Основное'], ['trainer', Target, 'Тренажёр']] as const).map(([key, Icon, label]) => (
              <button data-hover="layer" key={key} onClick={() => setTab(key)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: tab === key ? 700 : 500, color: tab === key ? 'var(--color-text)' : 'var(--color-text-3)', borderBottom: `2px solid ${tab === key ? group.color : 'transparent'}`, transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s' }}>
                <Icon size={13} />
                {t(label)}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <AnimatePresence mode="wait">
            {tab === 'main' ? (
              <motion.div key="main" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
                {/* Left col */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <section>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>{t('Контакты')}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {student.phone && <ContactRow icon={Phone} label={student.phone} href={`tel:${student.phone}`} />}
                      {student.telegramLink && <ContactRow icon={Send} label={contactLabel(student.telegramLink)} href={contactHref(student.telegramLink)} />}
                      {student.parentContact && <ContactRow icon={User} label={`${t('Родитель:')} ${student.parentContact}`} href={`tel:${student.parentContact}`} />}
                    </div>
                  </section>
                  <section>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>{t('Прочее')}</div>
                    <InfoRow label={t('Начал(а)')} value={student.startedAt} />
                    <InfoRow label={t('Последний вход')} value={student.lastVisit} />
                    {isSchoolStudent(student) && <InfoRow label={t('Целевой балл')} value={`${student.desiredScore} ${t('баллов')}`} />}
                  </section>
                </div>
                {/* Right col */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <section>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>{t('Показатели')}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <ScoreBar label={t('ДЗ')} icon={ClipboardCheck} value={student.hwScore} color="#5FD68A" bg="#D6F5E3" />
                      <ScoreBar label={t('Тесты')} icon={TrendingUp} value={student.testScore} color="var(--color-purple)" bg="#EFE0FF" />
                      {student.trialScore !== null && <ScoreBar label={t('Пробник')} icon={Award} value={student.trialScore} color="#F5A623" bg="#FFF3D6" />}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--color-bg)', borderRadius: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Clock size={14} strokeWidth={2} style={{ color: 'var(--color-muted)' }} />
                          <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Посещаемость')}</span>
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: !hasStudentActivity(student) ? 'var(--color-text-3)' : student.attendance >= 90 ? 'var(--color-green-text)' : student.attendance >= 70 ? 'var(--color-yellow-text)' : 'var(--color-red-text)' }}>
                          {hasStudentActivity(student) ? `${student.attendance}%` : '—'}
                        </span>
                      </div>
                    </div>
                  </section>
                </div>
              </motion.div>
            ) : (
              <motion.div key="trainer" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
                style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* Summary row */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
                  {(() => {
                    const total = trainerSections.reduce((a, s) => a + s.total, 0)
                    const correct = trainerSections.reduce((a, s) => a + s.correct, 0)
                    return [
                      { val: total, label: 'Всего задач', color: 'var(--color-text)', bg: 'var(--color-bg)' },
                      { val: correct, label: 'Верно', color: 'var(--color-green-text)', bg: 'var(--color-green-soft)' },
                      { val: total - correct, label: 'Ошибок', color: 'var(--color-red-text)', bg: 'var(--color-red-soft)' },
                      { val: sessionDays, label: 'Занятий', color: 'var(--color-purple)', bg: '#EFE0FF' },
                    ]
                  })().map(({ val, label, color, bg }) => (
                    <div key={label} style={{ padding: '12px 14px', borderRadius: 14, background: bg, textAlign: 'center' }}>
                      <div style={{ fontSize: 24, fontWeight: 700, color, lineHeight: 1 }}>{val}</div>
                      <div style={{ fontSize: 11, color, opacity: 0.75, marginTop: 4 }}>{t(label)}</div>
                    </div>
                  ))}
                </div>
                {/* Section breakdown */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <Layers size={14} style={{ color: 'var(--color-muted)' }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('По разделам')}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {trainerSections.length === 0 && (
                      <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '8px 0' }}>{t('Нет данных — ученик ещё не занимался в тренажёре')}</div>
                    )}
                    {trainerSections.map(({ section, correct, total }) => {
                      const pct = total ? correct / total : 0
                      const color = pct >= 0.7 ? '#34C877' : pct >= 0.4 ? '#FAC775' : '#F09595'
                      return (
                        <div key={section}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                            <span style={{ fontSize: 13, color: 'var(--color-text)' }}>{section}</span>
                            <span style={{ fontSize: 12, fontWeight: 700, color, flexShrink: 0, marginLeft: 8 }}>{correct}/{total} · {Math.round(pct * 100)}%</span>
                          </div>
                          <div style={{ height: 7, borderRadius: 999, background: 'var(--color-bg-5)', overflow: 'hidden', display: 'flex' }}>
                            <motion.div initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.38, delay: 0.1 }}
                              style={{ height: '100%', background: color, flexShrink: 0 }} />
                            <motion.div initial={{ width: 0 }} animate={{ width: `${((total - correct) / total) * 100}%` }} transition={{ duration: 0.38, delay: 0.1 }}
                              style={{ height: '100%', background: '#F4B3B344', flexShrink: 0 }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
                {/* Wrong tasks */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <XCircle size={14} style={{ color: 'var(--color-red-text)' }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t('Задания с ошибками')}</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{t('Нажмите, чтобы дать похожие')}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {wrongTasks.length === 0 && (
                      <div style={{ fontSize: 12, color: 'var(--color-muted)', padding: '4px 0' }}>{t('Нет ошибок — или ученик ещё не занимался в тренажёре')}</div>
                    )}
                    {wrongTasks.map(wt => (
                      <div key={wt.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--color-red-soft)', border: '1px solid rgba(244,139,145,0.25)', cursor: 'pointer' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(244,139,145,0.18)' }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'var(--color-red-soft)' }}>
                        <span style={{ padding: '2px 8px', borderRadius: 7, fontSize: 11, fontWeight: 700, background: 'rgba(244,139,145,0.35)', color: 'var(--color-red-text)', flexShrink: 0 }}>#{wt.id}</span>
                        <span style={{ fontSize: 13, color: 'var(--color-text)', flex: 1 }}>{wt.topic}</span>
                        <span style={{ fontSize: 11, color: 'var(--color-text-3)', flexShrink: 0 }}>{t('Линия')} {wt.line}</span>
                        <CheckCircle2 size={14} style={{ color: 'var(--color-text-3)', flexShrink: 0 }} />
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 14, padding: '10px 14px', borderRadius: 12, background: 'rgba(155,109,255,0.08)', border: '1px solid rgba(155,109,255,0.2)', fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.6 }}>
                    💡 {t('Данные тренажёра появятся автоматически, когда ученик начнёт заниматься в банке заданий под своим аккаунтом.')}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  )
}

function StudentCoursesSection({ student, group }: { student: Student; group: Group }) {
  const t = useT()
  const { tc } = useTc()
  const [courses, setCourses] = useState<StudentCourseInfo[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchStudentActiveCourses(student.id, student.groupId ?? '')
      .then(c => { setCourses(c); setLoading(false) })
  }, [student.id, student.groupId])

  return (
    <section>
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
        {t('Активные курсы')}
      </div>
      {!loading && courses.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--color-text-3)', padding: '8px 0' }}>{t('Нет активных курсов')}</div>
      )}
      {courses.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {courses.map(c => {
            const pct = c.totalLessons > 0 ? c.completedLessons / c.totalLessons : 0
            return (
              <div key={c.id} style={{ background: 'var(--color-bg)', borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)', lineHeight: 1.3, flex: 1 }}>{tc(c.title)}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: group.color, flexShrink: 0 }}>
                    {c.completedLessons}/{c.totalLessons}
                  </span>
                </div>
                <div style={{ height: 5, background: 'var(--color-bg-5)', borderRadius: 99, overflow: 'hidden' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct * 100}%` }}
                    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    style={{ height: '100%', background: group.color, borderRadius: 99 }}
                  />
                </div>
                <div style={{ fontSize: 10, color: 'var(--color-text-3)', marginTop: 4 }}>{Math.round(pct * 100)}% {t('пройдено')}</div>
              </div>
            )
          })}
        </div>
      )}
      {loading && (
        <div style={{ padding: '8px 0' }}><Skeleton.Text lines={2} /></div>
      )}
    </section>
  )
}

// Направления ученика 1:1. Каждый предмет — ОТДЕЛЬНАЯ карточка-группа (не JSONB):
// показываем текущую карточку + другие карточки этого же ученика, а «Ещё
// направление» создаёт новую карточку (новую группу + строку ученика с теми же
// контактами и той же учётной записью). Удаление сносит карточку целиком.
export type SiblingCard = { id: string; subject: string; level: string; icon: string; color: string }
function TracksSection({
  group, individual = true, siblings, onAddCard, onRemoveCard, onOpenCard,
}: {
  group: Group
  /** true = current card is itself a 1:1 direction; false = current card is a regular group. */
  individual?: boolean
  siblings: SiblingCard[]
  onAddCard: (subject: string, level: string) => Promise<void>
  onRemoveCard: (groupId: string) => Promise<void>
  onOpenCard: (groupId: string) => void
}) {
  const t = useT()
  const { tc } = useTc()
  const [adding, setAdding] = useState(false)
  const [subject, setSubject] = useState('')
  const [level, setLevel] = useState('')
  const [busy, setBusy] = useState(false)
  const [addError, setAddError] = useState('')
  // Reset the inline add-form when switching to another student.
  useEffect(() => { setAdding(false); setSubject(''); setLevel(''); setBusy(false) }, [group.id])

  async function confirmAdd() {
    if (!subject.trim()) return
    setBusy(true)
    try {
      setAddError('')
      await onAddCard(subject, level)
      setAdding(false); setSubject(''); setLevel('')
    } catch (error) { setAddError((error as { message?: string }).message ?? t('Не удалось назначить занятия')) } finally { setBusy(false) }
  }

  const trackSurface = (color: string): React.CSSProperties => ({
    background: color + '22', borderColor: color + '44',
  })

  return (
    <section>
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
        {t('Направления')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Текущая карточка. Крестик есть и у неё — иначе направление, на котором
            стоишь, снять было нельзя вовсе (приходилось открывать соседнее).
            Последнее направление не удаляем: это уже «Удалить ученика». */}
        <div className="student-track-row" style={trackSurface(group.color)}>
          <div className="student-track-label">
            <span><SubjectMark subject={group.subject} size={14} /></span>
            <span>{group.id ? tc(group.subject) : tc(group.name)}{group.level ? ` · ${t(group.level)}` : ''}</span>
          </div>
          {individual && (
            <Tooltip label={t('Удалить карточку')}><button data-hover="layer"
              type="button"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `${t('Убрать направление')} «${tc(group.subject)}»?`,
                  message: t('Карточка этого предмета удалится вместе с её посещаемостью и домашкой. Аккаунт ученика и остальные направления останутся.'),
                  confirmLabel: t('Убрать'),
                  tone: 'danger',
                })
                if (ok) await onRemoveCard(group.id)
              }}
              className="student-track-remove" aria-label={t('Удалить карточку')}
            >
              <X size={14} />
            </button></Tooltip>
          )}
        </div>

        {/* Другие карточки этого ученика — клик открывает, крестик удаляет */}
        {siblings.map(sc => (
          <div key={sc.id} className="student-track-row" style={trackSurface(sc.color)}>
            <button data-hover="layer"
              type="button" onClick={() => onOpenCard(sc.id)} title={t('Открыть карточку')}
              className="student-track-label student-track-link"
            >
              <span><SubjectMark subject={sc.subject} size={14} /></span>
              <span>{tc(sc.subject)}{sc.level ? ` · ${t(sc.level)}` : ''}</span>
            </button>
            <Tooltip label={t('Удалить карточку')}><button data-hover="layer"
              type="button" onClick={() => onRemoveCard(sc.id)}
              className="student-track-remove" aria-label={t('Удалить карточку')}
            >
              <X size={14} />
            </button></Tooltip>
          </div>
        ))}

        {addError && <Alert tone="danger" text={addError} />}
        {/* Инлайн-форма нового направления */}
        {adding ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <TeacherSelect
                  value={subject}
                  onChange={v => {
                    setSubject(v)
                    if (level && !levelOptionsForSubject(v).includes(level)) setLevel('')
                  }}
                  placeholder={t('Предмет')}
                  options={mySubjectNames(useTeacherAccess.getState().subjects, subject).map(o => ({ value: o, label: t(o) }))}
                  triggerStyle={selectTriggerStyle}
                />
              </div>
              <div style={{ flex: 1 }}>
                <TeacherSelect value={level} onChange={setLevel} placeholder={t('Уровень')} options={levelSelectOpts(subject, t, level)} onAddOption={l => addOwnLevel(subject, l)} addLabel={t('Свой уровень')} addPlaceholder={t('Например, «Практикующий бухгалтер»')} triggerStyle={selectTriggerStyle} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button data-hover="layer"
                type="button" onClick={confirmAdd} disabled={!subject.trim() || busy}
                // Заливка — канонический --grad-purple (как у всех «Сохранить»):
                // --color-purple/--color-accent светлые, они для ТЕКСТА, и белые
                // буквы на них тонут. Неактивность — прозрачностью, не бледнотой.
                style={{ height: 32, flex: 1, padding: '0 12px', borderRadius: 10, cursor: (!subject.trim() || busy) ? 'default' : 'pointer', border: 'none', background: 'var(--grad-purple)', opacity: (!subject.trim() || busy) ? 0.45 : 1, color: '#fff', fontSize: 12, fontWeight: 700}}
              >
                <OpticalText as="iskra-button-label">{busy ? t('Сохраняем…') : t('Назначить занятия')}</OpticalText>
              </button>
              <button data-hover="layer"
                type="button" onClick={() => { setAdding(false); setSubject(''); setLevel('') }}
                style={btn('S', 'secondary')}
              >
                <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
              </button>
            </div>
          </div>
        ) : (
          <button data-hover="layer"
            type="button" onClick={() => setAdding(true)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 0', borderRadius: 9, cursor: 'pointer', border: '1.5px solid transparent', background: 'var(--color-bg-3)', color: 'var(--color-accent)', fontSize: 12, fontWeight: 600 }}
          >
            <Plus size={14} /> <OpticalText as="iskra-button-label">{individual ? t('Ещё предмет 1:1') : t('Назначить занятия 1:1')}</OpticalText>
          </button>
        )}
      </div>
    </section>
  )
}

export function StudentPanel({
  student, group, onClose, onDelete, onOpenFullCard, onAddHomework, onSaveComment, onResetPassword,
  siblingCards, onAddCard, onRemoveCard, onOpenCard, onAddToGroup, person, subjectFilter,
}: { person?: StudentPerson; subjectFilter?: string; student: Student; group: Group; onClose: () => void; onDelete: () => Promise<void>; onOpenFullCard: () => void; onAddHomework: () => void; onSaveComment: (text: string) => Promise<boolean>; onResetPassword: () => Promise<string>; siblingCards?: SiblingCard[]; onAddCard?: (subject: string, level: string) => Promise<void>; onRemoveCard?: (groupId: string) => Promise<void>; onOpenCard?: (groupId: string) => void; onAddToGroup?: () => void }) {
  const t = useT()
  const { tc, tn } = useTc()
  const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
  const groupLabel = normalizeName(group.name) === normalizeName(student.name) ? '' : group.name.trim()
  const [comment, setComment] = useState(student.comment ?? '')
  const [commentSaved, setCommentSaved] = useState(false)
  const [commentErr, setCommentErr] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [issuedCredential, setIssuedCredential] = useState<{ studentId: string; password: string } | null>(null)
  const newPass = issuedCredential?.studentId === student.id ? issuedCredential.password : null
  const setNewPass = (password: string | null) => setIssuedCredential(password ? { studentId: student.id, password } : null)
  const [resetErr, setResetErr] = useState<string | null>(null)
  useEffect(() => { setNewPass(null); setResetErr(null) }, [student.id])
  useEffect(() => {
    if (!newPass) return
    const timer = setTimeout(() => setNewPass(null), 120_000)
    return () => clearTimeout(timer)
  }, [newPass])
  async function resetPassword() {
    setResetting(true)
    setResetErr(null)
    try { setNewPass(await onResetPassword()) }
    catch (e) { setResetErr(e instanceof Error ? e.message : t('Не удалось сбросить пароль')) }
    finally { setResetting(false) }
  }
  // Re-sync the editor when switching to another student.
  useEffect(() => { setComment(student.comment ?? ''); setCommentSaved(false) }, [student.id])
  async function saveComment() {
    if (comment === (student.comment ?? '')) return
    setCommentErr(false)
    if (!(await onSaveComment(comment))) { setCommentErr(true); return }
    setCommentSaved(true)
    setTimeout(() => setCommentSaved(false), 2000)
  }
  return (
    <div
      style={{
        width: 320, flexShrink: 0, flex: 1, minHeight: 0,
        background: 'rgba(var(--glass-rgb), 0.96)',
        backdropFilter: 'var(--blur-solid)',
        WebkitBackdropFilter: 'var(--blur-solid)',
        border: '1px solid var(--color-border)',
        borderRadius: 20,
        margin: `36px 12px ${rosterInset}px 0`,
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-4)',
      }}
    >
      {/* Header */}
      <div style={{
        padding: '20px 20px 16px',
        background: group.color + '22',
        borderBottom: `1px solid ${group.color}44`,
        borderTopLeftRadius: 19,
        borderTopRightRadius: 19,
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
            <StudentAvatar student={student} group={group} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
                {tn(student.name)}
              </div>
              {(groupLabel || group.subject || person?.directions.length) && <div style={{
                display: 'flex', alignItems: 'center', gap: 4, marginTop: 6, maxWidth: '100%',
                background: group.color + '33', borderRadius: 7, padding: '2px 8px',
              }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: group.color, flexShrink: 0 }} />
                {groupLabel && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{groupLabel}</span>}
                {person && !subjectFilter ? <FadeText style={{ fontSize: 11, fontWeight: 600 }}>{person.directions.map(direction => t(direction.subject)).join(' · ')}</FadeText> : group.subject && <span style={{ fontSize: 11, fontWeight: 600, color: groupLabel ? 'var(--color-text-3)' : 'var(--color-text)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {groupLabel && '· '}<SubjectMark subject={group.subject} size={14} />{ICON_GAP}{tc(group.subject)}
                </span>}
              </div>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="student-panel-close" aria-label={t('Закрыть')} onClick={onClose}>
              <X size={14} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable body. Фейды краёв + плавающий бегунок — как у остальных
          панелей: уходящий под шапку/футер контент не обрезается ножом. */}
      <OverlayScrollArea style={{ flex: 1 }} padding="16px 20px 0" scrollStyle={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        <button type="button" className="student-panel-full-card" onClick={onOpenFullCard}>
          <BarChart2 size={16} aria-hidden /> <OpticalText as="iskra-button-label">{t('Расширенная карточка')}</OpticalText>
        </button>

        {person && <StudentPersonSubjects person={person} subject={subjectFilter ?? ''} />}

        {/* Credentials */}
        {student.email && (
          <section>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
              {t('Доступ в кабинет')}
            </div>
            <CredentialsSpoiler
              login={student.email ?? ''}
              password={newPass ?? ''}
            />
            <p style={{ fontSize: 12, color: 'var(--color-muted)', margin: '8px 0 0', lineHeight: 1.45 }}>
              {t(newPass ? 'Скопируйте новый пароль и передайте ученику. Он исчезнет из этой панели через две минуты.' : 'Пароль ученика не хранится. При необходимости выдайте новый.')}
            </p>
            <button data-hover="layer"
              onClick={resetPassword}
              disabled={resetting}
              style={{ ...btn('S', 'secondary'), marginTop: 8, width: '100%' }}
            >
              <OpticalText as="iskra-button-label">{resetting ? t('Сбрасываем…') : t('Сбросить пароль')}</OpticalText>
            </button>
            {resetErr && (
              <Alert tone="danger" text={resetErr} style={{ marginTop: 8 }} />
            )}
          </section>
        )}

        {/* Направления — отдельная 1:1-карточка на каждый доп. предмет. Показываем
            и для 1:1, и для групповых учеников: групповой может уйти на второй
            предмет в формате 1:1, переиспользуя тот же аккаунт (addIndividualCard). */}
        {onAddCard && onRemoveCard && onOpenCard && (
          <details><summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--color-text-3)' }}>{t('Настроить занятия 1:1')}</summary><TracksSection
            group={group}
            individual={group.isIndividual ?? false}
            siblings={siblingCards ?? []}
            onAddCard={onAddCard}
            onRemoveCard={onRemoveCard}
            onOpenCard={onOpenCard}
          /></details>
        )}

        {/* Contacts */}
        <section>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
            {t('Контакты')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {student.phone && <ContactRow icon={Phone} label={student.phone} href={`tel:${student.phone}`} />}
            {student.telegramLink && (
              <ContactRow icon={Send} label={contactLabel(student.telegramLink)} href={contactHref(student.telegramLink)} />
            )}
            {student.parentContact && (
              <ContactRow icon={User} label={`${t('Родитель:')} ${student.parentContact}`} href={`tel:${student.parentContact}`} />
            )}
          </div>
        </section>

        {/* Scores */}
        <section>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
            {t('Показатели')}{group.subject ? ` · ${t(group.subject)}` : ''}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <ScoreBar label={t('ДЗ')} icon={ClipboardCheck} value={student.hwScore} color="#5FD68A" bg="#D6F5E3" />
            <ScoreBar label={t('Тесты')} icon={TrendingUp} value={student.testScore} color="var(--color-purple)" bg="#EFE0FF" />
            {student.trialScore !== null && (
              <ScoreBar label={t('Пробник')} icon={Award} value={student.trialScore} color="#F5A623" bg="#FFF3D6" />
            )}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '8px 10px', background: 'var(--color-bg)', borderRadius: 10,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={14} strokeWidth={2} style={{ color: 'var(--color-muted)' }} />
                <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t('Посещаемость')}</span>
              </div>
              <span style={{
                fontSize: 13, fontWeight: 700,
                color: !hasStudentActivity(student) ? 'var(--color-text-3)' : student.attendance >= 90 ? 'var(--color-green-text)' : student.attendance >= 70 ? 'var(--color-yellow-text)' : 'var(--color-red-text)',
              }}>
                {hasStudentActivity(student) ? `${student.attendance}%` : '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Active courses */}
        <StudentCoursesSection student={student} group={group} />

        {!person && <>
        {/* Goal — экзаменационный балл, только школьникам */}
        {isSchoolStudent(student) && <>
        <section>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
            {t('Цель')}
          </div>
          {/* Янтарь, а не --color-yellow-*: тот подобран как ЦВЕТ ТЕКСТА, и
              лимонная заливка на графите даёт оливковую грязь (ровно то же
              правило уже записано у --color-amber в index.css). Рамка была
              литеральным персиковым с альфой — в тёмной теме она темнее
              подложки и читалась ободком грязи. */}
          <div style={{
            background: 'var(--color-amber-soft)', border: '1px solid var(--color-amber-border)',
            borderRadius: 12, padding: '10px 12px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t(studentGoalLabel(group.level))}</span>
            <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-amber-text)' }}>{student.desiredScore > 0 ? student.desiredScore : '—'}</span>
          </div>
        </section>
        </>}

        </>}

        {/* Info */}
        <section>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', marginBottom: 8, textTransform: 'uppercase' }}>
            {t('Прочее')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <InfoRow label={t('Начал(а)')} value={student.startedAt} />
            <InfoRow label={t('Последний вход')} value={student.lastVisit} />
          </div>
        </section>

        {/* Comment */}
        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {t('Заметка преподавателя')}
            </div>
            {commentErr && (
              <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-red)' }}>{t('не сохранилось — повторите')}</span>
            )}
            {commentSaved && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, color: 'var(--color-green-text)' }}>
                <Check size={12} /> {t('сохранено')}
              </span>
            )}
          </div>
          <textarea
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder={t('Добавить заметку...')}
            rows={3}
            style={{
              width: '100%', boxSizing: 'border-box',
              background: 'var(--color-bg)', border: '1.5px solid transparent',
              borderRadius: 12, padding: '10px 12px',
              fontSize: 12, color: 'var(--color-text-2)', lineHeight: 1.6,
              resize: 'none', outline: 'none', fontFamily: 'inherit',
              transition: 'border-color 0.15s, background 0.15s',
            }}
            onFocus={e => {
              e.currentTarget.style.borderColor = group.color
              e.currentTarget.style.background = 'var(--color-bg-input)'
            }}
            onBlur={e => {
              e.currentTarget.style.borderColor = 'transparent'
              e.currentTarget.style.background = 'var(--color-bg)'
              saveComment()
            }}
          />
        </section>

      </OverlayScrollArea>

      {/* Sticky footer: assign extra homework + delete */}
      <div className="student-panel-actions" style={{ padding: '10px 20px 12px', flexShrink: 0, borderTop: '1px solid var(--color-border-soft)', display: 'grid', gridTemplateColumns: PLATFORM === 'pc' ? (onAddToGroup ? 'minmax(0, 1fr) 34px 34px' : 'minmax(0, 1fr) 34px') : '1fr', gap: 6 }}>
        <button
          onClick={onAddHomework}
          style={{ minHeight: 34,
            width: '100%', padding: '4px 8px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            background: 'var(--grad-purple)', border: 'none',
            borderRadius: 10, cursor: 'pointer',
            fontSize: 13, fontWeight: 700, color: '#fff',
            transition: 'filter 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.filter = 'brightness(1.08)' }}
          onMouseLeave={e => { e.currentTarget.style.filter = 'none' }}
        >
          <Plus size={16} strokeWidth={2.5} /> <OpticalText as="iskra-button-label">{t('Выдать ДЗ допом')}</OpticalText>
        </button>
        {onAddToGroup && (
          <button
            onClick={onAddToGroup}
            aria-label={t('Добавить в группу')} title={t('Добавить в группу')}
            style={{
              width: '100%', minHeight: 34, padding: '4px 8px',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: 'var(--color-bg-3)', border: '1px solid var(--color-border-medium)',
              borderRadius: 10, cursor: 'pointer',
              fontSize: 13, fontWeight: 600, color: 'var(--color-text)',
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-purple-soft)' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-bg-3)' }}
          >
            <Users size={16} strokeWidth={2} aria-hidden />{PLATFORM !== 'pc' && <OpticalText as="iskra-button-label">{t('Добавить в группу')}</OpticalText>}
          </button>
        )}
        <DeleteStudentAction key={student.id} student={student} groupName={group.name} remove={onDelete} compact iconOnly={PLATFORM === 'pc'} />
      </div>
    </div>
  )
}

function ContactRow({ icon: Icon, label, href }: { icon: React.ElementType; label: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 10px', background: 'var(--color-bg)',
        borderRadius: 10, textDecoration: 'none',
        color: 'var(--color-text)', fontSize: 12, fontWeight: 500,
        transition: 'background 0.15s',
      }}
      onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-purple-soft)')}
      onMouseLeave={e => (e.currentTarget.style.background = 'var(--color-bg)')}
    >
      <Icon size={13} strokeWidth={2} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
      <span style={{ flex: 1 }}>{label}</span>
      <ExternalLink size={12} style={{ color: 'var(--color-text-3)' }} />
    </a>
  )
}

function ScoreBar({ label, icon: Icon, value, color, bg }: {
  label: string; icon: React.ElementType; value: number; color: string; bg: string
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon size={12} strokeWidth={2} style={{ color }} />
          <span style={{ fontSize: 11, color: 'var(--color-muted)', fontWeight: 600 }}>{label}</span>
        </div>
        <span style={{ fontSize: 13, fontWeight: 700, color }}>{value}</span>
      </div>
      <div style={{ height: 5, background: 'var(--color-bg-5)', borderRadius: 99, overflow: 'hidden' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${value}%` }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          style={{ height: '100%', background: color, borderRadius: 99, opacity: 0.8 }}
        />
      </div>
    </div>
  )
}

function RosterAddItem({ title, subtitle, onClick }: { title: string; subtitle: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'block', width: '100%', textAlign: 'left', padding: '10px 10px',
        background: 'transparent', border: 'none', borderRadius: 10, cursor: 'pointer',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--color-bg-3)' }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{title}</div>
      <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 1 }}>{subtitle}</div>
    </button>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
      <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>{value}</span>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
type GroupRosterProps = {
  renderRoster?: (groupId: string | null, subject: string, subjectPicker: React.ReactNode) => React.ReactNode
  availableGroupIds?: Set<string>
  onOpenStudent?: (student: Student) => void
  rosterTools?: React.ReactNode
  rosterPaymentInfo?: (student: Student) => RosterPaymentInfo | null
  rosterHasAttendance?: (student: Student) => boolean
  rosterHasHomework?: (student: Student) => boolean
  rosterHasTrials?: (student: Student) => boolean
  rosterHasTests?: (student: Student) => boolean
  rosterHomeworkScore?: (student: Student) => number | null
  hasUnsubmittedWork?: (student: Student) => boolean
  initialStripTab?: 'groups' | 'students'
  onStripChange?: (tab: 'groups' | 'students') => void
}
const rosterInset = 32
const studentPanelWidth = 332
const studentPanelGap = 12

export default function TeacherGroupsPage({ renderRoster, availableGroupIds, onOpenStudent, rosterPaymentInfo, rosterHasAttendance, rosterHasHomework, rosterHasTrials, rosterHasTests, rosterHomeworkScore, hasUnsubmittedWork, rosterTools, initialStripTab = 'students', onStripChange }: GroupRosterProps = {}) {
  const scrollRoot = useRef<HTMLDivElement>(null)
  // The journal, group strip and report drawer own their inner scroll fades.
  // Observing every cell here duplicates their work and forces offscreen
  // content to lay out. Only this wrapper's direct scroll container remains.
  useScrollFades(scrollRoot, true, renderRoster ? ':scope > div' : ':not(.teacher-roster-viewport, .teacher-roster-viewport *)')
  const t = useT()
  const { tn } = useTc()
  const { selectedGroupId, setSelectedGroupId } = useTeacher()
  const openStudentDashboard = useTeacher(s => s.openStudentDashboard)
  const openHomeworkCreate = useTeacher(s => s.openHomeworkCreate)
  const { groups, loading: groupsLoading, addGroup, addUnassignedStudent, addIndividualStudent, addStudentToGroup, addIndividualCard, addExistingStudentToGroup, deleteGroup } = useGroups()
  const { students, loading: groupStudentsLoading, deleteStudent, updateStudent } = useStudents(selectedGroupId)
  const { value: allStudents, loading: allStudentsLoading } = useAllStudentsSnapshot()
  const isDesktop = useIsDesktop()
  const studentsById = useMemo(() => new Map(allStudents.map(student => [student.id, student])), [allStudents])
  const [assignedCourses, setAssignedCourses] = useState<StudentCourseAssignment[]>([])
  const [courseAssignmentsStatus, setCourseAssignmentsStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // One access query for the roster, including direct course/intensive assignments.
  const assignmentScope = useMemo(() => ({
    ids: [...new Set(allStudents.map(s => s.id))].sort(),
    groups: [...new Set(allStudents.map(s => s.groupId).filter(Boolean))].sort(),
  }), [allStudents])
  useEffect(() => {
    let cancelled = false
    setCourseAssignmentsStatus('loading')
    if (!assignmentScope.ids.length) {
      setAssignedCourses([])
      setCourseAssignmentsStatus('ready')
      return
    }
    const filters = [`student_ids.ov.{${assignmentScope.ids.join(',')}}`]
    if (assignmentScope.groups.length) filters.push(`group_ids.ov.{${assignmentScope.groups.join(',')}}`)
    void supabase.from('courses').select('id, title, student_ids, group_ids').or(filters.join(','))
      .then(({ data, error }) => {
        if (cancelled) return
        setAssignedCourses(error ? [] : data ?? [])
        setCourseAssignmentsStatus(error ? 'error' : 'ready')
      })
    return () => { cancelled = true }
  }, [assignmentScope])
  function studentAssignmentLabels(student: Student) {
    if (allRosterView && selectedSubject) return [selectedSubject]
    const cards = allStudents.filter(s => rosterPersonKey(s) === rosterPersonKey(student))
    const groupLabels = cards.map(s => {
      const g = groups.find(g => g.id === s.groupId)
      return g && !g.isIndividual ? g.name : ''
    }).filter(Boolean)
    const subjects = normalizeStudentSubjects(cards.flatMap(card => card.subjects ?? [card.subject ?? '']))
    return [...new Set([...subjects, ...groupLabels, ...assignedCourseTitles(cards, assignedCourses)])]
  }
  const emptyAssignmentLabel = courseAssignmentsStatus === 'loading' ? t('Загрузка…')
    : courseAssignmentsStatus === 'error' ? t('Не удалось загрузить курсы') : t('Пока без занятий')
  // Persisted so an open modal (and its draft) re-opens after a page reload —
  // the teacher must never lose an in-progress form to a tab switch/reload.
  const [showAddGroup, setShowAddGroup] = usePersistentState('groups.show.addGroup', false)
  const [showAddStudentPicker, setShowAddStudentPicker] = usePersistentState('groups.show.addStudentPicker', false)
  const [showAddStudent, setShowAddStudent] = usePersistentState('groups.show.addStudent', false)
  const [showAddIndividual, setShowAddIndividual] = usePersistentState('groups.show.addIndividual', false)
  const [showExistingIndiv, setShowExistingIndiv] = useState(false)  // existing person → new 1:1 card
  const [activeStripTab, setActiveStripTab] = useState<'groups' | 'students'>(initialStripTab)
  const [sortKey, setSortKey] = useState<SortKey>('attention')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null)
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null)
  const editingStudent = editingStudentId ? studentsById.get(editingStudentId) ?? students.find(student => student.id === editingStudentId) : undefined
  const [searchQuery, setSearchQuery] = useState('')
  const [searchExpanded, setSearchExpanded] = useState(false)
  const rosterSearchInput = useRef<HTMLInputElement>(null)
  const rosterSearchToggle = useRef<HTMLButtonElement>(null)
  const rosterSearchId = useId()
  useEffect(() => {
    if (searchExpanded) rosterSearchInput.current?.focus()
  }, [searchExpanded])
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all')
  // Ученики курсов в записи: отдельное чтение, в ростер и лимит не попадают.
  const [selfPaced, setSelfPaced] = useState<SelfPacedData | null>(null)
  useEffect(() => {
    if (renderRoster) return
    let alive = true
    loadSelfPaced().then(d => { if (alive) setSelfPaced(d) }, () => { if (alive) setSelfPaced(null) })
    return () => { alive = false }
  }, [renderRoster])
  const [rosterSubject, setRosterSubject] = useState('')
  const rosterPeople = useMemo(() => studentPeople(allStudents, groups), [allStudents, groups])
  const personByRow = useMemo(() => new Map(rosterPeople.flatMap(person => person.cards.map(card => [card.id, person] as const))), [rosterPeople])
  const rosterSubjects = useMemo(() => normalizeStudentSubjects(rosterPeople.flatMap(person => person.directions.map(direction => direction.subject))), [rosterPeople])
  const selectedSubject = rosterSubjects.includes(rosterSubject) ? rosterSubject : ''
  function changeRosterSubject(subject: string) {
    setRosterSubject(subject)
    if (!activeStudentId) return
    const direction = personByRow.get(activeStudentId)?.directions.find(item => !subject || item.subject === subject)
    setActiveStudentId(direction?.student.id ?? null)
  }
  const tableRef = useRef<HTMLDivElement>(null)
  const panelLayout = useRosterPanelLayout(activeStudentId, tableRef, setSearchExpanded, studentPanelWidth + studentPanelGap - rosterInset)

  useEffect(() => {
    const visibleGroups = availableGroupIds ? groups.filter(g => !g.isIndividual && availableGroupIds.has(g.id)) : groups
    const needsSelection = !selectedGroupId || (availableGroupIds && !visibleGroups.some(g => g.id === selectedGroupId))
    if (activeStripTab === 'groups' && !groupsLoading && visibleGroups.length && needsSelection) {
      setSelectedGroupId(visibleGroups[0].id)
    }
  }, [groups, groupsLoading, activeStripTab, selectedGroupId, setSelectedGroupId, availableGroupIds])

  const openAddGroupModal = useCallback(() => setShowAddGroup(true), [])

  const pendingGroupForm = useTeacher(s => s.pendingGroupForm)
  const clearPendingGroupForm = useTeacher(s => s.clearPendingGroupForm)
  useEffect(() => {
    if (!pendingGroupForm) return
    setShowAddGroup(pendingGroupForm === 'group')
    setShowAddStudent(pendingGroupForm === 'student')
    setShowAddStudentPicker(false)
    clearPendingGroupForm()
  }, [pendingGroupForm, clearPendingGroupForm, setShowAddGroup, setShowAddStudent, setShowAddStudentPicker])


  const regularGroups = groups.filter(g => !g.isIndividual)
  const individualGroups = groups.filter(g => g.isIndividual)

  const stripTabConfig: TabConfig = {
    tabs: [
      { id: 'groups', label: t('Группы') },
      { id: 'students', label: t('Ученики') },
    ],
    activeTab: activeStripTab,
    onTabChange: (id) => {
      setActiveStripTab(id as 'groups' | 'students')
      onStripChange?.(id as 'groups' | 'students')
      setSelectedGroupId(null)
      setActiveStudentId(null)
      setRosterFilter(f => (f === 'recorded' ? 'all' : f))
    },
    onTabPlusClick: (id) => {
      if (id === 'groups') setShowAddGroup(true)
      else setShowAddStudent(true)
    },
  }

  const allRosterView = activeStripTab === 'students'
  // Telegram: все группы, включая индивидуальные; «Все мои ученики» добавляет само окно.
  const tgGroups = groups.map(g => ({ id: g.id, name: g.name }))
  const rosterLoading = allRosterView ? allStudentsLoading : groupStudentsLoading
  // Presentation only: no synthetic group is stored in the database.
  const unassignedDisplay: Group = { id: '', name: t('Пока без занятий'), subject: '' as Group['subject'], icon: '', level: '', color: '#9B6DFF', colorSoft: '#EFE0FF', startDate: '', totalLessons: 0, lessonsCompleted: 0, studentCount: 0 }
  const activeGroup = allRosterView ? { ...unassignedDisplay, name: t('Все ученики') } : groups.find(g => g.id === selectedGroupId) ?? null
  // Full roster of the active group (drives chip counts), then narrowed by the
  // search box + active quick-filter, then sorted for display.
  const rosterAll = allRosterView ? personRosterRows(rosterPeople, selectedSubject) : activeGroup ? students.filter(s => s.groupId === activeGroup.id).map(s => studentsById.get(s.id) ?? s) : []
  const getPaymentInfo = (student: Student): RosterPaymentInfo | null => rosterPaymentInfo
    ? rosterPaymentInfo(student) : hasStudentPaymentTracking(student) ? student : null
  const showPaymentColumns = rosterAll.some(student => getPaymentInfo(student) !== null)
  const showAttendanceColumn = !rosterHasAttendance || rosterAll.some(rosterHasAttendance)
  const showHomeworkColumn = !rosterHasHomework || rosterAll.some(rosterHasHomework)
  const showTrialColumn = !rosterHasTrials || rosterAll.some(rosterHasTrials)
  const showTestColumn = !rosterHasTests || rosterAll.some(rosterHasTests)
  const q = searchQuery.trim().toLowerCase()
  const rosterPredicates = { ...filterPredicate,
    ...(hasUnsubmittedWork ? { nohw: hasUnsubmittedWork } : {}),
    ...(rosterPaymentInfo ? { debtors: (student: Student) => (getPaymentInfo(student)?.debt ?? 0) > 0 } : {}),
  }
  const groupStudents = sortStudents(
    rosterAll
      .filter(s => !q || s.name.toLowerCase().includes(q))
      .filter(rosterPredicates[rosterFilter]),
    (!showPaymentColumns && (sortKey === 'lastPayment' || sortKey === 'debt')) || (!showAttendanceColumn && sortKey === 'attendance') || (!showHomeworkColumn && sortKey === 'hwScore') || (!showTestColumn && sortKey === 'testScore') || (!showTrialColumn && sortKey === 'trialScore') ? 'attention' : sortKey, sortDir, rosterHomeworkScore, getPaymentInfo,
  )
  // Избранные — блоком сверху в порядке учителя; сортировка колонок действует на остальных.
  const pins = usePinnedStudents()
  const { pinned: pinnedRows, rest: restRows } = splitPinned(groupStudents, personKey, pins.keys)
  const pinnedVisibleKeys = pinnedRows.map(personKey)
  const pinDrag = usePinDrag(pinnedVisibleKeys, next => pins.reorder(mergeVisibleOrder(pins.keys, next)))
  const pinDragOthers = pinDrag.drag ? pinnedVisibleKeys.filter(k => k !== pinDrag.drag!.key) : []
  const rosterColCount = 2 + (showPaymentColumns ? 2 : 0) + Number(showAttendanceColumn) + Number(showHomeworkColumn) + Number(showTestColumn) + Number(showTrialColumn)
  const filterCounts: Record<RosterFilter, number> = {
    all: rosterAll.length,
    debtors: rosterAll.filter(rosterPredicates.debtors).length,
    fading: rosterAll.filter(filterPredicate.fading).length,
    nohw: rosterAll.filter(rosterPredicates.nohw).length,
    recorded: selfPaced?.learners.length ?? 0,
  }
  const activeStudent = activeStudentId ? allStudents.find(s => s.id === activeStudentId) ?? null : null
  const activeStudentGroup = activeStudent ? groups.find(g => g.id === activeStudent.groupId) ?? {
    ...unassignedDisplay,
    name: studentAssignmentLabels(activeStudent).join(' · ') || emptyAssignmentLabel,
  } : null

  // personKey: person_id — источник правды, authUserId/имя — запасные варианты
  // для незабэкфилленных строк (миграция 0031). Общий с пикером «кому дать курс».

  // Other 1:1 cards of the SAME person — matched by person_id (personKey), robust
  // to renames / same-name people. Each 1:1 card is its own individual group.
  const siblingCards: SiblingCard[] = activeStudent && activeStudentGroup
    ? (() => {
        const key = personKey(activeStudent)
        const seen = new Set<string>()
        const out: SiblingCard[] = []
        for (const s of allStudents) {
          if (s.groupId === activeStudentGroup.id || personKey(s) !== key) continue
          if (seen.has(s.groupId)) continue
          const g = groups.find(gg => gg.id === s.groupId)
          if (!g || !g.isIndividual) continue
          seen.add(s.groupId)
          out.push({ id: g.id, subject: g.subject, level: g.level, icon: g.icon, color: g.color })
        }
        return out
      })()
    : []

  // Switching to a sibling card = select its group, then auto-open its (single)
  // student once useStudents has reloaded for the new group.
  const [pendingOpenGroup, setPendingOpenGroup] = useState<string | null>(null)
  useEffect(() => {
    if (pendingOpenGroup && selectedGroupId === pendingOpenGroup && students.length) {
      setActiveStudentId(students[0].id)
      setPendingOpenGroup(null)
    }
  }, [students, pendingOpenGroup, selectedGroupId])
  function openSiblingCard(groupId: string) {
    if (allRosterView && activeStudent) {
      const card = personByRow.get(activeStudent.id)?.cards.find(student => student.groupId === groupId)
      if (card) { setRosterSubject(groups.find(group => group.id === groupId)?.subject ?? ''); setActiveStudentId(card.id); return }
    }
    setActiveStudentId(null)
    setSelectedGroupId(groupId)
    setPendingOpenGroup(groupId)
  }
  async function addCardForActive(subject: string, level: string) {
    if (!activeStudent || !activeStudentGroup) return
    // Цвет — предмета, а не той карточки, из которой добавляли: направления
    // одного человека должны различаться на глаз (реестр предметов).
    const { studentId, groupId, error } = await addIndividualCard({
      student: activeStudent,
      subject: subject as Group['subject'],
      level,
    })
    if (error) throw error
    if (studentId && groupId) ensureCardFillTask({ studentId, groupId, name: activeStudent.name, subject })
  }

  function handleGroupClick(group: Group) {
    if (selectedGroupId === group.id) {
      setSelectedGroupId(null)
      setActiveStudentId(null)
    } else {
      setSelectedGroupId(group.id)
      setActiveStudentId(null)
      setSortKey('attention')
      setSortDir('desc')
    }
  }

  // Клик по заголовку: вниз → вверх → снять сортировку (вернуть «по вниманию»).
  function handleSort(key: SortKey) {
    if (sortKey !== key) {
      setSortKey(key)
      setSortDir('desc')
    } else if (sortDir === 'desc') {
      setSortDir('asc')
    } else {
      setSortKey('attention')
      setSortDir('desc')
    }
  }

  // Клик вне таблицы снимает выделенную сортировку. Панель ученика и окна
  // поверх (role=dialog) не считаются «вне» — работа с учеником её не сбрасывает.
  useEffect(() => {
    if (sortKey === 'attention') return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (!target || !target.isConnected) return
      if (target.closest('.teacher-roster-viewport, [data-keep-sort], [role="dialog"]')) return
      setSortKey('attention')
      setSortDir('desc')
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [sortKey])

  // ─── Enroll an EXISTING person into a regular group ──────────────────────────
  // People are deduplicated per human (auth account if registered, else name),
  // collecting the subjects they already study for the picker label.
  const people = useMemo(() => {
    const map = new Map<string, { key: string; person: PersonLike; subjects: Set<string>; registered: boolean }>()
    for (const s of allStudents) {
      const key = personKey(s)
      let e = map.get(key)
      if (!e) {
        e = {
          key,
          person: {
            name: s.name, phone: s.phone, telegramLink: s.telegramLink, parentContact: s.parentContact,
            desiredScore: s.desiredScore, paymentAmount: s.paymentAmount,
            email: s.email, authUserId: s.authUserId, personId: s.personId,
          },
          subjects: new Set(), registered: !!s.authUserId,
        }
        map.set(key, e)
      }
      for (const subject of normalizeStudentSubjects(s.subjects ?? [s.subject])) e.subjects.add(subject)
      // Prefer identity from a registered row so the enrollment inherits the login.
      if (s.authUserId) {
        e.registered = true
        e.person.authUserId = s.authUserId
        if (s.email) e.person.email = s.email
      }
    }
    return [...map.values()].map(e => ({ key: e.key, person: e.person, subjects: [...e.subjects], registered: e.registered }))
  }, [allStudents])

  const [addToGroupTarget, setAddToGroupTarget] = useState<string | null>(null)  // group id → PickStudentModal
  const [addToGroupForStudent, setAddToGroupForStudent] = useState(false)         // student card → PickGroupModal
  const [assignmentError, setAssignmentError] = useState('')
  // Меню «+ Ученик» — в портале по координатам кнопки: карточка таблицы с
  // overflow:hidden обрезала его, когда учеников мало или нет совсем.
  const [rosterAddMenu, setRosterAddMenu] = useState<{ top: number; right: number } | null>(null)
  const [tgOpen, setTgOpen] = useState(false)

  const existingKeysForGroup = (gid: string) =>
    new Set(allStudents.filter(s => s.groupId === gid).map(personKey))

  // Пакетное добавление существующих людей в группы. Идём по одному (каждый вызов
  // перечитывает группы), ошибки собираем по строкам и возвращаем окну —
  // ничего не глотаем. Всё прошло → закрываем окно и открываем группу.
  async function enrollMany(items: { key: string; groupId: string; person: PersonLike }[]) {
    setAssignmentError('')
    const failures: BatchFailure[] = []
    for (const it of items) {
      try {
        const result = await addExistingStudentToGroup(it.groupId, it.person)
        if (result.error) failures.push({ key: it.key, message: (result.error as { message?: string }).message || t('Не удалось назначить группу') })
      } catch (e) {
        failures.push({ key: it.key, message: (e as { message?: string })?.message || t('Не удалось назначить группу') })
      }
    }
    if (failures.length) return failures
    setAddToGroupTarget(null)
    setAddToGroupForStudent(false)
    if (items[0]) setSelectedGroupId(items[0].groupId)
    setActiveStudentId(null)
    return failures
  }

  // Existing person → brand-new 1:1 card (reuses their account via addIndividualCard).
  // Returns whether they're registered so the modal skips the invite link for them.
  async function createIndivForExisting(person: PersonLike, subject: string, level: string) {
    // Цвет не передаём: карточка красится цветом своего предмета из реестра, а
    // не первым из INDIV_COLORS — иначе все заведённые так карточки одинаковы.
    const { inviteToken, studentId, groupId } = await addIndividualCard({ student: person, subject: subject as Group['subject'], level })
    if (studentId && groupId) ensureCardFillTask({ studentId, groupId, name: person.name, subject })
    return { inviteToken: person.authUserId ? null : (inviteToken ?? null), registered: !!person.authUserId }
  }

  const addToGroupTargetGroup = addToGroupTarget ? groups.find(g => g.id === addToGroupTarget) ?? null : null
  // Groups the active person is already a member of (by their identity key).
  const activeStudentMemberGroupIds = activeStudent
    ? new Set(allStudents.filter(s => personKey(s) === personKey(activeStudent)).map(s => s.groupId))
    : new Set<string>()

  const subjectPicker = allRosterView ? <StudentSubjectFilter subjects={rosterSubjects} value={selectedSubject} onChange={changeRosterSubject} /> : null
  return (
    <div ref={scrollRoot} className={renderRoster ? 'js-journal-host' : undefined} style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'visible', position: 'relative' }}>
      <div className="teacher-roster-layout" style={{ flex: 1, minWidth: 0, overflowY: 'auto', scrollbarGutter: 'stable', marginTop: renderRoster ? -100 : 0, padding: `${renderRoster ? 100 : 0}px ${rosterInset}px var(--teacher-table-bottom, ${rosterInset}px)`, display: 'flex', flexDirection: 'column', gap: 'var(--teacher-table-gap, 16px)' }}>
        <motion.div {...fadeUp(0.04)} className={renderRoster || onOpenStudent ? 'js-stand-strip' : undefined}>
          <GroupStrip
            mergePersons
            compactRoster={!!(renderRoster || onOpenStudent)}
            groups={activeStripTab === 'groups' ? regularGroups.filter(g => !availableGroupIds || availableGroupIds.has(g.id)) : []}
            individualGroups={[]}
            selectedGroupId={selectedGroupId}
            onSelectGroup={(id) => {
              if (!id) { setSelectedGroupId(null); setActiveStudentId(null) }
              else { setSelectedGroupId(id); setActiveStudentId(null); setSortKey('attention'); setSortDir('desc'); setSearchQuery(''); setRosterFilter('all') }
            }}
            tabConfig={stripTabConfig}
            onAddToGroup={activeStripTab === 'groups' ? (gid) => setAddToGroupTarget(gid) : undefined}
            // Переезд на аккаунты: чип рядом с вкладками, пока есть кого звать.
            // Окно открывается поверх таблицы и ничего не сдвигает.
            trailing={renderRoster ? undefined : <PendingAccountsPanel students={allStudents} groups={groups} remove={card => deleteStudent(card.id, card.name, true)} />}
          />
        </motion.div>

        {renderRoster ? renderRoster(allRosterView ? null : selectedGroupId ?? '', allRosterView ? selectedSubject : '', subjectPicker) : <>
        {assignmentError && <Alert tone="danger" text={assignmentError} />}
        {/* Student table */}
        <AnimatePresence>
          {activeGroup && (
            <motion.div
              ref={tableRef}
              className="teacher-roster-card-wrap"
              onAnimationComplete={panelLayout.finish}
              key="student-table"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0, marginRight: activeStudentId ? studentPanelWidth + studentPanelGap - rosterInset : 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            >
              <Card style={{ padding: 0, overflow: 'hidden', border: 0, borderRadius: 'var(--teacher-table-radius)', background: 'var(--teacher-table-surface)' }}>
                {/* Table header */}
                <div data-panel-compact={isDesktop && panelLayout.compact || undefined} className={'teacher-table-toolbar' + (isDesktop ? ' roster-responsive-toolbar' : '')} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {/* Single header row: name left, pills center, search right */}
                  <div className="group-roster-toolbar" style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative', flexWrap: 'wrap' }}>
                    {/* Фильтры учеников — та же сегмент-таблетка, что во вкладках
                        Журнала; название группы не дублируем (оно в ленте выше). */}
                    <div className="cj-tabs roster-filter-tabs" role="group" aria-label={t('Фильтр учеников')}>
                      {([
                        { id: 'all', label: t('Все') },
                        { id: 'debtors', label: t('Должники') },
                        { id: 'fading', label: t('Пропадают') },
                        { id: 'nohw', label: t('Не сдали ДЗ') },
                        ...(allRosterView && selfPaced?.learners.length ? [{ id: 'recorded' as const, label: `▶ ${t('В записи')}` }] : []),
                      ] as { id: RosterFilter; label: string }[]).map(f => {
                        const count = filterCounts[f.id]
                        return (
                          <button data-hover="layer" type="button" key={f.id} aria-pressed={rosterFilter === f.id}
                            onClick={() => setRosterFilter(f.id)}>
                            <OpticalText alignment="ink">{f.label}</OpticalText>
                            {count > 0 && <CountBadge count={count} className="roster-filter-count" tone={f.id === 'all' || f.id === 'recorded' ? 'accent' : 'danger'}
                              style={f.id === 'fading' || f.id === 'nohw' ? { background: 'var(--color-amber-soft)', color: 'var(--color-amber-text)' } : undefined} />}
                          </button>
                        )
                      })}
                    </div>

                    {rosterFilter !== 'recorded' && (subjectPicker || rosterTools) ? <div className="js-scope student-scope-tools">{subjectPicker}{rosterTools}</div> : null}
                    {/* Right: search */}
                    <div className="roster-search-actions" data-search-expanded={searchExpanded || undefined}
                      onKeyDown={e => {
                        if (e.key !== 'Escape' || !searchExpanded || !rosterSearchToggle.current?.offsetWidth) return
                        e.stopPropagation()
                        setSearchExpanded(false)
                        rosterSearchToggle.current.focus()
                      }}>
                      <button ref={rosterSearchToggle} data-hover="layer" type="button"
                        className="roster-search-toggle" aria-label={t('Поиск ученика…')}
                        aria-expanded={searchExpanded} aria-controls={rosterSearchId}
                        data-filtered={!!searchQuery || undefined}
                        onClick={() => setSearchExpanded(open => !open)}>
                        <Search size={16} aria-hidden />
                      </button>
                      <div className="teacher-table-search" id={rosterSearchId}>
                        <Search size={14} style={{ color: 'var(--color-text-3)', flex: 'none' }} />
                        <input
                          ref={rosterSearchInput}
                          aria-label={t('Поиск ученика…')}
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                          placeholder={t('Поиск ученика…')}
                          style={{
                            flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent',
                            fontSize: 13, color: 'var(--color-text)',
                          }}
                        />
                        {searchQuery && (
                          <X size={14} style={{ color: 'var(--color-text-3)', cursor: 'pointer', flex: 'none' }} onClick={() => setSearchQuery('')} />
                        )}
                      </div>

                      {/* Telegram для группы: одна ссылка на всю группу (TgGroupLink). */}
                      {(
                        <button data-hover="layer" type="button" className="roster-tg-btn"
                          aria-label={t('Telegram для группы')} onClick={() => setTgOpen(true)}>
                          <TgPlane size={15} />
                          <span>Telegram</span>
                        </button>
                      )}
                      {/* Add student to this group (new or existing) */}
                      {!activeGroup.isIndividual && !allRosterView && (
                        <div style={{ position: 'relative', flex: 'none' }}>
                          <button data-hover="layer" type="button" className="roster-add-student"
                            aria-label={t('Добавить ученика')}
                            aria-expanded={!!rosterAddMenu}
                            onClick={e => {
                              if (allRosterView) { setShowAddStudent(true); return }
                              const r = e.currentTarget.getBoundingClientRect()
                              setRosterAddMenu(v => v ? null : { top: r.bottom + 6, right: window.innerWidth - r.right })
                            }}
                          >
                            <Plus size={14} strokeWidth={2.5} aria-hidden />
                            <span>{t('Ученик')}</span>
                          </button>
                          {rosterAddMenu && createPortal(
                            <>
                              <div style={{ position: 'fixed', inset: 0, zIndex: 1100 }} onClick={() => setRosterAddMenu(null)} />
                              <div style={{
                                position: 'fixed', right: rosterAddMenu.right, top: rosterAddMenu.top, zIndex: 1101,
                                background: 'var(--color-bg-input)', borderRadius: 14, padding: 6, width: 220,
                                boxShadow: 'var(--shadow-4)', border: '1px solid var(--color-border-soft)',
                              }}>
                                <RosterAddItem
                                  title={t('Новый ученик')} subtitle={t('создать и выдать логин')}
                                  onClick={() => { setRosterAddMenu(null); setShowAddStudent(true) }}
                                />
                                <RosterAddItem
                                  title={t('Существующий')} subtitle={t('перенести из другой группы / 1:1')}
                                  onClick={() => { setRosterAddMenu(null); setAddToGroupTarget(activeGroup.id) }}
                                />
                              </div>
                            </>,
                            document.body,
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {rosterFilter === 'recorded' && allRosterView && selfPaced ? <SelfPacedPanel data={selfPaced} search={searchQuery} /> : <ScrollFadeTable>
                  <table style={{ width: '100%', minWidth: 1000, tableLayout: 'fixed', borderCollapse: 'collapse' }}>
                    <colgroup>
                      <col style={{ width: `${32 + (showPaymentColumns ? 0 : 22) + (showAttendanceColumn ? 0 : 9) + (showHomeworkColumn ? 0 : 7) + (showTestColumn ? 0 : 7) + (showTrialColumn ? 0 : 10)}%` }} />
                      <col style={{ width: '13%' }} />
                      {showHomeworkColumn && <col style={{ width: '7%' }} />}
                      {showTestColumn && <col style={{ width: '7%' }} />}
                      {showTrialColumn && <col style={{ width: '10%' }} />}
                      {showAttendanceColumn && <col style={{ width: '9%' }} />}
                      {showPaymentColumns && <col style={{ width: '12%' }} />}
                      {showPaymentColumns && <col style={{ width: '10%' }} />}
                    </colgroup>
                    <thead>
                      <tr>
                        <Th label={t('Студент')}        sortKey="name"       currentKey={sortKey} dir={sortDir} onSort={handleSort} />
                        <Th label={t('Посл. вход')}     sortKey="lastVisit"  currentKey={sortKey} dir={sortDir} onSort={handleSort} />
                        {showHomeworkColumn && <Th label={t('ДЗ')} sortKey="hwScore" currentKey={sortKey} dir={sortDir} onSort={handleSort} right />}
                        {showTestColumn && <Th label={t('Тест')} sortKey="testScore" currentKey={sortKey} dir={sortDir} onSort={handleSort} right />}
                        {showTrialColumn && <Th label={t('Пробник')} sortKey="trialScore" currentKey={sortKey} dir={sortDir} onSort={handleSort} right />}
                        {showAttendanceColumn && <Th label={t('Посещ.')} sortKey="attendance" currentKey={sortKey} dir={sortDir} onSort={handleSort} right />}
                        {showPaymentColumns && <Th label={t('Посл. оплата')} sortKey="lastPayment" currentKey={sortKey} dir={sortDir} onSort={handleSort} right />}
                        {showPaymentColumns && <Th label={t('Долг')} sortKey="debt" currentKey={sortKey} dir={sortDir} onSort={handleSort} right last />}
                      </tr>
                    </thead>
                    <tbody>
                      {groupStudents.length === 0 && <tr><td colSpan={rosterColCount} style={{ padding: 32, textAlign: 'center', color: 'var(--color-muted)' }}>
                        {rosterLoading ? <span role="status">{t('Загрузка…')}</span>
                          : searchQuery || rosterFilter !== 'all' ? t('Ничего не найдено')
                          : t('Учеников пока нет. Добавьте первого — нужны имя и предмет.')}
                      </td></tr>}
                      {[...pinnedRows, ...restRows].map((student, rowIndex) => {
                        const pinKey = personKey(student)
                        const pinned = rowIndex < pinnedRows.length
                        const dragging = pinDrag.drag?.key === pinKey
                        const othersIndex = pinned && !dragging ? pinDragOthers.indexOf(pinKey) : -1
                        const dropAt = pinDrag.drag && othersIndex >= 0
                          ? othersIndex === pinDrag.drag.over ? 'before'
                            : pinDrag.drag.over === pinDragOthers.length && othersIndex === pinDragOthers.length - 1 ? 'after' : undefined
                          : undefined
                        const sectionLabel = pinnedRows.length > 0 && (rowIndex === 0 || (rowIndex === pinnedRows.length && restRows.length > 0))
                          ? <tr aria-hidden><td colSpan={rosterColCount} style={{ padding: '12px 12px 6px', borderBottom: '1px solid var(--color-border)' }}>
                              <span className="pin-section-label">{rowIndex === 0 && <Star size={12} fill="var(--color-amber)" />}
                                {rowIndex === 0 ? `${t('Закреплённые')} · ${pinnedRows.length}` : `${t('Все ученики')} · ${restRows.length}`}</span>
                            </td></tr>
                          : null
                        const financial = getPaymentInfo(student)
                        const studentHasAttendance = !rosterHasAttendance || rosterHasAttendance(student)
                        const initials = student.name.split(' ').map(p => p[0]).join('').slice(0, 2)
                        const phone = maskRosterPhone(student.phone ?? '')
                        const details = [phone, student.schoolClass].filter(Boolean)
                        const assignments = allRosterView ? studentAssignmentLabels(student).join(' · ') || emptyAssignmentLabel : ''
                        const isSelected = !!activeStudentId && rosterPersonKey(student) === rosterPersonKey(studentsById.get(activeStudentId) ?? student)
                        const colBg = (key: SortKey) =>
                          sortKey === key ? { background: 'color-mix(in srgb, var(--color-accent) 5%, transparent)' } : {}
                        return (
                          <Fragment key={student.id}>
                          {sectionLabel}
                          <tr
                            className={isDesktop ? 'roster-compact-row' : undefined}
                            data-person-key={rosterPersonKey(student)}
                            data-pin-row={pinned || undefined}
                            data-pin-dragging={dragging || undefined}
                            data-pin-drop={dropAt}
                            onClick={() => { if (pinDrag.swallowClick()) return; if (!isDesktop && onOpenStudent) onOpenStudent(student); else setActiveStudentId(isSelected ? null : student.id) }}
                            style={{
                              ...(dragging ? { transform: `translateY(${pinDrag.drag!.dy}px)` } : {}),
                              cursor: 'pointer',
                              background: isSelected ? 'var(--color-purple-soft)' : 'transparent',
                              borderLeft: `3px solid ${isSelected ? 'var(--color-accent)' : 'transparent'}`,
                              transition: 'background 0.15s',
                            }}
                            data-hover="row"
                          >
                            {/* Name */}
                            <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', ...colBg('name') }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div className="pin-avatar" data-pin-handle={pinned || undefined}
                                  onPointerDown={pinned ? pinDrag.handle(pinKey) : undefined}
                                  title={pinned ? t('Зажмите и перетащите, чтобы поменять порядок') : undefined}>
                                <div style={{
                                  width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                                  background: isDesktop ? 'color-mix(in srgb, var(--color-accent) 53%, var(--color-bg))' : activeGroup.color,
                                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                                  fontSize: 11, fontWeight: 700, color: '#fff',
                                }}>
                                  {initials}
                                </div>
                                <PinStar pinned={pinned} name={tn(student.name)} onToggle={() => pins.toggle(pinKey)} size={17} />
                                </div>
                                <div data-row-title style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
                                  {personByRow.get(student.id) ? <StudentPersonHint person={personByRow.get(student.id)!} enabled={!selectedSubject && personByRow.get(student.id)!.directions.length > 0}><span tabIndex={0} style={{ display: 'block' }}><FadeText>{tn(student.name)}</FadeText></span></StudentPersonHint> : <FadeText>{tn(student.name)}</FadeText>}
                                  {isDesktop ? (
                                    (details.length > 0 || assignments) && <RosterDescription compact text={[...details, assignments].filter(Boolean).join(' · ')} />
                                  ) : <>
                                    {details.length > 0 && <RosterDescription text={details.join(' · ')} />}
                                    {assignments && <RosterDescription text={assignments} />}
                                  </>}
                                </div>
                                {isDesktop && <button data-hover="layer" type="button"
                                  aria-label={`${t('Редактировать')}: ${tn(student.name)}`}
                                  onClick={event => { event.stopPropagation(); setEditingStudentId(student.id) }}
                                  style={btn('S', 'quiet', { flexShrink: 0, width: 36, padding: 0 })}>
                                  <Pencil size={16} aria-hidden />
                                </button>}
                              </div>
                            </td>
                            {/* Last visit */}
                            <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', fontSize: 12, color: 'var(--color-muted)', whiteSpace: 'nowrap', ...colBg('lastVisit') }}>
                              {student.lastVisit || '—'}
                            </td>
                            {/* Scores */}
                            {showHomeworkColumn && <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('hwScore') }}>
                              <ScorePill value={rosterHasHomework && !rosterHasHomework(student) ? null : rosterHomeworkScore ? rosterHomeworkScore(student) : hasStudentActivity(student) ? student.hwScore : null} />
                            </td>}
                            {showTestColumn && <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('testScore') }}>
                              <ScorePill value={(!rosterHasTests || rosterHasTests(student)) && hasStudentActivity(student) ? student.testScore : null} />
                            </td>}
                            {showTrialColumn && <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('trialScore') }}>
                              <ScorePill value={!rosterHasTrials || rosterHasTrials(student) ? student.trialScore : null} />
                            </td>}
                            {/* Attendance */}
                            {showAttendanceColumn && <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('attendance') }}>
                              <span style={{
                                fontSize: 12, fontWeight: 700,
                                color: !studentHasAttendance || !hasStudentActivity(student) ? 'var(--color-text-3)' : student.attendance >= 90 ? 'var(--color-green-text)' : student.attendance >= 70 ? 'var(--color-text-2)' : 'var(--color-red-text)',
                              }}>
                                {studentHasAttendance && hasStudentActivity(student) ? `${student.attendance}%` : '—'}
                              </span>
                            </td>}
                            {/* Last payment */}
                            {showPaymentColumns && <td style={{ padding: '12px 12px', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('lastPayment') }}>
                              <span style={{ fontSize: 12, color: financial?.lastPayment ? 'var(--color-muted)' : 'var(--color-text-4)' }}>
                                {financial?.lastPayment
                                  ? new Date(financial?.lastPayment).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })
                                  : '—'}
                              </span>
                            </td>}
                            {/* Debt */}
                            {showPaymentColumns && <td style={{ padding: '12px 24px 12px 12px', whiteSpace: 'nowrap', borderBottom: '1px solid var(--color-border)', textAlign: 'center', ...colBg('debt') }}>
                              {financial?.debt != null && financial?.debt > 0 ? (
                                <span style={{
                                  fontSize: 12, fontWeight: 700,
                                  color: 'var(--color-red-text)',
                                  background: 'var(--color-red-soft)',
                                  border: '1px solid var(--color-red)',
                                  borderRadius: 6,
                                  padding: '0 8px', minHeight: 22, lineHeight: 1,
                                  display: 'inline-grid', placeItems: 'center', boxSizing: 'border-box',
                                }}>
                                  <span style={{ transform: 'translateY(-.5px)' }}>{financial?.debt.toLocaleString('ru-RU')}{'\u00a0₽'}</span>
                                </span>
                              ) : (
                                <span style={{ fontSize: 12, color: 'var(--color-text-3)' }}>—</span>
                              )}
                            </td>}
                          </tr>
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </ScrollFadeTable>}
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty state */}
        {!activeGroup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.38, delay: 0.3 }}
            style={{
              textAlign: 'center', padding: '48px 0', color: 'var(--color-text-3)',
            }}
          >
            <Users size={36} strokeWidth={1.5} style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-muted)' }}>{groups.length ? t('Выберите группу') : t('Групп пока нет')}</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>{t('Всех учеников можно увидеть во вкладке «Ученики»')}</div>
          </motion.div>
        )}
        </>}
      </div>

      {editingStudent && <StudentDetailsEditor key={editingStudent.id} student={editingStudent} onClose={() => setEditingStudentId(null)} />}

      {/* Mini student panel */}
      <AnimatePresence>
        {activeStudentId && activeStudent && activeStudentGroup && (
          <motion.div
            key="student-panel"
            data-keep-sort
            initial={{ x: 340, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 340, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: studentPanelWidth, zIndex: 10, display: 'flex', flexDirection: 'column' }}
          >
            <StudentPanel
              student={activeStudent}
              person={personByRow.get(activeStudent.id)}
              subjectFilter={allRosterView ? selectedSubject : activeStudentGroup.subject}
              group={activeStudentGroup}
              onClose={() => setActiveStudentId(null)}
              onDelete={async () => {
                await deleteStudent(activeStudentId, activeStudent.name)
                setActiveStudentId(null)
              }}
              onOpenFullCard={() => onOpenStudent ? onOpenStudent(activeStudent) : openStudentDashboard(activeStudentId, activeStudent.groupId)}
              onAddHomework={() => openHomeworkCreate(activeStudentId)}
              onSaveComment={async (text) => !(await updateStudent(activeStudentId, { comment: text })).error}
              siblingCards={siblingCards}
              onAddCard={addCardForActive}
              onRemoveCard={async (groupId) => {
                if (!groups.find(g => g.id === groupId)?.isIndividual) return
                // Снятие направления, на котором стоим: карточки не станет, так
                // что уводим панель на соседнее (или закрываем, если его нет).
                const wasActive = groupId === activeStudentGroup.id
                const next = siblingCards[0]?.id
                await deleteGroup(groupId)
                if (wasActive) {
                  if (next) openSiblingCard(next)
                  else { setActiveStudentId(null); setSelectedGroupId(null) }
                }
              }}
              onOpenCard={openSiblingCard}
              onAddToGroup={regularGroups.length > 0 ? () => setAddToGroupForStudent(true) : undefined}
              onResetPassword={async () => {
                // Real password reset: the Edge Function changes the actual Supabase
                // Auth password and returns it once without persistence.
                const { data, error } = await supabase.functions.invoke('reset-student-password', {
                  body: { studentId: activeStudentId },
                })
                if (error || !data?.password) {
                  const msg = (data as { error?: string } | null)?.error
                  throw new Error(msg || t('Не удалось сбросить пароль'))
                }
                return data.password as string
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAddGroup && (
          <AddGroupModal
            onClose={() => { setShowAddGroup(false); clearDrafts('groups.addGroup.') }}
            onSave={async (g, courseId) => {
              const { data, error } = await addGroup(g)
              if (error || !data) return { error: (error as { message?: string } | null)?.message ?? t('Не удалось создать группу — попробуйте ещё раз.') }
              if (courseId) await bindGroupToCourse(data.id, courseId)
              return { error: null }
            }}
          />
        )}
        {(showAddStudent || showAddStudentPicker) && (
          <AddStudentModal
            groups={regularGroups}
            initialGroupId={allRosterView ? null : selectedGroupId}
            onClose={() => { setShowAddStudent(false); setShowAddStudentPicker(false); clearDrafts('groups.addStudent.') }}
            onSave={async (groupId, s) => {
              if (groupId === '__individual__') {
                const subject = s.subjects[0]
                const look = resolveSubjectPalette(subject)
                const result = await addIndividualStudent({ ...s, subject: subject as Group['subject'], level: s.levels?.[subject] ?? '',
                  icon: SUBJECT_ICONS[subject] ?? '', color: look.accent, colorSoft: look.soft,
                  tracks: s.subjects.slice(1).map(subject => ({ subject, level: s.levels?.[subject] ?? '' })),
                })
                return { ...result, error: (result.error as { message?: string } | null)?.message ?? null }
              }
              const { inviteToken, studentId, error } = groupId ? await addStudentToGroup(groupId, s) : await addUnassignedStudent(s)
              return { inviteToken: inviteToken ?? null, studentId: studentId ?? null, groupId: groupId || null, error: (error as { message?: string } | null)?.message ?? null }
            }}
          />
        )}
        {showAddIndividual && (
          <AddIndividualStudentModal
            onClose={() => { setShowAddIndividual(false); clearDrafts('groups.addIndiv.') }}
            onPickExisting={people.length > 0 ? () => { setShowAddIndividual(false); setShowExistingIndiv(true) } : undefined}
            onSave={async (s) => {
              const result = await addIndividualStudent(s as Parameters<typeof addIndividualStudent>[0])
              return { inviteToken: result.inviteToken, studentId: result.studentId ?? null, groupId: result.groupId ?? null, error: (result.error as { message?: string } | null)?.message ?? null }
            }}
          />
        )}
        {showExistingIndiv && (
          <AddExistingIndividualModal
            people={people}
            subjectOptions={mySubjectNames(useTeacherAccess.getState().subjects)}
            onCreate={createIndivForExisting}
            onClose={() => setShowExistingIndiv(false)}
          />
        )}
        {addToGroupTargetGroup && (
          <PickStudentModal
            targetGroup={addToGroupTargetGroup}
            people={people}
            existingKeys={existingKeysForGroup(addToGroupTargetGroup.id)}
            onAdd={(picked) => enrollMany(picked.map(p => ({ key: p.key, groupId: addToGroupTargetGroup.id, person: p.person })))}
            onClose={() => setAddToGroupTarget(null)}
          />
        )}
        {addToGroupForStudent && activeStudent && (
          <PickGroupModal
            studentName={tn(activeStudent.name)}
            groups={regularGroups}
            memberGroupIds={activeStudentMemberGroupIds}
            onAdd={(groupIds) => enrollMany(groupIds.map(groupId => ({ key: groupId, groupId, person: {
              name: activeStudent.name, phone: activeStudent.phone, telegramLink: activeStudent.telegramLink,
              parentContact: activeStudent.parentContact, desiredScore: activeStudent.desiredScore,
              paymentAmount: activeStudent.paymentAmount, email: activeStudent.email,
              authUserId: activeStudent.authUserId,
              personId: activeStudent.personId,
            } })))}
            onClose={() => setAddToGroupForStudent(false)}
          />
        )}
      </AnimatePresence>
      <TgGroupLink open={tgOpen} onClose={() => setTgOpen(false)} groups={tgGroups}
        initialGroupId={!allRosterView && activeGroup?.id ? activeGroup.id : null} />
    </div>
  )
}
