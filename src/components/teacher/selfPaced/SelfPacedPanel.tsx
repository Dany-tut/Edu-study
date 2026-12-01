// «Группы → ▶ В записи»: ученики курса в записи, которые учатся в своём
// темпе (вариант A, Figma «Искра» стр. 44). Выбор курса, воронка этапов
// (клик по этапу — фильтр), список «по вниманию», мультивыбор аватаром →
// Напомнить / Кабинет ученика / Написать.
//
// ПК — плавающая панель выбора снизу; iPad — действия в капсуле справа
// (useIpadScreenActions), шапка без кнопок; телефоны рисуются оболочкой
// JournalStand — там этой панели пока нет.

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, Check, Mail, User, X } from '../../icons/appIcons'
import { PLATFORM } from '../../../lib/platform'
import { useIpadScreenActions } from '../../../store/ipadRailActionsStore'
import { useTeacher } from '../../../store/teacherStore'
import { alertDialog } from '../../ConfirmHost'
import OpticalText from '../../OpticalText'
import TeacherSelect from '../TeacherSelect'
import { textFadeStyle } from '../../../lib/textFades'
import {
  STAGE_ORDER, STAGE_ATTENTION, STAGE_LABEL, STAGE_HINT, idleLabel, waitLabel, mailtoFor, nudgeLearners, sortLearners, stageCounts,
  type LearnerStage, type SelfPacedData, type SPLearner,
} from '../../../lib/selfPaced'
import './selfPaced.css'

const fade: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }

const SOURCE_LABEL = { link: 'по ссылке', catalog: 'из Витрины', manual: 'выдан вручную' } as const

function joinedLabel(iso: string): string {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : ''
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?'
}

export function useSelfPacedCourse(data: SelfPacedData | null) {
  const [courseId, setCourseId] = useState('')
  const courses = data?.courses ?? []
  const course = courses.find(c => c.id === courseId) ?? courses[0]
  return { course, courses, setCourseId }
}

export default function SelfPacedPanel({ data, search }: { data: SelfPacedData; search: string }) {
  const { course, courses, setCourseId } = useSelfPacedCourse(data)
  const [stage, setStage] = useState<LearnerStage | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const openStudentDashboard = useTeacher(s => s.openStudentDashboard)
  const all = useMemo(() => data.learners.filter(l => l.courseId === course?.id), [data, course])
  const counts = stageCounts(all)
  const q = search.trim().toLowerCase()
  const visible = sortLearners(all.filter(l => (!stage || l.stage === stage) && (!q || l.name.toLowerCase().includes(q))))
  const picked = all.filter(l => selected.has(l.studentId))
  const notStarted = all.filter(l => l.stage === 'not_started')

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  async function remind(list: SPLearner[]) {
    if (!course || !list.length || busy) return
    setBusy(true)
    try {
      const res = await nudgeLearners(course.id, list)
      if (res === 'unavailable') {
        const mail = mailtoFor(list, course, true)
        if (mail) window.location.href = mail
        else await alertDialog({ title: 'Напоминания ещё не включены', message: 'Уведомления в Искре заработают после обновления сервера, а почты у выбранных учеников нет.' })
        return
      }
      const parts = [`Напоминание отправлено: ${res.sent}`]
      if (res.skipped) parts.push(`пропущено ${res.skipped} — им уже напоминали за последние 3 дня`)
      await alertDialog({ title: 'Готово', message: parts.join('. ') + '.' })
      setSelected(new Set())
    } catch (e) {
      await alertDialog({ title: 'Не получилось', message: e instanceof Error ? e.message : 'Попробуйте ещё раз.' })
    } finally { setBusy(false) }
  }
  function write(list: SPLearner[]) {
    const mail = mailtoFor(list, course, false)
    if (mail) window.location.href = mail
    else void alertDialog({ title: 'Нет почты', message: 'У выбранных учеников не указана почта.' })
  }
  const openCabinet = () => { if (picked.length === 1) openStudentDashboard(picked[0].studentId, null) }

  // iPad: действия выбора — в капсуле справа, без своей панели.
  useIpadScreenActions(PLATFORM === 'ipad' && picked.length ? [
    { id: 'sp-remind', icon: Bell, label: `Напомнить · ${picked.length}`, onClick: () => void remind(picked), disabled: busy },
    { id: 'sp-cabinet', icon: User, label: 'Кабинет ученика', onClick: openCabinet, disabled: picked.length !== 1 },
    { id: 'sp-write', icon: Mail, label: 'Написать', onClick: () => write(picked) },
  ] : PLATFORM === 'ipad' ? [] : null)

  if (!course) return null
  let lastGroup: LearnerStage | null = null

  return (
    <div className="sp-panel">
      <div className="sp-course">
        <div className="sp-course-title">
          <strong>{course.title}</strong>
          <span>в записи · {course.lessons.length} уроков · без сроков · {all.length} {all.length === 1 ? 'ученик' : 'учеников'}</span>
        </div>
        {courses.length > 1 && (
          <div className="sp-course-switch">
            <TeacherSelect small value={course.id} onChange={setCourseId}
              options={courses.map(c => ({ value: c.id, label: c.title }))} />
          </div>
        )}
        {PLATFORM !== 'ipad' && notStarted.length > 0 && (
          <button type="button" data-hover="layer" className="sp-btn sp-btn-accent" disabled={busy} onClick={() => void remind(notStarted)}>
            <Bell size={15} aria-hidden /><OpticalText as="iskra-button-label">Напомнить не начавшим · {notStarted.length}</OpticalText>
          </button>
        )}
      </div>

      <div className="sp-funnel" role="group" aria-label="Этапы прохождения">
        {STAGE_ORDER.map(s => (
          <button key={s} type="button" data-hover="layer" className="sp-stage" data-stage={s} aria-pressed={stage === s}
            onClick={() => setStage(cur => (cur === s ? null : s))}>
            <span className="sp-stage-top"><b>{counts[s]}</b><span>{STAGE_LABEL[s]}</span></span>
            <small>{STAGE_HINT[s]}</small>
          </button>
        ))}
      </div>

      <div className="sp-table" role="table" aria-label="Ученики курса в записи">
        <div className="sp-row sp-head" role="row">
          <span role="columnheader">Ученик</span><span role="columnheader">Где сейчас</span>
          <span role="columnheader">Прогресс</span><span role="columnheader">Был</span><span role="columnheader">ДЗ</span>
        </div>
        {visible.length === 0 && <div className="sp-empty">{q ? 'Никого не нашли.' : 'На этом этапе пока никого.'}</div>}
        {visible.map(l => {
          const header = !stage && l.stage !== lastGroup ? l.stage : null
          lastGroup = l.stage
          const isOn = selected.has(l.studentId)
          return (
            <div key={l.studentId} style={{ display: 'contents' }}>
              {header && <div className="sp-group" data-stage={header}>{STAGE_LABEL[header]} · {counts[header]}{header === STAGE_ATTENTION[0] ? ' — показаны первыми' : ''}</div>}
              <div className="sp-row" role="row" data-selected={isOn || undefined}>
                <span role="cell" className="sp-who">
                  <button type="button" className="sp-avatar" aria-pressed={isOn} aria-label={isOn ? `Снять выбор: ${l.name}` : `Выбрать: ${l.name}`} onClick={() => toggle(l.studentId)}>
                    {isOn ? <Check size={17} strokeWidth={3} aria-hidden /> : initials(l.name)}
                  </button>
                  <span className="sp-name">
                    <b style={fade}>{l.name}</b>
                    <small style={fade}>{`запись ${joinedLabel(l.joinedAt)} · ${SOURCE_LABEL[l.source]}`}</small>
                  </span>
                </span>
                <span role="cell" className="sp-where" style={fade} data-empty={!l.current || undefined}>
                  {l.current ? `М${l.current.moduleIndex + 1} · урок ${l.current.index + 1} · ${l.current.title}` : 'курс ещё не открыт'}
                </span>
                <span role="cell" className="sp-progress">
                  <i><i style={{ width: `${Math.max(l.percent, l.current ? 2 : 0)}%` }} /></i><small>{l.percent}%</small>
                </span>
                <span role="cell" className="sp-seen" data-warn={l.stage === 'stuck' || l.stage === 'gone' || undefined}>{idleLabel(l)}</span>
                <span role="cell">
                  {l.hwReturnedSince ? <em className="sp-tag" data-tone="warn">на доработке {waitLabel(l.hwReturnedSince)}</em>
                    : l.hwPendingSince ? <em className="sp-tag" data-tone="accent">ждёт проверки {waitLabel(l.hwPendingSince)}</em>
                    : <span className="sp-dash">—</span>}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {PLATFORM !== 'ipad' && picked.length > 0 && createPortal(
        <div className="sp-bulk" role="toolbar" aria-label="Действия с выбранными">
          <span>Выбрано {picked.length}</span>
          <button type="button" data-hover="layer" disabled={busy} onClick={() => void remind(picked)}><Bell size={15} aria-hidden />Напомнить</button>
          <button type="button" data-hover="layer" disabled={picked.length !== 1} onClick={openCabinet}><User size={15} aria-hidden />Кабинет ученика</button>
          <button type="button" data-hover="layer" onClick={() => write(picked)}><Mail size={15} aria-hidden />Написать</button>
          <button type="button" data-hover="layer" className="sp-bulk-x" aria-label="Снять выбор" onClick={() => setSelected(new Set())}><X size={16} aria-hidden /></button>
        </div>,
        document.body,
      )}
    </div>
  )
}
