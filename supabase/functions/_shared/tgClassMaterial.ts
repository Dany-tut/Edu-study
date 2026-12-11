/** Public group content only. Never include a student identifier, progress or an answer. */
export type ClassMaterial = { key: string; title: string; ref: string; view: 'work' | 'lesson'; due: string | null }
export const escapeClassText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export function classMaterialTitle(material: ClassMaterial | null) {
  return material ? `${material.view === 'work' ? 'Задание' : 'Урок'} · ${material.title}` : 'Сообщение преподавателя'
}
export function classMaterialDue(material: ClassMaterial | null) {
  if (!material || material.view !== 'work') return ''
  return material.due ? `Срок: ${material.due.split('-').reverse().join('.')}` : 'Без срока сдачи'
}
export function classPostCaption(text: string, material: ClassMaterial | null) {
  return [`<b>${escapeClassText(classMaterialTitle(material))}</b>`, classMaterialDue(material), escapeClassText(text.trim()), material ? 'Вопросы преподавателю — ответом на эту карточку.' : ''].filter(Boolean).join('\n\n')
}
export function classMaterialUrl(base: string, material: ClassMaterial | null) {
  const url = new URL(base)
  if (material) { url.searchParams.set('open', material.ref); url.searchParams.set('view', material.view) }
  return url.href
}
