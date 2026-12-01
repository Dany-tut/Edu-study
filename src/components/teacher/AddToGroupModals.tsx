import OpticalText from '../OpticalText'
import { textFadeStyle } from '../../lib/textFades'
import { OverlayScrollArea } from './OverlayScroll'
import { useState, useMemo } from 'react'
import { ModalClose } from '../Modal'
import BackCircle from '../BackCircle'
import { motion } from 'framer-motion'
import { X, Search, Users, Check, User } from '../icons/appIcons'
import type { Group, Student } from '../../data/teacherMockData'
import TeacherSelect from './TeacherSelect'
import { useT, useTc } from '../../lib/i18n'
import { levelOptionsForSubject } from '../../lib/courseLevels'
import { addOwnLevel, levelOpts } from '../../lib/ownLevels'
import { btn, GRAD } from '../../lib/pillStyles'
import { Alert } from '../Alert'

// Identity a group-enrollment reuses. Any object carrying these fields works.
export type PersonLike = Pick<
  Student,
  'name' | 'phone' | 'telegramLink' | 'parentContact' | 'desiredScore' | 'paymentAmount' | 'email' | 'authUserId' | 'personId'
>

const overlay = {
  position: 'fixed' as const, inset: 0, zIndex: 1000,
  background: 'rgba(0,0,0,0.32)', backdropFilter: 'blur(4px)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}
const card = {
  background: 'var(--color-bg-input)', borderRadius: 24, padding: 24,
  width: 420, maxHeight: '80vh', display: 'flex', flexDirection: 'column' as const,
  boxShadow: 'var(--shadow-5)',
}
const searchBox = {
  display: 'flex', alignItems: 'center', gap: 8,
  background: 'var(--color-bg)', border: '1px solid var(--color-border-soft)',
  borderRadius: 12, padding: '10px 12px', marginBottom: 12,
}

function initials(name: string) {
  return name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

// ─── Множественный выбор в пикерах ─────────────────────────────────────────────
// Клик по строке не добавляет сразу, а отмечает её — как выбор учеников при
// создании ДЗ: аватар превращается в залитую плитку с белой галочкой, строка
// подкрашивается. Чекбоксов нет. Внизу «Выбрано N · Снять» и «Добавить · N» —
// добавляет всех отмеченных одним действием. Если часть не добавилась, окно не
// закрывается: добавленные уходят из списка, не добавленные остаются отмеченными
// с причиной под именем, кнопка становится «Повторить · N».
export type BatchFailure = { key: string; message: string }

function SelectRow({
  selected, color, tile, title, sub, error, busy, onToggle,
}: {
  selected: boolean
  color: string
  tile: React.ReactNode
  title: string
  sub: React.ReactNode
  error?: string
  busy: boolean
  onToggle: () => void
}) {
  const c = error ? 'var(--color-red-text)' : color
  return (
    <button
      type="button" disabled={busy} onClick={onToggle} aria-pressed={selected}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px',
        background: selected
          ? `linear-gradient(color-mix(in srgb, ${c} 13%, transparent), color-mix(in srgb, ${c} 13%, transparent)), var(--color-bg-4)`
          : 'var(--color-bg-4)',
        border: `1px solid ${selected ? 'transparent' : 'var(--color-border-medium)'}`,
        borderRadius: 14, cursor: busy ? 'wait' : 'pointer', textAlign: 'left', width: '100%',
        opacity: busy ? 0.6 : 1, transition: 'background 0.15s', fontFamily: 'inherit',
      }}
      onMouseEnter={e => { if (!busy && !selected) e.currentTarget.style.borderColor = color }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = selected ? 'transparent' : 'var(--color-border-medium)' }}
    >
      <div style={{
        width: 38, height: 38, borderRadius: 11, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        ...(selected ? { background: c, color: '#fff' } : {}),
      }}>
        {selected ? <Check size={18} strokeWidth={2.6} aria-hidden /> : tile}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
          {title}
        </div>
        <div style={{ fontSize: 11, color: error ? 'var(--color-red-text)' : 'var(--color-muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
          {error ?? sub}
        </div>
      </div>
    </button>
  )
}

// Общая логика выбора: отмеченные ключи, добавленные за сеанс, ошибки по строкам.
function useBatchPick(onAdd: (keys: string[]) => Promise<BatchFailure[]>) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [errors, setErrors] = useState<Map<string, string>>(new Map())
  const [running, setRunning] = useState(false)
  const [summary, setSummary] = useState('')
  function toggle(key: string) {
    setSelected(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n })
  }
  async function run(t: (s: string) => string) {
    const keys = [...selected]
    if (!keys.length || running) return
    setRunning(true)
    let failures: BatchFailure[]
    try { failures = await onAdd(keys) }
    catch (e) { failures = keys.map(key => ({ key, message: (e as { message?: string })?.message || t('Не удалось назначить группу') })) }
    setRunning(false)
    if (!failures.length) return  // родитель закрыл окно
    const failed = new Set(failures.map(f => f.key))
    const ok = keys.filter(k => !failed.has(k))
    setAdded(prev => new Set([...prev, ...ok]))
    setSelected(failed)
    setErrors(new Map(failures.map(f => [f.key, f.message])))
    setSummary(`${t('Добавлено')} ${ok.length} ${t('из')} ${keys.length}. ${t('Не добавленные остались отмеченными — можно повторить.')}`)
  }
  return { selected, setSelected, added, errors, running, summary, toggle, run }
}

function PickerFooter({ count, running, retry, onClear, onAdd }: {
  count: number; running: boolean; retry: boolean; onClear: () => void; onAdd: () => void
}) {
  const t = useT()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, paddingTop: 14 }}>
      {count > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap' }}>{t('Выбрано')} {count}</span>
          <button type="button" data-hover="layer" onClick={onClear} disabled={running}
            style={{ border: 'none', background: 'transparent', padding: '4px 2px', fontSize: 13, fontWeight: 600, color: 'var(--color-purple-text)', cursor: 'pointer', fontFamily: 'inherit' }}>
            {t('Снять')}
          </button>
        </div>
      ) : (
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-3)' }}>{t('Отметьте одного или нескольких')}</span>
      )}
      <div style={{ flex: 1 }} />
      <button type="button" data-hover="layer" onClick={onAdd} disabled={!count || running}
        style={btn('M', 'primary', { minHeight: 44, opacity: count ? 1 : 0.45, cursor: count && !running ? 'pointer' : 'not-allowed' })}>
        <OpticalText as="iskra-button-label">
          {running ? t('Добавляем…') : `${retry ? t('Повторить') : t('Добавить')}${count ? ` · ${count}` : ''}`}
        </OpticalText>
      </button>
    </div>
  )
}

function SelectAllLine({ label, allOn, onToggleAll }: { label: string; allOn: boolean; onToggleAll: () => void }) {
  const t = useT()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px 10px 12px' }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-muted)' }}>{label}</span>
      <div style={{ flex: 1 }} />
      <button type="button" data-hover="layer" onClick={onToggleAll}
        style={{ border: 'none', background: 'transparent', padding: '2px 4px', fontSize: 12, fontWeight: 600, color: 'var(--color-purple-text)', cursor: 'pointer', fontFamily: 'inherit' }}>
        {allOn ? t('Снять всех') : t('Выбрать всех')}
      </button>
    </div>
  )
}

// ─── Pick EXISTING people to enroll into `targetGroup` ─────────────────────────
// `people` should already be deduplicated per person (one entry per human).
export function PickStudentModal({
  targetGroup, people, existingKeys, onAdd, onClose,
}: {
  targetGroup: Group
  people: { key: string; person: PersonLike; subjects: string[]; registered: boolean }[]
  existingKeys: Set<string>
  /** Добавляет отмеченных; возвращает не добавленных. Пустой ответ — родитель закрывает окно. */
  onAdd: (picked: { key: string; person: PersonLike }[]) => Promise<BatchFailure[]>
  onClose: () => void
}) {
  const t = useT()
  const { tc, tn } = useTc()
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const pick = useBatchPick(keys => onAdd(keys.flatMap(k => {
    const p = people.find(x => x.key === k)
    return p ? [{ key: k, person: p.person }] : []
  })))
  const available = useMemo(
    () => people.filter(p => !existingKeys.has(p.key) && !pick.added.has(p.key)),
    [people, existingKeys, pick.added],
  )
  const list = useMemo(
    () => available.filter(p => !query || p.person.name.toLowerCase().includes(query)),
    [available, query],
  )
  const allOn = list.length > 0 && list.every(p => pick.selected.has(p.key))
  return (
    <div style={overlay} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()} className="journal-person-dialog" style={card}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{t('Добавить учеников')}</span>
          <ModalClose onClose={onClose} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 14 }}>
          {t('в группу')} <b style={{ color: targetGroup.color }}>{targetGroup.name}</b> {t('— существующие ученики сохранят свой логин')}
        </div>
        {pick.summary && <div style={{ marginBottom: 12 }}><Alert tone="danger" text={pick.summary} /></div>}

        <div style={searchBox}>
          <Search size={16} style={{ color: 'var(--color-text-3)' }} />
          <input
            autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Поиск по имени…')}
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--color-text)' }}
          />
        </div>
        {list.length > 1 && (
          <SelectAllLine
            label={`${query ? t('Все найденные') : t('Все')} · ${list.length}`} allOn={allOn}
            onToggleAll={() => pick.setSelected(prev => {
              const n = new Set(prev)
              for (const p of list) { if (allOn) n.delete(p.key); else n.add(p.key) }
              return n
            })}
          />
        )}

        <OverlayScrollArea showScrollbar={false} style={{minHeight:60}} scrollStyle={{display:'flex',flexDirection:'column',gap:6}}>
          {list.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--color-text-3)', textAlign: 'center', padding: '24px 0' }}>
              {available.length === 0 ? t('Нет учеников') : t('Никого не нашлось')}
            </div>
          )}
          {list.map(({ key, person, subjects, registered }) => (
            <SelectRow
              key={key} selected={pick.selected.has(key)} color={targetGroup.color} busy={pick.running}
              onToggle={() => pick.toggle(key)} error={pick.errors.get(key)}
              title={tn(person.name)}
              sub={<>{subjects.length ? subjects.map(s => tc(s)).join(' · ') : t('Без предметов')}{registered ? t(' · есть аккаунт') : t(' · не зарегистрирован')}</>}
              tile={<div style={{
                width: 38, height: 38, borderRadius: 11,
                background: `linear-gradient(135deg, ${targetGroup.color}, ${targetGroup.color}cc)`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 800, color: '#fff',
              }}>{initials(tn(person.name))}</div>}
            />
          ))}
        </OverlayScrollArea>
        <PickerFooter count={pick.selected.size} running={pick.running} retry={pick.errors.size > 0}
          onClear={() => pick.setSelected(new Set())} onAdd={() => void pick.run(t)} />
      </motion.div>
    </div>
  )
}

// ─── Pick regular GROUPS to enroll `studentName` into (from the student card) ──
export function PickGroupModal({
  studentName, groups, memberGroupIds, onAdd, onClose,
}: {
  studentName: string
  groups: Group[]
  memberGroupIds: Set<string>
  /** Добавляет в отмеченные группы; возвращает не добавленные (key = id группы). */
  onAdd: (groupIds: string[]) => Promise<BatchFailure[]>
  onClose: () => void
}) {
  const t = useT()
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const pick = useBatchPick(onAdd)
  const available = useMemo(
    () => groups.filter(g => !memberGroupIds.has(g.id) && !pick.added.has(g.id)),
    [groups, memberGroupIds, pick.added],
  )
  const list = useMemo(
    () => available.filter(g => !query || g.name.toLowerCase().includes(query)),
    [available, query],
  )
  const allOn = list.length > 0 && list.every(g => pick.selected.has(g.id))
  return (
    <div style={overlay} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()} className="journal-person-dialog" style={card}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{t('Добавить в группы')}</span>
          <ModalClose onClose={onClose} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 14 }}>
          <b>{studentName}</b> {t('сохранит свой логин и увидит курсы выбранных групп')}
        </div>
        {pick.summary && <div style={{ marginBottom: 12 }}><Alert tone="danger" text={pick.summary} /></div>}

        <div style={searchBox}>
          <Search size={16} style={{ color: 'var(--color-text-3)' }} />
          <input
            autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Поиск группы…')}
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--color-text)' }}
          />
        </div>
        {list.length > 1 && (
          <SelectAllLine
            label={`${query ? t('Все найденные') : t('Все группы')} · ${list.length}`} allOn={allOn}
            onToggleAll={() => pick.setSelected(prev => {
              const n = new Set(prev)
              for (const g of list) { if (allOn) n.delete(g.id); else n.add(g.id) }
              return n
            })}
          />
        )}

        <OverlayScrollArea showScrollbar={false} style={{minHeight:60}} scrollStyle={{display:'flex',flexDirection:'column',gap:6}}>
          {list.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--color-text-3)', textAlign: 'center', padding: '24px 0' }}>
              {groups.length === 0 ? t('Нет групп') : available.length === 0 ? t('Уже во всех группах') : t('Ничего не нашлось')}
            </div>
          )}
          {list.map(g => (
            <SelectRow
              key={g.id} selected={pick.selected.has(g.id)} color={g.color} busy={pick.running}
              onToggle={() => pick.toggle(g.id)} error={pick.errors.get(g.id)}
              title={g.name}
              sub={<>{g.level} · {g.studentCount} {t('студ.')}</>}
              tile={<div style={{
                width: 38, height: 38, borderRadius: 11, boxSizing: 'border-box',
                background: `${g.color}22`, border: `1px solid ${g.color}44`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: g.color,
              }}><Users size={18} /></div>}
            />
          ))}
        </OverlayScrollArea>
        <PickerFooter count={pick.selected.size} running={pick.running} retry={pick.errors.size > 0}
          onClear={() => pick.setSelected(new Set())} onAdd={() => void pick.run(t)} />
      </motion.div>
    </div>
  )
}

// ─── Create a NEW 1:1 card for an EXISTING person ──────────────────────────────
// Pick an existing human → choose subject/level → a fresh individual group card
// is created that REUSES their account (no new person, no re-registration).
// A registered person reaches the card by their existing login (no invite link);
// an unregistered one still gets a fresh invite link to activate it.
const selectTrigger = {
  background: 'var(--color-bg)', border: '1px solid var(--color-border-soft)',
  borderRadius: 12, padding: '10px 12px', fontSize: 13,
}
export function AddExistingIndividualModal({
  people, subjectOptions, onCreate, onClose,
}: {
  people: { key: string; person: PersonLike; subjects: string[]; registered: boolean }[]
  subjectOptions: string[]
  onCreate: (person: PersonLike, subject: string, level: string) => Promise<{ inviteToken: string | null; registered: boolean }>
  onClose: () => void
}) {
  const t = useT()
  const { tc, tn } = useTc()
  const [step, setStep] = useState<'pick' | 'subject' | 'result'>('pick')
  const [picked, setPicked] = useState<{ person: PersonLike; registered: boolean } | null>(null)
  const [subject, setSubject] = useState('')
  const [level, setLevel] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ inviteToken: string | null; registered: boolean } | null>(null)
  const [copied, setCopied] = useState(false)
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const list = useMemo(
    () => people.filter(p => !query || p.person.name.toLowerCase().includes(query)),
    [people, query],
  )
  const inviteLink = result?.inviteToken
    ? `${window.location.origin}${window.location.pathname}#/join?token=${result.inviteToken}`
    : null

  async function create() {
    if (!picked || !subject.trim() || busy) return
    setBusy(true)
    const res = await onCreate(picked.person, subject.trim(), level.trim())
    setBusy(false)
    setResult(res)
    setStep('result')
  }
  async function copy() {
    if (!inviteLink) return
    try { await navigator.clipboard.writeText(inviteLink); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* ignore */ }
  }

  return (
    <div style={overlay} onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.22 }}
        onClick={e => e.stopPropagation()} className="journal-person-dialog" style={card}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            {step === 'subject' && (
              <BackCircle onClick={() => setStep('pick')} style={{ width: 32, height: 32 }} />
            )}
            {step === 'result' ? t('Карточка 1:1 создана') : t('Существующий ученик → 1:1')}
          </span>
          <ModalClose onClose={onClose} />
        </div>

        {step === 'pick' && (
          <>
            <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 14 }}>
              {t('выберите человека — новая карточка переиспользует его аккаунт')}
            </div>
            <div style={searchBox}>
              <Search size={16} style={{ color: 'var(--color-text-3)' }} />
              <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Поиск по имени…')}
                style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--color-text)' }} />
            </div>
            <OverlayScrollArea showScrollbar={false} style={{minHeight:60}} scrollStyle={{display:'flex',flexDirection:'column',gap:6}}>
              {list.length === 0 && (
                <div style={{ fontSize: 13, color: 'var(--color-text-3)', textAlign: 'center', padding: '24px 0' }}>
                  {people.length === 0 ? t('Нет учеников') : t('Никого не нашлось')}
                </div>
              )}
              {list.map(({ key, person, subjects, registered }) => (
                <button key={key} onClick={() => { setPicked({ person, registered }); setStep('subject') }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px',
                    background: 'var(--color-bg-4)', border: '1px solid var(--color-border-medium)',
                    borderRadius: 14, cursor: 'pointer', textAlign: 'left', width: '100%',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--color-accent)' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--color-border-medium)' }}
                >
                  <div style={{
                    width: 38, height: 38, borderRadius: 11, flexShrink: 0,
                    background: 'linear-gradient(135deg, var(--color-accent), var(--color-purple))',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: '#fff',
                  }}>{initials(tn(person.name))}</div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>{tn(person.name)}</div>
                    <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }}>
                      {subjects.length ? subjects.map(s => tc(s)).join(' · ') : t('Без предметов')}{registered ? t(' · есть аккаунт') : t(' · не зарегистрирован')}
                    </div>
                  </div>
                </button>
              ))}
            </OverlayScrollArea>
          </>
        )}

        {step === 'subject' && picked && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--color-bg-4)', borderRadius: 12 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: 'linear-gradient(135deg, var(--color-accent), var(--color-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: '#fff' }}>{initials(picked.person.name)}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{tn(picked.person.name)}</div>
                <div style={{ fontSize: 11, color: 'var(--color-muted)' }}>{picked.registered ? t('есть аккаунт — логин сохранится') : t('не зарегистрирован — дадим ссылку')}</div>
              </div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-3)' }}>{t('Направление 1:1')}</div>
            {/* Уровни зависят от предмета: языкам — CEFR и их родная шкала,
                школьным предметам — ЕГЭ/ОГЭ/… */}
            <TeacherSelect
              value={subject}
              onChange={v => {
                setSubject(v)
                if (level && !levelOptionsForSubject(v).includes(level)) setLevel('')
              }}
              placeholder={t('Предмет')}
              options={subjectOptions}
              triggerStyle={selectTrigger}
            />
            <TeacherSelect value={level} onChange={setLevel} placeholder={t('Уровень')} options={levelOpts(subject, level)} onAddOption={l => addOwnLevel(subject, l)} addLabel={t('Свой уровень')} addPlaceholder={t('Например, «Практикующий бухгалтер»')} triggerStyle={selectTrigger} />
            <button data-hover="layer" onClick={create} disabled={!subject.trim() || busy}
              style={{ height: 48, marginTop: 4, width: '100%', padding: '0 22px', background: 'var(--grad-purple)', opacity: subject.trim() ? 1 : 0.45, color: '#fff', fontWeight: 700, fontSize: 15, border: 'none', borderRadius: 14, cursor: subject.trim() && !busy ? 'pointer' : 'not-allowed' }}>
              <OpticalText as="iskra-button-label">{busy ? t('Создаём…') : t('Создать карточку 1:1')}</OpticalText>
            </button>
          </div>
        )}

        {step === 'result' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {result?.registered || !inviteLink ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--color-green-soft)', borderRadius: 14, padding: '14px 16px' }}>
                <User size={18} color="var(--color-green-text)" />
                <div style={{ fontSize: 13, color: 'var(--color-text)' }}>{t('Готово — ученик увидит карточку по своему логину.')}</div>
              </div>
            ) : (
              <>
                <div style={{ background: 'var(--color-bg-4)', borderRadius: 14, padding: '14px 16px' }}>
                  <div style={{ fontSize: 12, color: 'var(--color-muted)', marginBottom: 6, fontWeight: 600 }}>{t('ССЫЛКА ДЛЯ РЕГИСТРАЦИИ')}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text)', wordBreak: 'break-all', lineHeight: 1.5 }}>{inviteLink}</div>
                </div>
                {/* Кнопка по шкале btn L (48): иконка и подпись в одном flex-ряду,
                    подпись приподнята до оптического центра (−0.04em у таблеток с иконкой). */}
                <button data-hover="layer" onClick={copy} style={btn('L', 'primary', { background: copied ? GRAD.green : GRAD.purple, transition: 'background 0.22s' })}>
                  {copied && <Check size={16} strokeWidth={2.5} aria-hidden style={{ flexShrink: 0 }} />}
                  <OpticalText as="iskra-button-label">{copied ? t('Скопировано') : t('Скопировать ссылку')}</OpticalText>
                </button>
              </>
            )}
            <button data-hover="layer" onClick={onClose} style={{ width: '100%', padding: '10px 0', background: 'transparent', color: 'var(--color-muted)', fontWeight: 600, fontSize: 14, border: 'none', cursor: 'pointer' }}><OpticalText as="iskra-button-label">{t('Закрыть')}</OpticalText></button>
          </div>
        )}
      </motion.div>
    </div>
  )
}
