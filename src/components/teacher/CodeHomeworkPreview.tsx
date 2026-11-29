// ─────────────────────────────────────────────────────────────────────────────
// Домашка урока, написанная в коде курса (authoredLessons.ts), — в Конструкторе.
//
// ЗАЧЕМ. У предметных курсов (бухгалтерия, AP-химия, биология) домашка живёт в
// коде, а lessons.homework пуст. Ученик её видит (lessonContent → buildApHomework),
// а вкладка «Домашки» в Конструкторе показывала «Выберите тип задания слева» —
// будто заданий нет. Теперь показываем их списком: условие, тип, верный ответ,
// пояснение и «Сложное».
//
// ТОЛЬКО ЧТЕНИЕ. Первое задание, добавленное слева, записывается в
// lessons.homework, и тогда ученик видит только задания из Конструктора вместо
// домашки курса (авторская домашка побеждает). Об этом предупреждает плашка.
// Перенос кодовой домашки в редактируемые задания — отдельная работа.
// ─────────────────────────────────────────────────────────────────────────────
import type { HomeworkQuizQuestion, HomeworkTeacherTask } from '../../data/lessonContent'
import { useT } from '../../lib/i18n'
import { Star } from '../icons/appIcons'

const TYPE_LABEL: Record<string, string> = {
  single: 'Один ответ', multi: 'Несколько верных', matching: 'Сопоставление', sequence: 'Порядок',
  columnSort: 'Разложить по столбцам', trueFalse: 'Верно / неверно', fill: 'Вписать ответ',
  numeric: 'Число', tableFill: 'Таблица', dropdownGap: 'Пропуски с выбором', excelTrainer: 'Тренажёр Excel',
  screenHotspot: 'Найди на экране', text: 'Развёрнутый ответ', open: 'Развёрнутый ответ', extended: 'Развёрнутый ответ',
}

function typeOf(q: HomeworkQuizQuestion): string {
  if (q.type) return String(q.type)
  return q.options.length ? 'single' : 'text'
}

/** Верный ответ строками — то, что учитель сверяет глазами. */
function answerLines(q: HomeworkQuizQuestion): string[] {
  const tp = typeOf(q)
  if (q.options.length) {
    const ok = new Set(q.correctOptionIds ?? (q.correctOptionId ? [q.correctOptionId] : []))
    return q.options.filter(o => ok.has(o.id)).map(o => `✓ ${o.text}`)
  }
  if (tp === 'matching' && q.pairs) return q.pairs.map(p => `${p.left} → ${p.right}`)
  if (tp === 'sequence' && q.sequenceItems) return q.sequenceItems.map((s, i) => `${i + 1}. ${s}`)
  if (tp === 'columnSort' && q.columns && q.sortItems) {
    return q.columns.map((c, ci) => `${c}: ${q.sortItems!.filter(s => s.column === ci).map(s => s.text).join('; ')}`)
  }
  if (tp === 'trueFalse' && q.statements) {
    const v: Record<string, string> = { T: 'верно', F: 'неверно', NG: 'не указано' }
    return q.statements.map(s => `${s.text} — ${v[s.verdict] ?? s.verdict}`)
  }
  if (tp === 'dropdownGap' && q.gapChoices) return [q.gapChoices.map(g => g.options[g.correct]).join(' · ')]
  if (tp === 'tableFill' && q.table) {
    const blank = Object.keys(q.table.emptyCells ?? {})
    return blank.map(k => { const [r, c] = k.split(',').map(Number); return `${q.table!.headers[c] ?? ''} (стр. ${r + 1}): ${q.table!.rows[r]?.[c] ?? ''}` })
  }
  if (q.referenceAnswer) return [q.referenceAnswer + (q.unit ? ` ${q.unit}` : '')]
  if (tp === 'excelTrainer' || tp === 'screenHotspot') return ['Интерактивное задание — проверка по эталону в задании']
  return []
}

export default function CodeHomeworkPreview({ quiz, hardTask }: { quiz: HomeworkQuizQuestion[]; hardTask?: HomeworkTeacherTask }) {
  const t = useT()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{
        padding: '12px 14px', borderRadius: 14, fontSize: 13, lineHeight: 1.45,
        background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)', color: 'var(--color-text-2)',
      }}>
        <div style={{ fontWeight: 600, color: 'var(--color-text)', marginBottom: 2 }}>
          {t('Домашка из курса')} · {quiz.length} {t('заданий')}{hardTask ? ` + ${t('Сложное')}` : ''}
        </div>
        {t('Её видит ученик. Здесь — только просмотр. Если добавить задание слева, ученик будет видеть только задания из Конструктора вместо этой домашки.')}
      </div>
      {quiz.map((q, i) => {
        const answers = answerLines(q)
        return (
          <div key={q.id} style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-muted)' }}>{i + 1}</span>
              <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{t(TYPE_LABEL[typeOf(q)] ?? typeOf(q))}</span>
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.4, color: 'var(--color-text)', whiteSpace: 'pre-wrap' }}>{q.prompt}</div>
            {answers.length > 0 && (
              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 13, lineHeight: 1.4, color: 'var(--color-green-text)' }}>
                {answers.map((a, k) => <span key={k}>{a}</span>)}
              </div>
            )}
            {q.explanation && (
              <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.4, color: 'var(--color-muted)', whiteSpace: 'pre-wrap' }}>{q.explanation}</div>
            )}
          </div>
        )
      })}
      {hardTask && (
        <div style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--color-bg-card)', border: '1px solid var(--color-border-soft)' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4, fontSize: 12, fontWeight: 700, color: 'var(--color-muted)' }}>
            <Star size={12} style={{ color: '#F59E0B', fill: '#F59E0B' }} />{t('Сложное')} · {hardTask.topic}
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--color-text)', whiteSpace: 'pre-wrap' }}>{hardTask.prompt}</div>
          {hardTask.teacherNote && (
            <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.4, color: 'var(--color-muted)', whiteSpace: 'pre-wrap' }}>{hardTask.teacherNote}</div>
          )}
        </div>
      )}
    </div>
  )
}
