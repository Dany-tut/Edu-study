// ─────────────────────────────────────────────────────────────────────────────
// Монтаж записи урока до разбора: склейка файлов, подрезка краёв, вырезка.
//
// ВИДЕО НЕ ПЕРЕКОДИРУЕМ. В уроке хранится только правило воспроизведения —
// lessons.content.edit = { clips, trim, cuts }:
//   • clips — файлы подряд (первый всегда = videoUrl урока, старые сборки
//     играют его как раньше); длительности — по метаданным файла;
//   • trim — сколько секунд срезать в начале и в конце общей шкалы;
//   • cuts — вырезанные отрезки.
// Все времена — на ОБЩЕЙ шкале записи (файлы подряд, до вырезок). На этой же
// шкале живут расшифровка, паузы и главы; ученик и редактор видят её уже
// смонтированной: вырезанное плеер перепрыгивает (как паузы монтажа), поэтому
// поправить вырезку после разбора можно без пересчёта реплик и глав.
// ─────────────────────────────────────────────────────────────────────────────

export interface EditClip { id: string; url: string; duration: number }
export interface LessonEdit { clips: EditClip[]; trim?: [number, number]; cuts?: [number, number][] }
type Plan = { skip: [number, number][]; fast: [number, number, number][] }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]) && v[0] >= 0 && v[1] >= 0

/** Монтаж из БД. Битое — как будто монтажа нет: запись играет целиком. */
export function readEdit(value: unknown): LessonEdit | undefined {
  if (!value || typeof value !== 'object') return
  const v = value as { clips?: unknown; trim?: unknown; cuts?: unknown }
  if (!Array.isArray(v.clips) || !v.clips.length) return
  const clips = v.clips.filter((c): c is EditClip => !!c && typeof c === 'object' && typeof (c as EditClip).id === 'string'
    && typeof (c as EditClip).url === 'string' && !!(c as EditClip).url.trim() && num((c as EditClip).duration) && (c as EditClip).duration > 0)
  if (clips.length !== v.clips.length) return
  const cuts = Array.isArray(v.cuts) ? v.cuts.filter(pair).filter(c => c[1] > c[0]) : []
  return { clips: clips.map(c => ({ id: c.id, url: c.url.trim(), duration: c.duration })),
    ...(pair(v.trim) && (v.trim[0] > 0 || v.trim[1] > 0) ? { trim: [v.trim[0], v.trim[1]] as [number, number] } : {}),
    ...(cuts.length ? { cuts: cuts.map(c => [c[0], c[1]] as [number, number]) } : {}) }
}

/** Монтаж относится к записи урока, только пока первый файл = ссылка урока.
 *  Сменили запись — прежний монтаж молча не применяется (как расшифровка). */
export function editFor(lesson: { videoUrl?: string; edit?: LessonEdit }): LessonEdit | undefined {
  const e = lesson.edit
  return e && e.clips[0]?.url === (lesson.videoUrl?.trim() || '') ? e : undefined
}

export function appendClipToCurrentRecording(
  lesson: { videoUrl?: string; edit?: LessonEdit }, source: LessonEdit, url: string, duration: number,
): LessonEdit | undefined {
  if (lesson.videoUrl?.trim() !== source.clips[0]?.url) return undefined
  return appendClip(editFor(lesson) ?? source, url, duration)
}

export const editTotal = (e: LessonEdit) => e.clips.reduce((a, c) => a + c.duration, 0)
export function clipOffsets(e: LessonEdit) { const out: number[] = []; let acc = 0; for (const c of e.clips) { out.push(acc); acc += c.duration } return out }

/** Объединить пересекающиеся отрезки. */
export function union(spans: [number, number][]): [number, number][] {
  const sorted = spans.filter(s => s[1] > s[0]).map(s => [s[0], s[1]] as [number, number]).sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  for (const s of sorted) { const last = out[out.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else out.push(s) }
  return out
}

/** Что плеер пропускает по монтажу: срезанные края и вырезанное. */
export function editSkips(e: LessonEdit | undefined): [number, number][] {
  if (!e) return []
  const total = editTotal(e), [l, r] = e.trim ?? [0, 0]
  return union([...(l > 0 ? [[0, Math.min(l, total)] as [number, number]] : []), ...(r > 0 ? [[Math.max(0, total - r), total] as [number, number]] : []), ...(e.cuts ?? [])])
}

/** Длина урока после монтажа (без пауз разбора). */
export function keptDuration(e: LessonEdit) { return editTotal(e) - editSkips(e).reduce((a, s) => a + s[1] - s[0], 0) }

/** План плеера: паузы разбора + монтаж. Ускоренное внутри вырезанного
 *  выпадает — иначе шкала ученика вычла бы одно и то же дважды. */
export function mergePlan(plan: Plan | undefined, e: LessonEdit | undefined): Plan | undefined {
  const cut = editSkips(e)
  if (!cut.length) return plan
  const skip = union([...(plan?.skip ?? []), ...cut])
  const fast: [number, number, number][] = []
  for (const [a, b, r] of plan?.fast ?? []) {
    let pieces: [number, number][] = [[a, b]]
    for (const [x, y] of skip) pieces = pieces.flatMap(([p, q]) => y <= p || x >= q ? [[p, q] as [number, number]] : [...(x > p ? [[p, x] as [number, number]] : []), ...(y < q ? [[y, q] as [number, number]] : [])])
    for (const [p, q] of pieces) if (q - p > 0.5) fast.push([p, q, r])
  }
  return { skip, fast }
}

/** Файлы для плеера — только когда их несколько. Склеивать умеет лишь свой
 *  <video> (R2, mp4): страницы YouTube или Диска не переключить без паузы. */
export function playerClips(e: LessonEdit | undefined) {
  return e && e.clips.length > 1 ? e.clips.map(c => ({ url: c.url, duration: c.duration })) : undefined
}

/** Время общей шкалы → время после монтажа (то, что видит ученик). */
export function toKeptTime(t: number, e: LessonEdit) {
  let shift = 0
  for (const [a, b] of editSkips(e)) { if (t <= a) break; shift += Math.min(t, b) - a }
  return t - shift
}

export function addCut(e: LessonEdit, a: number, b: number): LessonEdit {
  const total = editTotal(e), lo = Math.max(0, Math.min(a, b)), hi = Math.min(total, Math.max(a, b))
  if (hi - lo < 0.2) return e
  return { ...e, cuts: union([...(e.cuts ?? []), [lo, hi]]) }
}
export function removeCut(e: LessonEdit, index: number): LessonEdit {
  const cuts = (e.cuts ?? []).filter((_, i) => i !== index)
  const { cuts: _old, ...rest } = e
  return cuts.length ? { ...rest, cuts } : rest
}
export function setTrim(e: LessonEdit, left: number, right: number): LessonEdit {
  const total = editTotal(e), l = Math.max(0, Math.min(left, total - 1)), r = Math.max(0, Math.min(right, total - l - 1))
  const { trim: _old, ...rest } = e
  return l > 0.05 || r > 0.05 ? { ...rest, trim: [Math.round(l * 10) / 10, Math.round(r * 10) / 10] } : rest
}
/** Убрать файл: вырезки и подрезка, попавшие на него, уходят вместе с ним,
 *  остальные сдвигаются. Первый файл не убирается — он и есть запись урока. */
export function removeClip(e: LessonEdit, index: number): LessonEdit {
  if (index <= 0 || index >= e.clips.length) return e
  const off = clipOffsets(e)[index], len = e.clips[index].duration
  const cuts = (e.cuts ?? []).flatMap(([a, b]) => {
    const out: [number, number][] = []
    if (a < off) out.push([a, Math.min(b, off)])
    if (b > off + len) out.push([Math.max(a, off + len) - len, b - len])
    return out.filter(([x, y]) => y - x > 0.2)
  })
  const next: LessonEdit = { clips: e.clips.filter((_, i) => i !== index), ...(e.trim ? { trim: e.trim } : {}), ...(cuts.length ? { cuts: union(cuts) } : {}) }
  return index === e.clips.length - 1 ? { ...next, ...(e.trim ? { trim: [e.trim[0], 0] as [number, number] } : {}) } : next
}
/** Переставить файл (кроме первого). Вырезки внутри файлов едут вместе с ними. */
export function moveClip(e: LessonEdit, from: number, to: number): LessonEdit {
  if (from <= 0 || to <= 0 || from >= e.clips.length || to >= e.clips.length || from === to) return e
  const off = clipOffsets(e)
  const owner = (t: number) => { let i = 0; while (i < e.clips.length - 1 && t >= off[i + 1]) i++; return i }
  const clips = [...e.clips]; const [moved] = clips.splice(from, 1); clips.splice(to, 0, moved)
  const next = { ...e, clips }; const off2 = clipOffsets(next)
  const where = (i: number) => off2[clips.indexOf(e.clips[i])]
  const cuts = (e.cuts ?? []).map(([a, b]): [number, number] => { const i = owner(a); const d = where(i) - off[i]; return [a + d, Math.min(b, off[i] + e.clips[i].duration) + d] })
  return { ...next, ...(cuts.length ? { cuts: union(cuts) } : {}) }
}
export function appendClip(e: LessonEdit, url: string, duration: number): LessonEdit {
  return { ...e, clips: [...e.clips, { id: 'c' + Date.now().toString(36), url: url.trim(), duration }] }
}
/** Новый монтаж для записи урока: один файл, пока ничего не тронуто. */
export function initialEdit(url: string, duration: number): LessonEdit {
  return { clips: [{ id: 'c0', url: url.trim(), duration }] }
}
/** Пустой монтаж (один файл, без подрезки и вырезок) в урок не пишем. */
export function editWorthSaving(e: LessonEdit | undefined) {
  return !!e && (e.clips.length > 1 || !!e.trim || !!e.cuts?.length)
}
