// Уровни для форм группы / карточки 1:1 / набора карточек / нового курса:
// справочник по предмету + свои уровни учителя (profiles.course_levels).
// `addOwnLevel` — для TeacherSelect.onAddOption: новый уровень становится
// своим уровнем учителя по этому предмету (Figma стр. 43, вариант B).
//
// Не хук, а чтение стора: эти списки строятся внутри десятка форм, и каждая
// перерисовывается сама, как только в ней что-то выбрали (в том числе
// добавленный уровень — TeacherSelect сразу ставит его значением). Свои уровни
// грузятся при входе, задолго до открытия формы.

import { useTeacherAccess } from './teacherAccess'
import { levelChoices, levelSubjectKey, ownLevelsFor } from './courseLevels'

/** Справочник по предмету + свои уровни + уже стоящее значение. */
export function levelOpts(subject: string | undefined | null, keep?: string | null): string[] {
  return levelChoices(subject, ownLevelsFor(useTeacherAccess.getState().courseLevels, subject), keep)
}

/** То же, в виде опций TeacherSelect с переводом подписи. */
export function levelSelectOpts(subject: string | undefined | null, t: (s: string) => string, keep?: string | null) {
  return levelOpts(subject, keep).map(o => ({ value: o, label: t(o) }))
}

/** Сохранить новый уровень как свой по предмету. Повтор (без учёта регистра) — не пишем. */
export function addOwnLevel(subject: string | undefined | null, raw: string): void {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, 40)
  const key = levelSubjectKey(subject)
  if (!name || !key) return
  const { courseLevels, saveCourseLevels } = useTeacherAccess.getState()
  const own = ownLevelsFor(courseLevels, subject)
  if (levelChoices(subject, own).some(l => l.toLowerCase() === name.toLowerCase())) return
  void saveCourseLevels(key, [...own, name])
}
