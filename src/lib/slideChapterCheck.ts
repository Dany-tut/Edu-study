import { reportHandledIssue } from './webCrashReporting'
import { trackEvent } from './analytics'

/** Сводка прохода «По слайдам» от модуля расшифровки (slide-stats.json). */
export type SlideStats = {
  duration?: number
  region?: string
  requestedRegion?: string
  engine?: string
  mode?: string
  readFrames?: number
  framesWithTitle?: number
  distinctTitles?: number
  runningLabels?: string[]
  regionTried?: Array<{ region: string; distinctTitles?: number }> | null
}

export type SlideNotice = { kind: 'single' | 'widened'; title: string; text: string }

/** Не меньше этой длины одна глава на всю запись — сбой, а не результат. */
const SINGLE_TITLE_MIN_SECONDS = 180

/**
 * Что сказать учителю после «По слайдам». Одна глава на длинную запись
 * означает, что в выбранной области повторяется одна подпись (рубрика,
 * название курса) или заголовок обрезан — это показываем, а не молча «1».
 * Старый модуль без сводки: одна глава тоже подозрительна.
 */
export function slideChapterNotice(count: number, stats?: SlideStats | null): SlideNotice | null {
  const long = !stats?.duration || stats.duration >= SINGLE_TITLE_MIN_SECONDS
  if (count <= 1 && long) return {
    kind: 'single', title: 'Нашлась только одна глава',
    text: 'В выбранной области на всех слайдах одна и та же надпись — скорее всего, рубрика или название курса, а не заголовок слайда. Обведите на кадре название темы слайда и повторите. Текущие главы не изменены, пока вы не сохраните.',
  }
  if (stats?.requestedRegion && stats.region && stats.region !== stats.requestedRegion) return {
    kind: 'widened', title: 'Главы найдены в расширенной области',
    text: 'В выбранной рамке был только один заголовок на весь урок, поэтому модуль поискал заголовки вокруг неё. Проверьте названия глав перед сохранением.',
  }
  return null
}

/** Сбой «По слайдам» — в Sentry и в собственную аналитику (без названий слайдов). */
export function reportSlideChapterIssue(kind: 'single' | 'widened' | 'failed', details: { count?: number; stats?: SlideStats | null; message?: string }) {
  const { stats } = details
  const context = {
    count: details.count, message: details.message?.slice(0, 200),
    duration: stats?.duration, region: stats?.requestedRegion ?? stats?.region, usedRegion: stats?.region,
    engine: stats?.engine, scan: stats?.mode, readFrames: stats?.readFrames, framesWithTitle: stats?.framesWithTitle,
    distinctTitles: stats?.distinctTitles, runningLabels: stats?.runningLabels?.length ?? 0,
    regionTried: stats?.regionTried?.map(r => r.distinctTitles ?? null),
    moduleStats: !!stats,
  }
  const message = kind === 'failed' ? 'Slide chapters job failed' : kind === 'single' ? 'Slide chapters: single title for whole recording' : 'Slide chapters: zone widened'
  // Расширенная область — результат есть, это только счётчик в аналитике.
  if (kind !== 'widened') reportHandledIssue(message, { area: 'transcription', kind: 'slide-chapters-' + kind }, context)
  trackEvent('transcription_slide_chapters_' + kind, context)
}
