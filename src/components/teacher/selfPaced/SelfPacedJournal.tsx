// Журнал курса в записи (вариант A, Figma «Искра» стр. 44): колонки —
// модули, а не даты. Клетка: галочка — модуль пройден, «7/24» уроков пройдено,
// «·» не открывал; рамка — модуль, где ученик сейчас. Значок в углу — ДЗ:
// галочка — зачтено, часы — ждёт проверки, стрелка — на доработке. Сроков нет, поэтому вместо
// «просрочено» сверху — очередь: кто сколько ждёт ответа.

import { Fragment, type ReactNode } from 'react'
import { Check, Clock, RotateCcw } from '../../icons/appIcons'
import { textFadeStyle } from '../../../lib/textFades'
import { useTeacher } from '../../../store/teacherStore'
import OpticalText from '../../OpticalText'
import HScrollFade from '../../HScrollFade'
import { STAGE_LABEL, idleLabel, sortLearners, waitLabel, type SPCourse, type SPLearner } from '../../../lib/selfPaced'
import './selfPaced.css'

const fade: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', ...textFadeStyle }

export function SelfPacedQueue({ learners }: { learners: SPLearner[] }) {
  const openStudentDashboard = useTeacher(s => s.openStudentDashboard)
  const waiting = learners.filter(l => l.hwPendingSince).sort((a, b) => a.hwPendingSince!.localeCompare(b.hwPendingSince!))
  if (!waiting.length) return null
  const first = waiting[0]
  return (
    <div className="spj-queue" role="status">
      <div>
        <strong>{waiting.length} {waiting.length === 1 ? 'ученик ждёт' : 'ученика ждут'} проверки ДЗ · дольше всех — {waitLabel(first.hwPendingSince!)}</strong>
        <span>Сроков нет: вместо «просрочено» — сколько ученик ждёт ответа. Очередь — от самого долгого.</span>
      </div>
      <button type="button" data-hover="layer" className="sp-btn sp-btn-accent" onClick={() => openStudentDashboard(first.studentId, null)}>
        <OpticalText as="iskra-button-label">Открыть: {first.name}</OpticalText>
      </button>
    </div>
  )
}

const HW_ICON: Record<'passed' | 'pending' | 'returned', ReactNode> = {
  passed: <Check size={10} strokeWidth={3} />, pending: <Clock size={10} strokeWidth={2.6} />, returned: <RotateCcw size={10} strokeWidth={2.6} />,
}

function Cell({ c }: { c: SPLearner['modules'][number] }) {
  const state = c.total > 0 && c.done >= c.total ? 'done' : c.touched > 0 ? 'part' : 'none'
  const label = state === 'done' ? 'модуль пройден' : state === 'part' ? `пройдено ${c.done} из ${c.total}` : 'не открывал'
  const hw = c.hw === 'passed' ? 'ДЗ зачтено' : c.hw === 'pending' ? 'ДЗ ждёт проверки' : c.hw === 'returned' ? 'ДЗ на доработке' : ''
  return (
    <span className="spj-cell" data-state={state} data-current={c.current || undefined} title={[label, hw].filter(Boolean).join(' · ')}>
      {state === 'done' ? <Check size={15} strokeWidth={2.6} aria-hidden /> : state === 'part' ? `${c.done}/${c.total}` : '·'}
      {c.hw && <i className="spj-hw" data-hw={c.hw} aria-hidden>{HW_ICON[c.hw]}</i>}
    </span>
  )
}

export function SelfPacedMatrix({ course, learners, query = '' }: { course: SPCourse; learners: SPLearner[]; query?: string }) {
  const q = query.trim().toLowerCase()
  const rows = sortLearners(learners.filter(l => !q || l.name.toLowerCase().includes(q)))
  return (
    <table className="spj-table">
      <caption className="sr-only">{course.title} · прогресс учеников в записи по модулям</caption>
      <thead>
        <tr>
          <th scope="col" className="spj-who">Ученик · {rows.length}</th>
          {course.modules.map((m, i) => (
            <th scope="col" key={m.id ?? `loose-${i}`} title={m.label}>
              <b>М{i + 1} · {m.lessons.length}</b><small style={fade}>{m.label}</small>
            </th>
          ))}
          <th scope="col" className="spj-total">Прогресс · был</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(l => (
          <tr key={l.studentId}>
            <th scope="row" className="spj-who">
              <b style={fade}>{l.name}</b>
              <small data-stage={l.stage}>{STAGE_LABEL[l.stage].toLowerCase()}</small>
            </th>
            {l.modules.map((c, i) => <td key={i}><Cell c={c} /></td>)}
            <td className="spj-total">
              <b>{l.percent}%</b>
              <small data-warn={l.stage === 'stuck' || l.stage === 'gone' || undefined}>{idleLabel(l)}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function SelfPacedLegend() {
  return (
    <footer className="spj-legend">
      {([['done', <Check key="c" size={11} strokeWidth={2.6} />, 'модуль пройден'], ['part', '7/24', 'уроков пройдено'], ['none', '·', 'не открывал']] as const).map(([s, g, l]) => (
        <span key={s}><span className="spj-cell spj-mini" data-state={s}>{g}</span>{l}</span>
      ))}
      {([['passed', 'ДЗ зачтено'], ['pending', 'ДЗ ждёт проверки'], ['returned', 'на доработке']] as const).map(([h, l]) => (
        <Fragment key={h}><span><i className="spj-hw spj-hw-inline" data-hw={h}>{HW_ICON[h]}</i>{l}</span></Fragment>
      ))}
      <p>Рамка — модуль, где ученик сейчас. Дат и сроков у курса в записи нет.</p>
    </footer>
  )
}

/**
 * Блок под матрицей журнала (JournalStand): ученики курса в записи
 * выбранного курса. Шапка, очередь проверки, таблица по модулям, легенда.
 */
export function SelfPacedJournalSection({ course, learners, query = '' }: { course: SPCourse; learners: SPLearner[]; query?: string }) {
  return (
    <section className="spj-section" aria-label={`В записи: ${course.title}`}>
      <header className="spj-head">
        <strong>▶ В записи · {course.title}</strong>
        <span>{learners.length} {learners.length === 1 ? 'ученик' : 'учеников'} в своём темпе · колонки — модули, без дат</span>
      </header>
      <SelfPacedQueue learners={learners} />
      <HScrollFade gap={0} padTop={6} padBottom={4} fade="var(--teacher-table-surface, var(--color-bg))">
        <SelfPacedMatrix course={course} learners={learners} query={query} />
      </HScrollFade>
      <SelfPacedLegend />
    </section>
  )
}
