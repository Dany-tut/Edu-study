// Стенд «Группы → В записи» и журнала курса в записи: ?selfPacedDemo=1 (dev).
// В проде пришедших по ссылке пока нет — без стенда экран не проверить.
import { summarizeLearner, type ProgressRow, type SPCourse, type SPLearner, type SelfPacedData } from './selfPaced'

const MODS = [['Основы', 24], ['Касса', 30], ['НДС', 41], ['Склад', 38], ['Зарплата', 45], ['Отчётность', 52], ['Налоги', 57], ['Итог', 48]] as const
const TITLES: Record<string, string> = { 'M1-3': 'Что такое баланс', 'M1-7': 'План счетов', 'M2-18': 'Касса и ПКО', 'M3-42': 'НДС к вычету', 'M5-96': 'Зарплата' }

function course(): SPCourse {
  const lessons: SPCourse['lessons'] = []
  const modules = MODS.map(([label, n], mi) => ({
    id: `m${mi}`, label, lessons: Array.from({ length: n }, () => {
      const index = lessons.length
      const l = { id: `l${index}`, ref: `acc-l${index + 1}`, title: TITLES[`M${mi + 1}-${index + 1}`] ?? `Урок ${index + 1}`, moduleIndex: mi, index }
      lessons.push(l)
      return l
    }),
  }))
  return { id: 'demo-acc', shortId: 'acc-ru', title: 'Бухгалтерия — практика', modules, lessons }
}

const iso = (daysAgo: number, hours = 0) => new Date(Date.now() - daysAgo * 86_400_000 - hours * 3_600_000).toISOString()
const ru = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('ru-RU')

/** Пройдено n первых уроков, последнее касание — touchAgo дней назад. */
function rows(id: string, n: number, touchAgo: number, extra: Partial<Record<number, string>> = {}, extraAgo = touchAgo): ProgressRow[] {
  const out: ProgressRow[] = []
  for (let i = 0; i < n; i++) out.push({ student_id: id, lesson_ref: `acc-l${i + 1}`, status: 'completed', updated_at: iso(touchAgo + (n - i) * 0.2) })
  for (const [k, status] of Object.entries(extra)) out.push({ student_id: id, lesson_ref: `acc-l${Number(k)}`, status: status!, updated_at: iso(extraAgo, 3) })
  return out
}

export function selfPacedDemo(): SelfPacedData {
  const c = course()
  const people: [string, string, string | null, number, ProgressRow[], string | null][] = [
    ['d1', 'Игорь Ким', 'igor@example.com', 0, rows('d1', 41, 9, { 42: 'returned' }, 9), ru(9)],
    ['d2', 'Лена Волкова', null, 0, rows('d2', 6, 12, { 7: 'current' }), ru(12)],
    ['d3', 'Ольга Смирнова', 'olga@example.com', 0, rows('d3', 95, 0, { 96: 'submitted' }, 1), ru(0)],
    ['d4', 'Денис Петров', 'denis@example.com', 0, rows('d4', 150, 1, { 151: 'current' }), ru(1)],
    ['d5', 'Мария Алиева', 'maria@example.com', 2, rows('d5', 2, 2, { 3: 'submitted' }, 0), ru(2)],
    ['d6', 'Нина Тимофеева', 'nina@example.com', 0, [], null],
    ['d7', 'Павел Орлов', null, 0, rows('d7', 335, 5), ru(5)],
    ['d8', 'Анна Белова', 'anna@example.com', 0, rows('d8', 12, 40), ru(40)],
    ['d9', 'Сергей Лаптев', null, 0, [], null],
    ['d10', 'Вера Ершова', 'vera@example.com', 1, [], ru(1)],
  ]
  const learners: SPLearner[] = people.map(([id, name, email, joined, r, visit]) =>
    summarizeLearner(c, { studentId: id, name, email, source: id === 'd8' ? 'catalog' : 'link', joinedAt: iso(joined), lastVisit: visit }, r))
  return { courses: [c], learners }
}
