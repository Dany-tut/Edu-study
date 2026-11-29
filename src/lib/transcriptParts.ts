// Расшифровка склеенной записи (монтаж урока): модуль на Mac берёт файлы по
// одному, а результат складывается на общую шкалу записи.
export type RecordingPart = { url: string; offset: number; duration: number }
/* eslint-disable @typescript-eslint/no-explicit-any -- ответ модуля без схемы: проверяет readTranscript */
export type RawResult = { mode?: string; segments: any[]; chapters: any[]; montage?: any; voices?: { segments: unknown[]; voices: any[] } }
/** Сложить ответ модуля по одному файлу склейки в общий: время сдвигается на
 *  начало файла, паузы и голоса получают свои id, уже знакомые голоса (по имени
 *  из памяти голосов) сливаются с прежними. */
export function mergePartResult(acc: RawResult | undefined, s: any, part: RecordingPart, index: number): RawResult {
  const off = part.offset, tag = index ? `p${index + 1}-` : ''
  const segs = (Array.isArray(s?.segments) ? s.segments : []).map((x: any) => ({ ...x, start: x.start + off, end: x.end + off }))
  const chapters = (Array.isArray(s?.chapters) ? s.chapters : []).map((c: any) => ({ ...c, start: c.start + off }))
  const prevSegs = acc?.segments ?? []
  let voices = acc?.voices
  const sv = s?.voices && Array.isArray(s.voices.segments) && Array.isArray(s.voices.voices) ? s.voices : null
  if (sv) {
    const byLabel = new Map<string, string>((acc?.voices?.voices ?? []).filter((v: any) => v?.match?.label).map((v: any) => [v.match.label, v.id]))
    const rename = new Map<string, string>(sv.voices.map((v: any) => [v.id, (v?.match?.label && byLabel.get(v.match.label)) || tag + v.id]))
    voices = {
      segments: [...(acc?.voices?.segments ?? prevSegs.map(() => null)), ...sv.segments.map((id: unknown) => typeof id === 'string' ? rename.get(id) ?? id : id)],
      voices: [...(acc?.voices?.voices ?? []), ...sv.voices.filter((v: any) => !(v?.match?.label && byLabel.has(v.match.label))).map((v: any) => ({ ...v, id: rename.get(v.id) }))],
    }
  } else if (acc?.voices) voices = { ...acc.voices, segments: [...acc.voices.segments, ...segs.map(() => null)] }
  let montage = acc?.montage
  const m = s?.montage
  if (m && Array.isArray(m.quiet)) {
    const step = acc?.montage?.step ?? m.step
    let levels: number[] | undefined
    if (Array.isArray(m.levels) && m.step === step && (index === 0 || Array.isArray(acc?.montage?.levels))) {
      const lead = Math.round(off / step), prev = (acc?.montage?.levels ?? []).slice(0, lead)
      while (prev.length < lead) prev.push(-60)
      levels = [...prev, ...m.levels]
    }
    const floors = [m.floor, acc?.montage?.floor].filter(Number.isFinite) as number[]
    montage = { duration: off + (Number.isFinite(m.duration) ? m.duration : part.duration),
      quiet: [...(acc?.montage?.quiet ?? []), ...m.quiet.map((q: any) => ({ ...q, id: tag + q.id, start: q.start + off, end: q.end + off }))],
      ...(floors.length ? { floor: Math.min(...floors) } : {}), ...(levels ? { levels, step } : {}) }
  }
  return { mode: s?.mode ?? acc?.mode, segments: [...prevSegs, ...segs], chapters: [...(acc?.chapters ?? []), ...chapters], ...(montage ? { montage } : {}), ...(voices ? { voices } : {}) }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
