import { useEffect, useRef, useState } from 'react'
import OpticalText from '../OpticalText'
import { Alert } from '../Alert'
import { RefreshCw } from '../icons/appIcons'
import { useT } from '../../lib/i18n'
import { readTestDataStatus, refreshTestData, type TestDataStatus } from '../../lib/adminTestData'
import { reloadAllStudents, reloadTeacherGroups } from '../../lib/useGroups'
import { useTeacher } from '../../store/teacherStore'
import './adminTestData.css'

const dateLabel = (date: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(date + 'T12:00:00'))

export default function AdminTestData() {
  const t = useT()
  const [status, setStatus] = useState<TestDataStatus | null | undefined>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [retry, setRetry] = useState(0)
  const inFlight = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    const controller = new AbortController()
    setError('')
    void readTestDataStatus(controller.signal).then(next => { if (!controller.signal.aborted) setStatus(next) }).catch(() => {
      if (!controller.signal.aborted) setError('Не удалось загрузить тестовый набор. Повтори попытку.')
    })
    return () => { mounted.current = false; controller.abort() }
  }, [retry])

  async function refresh() {
    if (inFlight.current || status === undefined) return
    inFlight.current = true; setBusy(true); setError(''); setSuccess(false)
    let committed = false
    try {
      await refreshTestData()
      committed = true
      const next = await readTestDataStatus()
      if (!next) throw new Error('Test set status unavailable')
      await Promise.all([reloadTeacherGroups(), reloadAllStudents(), useTeacher.getState().loadTasks()])
      if (mounted.current) { setStatus(next); setSuccess(true) }
    } catch {
      if (mounted.current) setError(committed
        ? 'Набор обновлён, но не удалось перечитать результат. Обнови раздел — данные сохранены.'
        : 'Не удалось подтвердить обновление. Повтори попытку: повторный запуск не создаёт дублей.')
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return <section className="admin-test-data" aria-label={t('Тестовые данные')} aria-busy={busy}>
    <header><div><h2>{t('Данные для проверки Искры')}</h2><p>{t('Вымышленные ученики, журнал, домашки, оценки и календарь связаны между собой.')}</p></div>
      <div className="admin-test-data-actions"><button type="button" data-hover="layer" className="admin-test-data-primary" disabled={busy || status === undefined} onClick={() => void refresh()}>
        <RefreshCw size={18} aria-hidden="true" /><OpticalText as="iskra-button-label">{t(busy ? 'Обновляем' : status ? 'Обновить на 20 дней' : 'Создать тестовый набор')}</OpticalText>
      </button></div>
    </header>
    {error && <Alert tone="danger" text={t(error)} action={{ label: t('Перечитать'), onClick: () => setRetry(v => v + 1) }} />}
    {status === undefined && !error && <p role="status">{t('Загружаем тестовый набор…')}</p>}
    {success && <p role="status" className="admin-test-data-success">{t('Тестовый набор обновлён. Реальные данные не изменены.')}</p>}
    <div className="admin-test-data-cards">
      <article><h3>{t('Ученики и журнал')}</h3><span className="admin-test-data-badge">{t('Тестовый набор')}</span>
        {status && <p>{t('В журнале и группах набор помечен «[Тест]».')}</p>}
        {status && <dl className="admin-test-data-stats">{([
          [status.students, status.students % 10 === 1 && status.students % 100 !== 11 ? 'ученик' : status.students % 10 >= 2 && status.students % 10 <= 4 && (status.students % 100 < 12 || status.students % 100 > 14) ? 'ученика' : 'учеников'], [status.groups, 'группы'], [status.courses, 'курса'],
        ] as const).map(([count, label]) => <div key={label}><dd>{count}</dd><dt>{t(label)}</dt></div>)}</dl>}
        <p>{t('Четыре недели истории: зачтённые работы, низкие оценки, сдачи на проверку, доработки, просрочки и пропуски.')}</p>
        {status ? <dl className="admin-test-data-details">{([
          ['Домашние работы', status.homework], ['Ответы и оценки', status.progress], ['Отметки посещаемости', status.attendance],
        ] as const).map(([label, count]) => <div key={label}><dt>{t(label)}</dt><dd>{count}</dd></div>)}</dl>
          : <p>{t('Создадим четыре отдельных тестовых курса: биология, химия, английский и корейский. В каждой группе — 30 вымышленных учеников.')}</p>}
      </article>
      <article><h3>{t('Календарь и продолжение')}</h3>
        <p>{t('После обновления занятия запланированы на 20 дней, включая сегодняшний. Следующие уроки остаются без даты и ещё не начинаются.')}</p>
        {status && <dl className="admin-test-data-details"><div><dt>{t('Заполнено до')}</dt><dd>{dateLabel(status.until)}</dd></div><div><dt>{t('Следующее автообновление')}</dt><dd>{dateLabel(status.nextRefresh)}</dd></div><div><dt>{t('Занятия в календаре')}</dt><dd>{status.calendar}</dd></div></dl>}
        <p>{t('Набор автоматически продлевается каждые семь дней. Ручное обновление добавляет недостающие занятия и сохраняет ваши изменения.')}</p>
      </article>
    </div>
    <p className="admin-test-data-note">{t('У всех учеников, групп и курсов есть пометка «Тест». Повторный запуск не создаёт дублей. Настоящие ученики и их данные не изменяются. В журнале у тестовых учеников показаны примеры оплаты. Они не учитываются в финансах. Уведомления и автоматическая проверка ИИ выключены.')}</p>
  </section>
}
