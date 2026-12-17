import TeacherChatAction from '../../components/teacher/TeacherChatAction'
import OpticalText from '../../components/OpticalText'
import { textFadeStyle } from '../../lib/textFades'
import { plainTitle } from '../../lib/lessonKey'
import { SubjectMark } from '../../components/icons/SubjectMark'
import { useState, useMemo, useRef, useEffect } from 'react'
import { FIELD } from '../../lib/fieldStyle'
import { usePersistentState, readDraft, writeDraft, clearDrafts } from '../../lib/useDraft'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronDown, Plus, X, Trash2,
  Video, Link2, ListVideo, NotebookPen, FileText, FolderOpen,
  GraduationCap, Upload, Calendar, Clock, Search,
  ChevronLeft, ChevronRight,
} from '../../components/icons/appIcons'
import { LessonLinkAttach } from '../../components/teacher/LessonLinkAttach'
import { useTeacher, setLeaveGuard } from '../../store/teacherStore'
import DraftPublishToggle from '../../components/teacher/DraftPublishToggle'
import type { Group, Student, ScheduleItem } from '../../data/teacherMockData'
import { useGroups, useAllStudents } from '../../lib/useGroups'
import { supabase } from '../../lib/supabase'
import { patchExplicitClears, withExplicitClears } from '../../lib/lessonExplicitClears'
import { filesClearPair, heldLessonFiles, partClearPair } from '../../lib/lessonHeldFiles'
import ScrollFade from '../../components/ScrollFade'
import { useT, t as tGlobal, useTc, tc, tn } from '../../lib/i18n'
import { useStickyLift } from '../../lib/useStickyLift'
import {
  uploadLessonFile, deleteLessonFile, parseLessonFiles, formatFileSize, isLinkFile,
  LessonFileTooLargeError, type LessonFile, type LessonFiles,
} from '../../lib/lessonFiles'
import { openLessonInCourseEditor, openCourseInEditor, findScheduleCourseTarget, type ScheduleCourseTarget } from '../../lib/teacherNav'
import { readScheduleChapters, patchScheduleMaterials, patchScheduleChapters, type ScheduleLessonField, type ScheduleLessonIntent, type ScheduleTimecode } from '../../lib/scheduleLessonEdits'
import { scheduleMove } from '../../lib/teacherSchedule'
import BackCircle from '../../components/BackCircle'
import { confirmDialog } from '../../components/ConfirmHost'
import { Alert, AlertStack } from '../../components/Alert'
import { btn } from '../../lib/pillStyles'
import Switch from '../../components/Switch'
import { quickAddLesson, addLessonSeries, isoFromDot, isoWeekdayOfDot, endOfMonthDot, type QuickAddResult } from '../../lib/lessonFormats'

// ─── Style helpers ─────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = { ...FIELD }

function Label({ children }: { children: React.ReactNode }) {
  // Отступ = начало текста в поле под подписью (12 + рамка 1.5), а не край рамки.
  return <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 8, paddingLeft: 13 }}>{children}</div>
}

function tileBase(active: boolean): React.CSSProperties {
  return {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: 16, borderRadius: 18, minHeight: 92, width: '100%',
    background: active ? 'rgba(var(--glass-rgb), 0.96)' : 'rgba(74,222,128,0.04)',
    border: active ? '1px solid var(--color-border-soft)' : '1.5px solid transparent',
    boxShadow: active ? '0 2px 12px rgba(0,0,0,0.05)' : 'none',
    cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
  }
}

// ─── Date/time helpers & pickers (same as CreateTaskModal) ────────────────────

const navBtnStyle: React.CSSProperties = {
  width: 26, height: 26, borderRadius: 8, border: 'none',
  background: 'var(--color-bg-3)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  color: 'var(--color-muted)',
}

function todayDotStr() {
  const d = new Date()
  return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`
}
function parseDateDot(s: string): Date | null {
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) return null
  return new Date(+m[3], +m[2] - 1, +m[1])
}
function formatDateDot(d: Date) {
  return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`
}

const RU_MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const RU_DAYS_SHORT = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']

function CalendarPickerLesson({ value, onChange, onClose }: { value: string; onChange: (v: string) => void; onClose: () => void }) {
  const t = useT()
  const selected = parseDateDot(value)
  const today = new Date()
  const [viewYear, setViewYear] = useState(selected?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setViewMonth] = useState(selected?.getMonth() ?? today.getMonth())

  function prevMonth() { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) } else setViewMonth(m => m - 1) }
  function nextMonth() { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) } else setViewMonth(m => m + 1) }

  const days: (Date | null)[] = []
  const first = new Date(viewYear, viewMonth, 1)
  let startDow = first.getDay() - 1
  if (startDow < 0) startDow = 6
  for (let i = 0; i < startDow; i++) days.push(null)
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  for (let i = 1; i <= daysInMonth; i++) days.push(new Date(viewYear, viewMonth, i))
  while (days.length % 7 !== 0) days.push(null)

  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.15 }}
      style={{
        position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 100,
        background: 'rgba(var(--glass-rgb), 0.96)',
        backdropFilter: 'var(--blur-glass)',
        WebkitBackdropFilter: 'var(--blur-glass)',
        border: '1px solid var(--color-border-medium)',
        borderRadius: 16,
        boxShadow: 'var(--shadow-4)',
        padding: '12px 14px 14px',
        minWidth: 232, userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <button data-hover="layer" onClick={prevMonth} style={navBtnStyle}><ChevronLeft size={14} strokeWidth={2} /></button>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t(RU_MONTHS[viewMonth])} {viewYear}</span>
        <button data-hover="layer" onClick={nextMonth} style={navBtnStyle}><ChevronRight size={14} strokeWidth={2} /></button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 4 }}>
        {RU_DAYS_SHORT.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 600, color: 'var(--color-text-3)', paddingBottom: 4 }}>{t(d)}</div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
        {days.map((d, i) => {
          if (!d) return <div key={i} />
          const sel = !!(selected && d.getFullYear() === selected.getFullYear() && d.getMonth() === selected.getMonth() && d.getDate() === selected.getDate())
          const tod = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()
          return (
            <button key={i} onClick={() => { onChange(formatDateDot(d)); onClose() }}
              style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: sel ? 700 : 500, background: sel ? 'var(--grad-purple)' : 'transparent', boxShadow: !sel && tod ? 'inset 0 0 0 1.5px var(--color-accent)' : 'none', color: sel ? '#fff' : 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background 0.15s' }}
              onMouseEnter={e => { if (!sel) (e.currentTarget as HTMLElement).style.background = 'var(--color-bg-3)' }}
              onMouseLeave={e => { if (!sel) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
            ><OpticalText as="iskra-button-label">{d.getDate()}</OpticalText></button>
          )
        })}
      </div>
    </motion.div>
  )
}

function generateTimeSlots() {
  const slots: string[] = []
  for (let h = 0; h < 24; h++) for (const m of [0, 30]) slots.push(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`)
  return slots
}
const TIME_SLOTS = generateTimeSlots()

function TimePickerLesson({ value, onChange, onClose }: { value: string; onChange: (v: string) => void; onClose: () => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const idx = TIME_SLOTS.indexOf(value)
    if (idx !== -1 && listRef.current) (listRef.current.children[idx] as HTMLElement)?.scrollIntoView({ block: 'center' })
  }, [value])
  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.97 }}
      transition={{ duration: 0.15 }}
      style={{
        position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 100,
        background: 'rgba(var(--glass-rgb), 0.96)',
        backdropFilter: 'var(--blur-glass)',
        WebkitBackdropFilter: 'var(--blur-glass)',
        border: '1px solid var(--color-border-medium)',
        borderRadius: 14,
        boxShadow: 'var(--shadow-4)',
        overflow: 'hidden',
      }}
    >
      <ScrollFade maxHeight={200} bg='rgba(var(--glass-rgb), 0.96)' scrollStyle={{ padding: '4px 6px' }}>
        <div ref={listRef}>
          {TIME_SLOTS.map(t => {
            const active = t === value
            return (
              <button key={t} onClick={() => { onChange(t); onClose() }}
                style={{ width: '100%', border: 'none', background: active ? 'var(--color-green-soft)' : 'transparent', color: active ? 'var(--color-green-text)' : 'var(--color-text)', padding: '8px 10px', textAlign: 'left', fontSize: 13, fontWeight: active ? 700 : 500, cursor: 'pointer', display: 'block', borderRadius: 9, transition: 'background 0.15s, color 0.15s' }}
                onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--color-bg-3)' }}
                onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
              ><OpticalText as="iskra-button-label">{t}</OpticalText></button>
            )
          })}
        </div>
      </ScrollFade>
    </motion.div>
  )
}

// ─── Upload tile (workbook / notes / materials) ────────────────────────────────

/** Метка на значке файла: расширение из имени. */
function fileExt(name: string) {
  const dot = name.lastIndexOf('.')
  const ext = dot >= 0 ? name.slice(dot + 1).toUpperCase() : tGlobal('ФАЙЛ')
  return ext.length > 4 ? ext.slice(0, 4) : ext
}

/** Слот файла урока: тетрадь и конспект — по одному файлу, материалы — сколько угодно. */
type FileSlot = 'workbook' | 'notebook' | 'materials'

function slotFiles(files: LessonFiles, slot: FileSlot): LessonFile[] {
  if (slot === 'materials') return files.materials ?? []
  const one = files[slot]
  return one ? [one] : []
}

/**
 * Плитка файла — настоящая загрузка.
 *
 * Файл уходит в бакет lesson-materials сразу при выборе, путь и метаданные — в
 * `lessons.materials` при сохранении (см. lib/lessonFiles). Раньше плитка
 * складывала ИМЕНА выбранных файлов в черновик браузера: при публикации они
 * пропадали, и ученик их не видел.
 */
function UploadTile({
  icon: Icon, label, slot, files, onChange,
}: {
  icon: React.ElementType; label: string; slot: FileSlot
  files: LessonFiles; onChange: (next: LessonFiles) => void
}) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const multiple = slot === 'materials'
  const mine = slotFiles(files, slot)
  const has = mine.length > 0

  async function upload(picked: File[]) {
    if (picked.length === 0 || busy) return
    setBusy(true); setErr(null)
    const uploaded: LessonFile[] = []
    try {
      // Обновляем один раз в конце: `files` в замыкании — снимок пропса, и
      // обновление внутри цикла затирало бы предыдущие файлы пачки.
      for (const f of picked) uploaded.push(await uploadLessonFile(f))
      onChange(multiple
        ? { ...files, materials: [...(files.materials ?? []), ...uploaded] }
        : { ...files, [slot]: uploaded[0] })
    } catch (e2) {
      await Promise.all(uploaded.map(u => deleteLessonFile(u.path)))
      setErr(e2 instanceof LessonFileTooLargeError ? e2.message
        : (e2 as { message?: string })?.message || t('не удалось загрузить'))
    } finally {
      setBusy(false)
    }
  }

  function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    e.target.value = '' // чтобы тот же файл можно было выбрать повторно
    void upload(picked)
  }

  function addLink(file: LessonFile) {
    setErr(null)
    onChange(multiple
      ? { ...files, materials: [...(files.materials ?? []), file] }
      : { ...files, [slot]: file })
  }

  // Убираем файл только из урока: объект в бакете оставляем, иначе закрытая без
  // сохранения правка оставила бы ученику плитку, которая не скачивается.
  function remove(path: string) {
    if (multiple) {
      const rest = (files.materials ?? []).filter((f: LessonFile) => f.path !== path)
      const next = { ...files }
      if (rest.length) next.materials = rest; else delete next.materials
      onChange(next)
      return
    }
    const next = { ...files }
    delete next[slot]
    onChange(next)
  }

  return (
    <div
      style={{ position: 'relative' }}
      onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!busy) setDragOver(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false) }}
      onDrop={e => {
        e.preventDefault(); setDragOver(false)
        const dropped = Array.from(e.dataTransfer.files ?? [])
        if (dropped.length) void upload(multiple ? dropped : [dropped[0]])
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        onChange={handlePick}
        style={{ display: 'none' }}
      />
      <motion.button
        whileHover={busy ? undefined : { y: -2 }} whileTap={busy ? undefined : { scale: 0.99 }}
        onClick={() => !busy && inputRef.current?.click()}
        style={{
          ...tileBase(has || dragOver), cursor: busy ? 'progress' : 'pointer', opacity: busy ? 0.7 : 1,
          boxShadow: dragOver ? '0 0 0 3px rgba(74,222,128,0.18)' : tileBase(has || dragOver).boxShadow,
        }}
      >
        <div style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: has ? 'var(--color-green-soft)' : 'rgba(74,222,128,0.1)', color: 'var(--color-green-text)',
        }}>
          <Icon size={20} strokeWidth={1.9} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', lineHeight: 1.2 }}>{label}</p>
          <p style={{
            fontSize: 12, marginTop: 2,
            color: err ? 'var(--color-red-text)' : 'var(--color-text-3)',
            overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap',
          }}>
            {busy ? t('Загружаем…')
              : err ? err
              : dragOver ? t('Отпустите сюда')
              : has ? `${mine.length} ${mine.length === 1 ? t('файл') : t('файлов')}`
              : multiple ? t('Перетащите файлы') : t('Перетащите файл')}
          </p>
        </div>
        {!has && <Upload size={16} style={{ color: 'var(--color-text-4)', flexShrink: 0 }} />}
        {has && multiple && <Plus size={16} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />}
      </motion.button>

      {has && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {mine.map(f => (
            <div key={f.path} style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '6px 10px', borderRadius: 9, background: 'var(--color-bg)',
            }}>
              <div style={{
                width: 24, height: 24, borderRadius: 7, flexShrink: 0,
                background: 'var(--grad-green)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 10, fontWeight: 800, color: '#fff',
              }}>{isLinkFile(f) ? 'URL' : fileExt(f.name)}</div>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{f.name}</span>
              <span style={{ flexShrink: 0, fontSize: 10, color: 'var(--color-muted)' }}>{formatFileSize(f.size)}</span>
              <button data-hover="layer"
                onClick={e => { e.stopPropagation(); remove(f.path) }}
                style={{ width: 18, height: 18, borderRadius: 5, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {(multiple || !has) && !busy && <LessonLinkAttach onAdd={addLink} />}
    </div>
  )
}

// ─── Homework card ────────────────────────────────────────────────────────────

/**
 * Домашка занятия — та, что реально лежит у урока (`lessons.homework.hwTasks`),
 * а не выбор из списка.
 *
 * Раньше здесь был выпадающий список из десяти зашитых «шаблонов» («Гидролиз
 * солей — базовый», 8 заданий): заданий за ними не стояло, выбор никуда не
 * сохранялся, и ученику ничего не прилетало. Собирают домашку в «Домашках»
 * урока — туда и ведём.
 */
function HomeworkCard({
  hw, onOpen,
}: {
  hw: { basic: number; hard: number } | null
  onOpen: () => void
}) {
  const t = useT()
  const total = (hw?.basic ?? 0) + (hw?.hard ?? 0)

  return (
    <button data-hover="layer"
      onClick={onOpen}
      style={{
        display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4,
        padding: 16, borderRadius: 20, minHeight: 92, width: '100%', textAlign: 'left',
        background: 'var(--grad-green)', border: 'none',
        boxShadow: '0 12px 28px rgba(74,222,128,0.22)',
        cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <GraduationCap size={18} style={{ color: '#fff' }} />
        <span style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>{t('Домашка')}</span>
      </div>
      <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.9)' }}>
        {total === 0
          ? t('Заданий нет — собрать в курсе')
          : `${hw!.basic} ${t('базовых')} · ${hw!.hard} ${t('сложных')}`}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>
        {t('Открыть в курсе')} <ChevronRight size={14} />
      </span>
    </button>
  )
}

// ─── Timecode editor ───────────────────────────────────────────────────────────

type Timecode = ScheduleTimecode

function TimecodeEditor({ codes, onChange }: { codes: Timecode[]; onChange: (c: Timecode[]) => void }) {
  const t = useT()
  return (
    <div className="flex flex-col h-full" style={{
      borderRadius: 24, background: 'rgba(var(--glass-rgb), 0.96)',
      border: '1px solid var(--color-border-soft)', boxShadow: 'var(--shadow-2)',
      padding: 16, gap: 8, maxHeight: '54vh',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
        <ListVideo size={18} style={{ color: 'var(--color-green-text)' }} />
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Таймкоды')}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, overflowY: 'auto', scrollbarGutter: 'stable' }}>
        {codes.map((tc, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              value={tc.time}
              onChange={e => { const c = [...codes]; c[i] = { ...c[i], time: e.target.value }; onChange(c) }}
              placeholder="00:00"
              style={{ ...inputStyle, width: 60, padding: '8px 8px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
            />
            <input
              value={tc.label}
              onChange={e => { const c = [...codes]; c[i] = { ...c[i], label: e.target.value }; onChange(c) }}
              placeholder={t('Глава...')}
              style={{ ...inputStyle, flex: 1, padding: '8px 10px' }}
            />
            <button data-hover="layer"
              onClick={() => onChange(codes.filter((_, j) => j !== i))}
              style={{ width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-3)', flexShrink: 0 }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        {codes.length === 0 && (
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--color-text-4)', fontSize: 12 }}>
            {t('Добавьте главы видео')}
          </div>
        )}
      </div>
      <button data-hover="layer"
        onClick={() => onChange([...codes, { time: '', label: '' }])}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          padding: '8px 0', borderRadius: 11, border: '1.5px solid transparent',
          background: 'rgba(74,222,128,0.05)', cursor: 'pointer',
          fontSize: 13, fontWeight: 600, color: 'var(--color-green-text)', fontFamily: 'inherit',
        }}
      >
        <Plus size={14} /> <OpticalText as="iskra-button-label">{t('Таймкод')}</OpticalText>
      </button>
    </div>
  )
}

// ─── Video zone ────────────────────────────────────────────────────────────────

function VideoZone({ url, onChange }: { url: string; onChange: (u: string) => void }) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  if (url) {
    return (
      <div style={{
        position: 'relative', width: '100%', height: '54vh', borderRadius: 24, overflow: 'hidden',
        background: 'linear-gradient(135deg, #2A2A2C, #111113)',
        boxShadow: 'var(--shadow-4)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14,
      }}>
        <div style={{
          width: 64, height: 64, borderRadius: 18, background: 'rgba(255,255,255,0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Video size={28} style={{ color: '#fff' }} />
        </div>
        <div style={{ textAlign: 'center', padding: '0 20px' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#fff', marginBottom: 4 }}>{t('Запись прикреплена')}</div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', overflow: 'hidden', ...textFadeStyle, maxWidth: 360, whiteSpace: 'nowrap' }}>{url}</div>
        </div>
        <button data-hover="layer"
          onClick={() => onChange('')}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 11,
            border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.16)',
            color: '#fff', fontSize: 13, fontWeight: 600, fontFamily: 'inherit',
          }}
        >
          <X size={14} /> <OpticalText as="iskra-button-label">{t('Удалить')}</OpticalText>
        </button>
      </div>
    )
  }

  return (
    <div style={{
      width: '100%', height: '54vh', borderRadius: 24,
      border: '1.5px solid transparent', background: 'var(--color-bg-2)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24,
    }}>
      <div style={{
        width: 64, height: 64, borderRadius: 18, background: 'rgba(74,222,128,0.1)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Video size={28} style={{ color: 'var(--color-green-text)' }} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>{t('Добавьте запись урока')}</div>
        <div style={{ fontSize: 13, color: 'var(--color-text-3)' }}>{t('После созвона — вставьте ссылку RuTube, YouTube или свою (ONIX Stream и т.п.)')}</div>
      </div>

      {editing ? (
        <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 440 }}>
          <input
            autoFocus
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) { onChange(draft.trim()); setEditing(false) } }}
            placeholder="https://rutube.ru/video/..."
            style={{ ...inputStyle, flex: 1, background: 'var(--color-bg-input)' }}
          />
          <button data-hover="layer"
            onClick={() => { if (draft.trim()) { onChange(draft.trim()); setEditing(false) } }}
            style={{
              padding: '0 16px', borderRadius: 11, border: 'none', cursor: 'pointer',
              background: 'var(--grad-green)', color: '#fff',
              fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
            }}
          >
            <OpticalText as="iskra-button-label">{t('ОК')}</OpticalText>
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          <button data-hover="layer"
            onClick={() => setEditing(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 12,
              border: 'none', cursor: 'pointer', background: 'var(--grad-green)',
              color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit',
              boxShadow: '0 4px 14px rgba(74,222,128,0.3)',
            }}
          >
            <Link2 size={16} /> <OpticalText as="iskra-button-label">{t('Вставить ссылку')}</OpticalText>
          </button>
          <button data-hover="layer"
            onClick={() => onChange('https://rutube.ru/video/upload-' + Math.random().toString(36).slice(2, 8))}
            style={btn('M', 'secondary')}
          >
            <Upload size={16} /> <OpticalText as="iskra-button-label">{t('Загрузить файл')}</OpticalText>
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Left meta panel ───────────────────────────────────────────────────────────

type Recipient = { kind: 'group' | 'student'; id: string }

type Meta = {
  recipients: Recipient[]
  title: string
  lessonNumber: string
  date: string
  startTime: string
  endTime: string
  /** Новый урок: для кого (docs/analysis/lesson-formats-2026-12-17.md). У
   *  черновиков до 17.12 поля нет — считаем «1 на 1» не выбранным, см. formatOf. */
  format?: 'group' | 'individual' | 'stream'
  /** «Расписать до…»: повтор каждую неделю по выбранным дням до даты. */
  repeat?: boolean
  repeatDays?: number[]
  repeatUntil?: string
}

/** Формат нового урока: явный, иначе по уже выбранным получателям. */
function formatOf(meta: Meta): 'group' | 'individual' | 'stream' {
  if (meta.format) return meta.format
  return meta.recipients.some(r => r.kind === 'student') && !meta.recipients.some(r => r.kind === 'group') ? 'individual' : 'group'
}

const WEEKDAYS: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Пн' }, { id: 2, label: 'Вт' }, { id: 3, label: 'Ср' }, { id: 4, label: 'Чт' },
  { id: 5, label: 'Пт' }, { id: 6, label: 'Сб' }, { id: 7, label: 'Вс' },
]

// Resolve a recipient to display props (name, sub-label, icon/initials, color)
function resolveRecipient(r: Recipient, groups: Group[], students: Student[]) {
  if (r.kind === 'group') {
    const g = groups.find(x => x.id === r.id)
    return {
      name: g?.name ?? tGlobal('Группа'),
      sub: g ? `${g.level} · ${tc(g.subject)}` : '',
      subject: g?.subject,
      icon: g?.icon ?? '👥',
      initials: '',
      color: 'var(--color-green-text)',
    }
  }
  const s = students.find(x => x.id === r.id)
  const initials = (s ? tn(s.name) : '?').split(' ').map(p => p[0]).join('').slice(0, 2)
  const g = s ? groups.find(x => x.id === s.groupId) : undefined
  return {
    name: s ? tn(s.name) : tGlobal('Студент'),
    sub: g?.name ?? '',
    subject: g?.subject,
    icon: '',
    initials,
    color: 'var(--color-green-text)',
  }
}

// ─── Audience picker (multi group / student) ───────────────────────────────────

function AudiencePicker({
  recipients, onChange, only,
}: { recipients: Recipient[]; onChange: (r: Recipient[]) => void; only?: 'group' | 'student' }) {
  const t = useT()
  const { tc, tn } = useTc()
  const { groups } = useGroups()
  const students = useAllStudents()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  // Close the dropdown when clicking outside of it.
  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setQuery('') }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const has = (kind: 'group' | 'student', id: string) =>
    recipients.some(r => r.kind === kind && r.id === id)

  function add(kind: 'group' | 'student', id: string) {
    if (has(kind, id)) return
    onChange([...recipients, { kind, id }])
    setQuery('')
  }
  function remove(kind: 'group' | 'student', id: string) {
    onChange(recipients.filter(r => !(r.kind === kind && r.id === id)))
  }

  const q = query.trim().toLowerCase()
  // «Группа» — только обычные группы; «1 на 1» — только ученики, сначала те,
  // у кого карточка 1 на 1. Без фильтра (открытое занятие) — как раньше.
  const groupMatches = only === 'student' ? [] : groups.filter(g =>
    !has('group', g.id) && !(only === 'group' && g.isIndividual)
    && (!q || g.name.toLowerCase().includes(q) || g.subject.toLowerCase().includes(q)))
  const soloGroupIds = new Set(groups.filter(g => g.isIndividual).map(g => g.id))
  const studentMatches = only === 'group' ? [] : students.filter(s =>
    !has('student', s.id) && (!q || s.name.toLowerCase().includes(q)))
    .sort((a, b) => only === 'student' ? Number(soloGroupIds.has(b.groupId)) - Number(soloGroupIds.has(a.groupId)) : 0)

  return (
    <div ref={ref}>
      <Label>{t('Кому')}</Label>

      {/* Selected chips */}
      {recipients.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {recipients.map(r => {
            const d = resolveRecipient(r, groups, students)
            return (
              <div
                key={`${r.kind}-${r.id}`}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '4px 6px 4px 6px', borderRadius: 9,
                  background: r.kind === 'group' ? 'var(--color-green-soft)' : 'var(--color-green-soft)',
                  maxWidth: '100%',
                }}
              >
                <div style={{
                  width: 20, height: 20, borderRadius: 6, flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: r.kind === 'group' ? 'var(--color-surface)' : d.color,
                  fontSize: r.kind === 'group' ? 11 : 10, fontWeight: 800,
                  color: '#fff',
                }}>
                  {r.kind === 'group' ? <SubjectMark subject={d.subject} size={14} /> : d.initials}
                </div>
                <span style={{
                  fontSize: 12, fontWeight: 600,
                  color: r.kind === 'group' ? 'var(--color-green-text)' : 'var(--color-green-text)',
                  overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap',
                }}>
                  {d.name}
                </span>
                <button data-hover="layer"
                  onClick={() => remove(r.kind, r.id)}
                  style={{
                    width: 16, height: 16, borderRadius: 5, border: 'none', cursor: 'pointer',
                    background: 'rgba(0,0,0,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: r.kind === 'group' ? 'var(--color-green-text)' : 'var(--color-green-text)', flexShrink: 0,
                  }}
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Add button + dropdown */}
      <div style={{ position: 'relative' }}>
        <button data-hover="layer"
          onClick={() => setOpen(o => !o)}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, width: '100%',
            padding: '10px 12px', borderRadius: 11, cursor: 'pointer',
            border: '1.5px solid transparent',
            background: open ? 'rgba(74,222,128,0.08)' : 'rgba(74,222,128,0.04)',
            color: 'var(--color-green-text)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit',
          }}
        >
          <Plus size={14} strokeWidth={2.5} />
          <OpticalText as="iskra-button-label">{recipients.length > 0 ? t('Добавить ещё') : only === 'group' ? t('Выбрать группу') : only === 'student' ? t('Выбрать ученика') : t('Группа или ученик')}</OpticalText>
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              style={{
                position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
                background: 'var(--color-bg-input)', borderRadius: 14, zIndex: 200,
                boxShadow: 'var(--shadow-4)',
                border: '1px solid var(--color-border)', overflow: 'hidden',
              }}
            >
              {/* Search */}
              <div style={{ padding: 8, borderBottom: '1px solid var(--color-border-soft)' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-3)', pointerEvents: 'none' }} />
                  <input
                    autoFocus
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder={only === 'group' ? t('Поиск группы…') : only === 'student' ? t('Поиск ученика…') : t('Поиск группы или ученика…')}
                    style={{ ...inputStyle, paddingLeft: 30, paddingRight: query ? 30 : undefined }}
                  />
                  {query && (
                    <button data-hover="layer" onClick={() => setQuery('')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--color-text-3)', display: 'flex', alignItems: 'center' }}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Паддинг 8px по вертикали — ровно на вылет фейда (top/bottom: -8),
                  иначе градиент лёг бы на разделители шапки и футера. */}
              <div style={{ padding: '8px 10px 8px 6px' }}>
              <ScrollFade maxHeight={244} bg="var(--color-bg-input)" overlayScrollbar>
                {/* Groups */}
                {groupMatches.length > 0 && (
                  <>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: 0.4, padding: '6px 8px 4px' }}>{t('ГРУППЫ')}</div>
                    {groupMatches.map(g => (
                      <button
                        key={g.id}
                        onClick={() => add('group', g.id)}
                        style={pickerRow}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-bg-3)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        <div style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, background: 'var(--color-green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
                          <SubjectMark subject={g.subject} size={16} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{g.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>{g.level} · {tc(g.subject)}</div>
                        </div>
                        <Plus size={14} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                      </button>
                    ))}
                  </>
                )}

                {/* Students */}
                {studentMatches.length > 0 && (
                  <>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: 0.4, padding: '8px 8px 4px' }}>{t('УЧЕНИКИ')}</div>
                    {studentMatches.slice(0, 40).map(s => {
                      const initials = s.name.split(' ').map(p => p[0]).join('').slice(0, 2)
                      const g = groups.find(x => x.id === s.groupId)
                      return (
                        <button
                          key={s.id}
                          onClick={() => add('student', s.id)}
                          style={pickerRow}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-bg-3)')}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                        >
                          <div style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, background: 'var(--color-green-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: '#fff' }}>
                            {initials}
                          </div>
                          <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>{tn(s.name)}</div>
                            <div style={{ fontSize: 11, color: 'var(--color-text-3)' }}>{g?.name ?? ''}</div>
                          </div>
                          <Plus size={14} style={{ color: 'var(--color-green-text)', flexShrink: 0 }} />
                        </button>
                      )
                    })}
                  </>
                )}

                {groupMatches.length === 0 && studentMatches.length === 0 && (
                  <div style={{ padding: '20px 8px', textAlign: 'center', fontSize: 12, color: 'var(--color-text-3)' }}>
                    {t('Ничего не найдено')}
                  </div>
                )}
              </ScrollFade>
              </div>

              <div style={{ padding: 8, borderTop: '1px solid var(--color-border-soft)' }}>
                <button data-hover="layer"
                  onClick={() => { setOpen(false); setQuery('') }}
                  style={{
                    width: '100%', padding: '8px 0', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: 'var(--color-bg)', color: 'var(--color-muted)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit',
                  }}
                >
                  <OpticalText as="iskra-button-label">{t('Готово')}</OpticalText>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

const pickerRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%',
  padding: '8px 8px', borderRadius: 10, border: 'none', cursor: 'pointer',
  background: 'transparent', fontFamily: 'inherit', transition: 'background 0.15s',
}

function LeftPanel({ meta, onChange, isNew, onOpenStreams }: {
  meta: Meta; onChange: (p: Partial<Meta>) => void; isNew: boolean; onOpenStreams: () => void
}) {
  const t = useT()
  const format = formatOf(meta)
  const [showUntil, setShowUntil] = useState(false)
  const untilRef = useRef<HTMLDivElement>(null)
  const [showCal, setShowCal] = useState(false)
  const [showStartTime, setShowStartTime] = useState(false)
  const [showEndTime, setShowEndTime] = useState(false)
  const calRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (showCal && calRef.current && !calRef.current.contains(e.target as Node)) setShowCal(false)
      if (showStartTime && startRef.current && !startRef.current.contains(e.target as Node)) setShowStartTime(false)
      if (showEndTime && endRef.current && !endRef.current.contains(e.target as Node)) setShowEndTime(false)
      if (showUntil && untilRef.current && !untilRef.current.contains(e.target as Node)) setShowUntil(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [showCal, showStartTime, showEndTime, showUntil])

  const displayDate = meta.date || todayDotStr()
  const repeatDays = meta.repeatDays?.length ? meta.repeatDays : [isoWeekdayOfDot(displayDate) ?? 1]
  const repeatUntil = meta.repeatUntil || endOfMonthDot(displayDate)
  // Смена формата убирает получателей другого вида: группа и ученик 1 на 1
  // в одном уроке — это два разных урока в двух разных курсах.
  function setFormat(next: 'group' | 'individual' | 'stream') {
    const keep = next === 'group' ? 'group' : next === 'individual' ? 'student' : null
    onChange({ format: next, recipients: keep ? meta.recipients.filter(r => r.kind === keep) : [] })
  }

  return (
    <div style={{
      width: 240, flexShrink: 0,
      padding: 16, borderRadius: 18,
      background: 'rgba(var(--glass-rgb), 0.88)',
      backdropFilter: 'var(--blur-glass)',
      WebkitBackdropFilter: 'var(--blur-glass)',
      border: '1px solid var(--color-border-glass)',
      boxShadow: 'var(--shadow-sm-page)',
      display: 'flex', flexDirection: 'column', gap: 14,
      alignSelf: 'flex-start',
    }}>
      {isNew && (
        <div>
          <Label>{t('Для кого')}</Label>
          {/* Три плитки, а не сегмент: в панели 208 px подписи сегмента тонули в фейде. */}
          <div role="radiogroup" aria-label={t('Для кого')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {([['group', t('Группа')], ['individual', t('1 на 1')], ['stream', t('Поток')]] as const).map(([id, label]) => {
              const on = format === id
              return (
                <button key={id} type="button" role="radio" aria-checked={on} data-hover="layer"
                  onClick={() => setFormat(id)}
                  style={{
                    height: 34, padding: '0 4px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                    fontSize: 12, fontWeight: on ? 700 : 600, whiteSpace: 'nowrap',
                    background: on ? 'var(--color-green-soft)' : 'var(--color-bg-input)',
                    color: on ? 'var(--color-green-text)' : 'var(--color-text-3)',
                  }}>
                  <OpticalText as="iskra-button-label">{label}</OpticalText>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {isNew && format === 'stream' ? (
        // Поток идёт по готовой программе, ученики приходят по ссылке или из
        // Витрины: урок потока собирают в Конструкторе, а не по слоту здесь.
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-2)', margin: 0 }}>
            {t('Уроки потока собираются в Конструкторе: программа готова заранее, ученики приходят по ссылке или из Витрины.')}
          </p>
          <button type="button" data-hover="layer" onClick={onOpenStreams}
            style={btn('S', 'secondary', { alignSelf: 'flex-start' })}>
            <OpticalText as="iskra-button-label">{t('Открыть потоки')}</OpticalText> <ChevronRight size={14} />
          </button>
        </div>
      ) : (<>
      <AudiencePicker
        recipients={meta.recipients}
        onChange={r => onChange({ recipients: r })}
        only={isNew ? (format === 'group' ? 'group' : 'student') : undefined}
      />
      {isNew && format === 'individual' && (
        <div style={{ fontSize: 11, color: 'var(--color-text-4)', marginTop: -6, lineHeight: 1.4 }}>
          {t('Урок ляжет в папку ученика по предмету — ученик видит «Биология ЕГЭ», а не своё имя. Папки нет — создастся сама.')}
        </div>
      )}

      <div>
        <Label>{t('Название урока')}</Label>
        <input
          value={meta.title}
          onChange={e => onChange({ title: e.target.value })}
          placeholder={t('Например: Основные оксиды')}
          style={inputStyle}
        />
        <div style={{ fontSize: 11, color: 'var(--color-text-4)', marginTop: 4, lineHeight: 1.4 }}>
          {isNew ? t('Можно оставить пустым — будет «Урок N» по порядку в курсе') : t('Так занятие подписано в расписании и в журнале')}
        </div>
      </div>

      {/* Номер нового урока считает курс — по порядку уроков. */}
      {!isNew && (
        <div>
          <Label>{t('Номер занятия')}</Label>
          <input
            value={meta.lessonNumber}
            onChange={e => onChange({ lessonNumber: e.target.value })}
            placeholder="35"
            style={inputStyle}
          />
        </div>
      )}

      <div>
        <Label>{t('Дата')}</Label>
        <div ref={calRef} style={{ position: 'relative' }}>
          <button data-hover="layer"
            onClick={() => { setShowCal(v => !v); setShowStartTime(false); setShowEndTime(false) }}
            style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none', background: 'var(--color-bg-input)', paddingLeft: 12, textAlign: 'left' }}
          >
            <Calendar size={14} color="#9A9AA2" style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{displayDate}</span>
          </button>
          <AnimatePresence>
            {showCal && (
              <CalendarPickerLesson
                value={displayDate}
                onChange={v => { onChange({ date: v }); }}
                onClose={() => setShowCal(false)}
              />
            )}
          </AnimatePresence>
        </div>
      </div>

      <div>
        <Label>{t('Время')}</Label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div ref={startRef} style={{ position: 'relative', flex: 1 }}>
            <button data-hover="layer"
              onClick={() => { setShowStartTime(v => !v); setShowCal(false); setShowEndTime(false) }}
              style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none', background: 'var(--color-bg-input)', paddingLeft: 10, textAlign: 'left' }}
            >
              <Clock size={14} color="#9A9AA2" style={{ flexShrink: 0 }} />
              <span>{meta.startTime || '—'}</span>
            </button>
            <AnimatePresence>
              {showStartTime && (
                <TimePickerLesson
                  value={meta.startTime}
                  onChange={v => onChange({ startTime: v })}
                  onClose={() => setShowStartTime(false)}
                />
              )}
            </AnimatePresence>
          </div>
          <span style={{ color: 'var(--color-text-4)', fontSize: 14 }}>—</span>
          <div ref={endRef} style={{ position: 'relative', flex: 1 }}>
            <button data-hover="layer"
              onClick={() => { setShowEndTime(v => !v); setShowCal(false); setShowStartTime(false) }}
              style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none', background: 'var(--color-bg-input)', paddingLeft: 10, textAlign: 'left' }}
            >
              <Clock size={14} color="#9A9AA2" style={{ flexShrink: 0 }} />
              <span>{meta.endTime || '—'}</span>
            </button>
            <AnimatePresence>
              {showEndTime && (
                <TimePickerLesson
                  value={meta.endTime}
                  onChange={v => onChange({ endTime: v })}
                  onClose={() => setShowEndTime(false)}
                />
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {isNew && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{t('Повторять каждую неделю')}</span>
            <Switch checked={!!meta.repeat} onChange={v => onChange({ repeat: v })} label={t('Повторять каждую неделю')} size="S" />
          </div>
          {meta.repeat && (<>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
              {WEEKDAYS.map(d => {
                const on = repeatDays.includes(d.id)
                return (
                  <button key={d.id} type="button" data-hover="layer" aria-pressed={on}
                    onClick={() => {
                      const next = on ? repeatDays.filter(x => x !== d.id) : [...repeatDays, d.id].sort()
                      if (next.length) onChange({ repeatDays: next })
                    }}
                    style={{
                      height: 30, borderRadius: 9, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      fontSize: 12, fontWeight: 700,
                      background: on ? 'var(--color-green-soft)' : 'var(--color-bg-input)',
                      color: on ? 'var(--color-green-text)' : 'var(--color-text-3)',
                    }}>
                    {t(d.label)}
                  </button>
                )
              })}
            </div>
            <div>
              <Label>{t('До')}</Label>
              <div ref={untilRef} style={{ position: 'relative' }}>
                <button data-hover="layer"
                  onClick={() => setShowUntil(v => !v)}
                  style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none', background: 'var(--color-bg-input)', paddingLeft: 12, textAlign: 'left' }}
                >
                  <Calendar size={14} color="#9A9AA2" style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1 }}>{repeatUntil}</span>
                </button>
                <AnimatePresence>
                  {showUntil && (
                    <CalendarPickerLesson
                      value={repeatUntil}
                      onChange={v => onChange({ repeatUntil: v })}
                      onClose={() => setShowUntil(false)}
                    />
                  )}
                </AnimatePresence>
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-text-4)', marginTop: 4, lineHeight: 1.4 }}>
                {t('Уроки появятся в курсе и в календаре. Названия и содержимое — потом, у каждого урока.')}
              </div>
            </div>
          </>)}
        </div>
      )}
      </>)}
    </div>
  )
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export default function TeacherLessonEditorPage() {
  const t = useT()
  const { tc } = useTc()
  const setActivePage = useTeacher(s => s.setActivePage)
  const editingScheduleId = useTeacher(s => s.editingScheduleId)
  const openLessonEditor = useTeacher(s => s.openLessonEditor)
  // «Собрать урок» меняет строку расписания на месте — перечитываем её.
  const [reloadKey, setReloadKey] = useState(0)
  const [assembling, setAssembling] = useState(false)

  const [sourceGroupAllowed,setSourceGroupAllowed]=useState(false)
  const [source, setSource] = useState<ScheduleItem | null>(null)
  // uuid строки `lessons`, к которой привязано занятие расписания. Есть только
  // у занятий, порождённых уроком курса (schedule_lessons.lesson_id) — именно
  // туда сохраняется содержимое: видео, главы, описание, файлы. У занятия,
  // заведённого прямо здесь, такой строки нет, и содержимое сохранять некуда.
  const [lessonRowId, setLessonRowId] = useState<string | null>(null)
  // Занятию без lesson_id ищем урок в курсе его группы/ученика — кнопка ведёт
  // прямо туда. undefined — ещё ищем, null — курса с этим занятием нет.
  const [courseTarget, setCourseTarget] = useState<ScheduleCourseTarget | null | undefined>(undefined)
  /** Дата занятия из расписания (DD.MM.YYYY) — поле «Дата» стартует с сегодня,
   *  и без подстановки «Опубликовать» переносило чужое занятие на сегодня. */
  const [sourceDate, setSourceDate] = useState('')
  const [lessonHw, setLessonHw] = useState<{ basic: number; hard: number } | null>(null)
  // Левая панель прилипшая, а под рядом лежит нижний отступ страницы: без поля
  // она уезжала вверх на последних пикселях прокрутки (lib/useStickyLift).
  const metaRef = useRef<HTMLDivElement>(null)
  const metaLift = useStickyLift(metaRef)
  useEffect(() => {
    if (!editingScheduleId) { setSource(null); setLessonRowId(null); return }
    let active = true
    supabase
      .from('schedule_lessons')
      .select('*, groups(name, icon, color, color_soft, subject, is_individual)')
      .eq('id', editingScheduleId)
      .single()
      .then(({ data }) => {
        if (!active || !data) return
        setSourceGroupAllowed(data.groups?.is_individual===false)
        setLessonRowId(data.lesson_id ?? null)
        setCourseTarget(undefined)
        if (!data.lesson_id) {
          findScheduleCourseTarget({
            groupId: data.group_id ?? null, studentId: data.student_id ?? null,
            title: String(data.lesson_title ?? ''), lessonNumber: data.lesson_number ?? null,
          }).then(target => { if (active) setCourseTarget(target) }, () => { if (active) setCourseTarget(null) })
        }
        // date приходит как YYYY-MM-DD, поле редактора — DD.MM.YYYY.
        const iso = String(data.date ?? '').slice(0, 10).split('-')
        if (iso.length === 3) setSourceDate(`${iso[2]}.${iso[1]}.${iso[0]}`)
        setSource({
          id: String(data.id),
          groupId: data.group_id ?? null,
          studentId: data.student_id ?? null,
          groupName: data.groups?.name ?? '',
          icon: data.groups?.icon ?? '📚',
          time: (data.time_start ?? '').slice(0, 5),
          endTime: (data.time_end ?? '').slice(0, 5),
          topic: data.lesson_title ?? '',
          // schedule_lessons uses the same zero-based index as course lessons;
          // this editor asks teachers for the human-facing number (1, 2, 3…).
          lessonNumber: data.lesson_number == null ? 0 : data.lesson_number + 1,
          subject: data.subject ?? data.groups?.subject ?? '',
          status: 'upcoming' as const,
          studentCount: 0,
          color: data.groups?.color ?? 'var(--color-purple)',
          colorSoft: data.groups?.color_soft ?? '#E4D9FF',
        })
      })
    return () => { active = false }
  }, [editingScheduleId, reloadKey])

  const isNew = !source

  // Draft namespace scoped by the edited lesson so drafts don't leak between lessons.
  const draftNs = `lessoned.${editingScheduleId ?? 'new'}`
  // If a draft was restored, the Supabase load below must not clobber it.
  const hadMetaDraft = useRef(readDraft(`${draftNs}.meta`) !== null)

  const [meta, setMeta] = useState<Meta>(() => readDraft<Meta>(`${draftNs}.meta`) ?? {
    recipients: [],
    title: '',
    lessonNumber: '',
    date: todayDotStr(),
    startTime: '',
    endTime: '',
  })

  useEffect(() => {
    if (!source || hadMetaDraft.current) return
    setMeta(m => ({
      ...m,
      recipients: source.groupId
        ? [{ kind: 'group' as const, id: source.groupId }]
        : source.studentId
          ? [{ kind: 'student' as const, id: source.studentId }]
          : m.recipients,
      title: source.topic || m.title,
      lessonNumber: String(source.lessonNumber || '') || m.lessonNumber,
      date: sourceDate || m.date,
      startTime: source.time || m.startTime,
      endTime: source.endTime || m.endTime,
    }))
  }, [source, sourceDate])
  const [videoUrl, setVideoUrl] = usePersistentState(`${draftNs}.videoUrl`, '')
  const [timecodes, setTimecodes] = usePersistentState<Timecode[]>(`${draftNs}.timecodes`, [])
  const [files, setFiles] = usePersistentState<LessonFiles>(`${draftNs}.files`, {})
  const [description, setDescription] = usePersistentState(`${draftNs}.description`, '')
  const [published, setPublished] = useState(false)

  // Сторож ухода. До «Опубликовать» правки живут только в черновике вкладки:
  // меню, «назад» и закрытие вкладки молча их теряли.
  const editDirty = useRef(false)
  const revision = useRef(0)
  const publishing = useRef(false)
  const current = useRef(true)
  useEffect(() => {
    current.current = true
    return () => { current.current = false }
  }, [])
  useEffect(() => {
    const isDirty = () => editDirty.current && !publishedRef.current
    const warn = (e: BeforeUnloadEvent) => { if (isDirty()) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    setLeaveGuard(isDirty)
    return () => { window.removeEventListener('beforeunload', warn); setLeaveGuard(null) }
  }, [])
  const publishedRef = useRef(false)
  publishedRef.current = published
  const [publishErr, setPublishErr] = useState<{ tone: 'danger' | 'info'; text: string } | null>(null)

  // Содержимое привязанного урока — из `lessons`, а не из воздуха. Черновик
  // (несохранённая правка в этой вкладке) старше базы: он и был причиной, по
  // которой поля вообще переживали перезагрузку, — затирать его загрузкой нельзя.
  const intent = useRef(readDraft<ScheduleLessonIntent>(`${draftNs}.intent`))
  const [loaded, setLoaded] = useState<{
    id: string; shortId: string; stamp: string; materials: unknown; variants: unknown; publishedCodes: unknown; recording: string
  } | null>(null)
  // Файлы, которые убраны только здесь: у учеников они ещё есть (lib/lessonHeldFiles).
  const heldFiles = loaded ? heldLessonFiles(loaded.shortId, files, new Map([[loaded.shortId, loaded.materials]]), new Set()) : null
  // Главы записи убраны все, а у учеников они есть — та же схема, что у файлов.
  const heldTimecodes = !!loaded && timecodes.length === 0 && Array.isArray(loaded.publishedCodes) && loaded.publishedCodes.length > 0
  async function clearHeldTimecodes() {
    if (!loaded || !lessonRowId) return
    let patch: Record<string, unknown>
    try { patch = patchScheduleChapters([], loaded.variants, loaded.publishedCodes, loaded.recording.trim()) } catch (error) {
      setPublishErr({ tone: 'danger', text: t(error instanceof Error ? error.message : 'Проверьте содержимое урока.') })
      return
    }
    const result = await withExplicitClears(supabase.from('lessons').update(patch), [partClearPair(loaded.shortId, 'timecodes')])
      .eq('id', lessonRowId).eq('updated_at', loaded.stamp).select('updated_at, chapter_variants, timecodes').maybeSingle()
    if (result.error || !result.data?.updated_at) {
      setPublishErr({ tone: 'danger', text: t('Не удалось убрать главы у учеников. Обновите страницу и попробуйте ещё раз.') })
      return
    }
    setLoaded(previous => previous && { ...previous, stamp: result.data!.updated_at, variants: result.data!.chapter_variants, publishedCodes: result.data!.timecodes })
  }
  async function clearHeldFiles() {
    if (!loaded || !lessonRowId) return
    // Одно поле одного урока, с проверкой версии; прежняя строка — в iskra_history.
    const result = await withExplicitClears(supabase.from('lessons').update({ materials: {} }), [filesClearPair(loaded.shortId)])
      .eq('id', lessonRowId).eq('updated_at', loaded.stamp).select('updated_at, materials').maybeSingle()
    if (result.error || !result.data?.updated_at) {
      setPublishErr({ tone: 'danger', text: t('Не удалось убрать файлы у учеников. Обновите страницу и попробуйте ещё раз.') })
      return
    }
    setLoaded(previous => previous && { ...previous, stamp: result.data!.updated_at, materials: result.data!.materials })
  }
  const legacy = useRef({
    videoUrl: readDraft<string>(`${draftNs}.videoUrl`),
    timecodes: readDraft<Timecode[]>(`${draftNs}.timecodes`),
    files: readDraft<LessonFiles>(`${draftNs}.files`),
    description: readDraft<string>(`${draftNs}.description`),
  })
  useEffect(() => {
    if (!lessonRowId) { setLessonHw(null); return }
    let active = true
    supabase
      .from('lessons')
      .select('id, short_id, updated_at, youtube_url, timecodes, chapter_variants, description, materials, homework')
      .eq('id', lessonRowId)
      .single()
      .then(({ data }) => {
        if (!active || !data || data.id !== lessonRowId || !data.updated_at) return
        const variants = data.chapter_variants
        const server = {
          videoUrl: data.youtube_url ?? '',
          timecodes: readScheduleChapters(variants, data.timecodes, (data.youtube_url ?? '').trim()),
          files: parseLessonFiles(data.materials),
          description: data.description ?? '',
        }
        // Older builds stored their blank initial controls before the read completed.
        // Only a witnessed user edit authorizes a blank value. Retain nonempty
        // divergent old drafts for explicit review before writing them back.
        if (!intent.current) {
          const fields = (Object.keys(server) as (keyof typeof server)[]).filter(key => {
            const old = legacy.current[key]
            return old != null && Object.keys(old).length > 0 && JSON.stringify(old) !== JSON.stringify(server[key])
          })
          if (fields.length) {
            intent.current = { lessonId: lessonRowId, stamp: '', fields }
            writeDraft(`${draftNs}.intent`, intent.current)
          }
        }
        if (!intent.current?.fields.length) {
          intent.current = { lessonId: lessonRowId, stamp: data.updated_at, fields: [] }
          writeDraft(`${draftNs}.intent`, intent.current)
        }
        const keep = intent.current.fields
        if (!keep.includes('videoUrl')) setVideoUrl(server.videoUrl)
        if (!keep.includes('timecodes')) setTimecodes(server.timecodes)
        if (!keep.includes('description')) setDescription(server.description)
        if (!keep.includes('files')) setFiles(server.files)
        setLoaded({ id: lessonRowId, shortId: data.short_id, stamp: data.updated_at, materials: data.materials, variants, publishedCodes: data.timecodes, recording: server.videoUrl })
        const tasks = (data.homework as { hwTasks?: Array<{ isHard?: boolean }> } | null)?.hwTasks ?? []
        setLessonHw({
          basic: tasks.filter(x => !x.isHard).length,
          hard: tasks.filter(x => x.isHard).length,
        })
      })
    return () => { active = false }
  }, [lessonRowId])

  // Scroll-driven header dock — same logic as the student lesson/homework pages:
  // a single boolean threshold (scrollTop > 64) flips the rest-state header row
  // out and a fixed "docked twin" of glass pills in, while the page scrolls UP
  // under the shell's floating topbar + progressive-blur strip.
  const [docked, setDocked] = useState(false)

  const { groups } = useGroups()
  const allStudents = useAllStudents()

  const openCourseEditor = useTeacher(s => s.openCourseEditor)

  // «Домашка» и правка содержимого целиком — в курсе: открываем тот же урок в
  // Конструкторе, а не показываем здесь его копию.
  async function openInCourse() {
    if (!lessonRowId) return
    const ok = await openLessonInCourseEditor(lessonRowId, openCourseEditor)
    if (!ok) setActivePage('constructor')
  }

  function mark(field?: ScheduleLessonField) {
    editDirty.current = true
    setPublished(false)
    revision.current++
    if (!field || !loaded) return
    const previous = intent.current ?? { lessonId: loaded.id, stamp: loaded.stamp, fields: [] }
    intent.current = { ...previous, fields: [...new Set([...previous.fields, field])] }
    writeDraft(`${draftNs}.intent`, intent.current)
  }

  function updateMeta(p: Partial<Meta>) {
    mark('title' in p ? 'title' : undefined)
    hadMetaDraft.current = true
    setMeta(m => {
      const next = { ...m, ...p }
      writeDraft(`${draftNs}.meta`, next)
      return next
    })
  }

  async function handlePublish() {
    if (publishing.current) return
    publishing.current = true
    const started = revision.current
    try { await publish(started) } finally { publishing.current = false }
  }

  async function publish(started: number) {
    if (editingScheduleId && (source?.id !== editingScheduleId || !sourceDate || (lessonRowId && loaded?.id !== lessonRowId))) {
      setPublishErr({ tone: 'info', text: t('Дождитесь загрузки урока и попробуйте ещё раз.') })
      return
    }
    // Gate publish: needs an audience (кому/для кого) and a date + time.
    // Otherwise the teacher can still save it as a draft.
    if (!editingScheduleId && formatOf(meta) === 'stream') {
      setPublishErr({ tone: 'info', text: t('Уроки потока собираются в Конструкторе — откройте потоки слева.') })
      return
    }
    if (meta.recipients.length === 0) {
      setPublishErr({ tone: 'info', text: t('Выберите, кому назначить урок (группа или ученик) — иначе можно только сохранить черновик.') })
      return
    }
    if (!meta.date || !meta.startTime) {
      setPublishErr({ tone: 'info', text: t('Укажите дату и время урока — иначе можно только сохранить черновик.') })
      return
    }
    setPublishErr(null)
    const parts = meta.date.split('.')
    const isoDate = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : meta.date
    const groupRecipients = meta.recipients.filter(r => r.kind === 'group')

    // Содержимое занятия — в урок курса, из которого оно родилось. Раньше здесь
    // сохранялись только название, номер, дата и время: видео, главы, описание и
    // файлы жили в черновике браузера и при публикации пропадали.
    const pending = intent.current
    if (lessonRowId && loaded && pending?.fields.length) {
      if (pending.lessonId !== lessonRowId) {
        setPublishErr({ tone: 'danger', text: t('Черновик относится к другому уроку. Проверьте привязку в расписании.') })
        return
      }
      if (pending.stamp !== loaded.stamp) {
        const names: Record<ScheduleLessonField, string> = { title: t('Название'), videoUrl: t('Видео'), description: t('Описание'), timecodes: t('Таймкоды'), files: t('Материалы') }
        const confirmed = await confirmDialog({
          title: t('Черновик отличается от версии в базе'),
          message: t('Перенести в текущий урок поля из этой вкладки?') + ' ' + pending.fields.map(field => names[field]).join(', '),
          confirmLabel: t('Перенести правки'),
        })
        if (!confirmed || !current.current || revision.current !== started) return
      }
      const fields = pending.fields
      const patch: Record<string, unknown> = {}
      if (fields.includes('title') && plainTitle(meta.title)) patch.title = plainTitle(meta.title)
      if (fields.includes('videoUrl')) patch.youtube_url = videoUrl.trim() || null
      if (fields.includes('description')) patch.description = description.trim() || null
      try {
        // Все файлы убраны, а у учеников они есть: не стираем — это делает только
        // «Убрать у учеников» (lib/lessonHeldFiles, концепт Figma «Искра», стр. 23).
        if (fields.includes('files') && !heldFiles) patch.materials = patchScheduleMaterials(loaded.materials, parseLessonFiles(loaded.materials), files)
        if (fields.includes('timecodes') && !heldTimecodes) Object.assign(patch, patchScheduleChapters(timecodes, loaded.variants, loaded.publishedCodes, fields.includes('videoUrl') ? videoUrl.trim() : loaded.recording.trim()))
      } catch (error) {
        setPublishErr({ tone: 'danger', text: t(error instanceof Error ? error.message : 'Проверьте содержимое урока.') })
        return
      }
      if (Object.keys(patch).length) {
        // Поле стёрто правкой, засвидетельствованной в этой вкладке (intent), а версия
        // сверяется по updated_at — это намеренная очистка, а не незагруженное поле.
        const result = await withExplicitClears(supabase.from('lessons').update(patch), patchExplicitClears(loaded.shortId, patch)).eq('id', lessonRowId)
          .eq('updated_at', loaded.stamp).select('updated_at, materials, chapter_variants, timecodes, youtube_url').maybeSingle()
        if (!current.current) return
        if (result.error || !result.data?.updated_at) {
          setPublishErr({ tone: 'danger', text: t('Сохранение урока не подтверждено. Черновик остался в этой вкладке. Обновите страницу и сравните изменения.') })
          return
        }
        const stamp = result.data.updated_at
        setLoaded({ id: lessonRowId, shortId: loaded.shortId, stamp, materials: result.data.materials, variants: result.data.chapter_variants, publishedCodes: result.data.timecodes, recording: result.data.youtube_url ?? '' })
        if (intent.current) {
          intent.current = { ...intent.current, stamp, fields: revision.current === started ? [] : intent.current.fields }
          writeDraft(`${draftNs}.intent`, intent.current)
        }
      }
    }

    // Ошибки записи расписания раньше не проверялись: «Опубликован» и чистка
    // черновика шли при любом исходе. А урок только для ученика (без группы) не
    // вставлялся вовсе — строка расписания умеет быть и на ученика (0003).
    const scheduleBase = {
      lesson_title: meta.title,
      // The calendar renders schedule lesson numbers as number + 1, matching
      // the zero-based lesson_number convention used by course lessons.
      lesson_number: meta.lessonNumber ? Math.max(0, Number(meta.lessonNumber) - 1) : null,
      date: isoDate,
      time_start: meta.startTime || null,
      time_end: meta.endTime || null,
    }
    if (editingScheduleId) {
      // A move must update the course lesson, homework deadlines and audience
      // duplicates together. Writing date/time directly leaves the track behind.
      if (!source || !sourceDate) {
        setPublishErr({ tone: 'info', text: t('Дождитесь загрузки урока и попробуйте ещё раз.') })
        return
      }
      if (meta.date !== sourceDate || meta.startTime !== source.time) {
        try {
          await scheduleMove(editingScheduleId, isoDate, meta.startTime)
          setSourceDate(meta.date)
          setSource(previous => previous ? {
            ...previous, time: meta.startTime,
          } : previous)
        } catch (error) {
          console.error('[lesson-editor] schedule move failed', error)
          setPublishErr({ tone: 'danger', text: t('Не удалось сохранить дату и время урока — попробуйте ещё раз.') })
          return
        }
      }
      // Timing belongs to schedule_move; only editor metadata is written here.
      const updates: Record<string, unknown> = {}
      if (source.topic !== meta.title) updates.lesson_title = scheduleBase.lesson_title
      if (source.lessonNumber !== (Number(meta.lessonNumber) || 0)) updates.lesson_number = scheduleBase.lesson_number
      if ((source.endTime ?? '') !== meta.endTime) updates.time_end = scheduleBase.time_end
      if (Object.keys(updates).length) {
        let query = supabase.from('schedule_lessons').update(updates).eq('id', editingScheduleId)
        query = lessonRowId ? query.eq('lesson_id', lessonRowId) : query.is('lesson_id', null)
        const { data, error } = await query.select('id').maybeSingle()
        if (error || !data) {
          setPublishErr({ tone: 'danger', text: t('Не удалось сохранить изменения расписания. Проверьте текущую версию урока.') })
          return
        }
      }
    } else {
      // Новый урок — сразу урок курса с содержимым, а не голая строка
      // расписания: 1 на 1 ложится в папку ученика по предмету (создаётся
      // сама), группа — в курс группы. Каждому получателю — свой урок.
      const created: QuickAddResult[] = []
      const failed: string[] = []
      const failedRecipients: Recipient[] = []
      let folder = ''
      for (const r of meta.recipients) {
        const target = r.kind === 'group' ? { group: r.id } : { student: r.id }
        try {
          if (meta.repeat) {
            const days = meta.repeatDays?.length ? meta.repeatDays : [isoWeekdayOfDot(meta.date) ?? 1]
            const series = await addLessonSeries({
              ...target, weekdays: days, timeStart: meta.startTime, timeEnd: meta.endTime || null,
              from: isoDate, until: isoFromDot(meta.repeatUntil || endOfMonthDot(meta.date)),
            })
            created.push(...series.items)
            folder = series.course_title ?? folder
          } else {
            const one = await quickAddLesson({ ...target, date: isoDate, timeStart: meta.startTime, timeEnd: meta.endTime || null, title: meta.title })
            created.push(one)
            folder = one.course_title
          }
        } catch (error) {
          console.error('[lesson-editor] lesson quick add failed', error)
          failed.push(`${resolveRecipient(r, groups, allStudents).name}: ${t((error as Error).message)}`)
          failedRecipients.push(r)
        }
      }
      window.dispatchEvent(new Event('iskra:journal-changed'))
      if (failed.length) {
        // Повтор «Опубликовать» не должен второй раз создавать уроки тем, у кого
        // они уже есть: в форме остаются только получатели с ошибкой.
        if (created.length) setMeta(m => ({ ...m, recipients: failedRecipients }))
        setPublishErr({ tone: 'danger', text: (created.length ? t('Часть уроков создана. ') : '') + failed.join(' · ') })
        return
      }
      if (!current.current || revision.current !== started) return
      clearDrafts(`${draftNs}.`)
      setPublished(true)
      setPublishErr({ tone: 'info', text: created.length > 1
        ? t('Уроков создано: {n}. Открываю ближайший — наполните его.').replace('{n}', String(created.length))
        : t('Урок добавлен в «{course}». Добавьте запись, файлы и домашку.').replace('{course}', folder) })
      // Сразу на созданный урок: теперь у него есть содержимое (видео, файлы, ДЗ).
      const first = created.find(c => c.schedule_id)?.schedule_id
      if (first) {
        editDirty.current = false
        setTimeout(() => { if (current.current) openLessonEditor(first) }, 300)
      } else if (!created.length) {
        setPublishErr({ tone: 'info', text: t('Новых уроков нет: в эти дни и время уроки уже стоят.') })
      }
      return
    }

    window.dispatchEvent(new Event('iskra:journal-changed'))
    if (!current.current || revision.current !== started) return
    clearDrafts(`${draftNs}.`)
    setPublished(true)
    setTimeout(() => { if (current.current && revision.current === started) setActivePage('home') }, 1600)
  }

  // Shared glass recipe for the docked top-line pills — matched to the teacher
  // topbar so every floating surface reads as one consistent piece of glass.
  const dockGlass = {
    border: '1px solid var(--color-border-glass)',
    background: 'rgba(var(--glass-rgb), 0.86)',
    backdropFilter: 'var(--blur-glass)',
    WebkitBackdropFilter: 'var(--blur-glass)',
    boxShadow: 'var(--shadow-lg)',
  } as const


  return (
    // Single scroll container. The teacher shell wrapper sits 100px down (topbar
    // reservation); marginTop:-100 lifts the pane up to the viewport top so it
    // can scroll UNDER the floating topbar, and paddingTop:100 re-insets the
    // content below the topbar at rest — exactly the student lesson page recipe.
    // The wrapper's overflow:visible (set for this page) keeps the lifted top
    // from being clipped.
    <div
      onScroll={e => setDocked((e.currentTarget as HTMLElement).scrollTop > 64)}
      style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable', marginTop: -100, paddingTop: 100 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: '4px 32px 48px' }}>

        {/* ── Rest-state header row — in the scroll flow below the topbar; fades
            out as the page docks. Its docked twin (below) sits ON the topbar line. ── */}
        <motion.div
          style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
          animate={{ opacity: docked ? 0 : 1 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          <BackCircle onClick={() => setActivePage('home')} label="Назад" />

          <div style={{
            position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
            maxWidth: '44%', pointerEvents: 'none',
            fontSize: 18, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap', textAlign: 'center',
          }}>
            {isNew ? t('Новый урок') : t('Урок')}
            {meta.title && <span style={{ color: 'var(--color-text-3)', fontWeight: 500 }}> — {tc(meta.title)}</span>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
            {sourceGroupAllowed&&source?.id===editingScheduleId&&source?.groupId&&<TeacherChatAction context={{scheduleId:source.id,groupId:source.groupId,title:source.topic}}/>}
            <DraftPublishToggle published={published} onPublish={handlePublish}
              publishLabel={t('Опубликовать')} publishedLabel={t('Опубликован')} />
          </div>
        </motion.div>

        {/* ── Docked twin — fixed at the topbar line, escaping the scroll
            container's top padding so it sits ON the topbar row. Glass pills to
            match the topbar; fades / slides in on scroll. ── */}
        <div className="docked-pills-row" style={{ position: 'fixed', top: 30, left: 32, right: 32, zIndex: 80, pointerEvents: 'none' }}>
        <AnimatePresence>
          {docked && (
            <motion.div
              key="editor-dock"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, pointerEvents: 'none',
              }}
            >
              <BackCircle onClick={() => setActivePage('home')} label="Назад" />

              <div
                style={{
                  flexShrink: 1, minWidth: 0, maxWidth: 220, overflow: 'hidden',  whiteSpace: 'nowrap',
                  padding: '10px 16px', borderRadius: 999, ...dockGlass,
                  fontSize: 14, fontWeight: 700, color: 'var(--color-text)', pointerEvents: 'auto',
                }}
              >
              <span data-text-fade="1" style={{ display: 'block', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}>{tc(meta.title) || (isNew ? t('Новый урок') : t('Урок'))}</span>
            </div>

              <div style={{ flexGrow: 1, flexBasis: 0 }} />

              <DraftPublishToggle published={published} onPublish={handlePublish}
                publishLabel={t('Опубликовать')} publishedLabel={t('Опубликован')}
                style={{ ...dockGlass, pointerEvents: 'auto' }} />
            </motion.div>
          )}
        </AnimatePresence>
        </div>

        {/* ── Publish-blocked banner ── */}
        <AlertStack style={{ margin: '0 0 14px' }} items={[publishErr && { id: 'publish-err', tone: publishErr.tone, text: publishErr.text, onClose: () => setPublishErr(null) }]} />

        {/* ── Body ── */}
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>

          {/* Left meta panel — sticky so its fields stay visible while scrolling. */}
          <div ref={metaRef} style={{ ...metaLift, position: 'sticky', top: 20, flexShrink: 0 }}>
            <fieldset disabled={!!editingScheduleId && (!source || (!!lessonRowId && !loaded))} style={{ border: 0, padding: 0, margin: 0 }}><LeftPanel meta={meta} onChange={updateMeta} isNew={isNew}
              onOpenStreams={() => {
                // Урок потока здесь не создаётся — терять нечего, сторож ухода не нужен.
                editDirty.current = false
                clearDrafts(`${draftNs}.`)
                try { sessionStorage.setItem('iskra.constructor.format', 'stream') } catch { /* приватный режим */ }
                setActivePage('constructor')
              }} /></fieldset>
          </div>

          {/* Center */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* Содержимое — только у занятия, выросшего из урока курса: видео,
                главы, файлы и описание живут в строке `lessons`, и без неё их
                некуда сохранить. Занятие, заведённое прямо здесь, — это запись в
                расписании; вместо мёртвых полей показываем, где завести урок. */}
            {lessonRowId && !loaded ? <p>{t('Загрузка урока…')}</p> : lessonRowId ? (
              <>
                {/* Row 1: video + timecodes */}
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 320px', gap: 16, alignItems: 'stretch' }}>
                  <VideoZone url={videoUrl} onChange={value => { mark('videoUrl'); setVideoUrl(value) }} />
                  <TimecodeEditor codes={timecodes} onChange={value => { mark('timecodes'); setTimecodes(value) }} />
                </div>

                {/* Row 2: materials + homework */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14, alignItems: 'start' }}>
                  <UploadTile icon={NotebookPen} label={t('Рабочая тетрадь')} slot="workbook" files={files} onChange={value => { mark('files'); setFiles(value) }} />
                  <UploadTile icon={FileText} label={t('Конспект')} slot="notebook" files={files} onChange={value => { mark('files'); setFiles(value) }} />
                  <UploadTile icon={FolderOpen} label={t('Материалы')} slot="materials" files={files} onChange={value => { mark('files'); setFiles(value) }} />
                  <HomeworkCard hw={lessonHw} onOpen={openInCourse} />
                </div>

                {heldTimecodes && (
                  <Alert
                    tone="info"
                    title={t('Главы записи убраны только в редакторе.')}
                    text={<>
                      {t('Ученики пока видят прежнюю версию —')}{' '}
                      <button type="button" data-hover="layer" onClick={() => loaded && setTimecodes(readScheduleChapters(loaded.variants, loaded.publishedCodes, loaded.recording.trim()))}
                        style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--color-purple-text)', textDecoration: 'underline', cursor: 'pointer' }}>
                        {t('верните её')}
                      </button>.
                    </>}
                    action={{ label: t('Убрать у учеников'), onClick: () => { void clearHeldTimecodes() } }}
                  />
                )}

                {heldFiles && (
                  <Alert
                    tone="info"
                    title={t('Файлы убраны только в редакторе.')}
                    text={<>
                      {t('Ученики пока видят прежние — добавьте новые или')}{' '}
                      <button type="button" data-hover="layer" onClick={() => setFiles(structuredClone(heldFiles))}
                        style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'var(--color-purple-text)', textDecoration: 'underline', cursor: 'pointer' }}>
                        {t('верните прежние')}
                      </button>.
                    </>}
                    action={{ label: t('Убрать у учеников'), onClick: () => { void clearHeldFiles() } }}
                  />
                )}

                {/* Description */}
                <section style={{
                  display: 'flex', flexDirection: 'column', gap: 12,
                  padding: 24, borderRadius: 24,
                  background: 'rgba(var(--glass-rgb), 0.96)', border: '1px solid var(--color-border-soft)',
                  boxShadow: 'var(--shadow-2)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileText size={18} style={{ color: 'var(--color-green-text)' }} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Описание урока')}</span>
                  </div>
                  <textarea
                    value={description}
                    onChange={e => { mark('description'); setDescription(e.target.value) }}
                    placeholder={t('Краткое содержание урока, что разобрали, ключевые моменты...')}
                    rows={5}
                    style={{ ...inputStyle, resize: 'vertical', minHeight: 120, lineHeight: 1.6, background: 'var(--color-bg-input)' }}
                  />
                </section>
              </>
            ) : (
              <section style={{
                display: 'flex', flexDirection: 'column', gap: 10,
                padding: 24, borderRadius: 24,
                background: 'rgba(var(--glass-rgb), 0.96)',
                border: '1.5px solid transparent',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Video size={18} style={{ color: 'var(--color-text-3)' }} />
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Содержимое урока')}</span>
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-3)', margin: 0 }}>
                  {editingScheduleId
                    ? t('Урок не собран: в календаре есть время, но нет урока. «Собрать урок» добавит его в курс — появятся запись, файлы и домашка.')
                    : t('Выберите, для кого урок, дату и время и нажмите «Опубликовать» — урок появится в курсе и в календаре, а здесь откроются запись, файлы и домашка.')}
                </p>
                {courseTarget === null && (
                  <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-2)', margin: 0 }}>
                    {t('У занятия нет точной привязки к уроку. Выберите курс в Конструкторе.')}
                  </p>
                )}
                {courseTarget && !courseTarget.lessonShortId && (
                  <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-2)', margin: 0 }}>
                    {t('Для занятия найден курс. Выберите урок в курсе:')} «{tc(courseTarget.courseTitle)}»
                  </p>
                )}
                {editingScheduleId && source?.id === editingScheduleId && courseTarget !== undefined && !courseTarget?.lessonShortId && (
                  <button type="button" data-hover="layer" disabled={assembling}
                    onClick={async () => {
                      setAssembling(true)
                      try {
                        const res = await quickAddLesson({ schedule: editingScheduleId, course: courseTarget?.courseId ?? null })
                        window.dispatchEvent(new Event('iskra:journal-changed'))
                        setPublishErr({ tone: 'info', text: t('Урок собран в «{course}». Добавьте запись, файлы и домашку.').replace('{course}', res.course_title) })
                        setReloadKey(k => k + 1)
                      } catch (error) {
                        setPublishErr({ tone: 'danger', text: t((error as Error).message) })
                      } finally { setAssembling(false) }
                    }}
                    style={btn('M', 'primary', { alignSelf: 'flex-start' })}>
                    <Plus size={14} strokeWidth={2.5} />
                    <OpticalText as="iskra-button-label">{assembling ? t('Собираю…') : t('Собрать урок')}</OpticalText>
                  </button>
                )}
                {editingScheduleId && <button data-hover="layer"
                  disabled={courseTarget === undefined && !!editingScheduleId}
                  onClick={async () => {
                    if (courseTarget) {
                      const ok = await openCourseInEditor(courseTarget.courseId, courseTarget.lessonShortId, openCourseEditor)
                      if (ok) return
                    }
                    setActivePage('constructor')
                  }}
                  style={{
                    alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6,
                    padding: '10px 16px', borderRadius: 12, border: 'none', cursor: 'pointer',
                    background: 'var(--color-green-soft)', color: 'var(--color-green-text)',
                    fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                  }}
                >
                  <OpticalText as="iskra-button-label">{courseTarget?.lessonShortId ? t('Открыть урок в курсе') : courseTarget ? t('Открыть курс') : t('Открыть Конструктор')}</OpticalText> <ChevronRight size={14} />
                </button>}
              </section>
            )}

          </div>
        </div>
      </div>
    </div>
  )
}
