import OpticalText from '../../OpticalText'
import { textFadeStyle } from '../../../lib/textFades'
import { SubjectMark } from '../../icons/SubjectMark'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil } from '../../icons/appIcons'
import Modal from '../../Modal'
import DateTimeField from '../../DateTimeField'
import { wallDateTimeInTz } from '../../../lib/teacherTz'
import { CheckboxMark } from '../../Checkbox'
import { btn } from '../../../lib/pillStyles'
import { useGroups, useAllStudents } from '../../../lib/useGroups'
import { studentPeople } from '../../../lib/studentPersonRoster'
import TeacherSelect from '../TeacherSelect'
import FloatField from '../../FloatField'
import { Alert } from '../../Alert'
import { OverlayScrollArea } from '../OverlayScroll'
import { useLang, useT, type Lang } from '../../../lib/i18n'
import { fetchGroupUpcoming, type SchedItem } from '../../../lib/teacherSchedule'
import { CALENDAR_BACKDROP } from './calendarMotion'

/*
 * «+» в расписании (ПК): быстро поставить занятие на выбранный день, не уходя в
 * другой. Выбираешь группу → урок, который уже стоит в расписании (переедет
 * сюда, без дубля — решение Дани 30.10.2026), или «Своё название» для разового.
 * Мобильный UI рисуем отдельно.
 */

const formatDay = (day: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ru-RU', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
}).format(new Date(`${day}T12:00:00Z`))

const toIso = (day: string, time: string) => {
  const [h, m] = (time || '12:00').split(':').map(Number)
  const [y, mo, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, d, h, m) - 3 * 3600_000).toISOString()
}
const fromIso = (iso: string) => wallDateTimeInTz(iso, 'Europe/Moscow')

export default function QuickAddLesson({ day, onClose, onMove, onAdd, onAddStudent }: {
  day: string
  onClose: () => void
  onMove: (lessonId: string, date: string, time: string, notify: boolean) => void
  onAddStudent: (studentId: string, subject: string, title: string, date: string, time: string, notify: boolean) => Promise<void>
  onAdd: (groupId: string, title: string, date: string, time: string, notify: boolean) => void
}) {
  const t = useT()
  const lang = useLang(s => s.lang)
  const dayShort = (date: string) => formatDay(date, lang)
  const { groups } = useGroups()
  const students = useAllStudents()
  const people = useMemo(() => studentPeople(students, groups), [students, groups])
  const [recipient, setRecipient] = useState('')
  const [subject, setSubject] = useState('')
  const groupId = recipient.startsWith('group:') ? recipient.slice(6) : null
  const person = people.find(item => item.key === recipient)
  const direction = person?.directions.find(item => item.subject === subject)
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const [saveError, setSaveError] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [upcoming, setUpcoming] = useState<SchedItem[] | null>(null)
  const [picked, setPicked] = useState<string | 'custom' | null>(null)
  const [customTitle, setCustomTitle] = useState('')
  const [when, setWhen] = useState(() => toIso(day, '16:00'))
  const [notify, setNotify] = useState(true)



  // Every response belongs to its recipient AND subject; ignore a late A after B.
  const queryGroup = groupId ?? (direction?.group?.isIndividual ? direction.group.id : null)
  const queryStudent = direction?.student.id
  useEffect(() => {
    setUpcoming(null); setPicked(null); setLoadError(false)
    if (!queryGroup && !queryStudent) return
    let alive = true
    fetchGroupUpcoming(queryGroup, queryStudent, person ? subject : undefined)
      .then(list => { if (alive) { setUpcoming(list); if (!list.length) setPicked('custom') } })
      .catch(() => { if (alive) { setUpcoming([]); setLoadError(true); setPicked('custom') } })
    return () => { alive = false }
  }, [queryGroup, queryStudent, subject, recipient])

  const target = fromIso(when)
  const pickedItem = useMemo(
    () => (picked && picked !== 'custom' ? (upcoming ?? []).find(u => u.id === picked) ?? null : null),
    [picked, upcoming],
  )
  // Выбрали урок с другого дня → при выборе подставим его время.
  const chooseLesson = (u: SchedItem) => {
    setPicked(u.id)
    if (u.time) setWhen(toIso(target.day, u.time))
  }

  const canSubmit = !!(groupId || direction) && !saving && (picked === 'custom' ? customTitle.trim().length > 0 : !!pickedItem)
  const submit = async () => {
    if (!canSubmit || submitting.current) return
    submitting.current = true
    setSaving(true); setSaveError('')
    try {
      if (picked === 'custom' && person && direction) await onAddStudent(direction.student.id, subject, customTitle.trim(), target.day, target.time, notify)
      else if (picked === 'custom' && groupId) await onAdd(groupId, customTitle.trim(), target.day, target.time, notify)
      else if (pickedItem) await onMove(pickedItem.id, target.day, target.time, notify)
    } catch { setSaveError(t('Не удалось назначить занятие — попробуйте ещё раз.')) }
    finally { submitting.current = false; setSaving(false) }
  }

  const movesFromOtherDay = pickedItem && pickedItem.date !== target.day
  const cta = picked === 'custom' ? t('Добавить') : movesFromOtherDay ? t('Перенести сюда') : t('Поставить сюда')

  const footer = (
    <button data-hover="layer" disabled={!canSubmit} onClick={() => void submit()} style={btn('L', 'primary', canSubmit ? undefined : { opacity: 0.5, pointerEvents: 'none' })}><OpticalText as="iskra-button-label">{saving ? t('Сохранение…') : cta}</OpticalText></button>
  )

  return (
      <Modal onClose={onClose} title={t('Добавить занятие')} subtitle={dayShort(target.day)} width={460} footer={footer} backdropStyle={CALENDAR_BACKDROP}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <TeacherSelect value={recipient} placeholder={t('Кому')} onChange={value => {
            if (saving) return
            setRecipient(value); setSaveError(''); setUpcoming(null); setPicked(null)
            const person = people.find(item => item.key === value)
            setSubject(person?.directions.length === 1 ? person.directions[0].subject : '')
          }} options={[
            ...groups.filter(group => !group.isIndividual).map(group => ({ value: 'group:' + group.id, label: group.name, icon: <SubjectMark subject={group.subject} size={16} /> })),
            ...people.map(person => ({ value: person.key, label: person.student.name })),
          ]} />
          {person && <TeacherSelect value={subject} placeholder={t('Предмет')} onChange={value => { if (!saving) { setSubject(value); setUpcoming(null); setPicked(null) } }} options={person.directions.map(item => ({ value: item.subject, label: item.subject, icon: <SubjectMark subject={item.subject} size={16} /> }))} />}
          {saveError && <Alert tone="danger" text={saveError} />}
          {loadError && <Alert tone="danger" text={t('Не удалось загрузить занятия')} />}

          {/* Урок */}
          <div>
            <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 8 }}>{t('Какое занятие')}</div>
            <OverlayScrollArea style={{ maxHeight: 240 }} padding="0" scrollStyle={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {!groupId && !direction ? (
                <div style={{ padding: '18px 0', textAlign: 'center', fontSize: 13, color: 'var(--color-text-4)' }}>{person ? t('Выберите предмет') : t('Выберите ученика или группу')}</div>
              ) : upcoming === null ? (
                <div style={{ padding: '18px 0', textAlign: 'center', fontSize: 13, color: 'var(--color-text-4)' }}>{t('Загрузка…')}</div>
              ) : (
                <>
                  {upcoming.map(u => {
                    const on = picked === u.id
                    const sub = [u.number != null && u.number >= 0 && u.fromCourse ? `${t('Урок')} ${u.number + 1}` : '', u.title].filter(Boolean).join(' · ')
                    return (
                      <button data-hover="layer"
                        key={u.id}
                        onClick={() => chooseLesson(u)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10,
                          border: on ? '1.5px solid var(--color-purple)' : '1px solid transparent', cursor: 'pointer',
                          fontFamily: 'inherit', textAlign: 'left', background: on ? 'var(--color-purple-soft)' : 'transparent',
                        }}
                      >
                        <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', ...textFadeStyle, whiteSpace: 'nowrap' }}>
                          {sub || t('Занятие')}
                        </span>
                        <span style={{
                          flexShrink: 0, fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 7,
                          background: 'var(--color-accent-soft)', color: 'var(--color-accent)',
                        }}>{dayShort(u.date)}, {u.time}</span>
                      </button>
                    )
                  })}
                  <button data-hover="layer"
                    onClick={() => setPicked('custom')}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10,
                      border: picked === 'custom' ? '1.5px solid var(--color-purple)' : '1px solid transparent', cursor: 'pointer',
                      fontFamily: 'inherit', textAlign: 'left', background: picked === 'custom' ? 'var(--color-purple-soft)' : 'transparent',
                      color: 'var(--color-text-2)', fontSize: 14, fontWeight: 600,
                    }}
                  >
                    <Pencil size={15} /> <OpticalText as="iskra-button-label">{t('Своё название…')}</OpticalText>
                  </button>
                </>
              )}
            </OverlayScrollArea>
            {picked === 'custom' && (
              <FloatField label={t('Название занятия')} value={customTitle} onChange={setCustomTitle} disabled={saving} />
            )}
          </div>

          {/* Когда */}
          <div>
            <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 8 }}>{t('Когда')}</div>
            <DateTimeField value={when} onChange={setWhen} label={t('Дата и время')} />
          </div>

          {movesFromOtherDay && (
            <div style={{ background: 'var(--color-accent-soft)', borderRadius: 10, padding: '10px 12px', fontSize: 12, lineHeight: 1.5, color: 'var(--color-accent)' }}>
              {t('Это занятие уедет сюда со своего дня, дубля не будет.')}
            </div>
          )}

          <button data-hover="layer"
            onClick={() => setNotify(n => !n)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', padding: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}
          >
            <CheckboxMark checked={notify} /> {t('Сообщить ученикам')}
          </button>
        </div>
      </Modal>
  )
}
