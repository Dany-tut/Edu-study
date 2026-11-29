// ─────────────────────────────────────────────────────────────────────────────
// Плеер записи урока — свой корпус поверх чужого движка
//
// ЗАЧЕМ. Раньше сюда просто вставлялся iframe, и ученик получал красную полосу
// YouTube с его кнопками, подсказками и «смотреть на YouTube» в углу. Внутри
// урока это чужой интерфейс: другие иконки, другие цвета, свои ссылки наружу.
//
// КАК УСТРОЕНО. Движок остаётся чужим (iframe), но управление у нас:
//   • YouTube — IFrame Player API (controls=0), команды через объект плеера;
//   • RuTube  — postMessage API того же вида, что уже был на странице урока;
//   • свой файл — обычный <video> без controls;
//   • Google Диск — публичный видеофайл через подписанный медиа-шлюз;
//   • чужая ссылка (teachstream и прочее) — оставляем как есть: у неё нет API,
//     рисовать поверх кнопки, которые ничего не нажимают, — обман.
// Поверх iframe лежит наш слой, а сам iframe получает pointer-events: none.
// Это ключевая деталь: чужой плеер не видит ни клика, ни наведения, поэтому его
// собственный интерфейс не всплывает — включая финальную сетку «похожих видео».
//
// ПРОГРЕСС. Каждые 250 мс спрашиваем время и копим отсмотренные отрезки
// (lib/videoProgress.ts). Перемотка отрезок разрывает, так что «перетащил в
// конец» просмотром не считается.
// ─────────────────────────────────────────────────────────────────────────────

import OpticalText from './OpticalText'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import {
  Play, Pause, RotateCcw, RotateCw, Volume2, Volume1, VolumeX,
  Maximize, Minimize, Subtitles, Gauge, Repeat,
  ChevronLeft, ChevronRight, Lock, LockOpen,
} from './icons/appIcons'
import type { VideoSource } from '../lib/videoSource'
import { r2CachedUrl, videoEmbedSrc } from '../lib/videoSource'
import { NativeVideoVolume } from '../lib/nativeVideoVolume'
import BlurDigits from './BlurDigits'
import { driveProxyAvailable, resolveDriveVideo } from '../lib/driveVideo'
import FadeText from './FadeText'
import './lessonVideoPlayer.css'
import { activeTimecodeIndex, type LessonTimecode } from '../data/lessonContent'
import { useNewYearSkin } from './season/video/useNewYearSkin'
import { ChapterFlake, OgonekThumb, PlayerGarland } from './season/video/PlayerSkin'
import { montageTimeline } from '../lib/lessonMontage'
import { useT } from '../lib/i18n'
import { trackEvent } from '../lib/analytics'
import { clientDiagnostics } from '../lib/incidentTelemetry'
import {
  addWatched, formatClock, hasResumePoint, MAX_STEP, watchedSeconds, watchRatio,
  withCompletion, withEndedReached, withNativePlayed, type VideoWatch,
} from '../lib/videoProgress'

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]
/** Через сколько нетронутые громкость/скорость закрываются сами. */
const POPOVER_IDLE_MS = 2500
/** Native video (including Drive via the media gateway) supports up to 10×.
 * YouTube keeps its separate engine limit. */
const FAST_RATES = [2.5, 3, 4, 5, 6, 7, 8, 9, 10]
/** Ползунок скорости плавный: положение между опорными ступенями, шаг 0.05×. */
const rateAtPos = (rates: number[], p: number) => {
  const i = Math.min(rates.length - 2, Math.max(0, Math.floor(p)))
  const r = rates[i] + (rates[i + 1] - rates[i]) * Math.min(1, Math.max(0, p - i))
  return Math.round(r * 20) / 20
}
const posOfRate = (rates: number[], r: number) => {
  if (r <= rates[0]) return 0
  for (let i = 0; i < rates.length - 1; i++) {
    if (r <= rates[i + 1]) return i + (r - rates[i]) / (rates[i + 1] - rates[i])
  }
  return rates.length - 1
}
/** Light desktop-only magnetic stop for important values on continuous sliders.
 * The threshold is measured in CSS pixels so it stays equally subtle at every
 * slider width and max value. Coarse pointers keep the native touch behavior. */
const snapRangeToStop = (input: HTMLInputElement, value: number, stop: number, enabled: boolean) => {
  if (!enabled) return value
  const min = Number(input.min)
  const max = Number(input.max)
  const width = input.getBoundingClientRect().width
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || width <= 0) return value
  const distancePx = Math.abs(value - stop) / (max - min) * width
  return distancePx <= 7 ? stop : value
}
/** Пальцем штатный range на iOS берётся только за бегунок, а он у нас нулевой
 *  ширины (видна одна заливка) — ползунок не двигался вовсе. Для касания и пера
 *  ведём значение сами, как ползунки пункта управления iOS: относительно, от
 *  места касания — касание без движения значение не меняет, палец двигает его
 *  на столько, на сколько проехал по видимой полосе. Мышь остаётся на штатном. */
const touchRange = (apply: (value: number, input: HTMLInputElement) => void) => {
  let drag: { id: number; x: number; from: number; width: number; span: number; input: HTMLInputElement } | null = null
  return {
    onPointerDown(e: React.PointerEvent<HTMLInputElement>) {
      if (e.pointerType === 'mouse') return
      const input = e.currentTarget
      const track = input.parentElement?.querySelector('.lesson-player-volume-level')?.getBoundingClientRect()
      const width = track?.width || input.getBoundingClientRect().width
      drag = { id: e.pointerId, x: e.clientX, from: Number(input.value), width, span: Number(input.max) - Number(input.min), input }
      input.setPointerCapture?.(e.pointerId)
      e.preventDefault()
    },
    onPointerMove(e: React.PointerEvent<HTMLInputElement>) {
      if (!drag || e.pointerId !== drag.id || drag.width <= 0) return
      const { input } = drag
      const v = Math.min(Number(input.max), Math.max(Number(input.min), drag.from + (e.clientX - drag.x) / drag.width * drag.span))
      apply(v, input)
    },
    end(e: React.PointerEvent<HTMLInputElement>) {
      if (drag && e.pointerId === drag.id) drag = null
    },
  }
}
const fmtRate = (r: number) => `${Math.round(r * 100) / 100}×`
/** Через столько без движения мыши панель управления уезжает. */
const IDLE_MS = 2600
/** Опрос времени. rAF в превью не работает (см. AudioPlayer) — только таймер. */
const TICK_MS = 250
/** Как часто прогресс уходит наружу (и в базу). */
const PERSIST_MS = 10000

// ── Жесты по кадру ──────────────────────────────────────────────────────────
// Кадр делится на три вертикальные полосы: в центре удержание берёт время
// (скраб), по краям — гонит вперёд и отматывает назад. Разводить их длиной
// удержания нельзя — «зажал справа» и «зажал две секунды» это одно и то же
// нажатие, и жест решался бы уже после того, как ученик начал вести.
const HOLD_SCRUB_MS = 2000
const HOLD_BOOST_MS = 400
/** Сколько секунд укладывается в ширину кадра: обычный шаг и точный. */
const SCRUB_SPAN = 90
const SCRUB_SPAN_FINE = 15
/** Увод вверх, после которого скраб становится точным. */
const FINE_DY = 60
/** Шаг ступени ускорения (2× → 3× → …) и увод вверх до защёлки. */
const BOOST_STEP_PX = 55
const LOCK_DY = 45
const MAX_BOOST = 5
/** Выше этого чужие движки скорость не принимают: YouTube молча игнорирует 3×
 *  и продолжает играть на 2× — плашка врала бы про ступень. */
const ENGINE_MAX_RATE = 2
/** Chromium preserves audible, pitch-corrected audio above 4× since Chrome 64.
 * Other engines may still impose their own audio limits. */
const FILE_MAX_RATE = 10
/** Такт скольжения по ролику. Назад движки не играют, а вперёд выше потолка
 *  своей ступени не умеют — оба случая берём шагами перемотки. */
const SKIM_TICK_MS = 120
/** Пауза перед одиночным тапом: ждём, не станет ли он двойным. */
const TAP_MS = 220
const DOUBLE_TAP_MS = 320
/** Столько пикселей нажатию прощается, прежде чем оно перестанет быть тапом. */
const TAP_SLOP = 12

/**
 * Размер коробки плеера.
 *
 * ЗАЧЕМ НЕ ПРОСТО ВЫСОТА. Раньше стояло `height: 54vh` при `width: 100%`, и на
 * широком мониторе коробка выходила почти 3:1. Ролик 16:9 вписывался в неё по
 * высоте, оставляя по трети экрана чёрного поля слева и справа: видео
 * получалось маленьким посреди пустой полосы. Поэтому коробка сама держит 16:9,
 * а от разрастания её удерживает не высота, а ширина — при MAX_VH высоты это
 * ровно MAX_VH·16/9. Так соотношение остаётся честным на любом экране, и полей
 * не появляется вовсе.
 */
const MAX_VH = 74
/** Предельная ширина колонки с видео — та, при которой 16:9 даёт MAX_VH высоты. */
export const PLAYER_MAX_W = `calc(${MAX_VH}vh * 16 / 9)`
/** Предельная высота плеера — по ней равняется и панель таймкодов рядом. */
export const PLAYER_MAX_H = `${MAX_VH}vh`

/** Pointer type controls gestures independently of viewport width. */
function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const onChange = (e: MediaQueryListEvent) => setCoarse(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return coarse
}

export interface LessonVideoHandle {
  /** Открыть плеер на этой секунде (или перемотать, если он уже играет). */
  seekPaused(seconds: number): void
  playFrom(seconds: number): void
  /** Пауза на текущем месте (для внешних элементов управления — окна монтажа). */
  pause(): void
}

interface Props {
  source: VideoSource
  /** Заголовок урока — уходит в title iframe и в подпись полноэкранного режима. */
  title: string
  /** Подпись на заставке: «🧪 Химия». Пустая — плашки нет. */
  badge?: React.ReactNode
  /** Длительность из карточки урока — показывается на заставке до запуска. */
  durationLabel?: string
  timecodes?: LessonTimecode[]
  /**
   * Сохранённый прогресс: отсюда берутся «продолжить» и закраска отсмотренного.
   * Дальше прогресс живёт ВНУТРИ плеера и меняется четыре раза в секунду —
   * поднимать такое в родителя нельзя, иначе вместе с секундой перерисовывался
   * бы весь урок: конспект, домашка, реакции.
   */
  initialWatch: VideoWatch
  /** Прогресс пора сохранить — раз в PERSIST_MS, на паузе и при уходе. */
  onPersist(next: VideoWatch): void
  /**
   * Текущая секунда и длина ролика — по ним родитель подсвечивает активный
   * таймкод. Зовётся раз в секунду, а не каждый тик: наверху от этого
   * перерисовывается вся страница урока.
   */
  onTime?(seconds: number, duration: number): void
  /** Монтаж урока: вырезанное плеер перепрыгивает, тихую работу ускоряет.
   *  Сам файл не меняется — это список отрезков по времени записи. */
  montage?: { skip: [number, number][]; fast: [number, number, number][] }
  /** Каждый тик (четверть секунды): время и идёт ли воспроизведение. Для
   *  окна монтажа, где шкала должна ехать вровень с видео; странице урока
   *  достаточно onTime раз в секунду. */
  onTick?(seconds: number, playing: boolean): void
  /**
   * Живой прогресс просмотра — для полосы «сколько отсмотрено», которая должна
   * ехать вместе с роликом, а не ждать очередного onPersist (раз в десять
   * секунд). Зовётся раз в секунду, тем же тактом, что и onTime.
   *
   * ВАЖНО: то, что приехало сюда, НЕЛЬЗЯ возвращать обратно в initialWatch —
   * плеер понимает новый объект как «прогресс приехал из базы» и сбрасывает
   * свой. Этим колбэком только рисуют; сохраняет по-прежнему onPersist.
   */
  onWatchTick?(w: VideoWatch): void
  /** Склеенная запись (монтаж урока): файлы идут подряд на общей шкале. Только
   *  для своих файлов (R2, mp4) — первый совпадает с source. Время, главы,
   *  монтаж и прогресс — по общей шкале, файлы переключаются сами. */
  clips?: { url: string; duration: number }[]
}

// ── Загрузчик YouTube IFrame API (один на страницу) ─────────────────────────
type YTPlayer = {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, allow: boolean): void
  setVolume(v: number): void; mute(): void; unMute(): void
  setPlaybackRate(r: number): void; getCurrentTime(): number; getDuration(): number
  getVideoLoadedFraction(): number; destroy(): void
  // Субтитрами управляем ТОЛЬКО через setOption/getOption. loadModule
  // ('captions') перезагружает модуль вместе с видео: проверено — ролик
  // отматывался на нуль и начинался заново.
  setOption(module: string, option: string, value: unknown): void
  getOption(module: string, option: string): unknown
}
/** Дорожка субтитров в ответе getOption('captions','tracklist'). */
type CaptionTrack = { languageCode?: string; vss_id?: string }
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer; PlayerState: Record<string, number> }
    onYouTubeIframeAPIReady?: () => void
  }
}
let ytApi: Promise<NonNullable<Window['YT']>> | null = null
function loadYouTubeApi(): Promise<NonNullable<Window['YT']>> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!ytApi) {
    ytApi = new Promise(resolve => {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!) }
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(s)
    })
  }
  return ytApi
}

const LessonVideoPlayerInner = forwardRef<LessonVideoHandle, Props>(function LessonVideoPlayer(
  { source: originalSource, title, badge, durationLabel, timecodes = [], initialWatch, onPersist, onTime, onWatchTick, montage, onTick, clips }, ref,
) {
  const t = useT()
  // Новогодний скин — только оформление; воспроизведение и учёт не меняются.
  const nySkin = useNewYearSkin()
  const touch = useCoarsePointer()
  const mouseSliderDrag = useRef(false)
  const [driveUrl, setDriveUrl] = useState('')
  const [driveError, setDriveError] = useState(false)
  const [driveAttempt, setDriveAttempt] = useState(0)
  /** Прямой поток Диска упал — дальше в этой сессии плеера берём его через
   *  российский прокси (у ученика из РФ `*.supabase.co` может резаться). */
  const [driveViaProxy, setDriveViaProxy] = useState(false)
  const [mediaError, setMediaError] = useState(false)
  /** Кеш R2 на VPS не отдал файл — дальше в этой сессии плеера берём r2.dev. */
  const [r2CacheBypass, setR2CacheBypass] = useState(false)
  const r2Cached = originalSource.kind === 'file' && !r2CacheBypass ? r2CachedUrl(originalSource.url) : undefined
  const source: VideoSource = originalSource.kind === 'gdrive' && driveUrl
    ? { kind: 'file', url: driveUrl }
    : r2Cached && originalSource.kind === 'file' ? { ...originalSource, url: r2Cached } : originalSource

  // ── Склеенная запись: несколько файлов на одной шкале ─────────────────────
  const multi = originalSource.kind === 'file' && clips && clips.length > 1 ? clips : undefined
  const clipStarts = useMemo(() => { const out: number[] = []; let acc = 0; for (const c of multi ?? []) { out.push(acc); acc += c.duration } return out }, [multi])
  const clipsTotal = multi ? multi.reduce((a, c) => a + c.duration, 0) : 0
  const [clipIdx, setClipIdx] = useState(0)
  const clipIdxRef = useRef(0); clipIdxRef.current = clipIdx
  const clipOffsetRef = useRef(0); clipOffsetRef.current = multi ? clipStarts[clipIdx] ?? 0 : 0
  /** Куда встать в файле, когда он загрузится (секунды внутри файла). */
  const clipSeek = useRef<number | null>(null)
  const clipLoaded = useRef(false)
  const clipFor = useCallback((t: number) => { let i = 0; while (multi && i < multi.length - 1 && t >= clipStarts[i + 1]) i++; return i }, [multi, clipStarts])
  const clipUrl = (i: number) => { const u = multi![i].url; return (!r2CacheBypass && r2CachedUrl(u)) || u }
  // Unknown pages stay embedded. Drive is resolved lazily into a native video
  // source through the authenticated media gateway.
  const custom = source.kind !== 'iframe'
  const canRate = source.kind !== 'rutube'   // у RuTube скорость не выставляется извне
  /** До какой ступени ускорение играет движком (со звуком), а не скольжением. */
  const engineMaxRate = source.kind === 'file' || source.kind === 'gdrive' ? FILE_MAX_RATE : ENGINE_MAX_RATE
  const canCaptions = source.kind === 'youtube'   // и только если дорожки нашлись, см. ccAvailable
  /** The menu respects the engine: up to 2× for YouTube, 10× for native video. */
  const rates = engineMaxRate > 2 ? [...RATES, ...FAST_RATES] : RATES

  const [watch, setWatch] = useState<VideoWatch>(initialWatch)
  const [started, setStarted] = useState(false)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(initialWatch.duration || 0)
  // Монтаж для ученика: шкала и время — без вырезанного, ускоренное сжато.
  const timeline = useMemo(() => montageTimeline(montage, duration, engineMaxRate), [montage, duration, engineMaxRate])
  const tv = (sec: number) => timeline ? timeline.view(sec) : sec
  const total = timeline ? timeline.total : duration
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [boostAvailable, setBoostAvailable] = useState(true)
  // Only CORS-readable media may be routed through Web Audio; opaque media would become silent.
  const canBoostVolume = boostAvailable && typeof AudioContext !== 'undefined' && (
    originalSource.kind === 'gdrive' || (source.kind === 'file' && (
      source.crossOrigin === 'anonymous' || new URL(source.url, location.href).origin === location.origin
    ))
  )
  const maxVolume = canBoostVolume ? 1.5 : 1
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  /** Положение ползунка скорости во время ведения — чтобы округление до 0.05× не дёргало заливку. */
  const [rateKnob, setRateKnob] = useState<number | null>(null)
  const [captions, setCaptions] = useState(false)
  /** У ролика нашлась хотя бы одна дорожка субтитров — только тогда есть CC. */
  const [ccAvailable, setCcAvailable] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [barVisible, setBarVisible] = useState(true)
  const [rateOpen, setRateOpen] = useState(false)
  const [volumeOpen, setVolumeOpen] = useState(false)
  /** Координаты меню скорости: оно живёт в портале, см. placeRateMenu. */
  const [ratePos, setRatePos] = useState<{ left: number; top: number } | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [hoverAt, setHoverAt] = useState<number | null>(null)
  const [posterFallback, setPosterFallback] = useState(false)
  /** Секунда, с которой плеер стартует. Задаётся до монтирования движка. */
  const [startAt, setStartAt] = useState(0)

  /** Жест, который сейчас держит кадр. */
  const [gesture, setGesture] = useState<'scrub' | 'ff' | 'rw' | null>(null)
  /** Ступень ускорения 2…5 и её защёлка. */
  const [boost, setBoost] = useState(2)
  const [boostLocked, setBoostLocked] = useState(false)
  /** 0…1 — насколько закрылся замок, пока ведут вверх. */
  const [lockFill, setLockFill] = useState(0)
  /** Секунда, с которой начали скраб, — от неё считается «+1:20». */
  const [scrubFrom, setScrubFrom] = useState(0)
  /** Отклик двойного тапа: ±10 секунд с той стороны, где тапнули. */
  const [skipFlash, setSkipFlash] = useState<{ side: 'left' | 'right'; n: number } | null>(null)

  const boxRef = useRef<HTMLDivElement>(null)
  const rateBtnRef = useRef<HTMLButtonElement>(null)
  const volumeBoxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioVolumeRef = useRef<NativeVideoVolume | null>(null)
  useEffect(() => () => { audioVolumeRef.current?.dispose(); audioVolumeRef.current = null }, [])
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const ytHostRef = useRef<HTMLDivElement>(null)
  const ytRef = useRef<YTPlayer | null>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const idleTimer = useRef<number | null>(null)
  /** Время RuTube приходит событиями — держим последнее значение здесь. */
  const ruTime = useRef(0)
  const ruPlaying = useRef(false)
  /** Предыдущий тик: по разнице решаем, просмотр это или перемотка. */
  const lastTick = useRef<number | null>(null)
  const lastTickWall = useRef(performance.now())
  const expectedSeekUntil = useRef(0)
  const lastJumpReport = useRef(0)
  const bufferStartedAt = useRef<number | null>(null)
  const bufferReported = useRef(false)
  const bufferTimer = useRef<number | null>(null)
  const playbackStartedReported = useRef(false)
  const playbackRequestedAt = useRef<number | null>(null)
  const lastFrameQuality = useRef<{ dropped: number; decoded: number } | null>(null)
  const lastDroppedFrameReport = useRef(0)
  const noPictureReported = useRef(false)
  /** Начало непрерывно отсматриваемого куска — от него растёт текущий отрезок. */
  const segStart = useRef<number | null>(null)
  /** Последняя секунда, отданная наружу. */
  const lastReported = useRef(-1)
  /** Дорожка субтитров, которую включает кнопка CC (первая доступная). */
  const ccTrack = useRef<CaptionTrack | null>(null)
  /** Что выбрал ученик: сторож на старте гасит дорожку, если YouTube включил её сам. */
  const captionsRef = useRef(false)
  /** Актуальный прогресс без ре-подписок таймера. */
  const watchRef = useRef(watch)
  watchRef.current = watch
  const onPersistRef = useRef(onPersist)
  onPersistRef.current = onPersist
  const onTimeRef = useRef(onTime)
  onTimeRef.current = onTime
  const onWatchTickRef = useRef(onWatchTick)
  onWatchTickRef.current = onWatchTick
  /** Подпись последнего сохранённого состояния — чтобы не писать одно и то же. */
  const savedSig = useRef('')
  /** Что мы сами только что отдали наверх: оно вернётся пропом, и принимать его
   *  обратно нельзя — за время круга плеер уже уехал на пару тиков вперёд. */
  const lastEmitted = useRef<VideoWatch | null>(null)

  useEffect(() => {
    if (!started || originalSource.kind !== 'gdrive') return
    let alive = true
    setDriveError(false)
    resolveDriveVideo(originalSource.id, { viaProxy: driveViaProxy }).then(url => {
      if (alive) { setDriveUrl(url); setMediaError(false) }
    }).catch(() => { if (alive) setDriveError(true) })
    return () => { alive = false }
  }, [started, originalSource.kind === 'gdrive' ? originalSource.id : '', driveAttempt, driveViaProxy])

  /** Громкость и скорость закрываются сами, если их не трогают 2,5 с: выбрал
   *  значение и отпустил — таблетка не висит поверх кадра. Пока ползунок зажат
   *  или по таблетке водят мышью, отсчёт начинается заново. */
  const popIdleTimer = useRef<number | null>(null)
  const sliderHeld = useRef(false)
  const bumpPopIdle = useCallback(() => {
    if (popIdleTimer.current) window.clearTimeout(popIdleTimer.current)
    popIdleTimer.current = window.setTimeout(() => {
      popIdleTimer.current = null
      if (sliderHeld.current) { bumpPopIdle(); return }
      setVolumeOpen(false); setRateOpen(false); setRateKnob(null)
    }, POPOVER_IDLE_MS)
  }, [])
  useEffect(() => {
    if (!volumeOpen && !rateOpen) return
    bumpPopIdle()
    return () => { if (popIdleTimer.current) window.clearTimeout(popIdleTimer.current); popIdleTimer.current = null }
  }, [volumeOpen, rateOpen, bumpPopIdle])
  const popIdleHandlers = {
    onPointerMove: bumpPopIdle,
    onPointerDown: () => { sliderHeld.current = true; bumpPopIdle() },
    onPointerUp: () => { sliderHeld.current = false; bumpPopIdle() },
    onPointerCancel: () => { sliderHeld.current = false; bumpPopIdle() },
    onKeyDown: bumpPopIdle,
  }

  useEffect(() => {
    if (!volumeOpen) return
    const close = (e: PointerEvent) => {
      if (!volumeBoxRef.current?.contains(e.target as Node)) setVolumeOpen(false)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [volumeOpen])

  // Обработчики жеста живут в window-подписках и переживают ре-рендеры, поэтому
  // всё изменчивое читают из ссылок, а не из замыкания.
  const currentRef = useRef(0); currentRef.current = current
  const durationRef = useRef(0); durationRef.current = duration
  const rateRef = useRef(1); rateRef.current = rate
  const montageRef = useRef(montage); montageRef.current = montage
  const onTickRef = useRef(onTick); onTickRef.current = onTick
  /** Скорость, которую сейчас держит монтаж (null — скорость ученика). */
  const montageRate = useRef<number | null>(null)
  /** Скорость монтажа сейчас — для плашки «Ускорено ×4» поверх кадра. */
  const [montageFast, setMontageFast] = useState<number | null>(null)
  const pausedRef = useRef(false); pausedRef.current = paused
  const playerKind = originalSource.kind === 'gdrive' ? 'gdrive' : source.kind
  const playerMeta = (extra: Record<string, unknown> = {}) => {
    const video = videoRef.current
    let bufferedAheadSeconds: number | null = null
    if (video) {
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= video.currentTime) {
          bufferedAheadSeconds = Math.round((video.buffered.end(i) - video.currentTime) * 10) / 10
          break
        }
      }
    }
    return {
      player: playerKind,
      ...clientDiagnostics(),
      current_seconds: Math.max(0, Math.round(currentRef.current)),
      duration_seconds: Math.max(0, Math.round(durationRef.current)),
      playback_rate: video?.playbackRate ?? rateRef.current,
      ...(video ? { ready_state: video.readyState, network_state: video.networkState,
        video_width: video.videoWidth, video_height: video.videoHeight, buffered_ahead_seconds: bufferedAheadSeconds } : {}),
      ...extra,
    }
  }
  useEffect(() => {
    if (started && playbackRequestedAt.current === null) playbackRequestedAt.current = performance.now()
  }, [started])
  const reportPlaybackStarted = () => {
    if (playbackStartedReported.current) return
    playbackStartedReported.current = true
    const requestedAt = playbackRequestedAt.current
    trackEvent('video_playback_started', playerMeta({ startup_ms: requestedAt === null ? null : Math.round(performance.now() - requestedAt) }))
  }
  const reportBufferStart = () => {
    if (bufferStartedAt.current !== null) return
    bufferStartedAt.current = performance.now()
    bufferReported.current = false
    bufferTimer.current = window.setTimeout(() => {
      if (bufferStartedAt.current === null || bufferReported.current) return
      bufferReported.current = true
      trackEvent('video_buffering_start', playerMeta({ startup: !playbackStartedReported.current }))
    }, 750)
  }
  const reportBufferEnd = () => {
    const startedAt = bufferStartedAt.current
    if (startedAt === null) return
    const durationMs = Math.round(performance.now() - startedAt)
    if (bufferTimer.current !== null) window.clearTimeout(bufferTimer.current)
    bufferTimer.current = null
    if (bufferReported.current) trackEvent('video_buffering_end', playerMeta({ duration_ms: durationMs }))
    bufferStartedAt.current = null
    bufferReported.current = false
  }
  useEffect(() => () => {
    if (bufferTimer.current !== null) window.clearTimeout(bufferTimer.current)
  }, [])
  useEffect(() => {
    if (!started || source.kind === 'youtube' || source.kind === 'rutube') return
    noPictureReported.current = false
    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!video || video.paused || video.ended) return
      const quality = video.getVideoPlaybackQuality?.()
      const dropped = quality?.droppedVideoFrames ?? (video as HTMLVideoElement & { webkitDroppedFrameCount?: number }).webkitDroppedFrameCount
      const decoded = quality?.totalVideoFrames ?? (video as HTMLVideoElement & { webkitDecodedFrameCount?: number }).webkitDecodedFrameCount
      if (typeof dropped !== 'number' || typeof decoded !== 'number') return
      // Чёрный экран при идущем таймлайне: видеодорожка не декодируется (HEVC/H.265
      // на Android, который браузер не умеет) — звук/прогресс идут, а кадров
      // декодировано 0. Ловим ОДИН раз за ролик, чтобы такое было видно явно.
      if (!noPictureReported.current && video.currentTime > 3 && video.readyState >= 2 && decoded === 0) {
        noPictureReported.current = true
        trackEvent('video_no_picture', playerMeta({ reason: 'no-frames-decoded' }))
      }
      const previous = lastFrameQuality.current
      lastFrameQuality.current = { dropped, decoded }
      if (!previous) return
      const droppedDelta = Math.max(0, dropped - previous.dropped)
      const decodedDelta = Math.max(0, decoded - previous.decoded)
      const sampledFrames = droppedDelta + decodedDelta
      if (droppedDelta < 3 || sampledFrames < 30 || droppedDelta / sampledFrames < 0.02 || performance.now() - lastDroppedFrameReport.current < 10000) return
      lastDroppedFrameReport.current = performance.now()
      trackEvent('video_dropped_frames', playerMeta({ dropped_frames_interval: droppedDelta, decoded_frames_interval: decodedDelta,
        dropped_frames_total: dropped, decoded_frames_total: decoded, sample_interval_ms: 5000 }))
    }, 5000)
    return () => window.clearInterval(timer)
  }, [started, source.kind])
  const gestureRef = useRef<'scrub' | 'ff' | 'rw' | null>(null)
  const boostRef = useRef(2)
  const lockedRef = useRef(false)
  /** Секунда, которую сейчас «держит» скраб. */
  const scrubRef = useRef(0)
  const holdTimer = useRef<number | null>(null)
  const tapTimer = useRef<number | null>(null)
  const skimTimer = useRef<number | null>(null)
  const lastTap = useRef<{ at: number; zone: 'left' | 'center' | 'right' } | null>(null)
  const flashN = useRef(0)

  // Прогресс подъехал из базы (или сменился урок) — принимаем как есть.
  useEffect(() => {
    if (initialWatch === lastEmitted.current) return
    setWatch(initialWatch)
    setDuration(d => d || initialWatch.duration || 0)
    savedSig.current = ''
  }, [initialWatch])

  const syncNativeWatch = useCallback(() => {
    const video = videoRef.current
    if (!video) return watchRef.current
    const next = withNativePlayed(watchRef.current, video)
    watchRef.current = next
    setWatch(next)
    return next
  }, [])

  const persist = useCallback(() => {
    // Read played immediately: a background tab may not have had a recent tick.
    const w = syncNativeWatch()
    const sig = `${Math.round(w.position)}|${Math.round(watchedSeconds(w.ranges))}|${w.completed}`
    if (sig === savedSig.current) return
    savedSig.current = sig
    lastEmitted.current = w
    onWatchTickRef.current?.(w)
    onPersistRef.current(w)
  }, [syncNativeWatch])

  // Сохраняем по таймеру, на паузе и при уходе со страницы. Вкладку закрывают
  // чаще, чем доводят ролик до конца, — без pagehide терялись бы последние
  // минуты просмотра.
  useEffect(() => {
    if (!started) return
    const id = window.setInterval(persist, PERSIST_MS)
    const onHide = () => persist()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', persist)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', persist)
      persist()
    }
  }, [started, persist])

  useEffect(() => { if (paused) persist() }, [paused, persist])

  // ── Команды движку ────────────────────────────────────────────────────────
  const ruSend = useCallback((type: string, data: Record<string, unknown> = {}) => {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ type, data }), '*')
  }, [])

  // A frame tap waits for a possible double tap. An explicit control supersedes
  // that pending action; otherwise its late toggle can undo Play or Pause.
  const cancelFrameTap = useCallback(() => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current)
    tapTimer.current = null
    lastTap.current = null
  }, [])

  const doPlay = useCallback(() => {
    cancelFrameTap()
    pausedRef.current = false
    if (source.kind === 'youtube') ytRef.current?.playVideo()
    else if (source.kind === 'rutube') ruSend('player:play')
    else {
      const video = videoRef.current
      if (!video) return
      void audioVolumeRef.current?.resume().catch(() => {})
      // Keep Play available until the media engine confirms playback. A rejected
      // or interrupted play() must not leave a paused video with Pause controls.
      void video.play().catch(() => {
        if (videoRef.current === video) setPaused(video.paused)
      })
    }
    // Native onPlay and embedded state events confirm the actual state.
  }, [source.kind, ruSend, cancelFrameTap])

  const doPause = useCallback(() => {
    cancelFrameTap()
    pausedRef.current = true
    if (source.kind === 'youtube') ytRef.current?.pauseVideo()
    else if (source.kind === 'rutube') ruSend('player:pause')
    else videoRef.current?.pause()
    setPaused(true)
  }, [source.kind, ruSend, cancelFrameTap])

  const doSeek = useCallback((sec: number) => {
    cancelFrameTap()
    const s = Math.max(0, duration ? Math.min(sec, duration - 0.3) : sec)
    expectedSeekUntil.current = performance.now() + 2500
    // Разрываем накопление: перемотанный кусок отсмотренным не считается.
    lastTick.current = null
    segStart.current = null
    setCurrent(s)
    setWatch(w => ({ ...w, position: s }))
    if (source.kind === 'youtube') ytRef.current?.seekTo(s, true)
    else if (source.kind === 'rutube') { ruTime.current = s; ruSend('player:setCurrentTime', { time: s }) }
    else if (videoRef.current && multi) {
      const i = clipFor(s)
      if (i !== clipIdxRef.current) { clipSeek.current = s - clipStarts[i]; setClipIdx(i) }
      else videoRef.current.currentTime = s - clipStarts[i]
    }
    else if (videoRef.current) videoRef.current.currentTime = s
  }, [source.kind, duration, ruSend, cancelFrameTap, multi, clipFor, clipStarts])

  const applyVolume = useCallback((v: number, m: boolean) => {
    if (source.kind === 'youtube') {
      ytRef.current?.setVolume(Math.round(v * 100))
      if (m || v === 0) ytRef.current?.mute(); else ytRef.current?.unMute()
    } else if (source.kind === 'rutube') {
      ruSend('player:setVolume', { volume: m ? 0 : v })
      ruSend(m || v === 0 ? 'player:mute' : 'player:unMute')
    } else if (videoRef.current) {
      if (audioVolumeRef.current && !audioVolumeRef.current.isFor(videoRef.current)) {
        audioVolumeRef.current.dispose(); audioVolumeRef.current = null
      }
      if (v > 1 && !audioVolumeRef.current) audioVolumeRef.current = new NativeVideoVolume(videoRef.current)
      if (audioVolumeRef.current) {
        void audioVolumeRef.current.setLevel(v, m).catch(() => {
          setBoostAvailable(false); setVolume(Math.min(1, v))
          if (videoRef.current) videoRef.current.volume = Math.min(1, v)
        })
      } else {
        videoRef.current.volume = Math.min(1, v)
        videoRef.current.muted = m || v === 0
      }
    }
  }, [source.kind, ruSend])

  const applyRate = useCallback((r: number, closeMenu = true) => {
    try {
      if (source.kind === 'youtube') ytRef.current?.setPlaybackRate(r)
      else if (videoRef.current) {
        videoRef.current.preservesPitch = true
        videoRef.current.playbackRate = r
      }
      setRate(r)
    } catch {
      // Unsupported rates must not leave a misleading speed label.
      setRate(videoRef.current?.playbackRate ?? 1)
    }
    if (closeMenu) setRateOpen(false)
  }, [source.kind])

  // Модуль субтитров грузится вместе с плеером (cc_load_policy), а кнопка лишь
  // показывает и прячет дорожку — так переключение не трогает воспроизведение.
  const toggleCaptions = useCallback(() => {
    const p = ytRef.current
    if (!p) return
    const next = !captions
    captionsRef.current = next
    setCaptions(next)
    try {
      if (next && !ccTrack.current) {
        const list = (p.getOption('captions', 'tracklist') as CaptionTrack[] | undefined) ?? []
        if (list.length) ccTrack.current = list[0]
      }
      p.setOption('captions', 'track', next ? (ccTrack.current ?? {}) : {})
    } catch { /* у ролика может не быть субтитров вовсе */ }
  }, [captions])

  const playFrom = useCallback((sec: number) => {
    if (!started) { setStartAt(sec); setStarted(true); return }
    doSeek(sec)
    doPlay()
  }, [started, doSeek, doPlay])

  const [readingAt, setReadingAt] = useState<number>()
  useImperativeHandle(ref, () => ({ playFrom, seekPaused(sec: number) {
    if (started) { doPause(); doSeek(sec) }
    else { setReadingAt(sec); setStartAt(sec) }
  }, pause() { if (started) doPause() } }), [playFrom, started, doPause, doSeek])

  // ── YouTube: поднимаем плеер, когда ученик нажал «смотреть» ───────────────
  useEffect(() => {
    if (!started || source.kind !== 'youtube') return
    let alive = true
    let player: YTPlayer | null = null

    loadYouTubeApi().then(YT => {
      if (!alive || !ytHostRef.current) return
      player = new YT.Player(ytHostRef.current, {
        videoId: source.id,
        playerVars: {
          controls: 0, disablekb: 1, modestbranding: 1, rel: 0, fs: 0,
          iv_load_policy: 3, playsinline: 1, autoplay: 1,
          // Модуль субтитров поднимается сразу вместе с роликом — включать его
          // позже нельзя, loadModule перезапускает видео с нуля. Саму дорожку
          // гасим на onReady, кнопка CC потом только показывает и прячет её.
          cc_load_policy: 1,
          start: Math.floor(startAt), origin: window.location.origin,
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            if (!alive) return
            ytRef.current = e.target
            setDuration(e.target.getDuration() || 0)
            e.target.setPlaybackRate(rate)
            e.target.playVideo()
            // Гасим дорожку, поднятую через cc_load_policy (или настройкой
            // «всегда показывать субтитры» в аккаунте YouTube), и запоминаем,
            // какая вообще есть. Модуль и список появляются не сразу, а гашение
            // до загрузки модуля не срабатывает — поэтому первые 12 с сторож
            // каждые полсекунды гасит дорожку, если ученик её не включал.
            // Кнопка CC появляется, как только нашлась дорожка или показанная.
            const quiet = () => { try { e.target.setOption('captions', 'track', {}) } catch { /* нет модуля */ } }
            quiet()
            let tries = 0
            const probe = window.setInterval(() => {
              tries += 1
              if (!alive) { window.clearInterval(probe); return }
              let list: CaptionTrack[] = []
              let shown: CaptionTrack | undefined
              try { list = (e.target.getOption('captions', 'tracklist') as CaptionTrack[]) ?? [] } catch { /* ещё не готов */ }
              try { shown = e.target.getOption('captions', 'track') as CaptionTrack | undefined } catch { /* ещё не готов */ }
              const showing = !!shown?.languageCode
              if (!ccTrack.current) ccTrack.current = list[0] ?? (showing ? shown! : null)
              if (list.length || showing) setCcAvailable(true)
              if (showing && !captionsRef.current) quiet()
              if (tries >= 24) window.clearInterval(probe)
            }, 500)
          },
          onStateChange: (e: { data: number }) => {
            if (!alive) return
            const S = window.YT?.PlayerState
            if (!S) return
            if (e.data === S.BUFFERING) reportBufferStart()
            if (e.data === S.PLAYING) {
              reportBufferEnd()
              reportPlaybackStarted()
              setPaused(false); setEnded(false); setDuration(d => d || ytRef.current?.getDuration() || 0)
            }
            if (e.data === S.PAUSED) setPaused(true)
            if (e.data === S.ENDED) { setPaused(true); setEnded(true) }
          },
          onError: (e: { data: number }) => {
            if (!alive) return
            trackEvent('video_playback_error', playerMeta({ engine_error_code: e.data }))
          },
        },
      })
    })

    return () => {
      alive = false
      try { player?.destroy() } catch { /* плеер мог не успеть подняться */ }
      ytRef.current = null
    }
    // startAt меняется только до запуска, rate применяется отдельной командой —
    // пересоздавать плеер на них нельзя, иначе ролик перезапустится с нуля.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, source.kind, source.kind === 'youtube' ? source.id : ''])

  // ── RuTube: события приходят postMessage'ем ───────────────────────────────
  useEffect(() => {
    if (!started || source.kind !== 'rutube') return
    const onMessage = (e: MessageEvent) => {
      if (typeof e.data !== 'string') return
      let msg: { type?: string; data?: { time?: number; duration?: number; state?: string; error?: string | number } }
      try { msg = JSON.parse(e.data) } catch { return }
      switch (msg.type) {
        case 'player:ready':
          ruSend('player:play')
          if (startAt > 0) ruSend('player:setCurrentTime', { time: startAt })
          break
        case 'player:currentTime':
          if (typeof msg.data?.time === 'number') ruTime.current = msg.data.time
          break
        case 'player:durationChange':
          if (typeof msg.data?.duration === 'number') setDuration(msg.data.duration)
          break
        case 'player:error':
          trackEvent('video_playback_error', playerMeta({ engine_error_code: typeof msg.data?.error === 'number' ? msg.data.error : 'rutube-error' }))
          break
        case 'player:changeState': {
          const st = msg.data?.state
          if (typeof st === 'string' && /buffer/i.test(st)) reportBufferStart()
          if (st === 'playing') reportBufferEnd()
          ruPlaying.current = st === 'playing'
          if (st === 'playing') {
            reportPlaybackStarted()
            setPaused(false); setEnded(false)
          }
          if (st === 'paused' || st === 'stopped') setPaused(true)
          if (st === 'ended') { setPaused(true); setEnded(true) }
          break
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [started, source.kind, startAt, ruSend])

  // ── Тик: время, буфер и накопление отсмотренного ──────────────────────────
  useEffect(() => {
    if (!started || !custom) return
    const tick = () => {
      let time = 0
      let dur = 0
      let playing = false
      if (source.kind === 'youtube' && ytRef.current) {
        time = ytRef.current.getCurrentTime() || 0
        dur = ytRef.current.getDuration() || 0
        playing = !paused
        setBuffered(ytRef.current.getVideoLoadedFraction() || 0)
      } else if (source.kind === 'rutube') {
        time = ruTime.current
        playing = ruPlaying.current
      } else if (videoRef.current) {
        const v = videoRef.current
        const off = clipOffsetRef.current
        time = off + v.currentTime
        dur = multi ? clipsTotal : v.duration || 0
        playing = !v.paused && !v.ended
        setBuffered(v.buffered.length ? (off + v.buffered.end(v.buffered.length - 1)) / ((multi ? clipsTotal : v.duration) || 1) : 0)
      }

      const known = dur || duration
      if (dur && Math.abs(dur - duration) > 0.5) setDuration(dur)
      // Монтаж: во время воспроизведения (не при перемотке и не на «перемотке
      // зажатием») вырезанное пропускаем, тихую работу играем быстрее.
      const m = montageRef.current
      if (m && playing && !scrubbing && !gestureRef.current) {
        const cut = m.skip.find(([a, b]) => time >= a && time < b - 0.25)
        if (cut) {
          // Вырезанное — не «недосмотренное»: иначе прогресс ученика не дойдёт до конца.
          setWatch(w => withCompletion({ ...w, ranges: addWatched(w.ranges.map(([x, y]): [number, number] => [x, y]), cut[0], cut[1]) }))
          doSeek(cut[1]); return
        }
        const fast = m.fast.find(([a, b]) => time >= a && time < b)
        const want = fast ? Math.min(fast[2], engineMaxRate) : null
        if (want !== montageRate.current) {
          montageRate.current = want
          setMontageFast(want)
          const r = want ?? rateRef.current
          if (source.kind === 'youtube') ytRef.current?.setPlaybackRate(r)
          else if (videoRef.current) { videoRef.current.preservesPitch = true; videoRef.current.playbackRate = r }
        }
      }
      if (!scrubbing) onTickRef.current?.(time, playing)
      if (!scrubbing) {
        setCurrent(time)
        // Наружу — только на смене целой секунды: там от каждого вызова
        // перерисовывается конспект с домашкой.
        if (Math.floor(time) !== Math.floor(lastReported.current)) {
          lastReported.current = time
          onTimeRef.current?.(time, known)
          // Отрезки уже посчитаны предыдущим тиком и лежат в watchRef —
          // отдаём их как есть, отставание в четверть секунды не видно.
          onWatchTickRef.current?.(watchRef.current)
        }
      }

      // Native played is maintained by the media engine, independent of timer cadence.
      // Keep the sampled-time guard below only for embedded YouTube/RuTube players.
      if (videoRef.current) { syncNativeWatch(); return }

      // Копим не разницу двух тиков, а отрезок от начала непрерывного куска до
      // текущей секунды. Шаг тика (0.25 с) короче MIN_SEGMENT, и по-тиковые
      // кусочки отбрасывались бы все до единого — просмотр не набирался вовсе.
      // Отрезки склеиваются при добавлении, так что растёт один и тот же.
      const prev = lastTick.current
      const now = performance.now()
      const elapsed = Math.max(0, (now - lastTickWall.current) / 1000)
      lastTickWall.current = now
      if (prev !== null && playing && elapsed > 0 && elapsed < 2 && now > expectedSeekUntil.current) {
        const expectedStep = elapsed * rateRef.current
        const delta = time - prev
        if (Math.abs(delta - expectedStep) >= 3 && now - lastJumpReport.current >= 5000) {
          lastJumpReport.current = now
          trackEvent('video_unexpected_seek', playerMeta({ delta_seconds: Math.round(delta * 10) / 10, elapsed_ms: Math.round(elapsed * 1000) }))
        }
      }
      lastTick.current = playing ? time : null
      if (!playing) { segStart.current = null; return }
      const step = prev === null ? Infinity : time - prev
      // Пауза, начало куска или перемотка — начинаем отрезок заново, пропуск
      // между ними отсмотренным не считается.
      const playingRate = rateRef.current
      if (step <= 0 || step > Math.max(MAX_STEP, playingRate * Math.min(elapsed, 2) * 1.5)) { segStart.current = time; return }
      const from = segStart.current ?? prev!

      setWatch(base => withCompletion({
        ...base,
        ranges: addWatched(base.ranges, from, time),
        position: time,
        duration: dur || base.duration || duration,
      }))
    }
    // На паузе не тикаем: один замер, чтобы зафиксировать позицию, и тишина.
    // Раньше таймер шёл четыре раза в секунду и на паузе, и после конца ролика.
    tick()
    if (paused) return
    const id = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(id)
  }, [started, custom, source.kind, paused, scrubbing, duration, syncNativeWatch, doSeek, engineMaxRate])

  // ── Меню скорости ─────────────────────────────────────────────────────────
  // Корпус плеера режет всё лишнее (overflow: hidden), а на телефоне он ниже
  // самого меню — раскрытый список обрезался сверху. Поэтому меню рисуется в
  // портале с position: fixed, а координаты считаем от кнопки: над ней, если
  // сверху есть место, иначе под ней; по горизонтали — не вылезая за экран.
  const RATE_MENU_W = 248
  const placeRateMenu = useCallback(() => {
    const btn = rateBtnRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const h = 54
    const gap = 8
    const top = r.top - gap - h >= 8 ? r.top - gap - h : Math.min(r.bottom + gap, window.innerHeight - h - 8)
    const left = Math.max(8, Math.min(r.right - RATE_MENU_W, window.innerWidth - RATE_MENU_W - 8))
    setRatePos({ left, top: Math.max(8, top) })
  }, [])

  useEffect(() => {
    if (!rateOpen) return
    placeRateMenu()
    const onScroll = () => placeRateMenu()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    // Закрытие — по нажатию мимо меню. На тач-экране pointerleave срабатывает
    // раньше click по пункту, поэтому закрывать по уходу указателя нельзя.
    const onDown = (e: PointerEvent) => {
      const el = e.target as Node | null
      if (rateBtnRef.current?.contains(el as Node)) return
      if (el && (el as HTMLElement).closest?.('[data-rate-menu]')) return
      setRateOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('pointerdown', onDown, true)
    }
  }, [rateOpen, fullscreen, placeRateMenu])

  // ── Автоскрытие панели ────────────────────────────────────────────────────
  const wake = useCallback(() => {
    setBarVisible(true)
    if (idleTimer.current) window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      // Пока мышь в меню скорости или на ползунке — панель не прячем.
      if (!scrubbing && !rateOpen && !volumeOpen) setBarVisible(false)
    }, IDLE_MS)
  }, [scrubbing, rateOpen, volumeOpen])

  useEffect(() => {
    if (paused || !started) { setBarVisible(true); return }
    wake()
    return () => { if (idleTimer.current) window.clearTimeout(idleTimer.current) }
  }, [paused, started, wake])

  // ── Полный экран ──────────────────────────────────────────────────────────
  // iPhone Safari НЕ поддерживает Element.requestFullscreen — только нативный
  // webkitEnterFullscreen на самом <video>. Без этого фолбэка кнопка «на весь
  // экран» на айфоне молча ничего не делала (тихий провал, в телеметрию ничего
  // не летело). Теперь: пробуем стандартный API, падаем в нативный, и в ЛЮБОМ
  // случае пишем событие — попытка/открыли/закрыли/не смогли.
  const enterWebkitVideoFullscreen = useCallback((via: string) => {
    const video = videoRef.current as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void; webkitSupportsFullscreen?: boolean
    }) | null
    if (!video?.webkitEnterFullscreen || video.webkitSupportsFullscreen === false) {
      trackEvent('video_fullscreen_failed', playerMeta({ method: 'none', via, message: 'no fullscreen API' }))
      return false
    }
    trackEvent('video_fullscreen', playerMeta({ action: 'enter', method: 'webkit-video', via }))
    const onBegin = () => { setFullscreen(true); trackEvent('video_fullscreen', playerMeta({ action: 'opened', method: 'webkit-video' })) }
    const onEnd = () => {
      setFullscreen(false); trackEvent('video_fullscreen', playerMeta({ action: 'closed', method: 'webkit-video' }))
      video.removeEventListener('webkitbeginfullscreen', onBegin)
      video.removeEventListener('webkitendfullscreen', onEnd)
    }
    video.addEventListener('webkitbeginfullscreen', onBegin, { once: true })
    video.addEventListener('webkitendfullscreen', onEnd, { once: true })
    try { video.webkitEnterFullscreen(); return true } catch (e) {
      video.removeEventListener('webkitbeginfullscreen', onBegin)
      video.removeEventListener('webkitendfullscreen', onEnd)
      trackEvent('video_fullscreen_failed', playerMeta({ method: 'webkit-video', via, message: String((e as Error)?.message ?? e) }))
      return false
    }
  }, [])

  const toggleFullscreen = useCallback(() => {
    cancelFrameTap()
    const el = boxRef.current
    if (!el) return
    if (document.fullscreenElement) { void document.exitFullscreen(); return }
    // Стандартный Fullscreen API: десктоп, Android, iPad-Safari.
    if (el.requestFullscreen) {
      trackEvent('video_fullscreen', playerMeta({ action: 'enter', method: 'element' }))
      el.requestFullscreen().catch((e: unknown) => {
        trackEvent('video_fullscreen_failed', playerMeta({ method: 'element', message: String((e as Error)?.message ?? e) }))
        enterWebkitVideoFullscreen('element-rejected')
      })
      return
    }
    // iPhone Safari: стандартного API нет — сразу нативный на <video>.
    enterWebkitVideoFullscreen('no-element-api')
  }, [cancelFrameTap, enterWebkitVideoFullscreen])
  useEffect(() => {
    const onFs = () => {
      const open = document.fullscreenElement === boxRef.current
      setFullscreen(open)
      trackEvent('video_fullscreen', playerMeta({ action: open ? 'opened' : 'closed', method: 'element' }))
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  // ── Клавиши (когда фокус на плеере) ───────────────────────────────────────
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!started || !custom) return
    if (e.key !== 'Escape' && (e.target as HTMLElement).closest('button, input, a')) return
    const step = e.shiftKey ? 30 : 10
    switch (e.key) {
      case ' ': case 'k': case 'K': e.preventDefault(); paused ? doPlay() : doPause(); break
      case 'ArrowLeft': e.preventDefault(); doSeek(current - step); break
      case 'ArrowRight': e.preventDefault(); doSeek(current + step); break
      case 'ArrowUp': e.preventDefault(); { const v = Math.min(maxVolume, volume + 0.1); setVolume(v); setMuted(false); applyVolume(v, false) } break
      case 'ArrowDown': e.preventDefault(); { const v = Math.max(0, volume - 0.1); setVolume(v); applyVolume(v, muted) } break
      case 'm': case 'M': { const m = !muted; setMuted(m); applyVolume(volume, m) } break
      case 'f': case 'F': toggleFullscreen(); break
      case 'Escape': setRateOpen(false); setVolumeOpen(false); break
      default: return
    }
    wake()
  }

  // ── Перемотка по дорожке ──────────────────────────────────────────────────
  const seekAtClientX = useCallback((clientX: number) => {
    const rail = railRef.current
    if (!rail || !duration) return 0
    const box = rail.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width))
    // С монтажом шкала короче записи: точка шкалы → время записи.
    return timeline ? timeline.source(ratio * timeline.total) : ratio * duration
  }, [duration, timeline])

  const startScrub = (e: React.PointerEvent) => {
    if (!duration) return
    setScrubbing(true)
    setCurrent(seekAtClientX(e.clientX))
    const move = (ev: PointerEvent) => setCurrent(seekAtClientX(ev.clientX))
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setScrubbing(false)
      doSeek(seekAtClientX(ev.clientX))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // ── Жесты по кадру ────────────────────────────────────────────────────────
  const zoneAt = useCallback((clientX: number): 'left' | 'center' | 'right' => {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box) return 'center'
    const r = (clientX - box.left) / box.width
    return r < 1 / 3 ? 'left' : r > 2 / 3 ? 'right' : 'center'
  }, [])

  const stopSkim = useCallback(() => {
    if (skimTimer.current) { window.clearInterval(skimTimer.current); skimTimer.current = null }
  }, [])

  /** Скольжение шагами перемотки — там, где движок сам так быстро не играет. */
  const startSkim = useCallback((dir: 1 | -1, mult: number) => {
    stopSkim()
    doPause()
    skimTimer.current = window.setInterval(() => {
      doSeek(currentRef.current + dir * mult * (SKIM_TICK_MS / 1000))
    }, SKIM_TICK_MS)
  }, [doPause, doSeek, stopSkim])

  /** Пока ступень в пределах потолка движка — её играет сам плеер, и голос
   *  слышно. Всё, что выше, и любая отмотка назад идут скольжением: звука там
   *  всё равно нет. Потолок разный: у YouTube 2×, у своего <video> — 10×. */
  const applyBoost = useCallback((dir: 1 | -1, mult: number) => {
    boostRef.current = mult
    setBoost(mult)
    if (dir === 1 && canRate && mult <= engineMaxRate) {
      stopSkim()
      if (source.kind === 'youtube') ytRef.current?.setPlaybackRate(mult)
      else if (videoRef.current) {
        // Без этого на быстрой скорости голос уезжает в писк.
        videoRef.current.preservesPitch = true
        videoRef.current.playbackRate = mult
      }
      doPlay()
    } else {
      startSkim(dir, mult)
    }
  }, [canRate, engineMaxRate, source.kind, doPlay, startSkim, stopSkim])

  const endBoost = useCallback(() => {
    stopSkim()
    boostRef.current = 2
    lockedRef.current = false
    gestureRef.current = null
    setGesture(null); setBoost(2); setBoostLocked(false); setLockFill(0)
    if (source.kind === 'youtube') ytRef.current?.setPlaybackRate(rateRef.current)
    else if (videoRef.current) videoRef.current.playbackRate = rateRef.current
    doPlay()
    wake()
  }, [source.kind, doPlay, stopSkim, wake])

  const onFrameTap = useCallback((zone: 'left' | 'center' | 'right') => {
    const now = Date.now()
    const prev = lastTap.current
    if (prev && prev.zone === zone && now - prev.at < DOUBLE_TAP_MS) {
      // Второй тап отменяет отложенную паузу: одиночный клик ждал именно этого.
      if (tapTimer.current) { window.clearTimeout(tapTimer.current); tapTimer.current = null }
      lastTap.current = null
      wake()
      if (zone === 'center') { toggleFullscreen(); return }
      doSeek(currentRef.current + (zone === 'right' ? 10 : -10))
      const n = flashN.current += 1
      setSkipFlash({ side: zone, n })
      window.setTimeout(() => setSkipFlash(f => (f && f.n === n ? null : f)), 520)
      return
    }
    // A second tap in another zone replaces the pending single tap too.
    // Otherwise its timer is orphaned when tapTimer is overwritten, so even an
    // explicit Play cannot cancel it and that older toggle fires afterwards.
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current)
    lastTap.current = { at: now, zone }
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = null
      // Пауза уже сработала — следующий тап начинает счёт заново, иначе он
      // догонял бы этот и стрелял ещё и перемоткой.
      lastTap.current = null
      if (pausedRef.current) doPlay(); else doPause()
    }, TAP_MS)
  }, [doPlay, doPause, doSeek, toggleFullscreen, wake])

  const onFrameDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return
    // Зафиксированное ускорение снимается любым касанием кадра.
    if (lockedRef.current) { endBoost(); return }
    const zone = zoneAt(e.clientX)
    const x0 = e.clientX
    const y0 = e.clientY
    let lastX = x0
    let moved = false

    const enterScrub = () => {
      holdTimer.current = null
      gestureRef.current = 'scrub'
      scrubRef.current = currentRef.current
      setGesture('scrub'); setScrubFrom(currentRef.current); setScrubbing(true); wake()
    }
    const enterBoost = () => {
      holdTimer.current = null
      const g = zone === 'right' ? 'ff' : 'rw'
      gestureRef.current = g
      setGesture(g); wake()
      applyBoost(g === 'ff' ? 1 : -1, 2)
    }
    holdTimer.current = window.setTimeout(
      zone === 'center' ? enterScrub : enterBoost,
      zone === 'center' ? HOLD_SCRUB_MS : HOLD_BOOST_MS,
    )

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      const g = gestureRef.current
      if (!g) {
        // Уехал раньше, чем удержание сработало, — это уже не тап и не жест.
        if (Math.abs(dx) > TAP_SLOP || Math.abs(dy) > TAP_SLOP) {
          moved = true
          if (holdTimer.current) { window.clearTimeout(holdTimer.current); holdTimer.current = null }
        }
        lastX = ev.clientX
        return
      }
      const w = boxRef.current?.getBoundingClientRect().width || 1
      if (g === 'scrub') {
        // Считаем приращением, а не расстоянием от точки нажатия: иначе переход
        // на точный шаг посреди жеста дёргал бы время скачком.
        const span = dy < -FINE_DY ? SCRUB_SPAN_FINE : SCRUB_SPAN
        const next = scrubRef.current + ((ev.clientX - lastX) / w) * span
        scrubRef.current = Math.max(0, Math.min(durationRef.current || next, next))
        setCurrent(scrubRef.current)
      } else {
        const along = g === 'ff' ? dx : -dx
        // Вперёд лестница упирается в потолок движка: у YouTube это 2×, и выше
        // ступени просто нет — немая перемотка вместо голоса там не нужна.
        // Назад звука нет в любом случае, так что отмотка идёт до конца лестницы.
        const top = g === 'ff' && canRate ? engineMaxRate : MAX_BOOST
        const mult = Math.min(top, 2 + Math.max(0, Math.floor(along / BOOST_STEP_PX)))
        if (mult !== boostRef.current) applyBoost(g === 'ff' ? 1 : -1, mult)
        const fill = Math.max(0, Math.min(1, -dy / LOCK_DY))
        setLockFill(fill)
        if (fill >= 1 && !lockedRef.current) { lockedRef.current = true; setBoostLocked(true) }
      }
      lastX = ev.clientX
    }

    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (holdTimer.current) { window.clearTimeout(holdTimer.current); holdTimer.current = null }
      const g = gestureRef.current
      if (g === 'scrub') {
        gestureRef.current = null
        setGesture(null); setScrubbing(false)
        doSeek(scrubRef.current)
        return
      }
      // Защёлка держит ускорение и без пальца — жест не заканчиваем.
      if (g) { if (!lockedRef.current) endBoost(); return }
      if (!moved) onFrameTap(zoneAt(ev.clientX))
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }, [zoneAt, wake, applyBoost, endBoost, doSeek, onFrameTap, canRate, engineMaxRate])

  useEffect(() => () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current)
    if (tapTimer.current) window.clearTimeout(tapTimer.current)
    if (skimTimer.current) window.clearInterval(skimTimer.current)
  }, [])

  // Та же функция, что подсвечивает строку в панели «Таймкоды» справа: подпись
  // главы на шкале и подсветка в списке обязаны переключаться одновременно.
  const activeChapter = activeTimecodeIndex(timecodes, current)
  const previewAt = scrubbing ? current : hoverAt
  const previewChapter = previewAt === null ? -1 : activeTimecodeIndex(timecodes, previewAt)
  const chapterBoundaries = [
    0, ...new Set(timecodes.map(tc => tc.seconds).filter(seconds => seconds > 0 && seconds < duration)), duration,
  ].sort((a, b) => a - b)

  // Пока ускорение играет движком (а с защёлкой оно живёт и без пальца), внизу
  // должна стоять реальная скорость, а не та, что выбрана в меню.
  const setVolumeFromSlider = (input: HTMLInputElement, raw: number, snap: boolean) => {
    const v = snapRangeToStop(input, raw, 1, snap)
    setVolume(v); setMuted(v === 0); applyVolume(v, v === 0)
  }
  const setRateFromSlider = (input: HTMLInputElement, raw: number, snap: boolean) => {
    if (lockedRef.current) endBoost()
    const p = snapRangeToStop(input, raw, posOfRate(rates, 1), snap)
    setRateKnob(p)
    const r = rateAtPos(rates, p)
    if (r !== rateRef.current) applyRate(r, false)
  }
  // Пальцем: тот же путь, что и у штатного ползунка, с лёгким магнитом к 100% и 1×.
  const sliderApply = useRef({ volume: setVolumeFromSlider, rate: setRateFromSlider })
  sliderApply.current = { volume: setVolumeFromSlider, rate: setRateFromSlider }
  const volumeTouch = useMemo(() => touchRange((v, input) => sliderApply.current.volume(input, v, true)), [])
  const rateTouch = useMemo(() => touchRange((v, input) => sliderApply.current.rate(input, v, true)), [])

  const rateIndex = rateKnob ?? posOfRate(rates, rate)
  const volumeFill = (muted ? 0 : volume) / maxVolume
  const rateFill = rateIndex / (rates.length - 1)
  const volumeFillScale = Math.sqrt(Math.min(1, volumeFill / .15))
  const rateFillScale = Math.sqrt(Math.min(1, rateFill / .15))
  const liveRate = gesture === 'ff' && canRate && boost <= engineMaxRate ? boost : rate

  /** Стрелка в плашке ускорения и её прозрачное поле по бокам. Ink глифа идёт
   *  с 8-й по 16-ю единицу из 24 (обводка учтена), то есть треть ширины с
   *  каждого края — воздух, которого не видно. Его и вычитаем: иначе слева
   *  плашка отступает на треть стрелки больше, чем справа у замка. */
  const chevSize = touch ? 14 : 17
  const chevBleed = chevSize / 3

  const ratio = watchRatio({ ...watch, duration: duration || watch.duration })
  const resumeAt = readingAt ?? (hasResumePoint(watch) ? watch.position : 0)

  // ── Заставка до запуска ───────────────────────────────────────────────────
  const poster = source.kind === 'youtube' && !posterFallback
    ? `https://i.ytimg.com/vi/${source.id}/maxresdefault.jpg`
    : source.kind === 'youtube' ? `https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`
    : null

  const iconBtn = (extra?: React.CSSProperties): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    width: 'var(--player-button-size, 48px)', minWidth: 'var(--player-button-size, 48px)', height: 48, borderRadius: 14, border: 'none', cursor: 'pointer',
    background: 'transparent', color: '#fff', flexShrink: 0, ...extra,
  })

  return (
    <div
      ref={boxRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerMove={wake}
      onPointerLeave={() => { if (started && !paused && !rateOpen && !volumeOpen) setBarVisible(false) }}
      className="lesson-player relative min-w-0 outline-none"
      data-fullscreen={fullscreen}
      data-ny={nySkin || undefined}
      style={{
        width: '100%',
        // В полноэкранном режиме коробку растягивает браузер; в потоке страницы
        // она держит 16:9 сама (см. MAX_VH). maxHeight — страховка на случай,
        // если родитель не ограничил ширину: лучше поля, чем плеер во весь
        // экран с уехавшим вниз конспектом.
        ...(fullscreen
          ? { height: '100%' }
          : { aspectRatio: '16 / 9', maxHeight: PLAYER_MAX_H }),
        borderRadius: fullscreen ? 0 : 24,
        overflow: 'hidden',
        // Удержание на кадре — наш жест ускорения. Без этого Safari успевает
        // начать выделение текста и показать «Copy · Look Up · Translate».
        userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
        background: 'linear-gradient(135deg, #2A2A2C, #111113)',
        boxShadow: 'var(--shadow-4)',
      }}
    >
      {/* ── Движок ── */}
      {started && source.kind === 'file' && (
        <video
          ref={videoRef}
          src={multi ? clipUrl(clipIdx) : source.url}
          crossOrigin={originalSource.kind === 'gdrive' ? 'anonymous' : source.crossOrigin}
          playsInline
          disablePictureInPicture
          onLoadedMetadata={e => {
            expectedSeekUntil.current = performance.now() + 2500
            if (multi) {
              // Первый запуск — с сохранённой секунды (она на общей шкале и
              // может лежать во втором файле); дальше — куда просили перейти.
              const target = clipSeek.current != null ? clipStarts[clipIdx] + clipSeek.current : clipLoaded.current ? clipStarts[clipIdx] : startAt
              const i = clipFor(target)
              if (i !== clipIdx) { clipSeek.current = target - clipStarts[i]; setClipIdx(i); return }
              clipSeek.current = null; clipLoaded.current = true
              e.currentTarget.currentTime = Math.max(0, target - clipStarts[i])
            } else e.currentTarget.currentTime = startAt
            e.currentTarget.preservesPitch = true
            e.currentTarget.playbackRate = rateRef.current
            applyVolume(volume, muted)
            setDuration(multi ? clipsTotal : e.currentTarget.duration || 0)
          }}
          onLoadedData={e => {
            // A delayed loadeddata must not undo an explicit Pause pressed
            // while the media was still loading or seeking.
            if (!pausedRef.current) void e.currentTarget.play().catch(() => { pausedRef.current = true; setPaused(true) })
          }}
          onWaiting={() => reportBufferStart()}
          onStalled={() => reportBufferStart()}
          onPlaying={() => {
            reportBufferEnd()
            reportPlaybackStarted()
          }}
          onSeeking={e => {
            lastTick.current = null; segStart.current = null
            if (performance.now() > expectedSeekUntil.current && !pausedRef.current) {
              trackEvent('video_unexpected_seek', playerMeta({ reason: 'media-seeking', target_seconds: Math.round(e.currentTarget.currentTime) }))
            }
          }}
          onError={() => {
            const video = videoRef.current
            const errorMeta = playerMeta({ media_error_code: video?.error?.code ?? null, network_state: video?.networkState ?? null, ready_state: video?.readyState ?? null })
            // Поток Диска с прямого адреса не дошёл: один раз тихо повторяем через
            // прокси с той же секунды, и только потом показываем ошибку.
            if (originalSource.kind === 'gdrive' && driveProxyAvailable && !driveViaProxy) {
              trackEvent('video_playback_retry', { ...errorMeta, retry: 'drive-proxy' })
              setStartAt(currentRef.current)
              setDriveUrl('')
              setDriveViaProxy(true)
              return
            }
            // Кеш записей R2 (российский VPS) не ответил: тихо повторяем с
            // исходного r2.dev с той же секунды.
            if (multi && !r2CacheBypass && r2CachedUrl(multi[clipIdx].url)) {
              trackEvent('video_playback_retry', { ...errorMeta, retry: 'r2-direct' })
              clipSeek.current = Math.max(0, currentRef.current - clipStarts[clipIdx])
              setR2CacheBypass(true)
              return
            }
            if (r2Cached) {
              trackEvent('video_playback_retry', { ...errorMeta, retry: 'r2-direct' })
              setStartAt(currentRef.current)
              setR2CacheBypass(true)
              return
            }
            trackEvent('video_playback_error', errorMeta)
            setMediaError(true); setPaused(true)
          }}
          onPlay={() => { reportBufferEnd(); pausedRef.current = false; setPaused(false); setEnded(false) }}
          onPause={e => {
            // Конец файла посреди склейки — не пауза: дальше играет следующий.
            if (multi && e.currentTarget.ended && clipIdxRef.current < multi.length - 1) return
            reportBufferEnd(); pausedRef.current = true; persist(); setPaused(true)
          }}
          onEnded={() => {
            if (multi && clipIdxRef.current < multi.length - 1) { clipSeek.current = 0; setClipIdx(clipIdxRef.current + 1); return }
            // Конец ролика — самый надёжный признак просмотра. Если длительность
            // не прочиталась (duration 0/NaN — бывает у прокси Диска, .mov и на
            // мобильных), обычное покрытие 0.9 недостижимо, и зачёт без этого
            // фолбэка невозможен, сколько ни смотри. Ставим флаг на watchRef ДО
            // persist: setWatch асинхронный, а persist читает ref синхронно.
            watchRef.current = withEndedReached(watchRef.current)
            setWatch(watchRef.current)
            persist(); setPaused(true); setEnded(true)
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none', background: '#000' }}
        />
      )}
      {/* Склейка: следующий файл подгружаем заранее, чтобы шов прошёл без ожидания. */}
      {started && multi && clipIdx < multi.length - 1 && current - clipStarts[clipIdx] > multi[clipIdx].duration - 45 && (
        <video key={clipIdx} src={clipUrl(clipIdx + 1)} preload="auto" muted playsInline aria-hidden style={{ display: 'none' }} />
      )}

      {started && source.kind === 'youtube' && (
        // Хост, который YT заменит на свой iframe. pointer-events выключены —
        // без наведения чужой интерфейс не появляется.
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <div ref={ytHostRef} style={{ width: '100%', height: '100%' }} />
        </div>
      )}

      {started && (source.kind === 'rutube' || source.kind === 'iframe') && (
        <iframe
          ref={iframeRef}
          src={videoEmbedSrc(source, startAt)}
          title={`${t('Видео урока:')} ${title}`}
          allow="clipboard-write; autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none',
            pointerEvents: source.kind === 'rutube' ? 'none' : 'auto',
          }}
        />
      )}

      {/* Новогодний скин: гирлянда и снежная шапка — только краска поверх кадра. */}
      {nySkin && <PlayerGarland />}

      {/* ── Слой управления ── */}
      {started && custom && (
        <>
          {/* Тап — пауза/пуск, двойной по краю — ±10 с, по центру — полный
              экран, удержание — скраб и ускорение (см. onFrameDown). */}
          <div
            onPointerDown={onFrameDown}
            style={{
              position: 'absolute', inset: 0, touchAction: 'none',
              cursor: gesture === 'scrub' ? 'ew-resize' : 'pointer',
            }}
          />

          {/* Большая кнопка на паузе и в конце ролика. На паузе она занимает
              только середину — иначе накрыла бы собой весь слой жестов.
              Центр — геометрический центр кадра, а не свободной части над
              панелью: панель приходит и уходит, а кнопка не должна прыгать. */}
          {(paused || ended) && !gesture && (
            <button
              onClick={() => (ended ? (doSeek(0), doPlay()) : doPlay())}
              aria-label={ended ? t('Смотреть заново') : t('Продолжить')}
              className={ended
                ? 'absolute inset-0 flex items-center justify-center cursor-pointer'
                : 'absolute flex items-center justify-center cursor-pointer'}
              style={ended
                ? { border: 'none', background: 'rgba(0,0,0,0.55)' }
                : { border: 'none', background: 'transparent', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', padding: 0 }}
            >
              <motion.span
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                style={{
                  width: 72, height: 72, borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(var(--glass-rgb), 0.95)', color: 'var(--color-purple)',
                  boxShadow: 'var(--shadow-4)',
                }}
              >
                {ended
                  ? <Repeat size={24} />
                  : <Play size={28} fill="var(--color-purple)" style={{ marginLeft: 4 }} />}
              </motion.span>
            </button>
          )}

          {/* Отклик двойного тапа: волна от того края, куда тапнули. */}
          {skipFlash && (
            <motion.div
              key={skipFlash.n}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0] }}
              transition={{ duration: 0.38, times: [0, 0.25, 1] }}
              style={{
                position: 'absolute', top: 0, bottom: 0, width: '34%',
                ...(skipFlash.side === 'right' ? { right: 0 } : { left: 0 }),
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: 8, color: '#fff', pointerEvents: 'none',
                background: `radial-gradient(circle at ${skipFlash.side === 'right' ? '100%' : '0%'} 50%, rgba(255,255,255,0.20), transparent 72%)`,
              }}
            >
              {skipFlash.side === 'right' ? <RotateCw size={24} /> : <RotateCcw size={24} />}
              <span style={{ fontSize: 15, fontWeight: 800 }}>10</span>
            </motion.div>
          )}

          {/* Пилюля скраба: время под пальцем и сдвиг от точки, где взялись.
              Центрируем обёрткой: свой transform на motion.div затирается
              анимацией scale, и плашка уезжает от центра вправо-вниз. */}
          {gesture === 'scrub' && (
            <div style={{
              position: 'absolute', inset: 0, display: 'flex',
              alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
            }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.15 }}
              style={{
                display: 'flex', alignItems: 'baseline', gap: 10, padding: '10px 18px',
                borderRadius: 999, background: 'rgba(0,0,0,0.62)', backdropFilter: 'var(--blur-thin)',
                color: '#fff', pointerEvents: 'none', whiteSpace: 'nowrap',
              }}
            >
              <span style={{ fontSize: 20, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                {formatClock(current)}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.62)', fontVariantNumeric: 'tabular-nums' }}>
                {current >= scrubFrom ? '+' : '−'}{formatClock(Math.abs(current - scrubFrom))}
              </span>
            </motion.div>
            </div>
          )}

          {/* Плашка ускорения — сверху по центру кадра: середина занята кругом
              плей/паузы и самим кадром. Центрируем обёрткой, а не transform:
              анимация scale у motion.div перезаписывает transform целиком и
              сбивает translate(-50%). Стрелок ровно столько, какая ступень, а
              замок наливается снизу вверх, туда же, куда ведут палец.
              На телефоне подсказку про замок прячем (с ней плашка шире кадра),
              а саму плашку ужимаем: меньше отступы, стрелки и замок — иначе
              она спорит по весу с самим кадром. */}
          {(gesture === 'ff' || gesture === 'rw') && (
            <div style={{
              position: 'absolute', left: 0, right: 0, top: 14, display: 'flex',
              justifyContent: 'center', pointerEvents: 'none',
            }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              style={{
                display: 'flex', alignItems: 'center', gap: touch ? 6 : 10, padding: touch ? '4px 10px' : '8px 14px',
                borderRadius: 999, background: 'rgba(0,0,0,0.62)', backdropFilter: 'var(--blur-thin)',
                color: '#fff', pointerEvents: 'none', whiteSpace: 'nowrap',
                maxWidth: 'calc(100% - 24px)',
              }}
            >
              {/* Прозрачные поля глифа съедены (см. chevBleed) — теперь ink
                  стрелок стоит ровно по отступу плашки, а зазор до «2×» равен
                  зазору «2×» → замок. */}
              <div className="flex items-center" style={{ flexDirection: gesture === 'ff' ? 'row' : 'row-reverse', margin: `0 ${-chevBleed}px` }}>
                {Array.from({ length: boost }, (_, i) => (
                  <motion.span
                    key={i}
                    animate={{ opacity: [0.22, 1, 0.22] }}
                    transition={{ duration: 0.9, delay: i * 0.12, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ display: 'flex', marginLeft: i ? (touch ? -6 : -6) : 0 }}
                  >
                    {gesture === 'ff' ? <ChevronRight size={chevSize} /> : <ChevronLeft size={chevSize} />}
                  </motion.span>
                ))}
              </div>

              <span style={{ fontSize: touch ? 13 : 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{boost}×</span>

              {/* Замок: капсула наливается снизу вверх по ходу жеста. */}
              <motion.span
                animate={boostLocked ? { scale: [1, 1.16, 1] } : { scale: 1 }}
                transition={{ duration: 0.38 }}
                style={{
                  position: 'relative', width: touch ? 28 : 34, height: touch ? 17 : 21, borderRadius: 999, overflow: 'hidden',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(255,255,255,0.13)',
                  border: `1px solid ${boostLocked ? 'rgba(var(--accent-rgb), 0.9)' : 'rgba(255,255,255,0.14)'}`,
                }}
              >
                <span
                  style={{
                    position: 'absolute', left: 0, right: 0, bottom: 0,
                    height: `${(boostLocked ? 1 : lockFill) * 100}%`,
                    background: 'var(--grad-purple)',
                    transition: 'height 0.15s linear',
                  }}
                />
                <motion.span
                  animate={{ rotate: boostLocked ? [0, -9, 0] : 0 }}
                  transition={{ duration: 0.38 }}
                  style={{ display: 'flex', position: 'relative' }}
                >
                  {boostLocked
                    ? <Lock size={touch ? 12 : 12} />
                    : <LockOpen size={touch ? 12 : 12} style={{ opacity: 0.4 + lockFill * 0.6 }} />}
                </motion.span>
              </motion.span>

              <span className="hidden sm:inline" style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.6)' }}>
                {boostLocked ? t('тап — снять') : t('вверх — зафиксировать')}
              </span>
            </motion.div>
            </div>
          )}

          {/* Монтаж ускоряет тихую работу — ученик видит, почему кадр бежит. */}
          {montageFast && <span className="lesson-player-montage" role="status">×{montageFast} · {t('ускорено: тихая работа')}</span>}
          <motion.div
            className="lesson-player-controls"
            onPointerDownCapture={cancelFrameTap}
            initial={false}
            animate={{ opacity: barVisible || paused || !!gesture ? 1 : 0, y: barVisible || paused || !!gesture ? 0 : 12 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            style={{
              position: 'absolute', left: 0, right: 0, bottom: 0,
              background: 'linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0.35) 55%, transparent)',
              // The transparent gradient must not intercept the centre Play
              // button on short/landscape screens. Only actual controls hit-test.
              pointerEvents: 'none',
            }}
            data-interactive={barVisible || paused}
          >
            {/* Дорожка: буфер → отсмотренное → проигранное → метки глав. */}
            <div
              ref={railRef}
              role="slider"
              tabIndex={0}
              aria-label={t('Перемотка')}
              aria-valuemin={0}
              aria-valuemax={duration || 0}
              aria-valuenow={Math.round(current)}
              aria-valuetext={`${formatClock(tv(current))} / ${formatClock(total)}`}
              onKeyDown={e => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
                e.preventDefault(); e.stopPropagation()
                const next = Math.max(0, Math.min(duration, e.key === 'Home' ? 0 : e.key === 'End' ? duration : current + (e.key === 'ArrowRight' ? 5 : -5)))
                setHoverAt(next)
                doSeek(next)
              }}
              onFocus={() => { setHoverAt(current); wake() }}
              onBlur={() => setHoverAt(null)}
              onPointerDown={startScrub}
              onPointerMove={e => setHoverAt(seekAtClientX(e.clientX))}
              onPointerLeave={() => setHoverAt(null)}
              className="lesson-player-rail"
            >
              <div className="lesson-player-track">
                {duration > 0 && chapterBoundaries.slice(0, -1).map((start, index) => {
                  const end = chapterBoundaries[index + 1]
                  const selected = previewAt !== null && previewAt >= start && (previewAt < end || end === duration)
                  const vLength = Math.max(1e-6, tv(end) - tv(start))
                  const coverage = (seconds: number) => Math.max(0, Math.min(100, (tv(seconds) - tv(start)) / vLength * 100))
                  const leftGap = index === 0 ? 0 : 2
                  const rightGap = end === duration ? 0 : 2
                  return (
                    <div key={start} className="lesson-player-segment" data-active={selected}
                      style={{ left: `calc(${tv(start) / total * 100}% + ${leftGap}px)`, width: `max(0px, calc(${vLength / total * 100}% - ${leftGap + rightGap}px))` }}>
                      <div className="lesson-player-segment-buffer" style={{ width: `${coverage(buffered * duration)}%` }} />
                      {watch.ranges.map(([a, b], i) => b > start && a < end && (
                        <div key={i} className="lesson-player-segment-watched" style={{ left: `${coverage(a)}%`, width: `${coverage(b) - coverage(a)}%` }} />
                      ))}
                      <div className="lesson-player-segment-played" style={{ width: `${coverage(current)}%` }} />
                    </div>
                  )
                })}
                {nySkin && duration > 0 && chapterBoundaries.slice(1, -1).map(at => (
                  <ChapterFlake key={at} left={`${tv(at) / total * 100}%`} />
                ))}
                {nySkin && duration > 0 && (
                  <OgonekThumb left={`clamp(6px, ${tv(current) / total * 100}%, calc(100% - 6px))`} />
                )}
                {previewAt !== null && duration > 0 && (
                  <span aria-hidden="true" className="lesson-player-hover-mark"
                    style={{ left: `clamp(1px, ${tv(previewAt) / total * 100}%, calc(100% - 1px))` }} />
                )}
              </div>

              {previewAt !== null && duration > 0 && (
                <span className="lesson-player-preview" style={{ left: `${tv(previewAt) / total * 100}%`, transform: `translateX(-${tv(previewAt) / total * 100}%)` }}>
                  <span className="lesson-player-preview-time">{formatClock(tv(previewAt))}</span>
                  <FadeText>{previewChapter >= 0 ? timecodes[previewChapter].label : title}</FadeText>
                </span>
              )}
            </div>

            <div className="lesson-player-controls-row flex items-center">
              <button data-hover="layer" onClick={() => (paused ? doPlay() : doPause())} style={iconBtn()} aria-label={paused ? t('Продолжить') : t('Пауза')}>
                {paused ? <Play size={24} fill="#fff" /> : <Pause size={24} fill="#fff" />}
              </button>
              {/* Кнопок «−10 / +10» в строке нет НАМЕРЕННО. У длинного ролика
                  время занимает всю строку («5:41 / 1:26:56»), и первым из неё
                  выдавливалось ускорение — а оно нужнее: перемотка живёт в
                  жестах по кадру (двойной тап по краю, удержание), скорость же
                  нажимается только отсюда. */}
              <div ref={volumeBoxRef} className="lesson-player-volume">
                <button data-hover="layer"
                  onClick={() => { setVolumeOpen(o => !o); setRateOpen(false) }}
                  style={iconBtn(volumeOpen ? { background: 'rgba(255,255,255,0.16)' } : undefined)}
                  aria-label={t('Громкость')}
                  aria-expanded={volumeOpen}
                >
                  {muted || volume === 0 ? <VolumeX size={22} /> : volume < 0.5 ? <Volume1 size={22} /> : <Volume2 size={22} />}
                </button>
                {volumeOpen && (
                  <div className="lesson-player-volume-popover" role="group" aria-label={t('Настройка громкости')} {...popIdleHandlers}>
                    <div className="lesson-player-volume-control">
                      <div className="lesson-player-volume-level" aria-hidden="true">
                        <div style={{ width: `${volumeFill * 100}%`, height: `${volumeFillScale * 100}%`, left: `calc(${volumeFillScale - 1} * var(--slider-inset, 12px))` }} />
                        {canBoostVolume && <span className="lesson-player-volume-normal" style={{ left: `${100 / maxVolume}%` }} />}
                      </div>
                      <input
                        type="range" min={0} max={maxVolume} step="any"
                        value={muted ? 0 : volume}
                        onPointerDown={e => { mouseSliderDrag.current = !touch && e.pointerType === 'mouse'; volumeTouch.onPointerDown(e) }}
                        onPointerMove={volumeTouch.onPointerMove}
                        onPointerUp={e => { mouseSliderDrag.current = false; volumeTouch.end(e) }}
                        onPointerCancel={e => { mouseSliderDrag.current = false; volumeTouch.end(e) }}
                        onBlur={() => { mouseSliderDrag.current = false }}
                        onChange={e => setVolumeFromSlider(e.currentTarget, Number(e.currentTarget.value), mouseSliderDrag.current)}
                        aria-label={t('Уровень громкости')}
                        aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)}%`}
                        className="video-volume lesson-player-volume-slider"
                      />
                      <span className="lesson-player-rate-value" aria-hidden="true"><BlurDigits value={`${Math.round((muted ? 0 : volume) * 100)}%`} /><span>{Math.round(maxVolume * 100)}%</span></span>
                    </div>
                  </div>
                )}
              </div>

              <span className="lesson-player-time">
                {formatClock(tv(current))} <span className="lesson-player-duration"><span className="lesson-player-time-slash">/ </span>{formatClock(total)}</span>
              </span>

              {activeChapter >= 0 && (
                <span className="lesson-player-chapter" style={{ marginLeft: 12, fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>
                  <FadeText>{timecodes[activeChapter].label}</FadeText>
                </span>
              )}

              <span style={{ flex: 1 }} />

              {canCaptions && ccAvailable && (
                <button data-hover="layer"
                  onClick={toggleCaptions}
                  style={iconBtn(captions ? { background: 'rgba(255,255,255,0.2)' } : undefined)}
                  aria-label={t('Субтитры')}
                >
                  <Subtitles size={22} />
                </button>
              )}

              {canRate && (
                <div style={{ position: 'relative' }}>
                  <button data-hover="layer"
                    className="lesson-player-rate-trigger"
                    ref={rateBtnRef}
                    onClick={() => { if (!rateOpen) placeRateMenu(); setRateOpen(o => !o); setRateKnob(null); setVolumeOpen(false) }}
                    style={iconBtn(rateOpen ? { background: 'rgba(255,255,255,0.2)', width: 'auto', padding: '0 8px' } : { width: 'auto', padding: '0 8px' })}
                    aria-label={t('Скорость')}
                    aria-expanded={rateOpen}
                  >
                    {/* Ширина по самой длинной подписи («0.00×»): кнопка не дёргает соседей при смене скорости,
                        а иконка с текущей подписью стоят по центру этой ширины одной парой. */}
                    <span className="lesson-player-rate-label">
                      <span><Gauge size={22} /><BlurDigits value={fmtRate(liveRate)} /></span>
                      <span aria-hidden="true"><Gauge size={22} />0.00×</span>
                    </span>
                  </button>
                  {rateOpen && ratePos && createPortal(
                    <div
                      data-rate-menu
                      className="lesson-player-rate-popover"
                      {...popIdleHandlers}
                      onKeyDown={e => { bumpPopIdle(); if (e.key === 'Escape') { setRateOpen(false); rateBtnRef.current?.focus(); e.stopPropagation() } }}
                      style={{
                        position: 'fixed', left: ratePos.left, top: ratePos.top, zIndex: 4000,
                        width: RATE_MENU_W,
                      }}
                    >
                      <div className="lesson-player-rate-control">
                        <div className="lesson-player-volume-level" aria-hidden="true">
                          <div style={{ width: `${rateFill * 100}%`, height: `${rateFillScale * 100}%`, left: `calc(${rateFillScale - 1} * var(--slider-inset, 12px))` }} />
                        </div>
                        <input type="range" min={0} max={rates.length - 1} step="any"
                          value={rateIndex}
                          onPointerDown={e => { mouseSliderDrag.current = !touch && e.pointerType === 'mouse'; rateTouch.onPointerDown(e) }}
                          onPointerMove={rateTouch.onPointerMove}
                          onPointerUp={e => { mouseSliderDrag.current = false; setRateKnob(null); rateTouch.end(e) }}
                          onPointerCancel={e => { mouseSliderDrag.current = false; setRateKnob(null); rateTouch.end(e) }}
                          onChange={e => setRateFromSlider(e.currentTarget, Number(e.currentTarget.value), mouseSliderDrag.current)}
                          onBlur={() => { mouseSliderDrag.current = false; setRateKnob(null) }}
                          aria-label={t('Скорость воспроизведения')}
                          aria-valuetext={fmtRate(rate)}
                          className="video-volume lesson-player-volume-slider lesson-player-rate-slider"
                        />
                        <span className="lesson-player-rate-value" aria-hidden="true"><BlurDigits value={fmtRate(rate)} /><span>0.00×</span></span>
                      </div>
                    </div>,
                    (fullscreen ? boxRef.current : null) ?? document.body,
                  )}
                </div>
              )}

              <button data-hover="layer" onClick={toggleFullscreen} style={iconBtn()} aria-label={t('Во весь экран')}>
                {fullscreen ? <Minimize size={22} /> : <Maximize size={22} />}
              </button>
            </div>
          </motion.div>
        </>
      )}

      {started && (driveError || mediaError || (originalSource.kind === 'gdrive' && !driveUrl)) && (
        <div className="lesson-player-message" role={driveError || mediaError ? 'alert' : 'status'}>
          <p>{driveError || mediaError
            ? t('Не удалось открыть запись.') : t('Открываем запись…')}</p>
          {(driveError || mediaError) && (
            <>
              <p>{originalSource.kind === 'gdrive'
                ? t('Попробуйте ещё раз или откройте видео на Google Диске.')
                : t('Попробуйте ещё раз или откройте исходное видео.')}</p>
              <div className="lesson-player-message-actions">
                <button data-hover="layer" onClick={() => {
                  setStartAt(currentRef.current)
                  setMediaError(false)
                  if (originalSource.kind === 'gdrive') {
                    setDriveUrl(''); setDriveError(false); setDriveAttempt(n => n + 1)
                  } else {
                    videoRef.current?.load()
                    void videoRef.current?.play().catch(() => setPaused(true))
                  }
                }}><OpticalText as="iskra-button-label">{t('Попробовать ещё раз')}</OpticalText></button>
                <a data-hover="link" href={originalSource.kind === 'gdrive'
                  ? `https://drive.google.com/file/d/${originalSource.id}/view`
                  : 'url' in originalSource ? originalSource.url : undefined}
                  target="_blank" rel="noopener noreferrer">
                  {originalSource.kind === 'gdrive' ? t('Открыть на Google Диске') : t('Открыть видео')}
                </a>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Заставка ── */}
      {!started && (
        <>
          {poster && (
            <img
              src={poster}
              alt=""
              onError={() => setPosterFallback(true)}
              // На отсутствующий maxresdefault YouTube отвечает 404, но телом
              // отдаёт НАСТОЯЩУЮ картинку — серую заглушку 120×90. Браузер
              // рисует её как обычный кадр, onError молчит, и у ролика без
              // maxres заставкой становился серый прямоугольник. Ловим по
              // размеру: настоящий кадр всегда шире 120 пикселей.
              onLoad={e => {
                if (e.currentTarget.naturalWidth <= 120) setPosterFallback(true)
              }}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.62 }}
            />
          )}
          {badge && (
            <span
              style={{
                position: 'absolute', top: 16, left: 16, zIndex: 2,
                fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.9)', background: 'rgba(255,255,255,0.14)',
                padding: '6px 12px', borderRadius: 999, backdropFilter: 'blur(8px)',
              }}
            >
              {badge}
            </span>
          )}

          {/* Большая кнопка продолжает с того места, где остановились в прошлый
              раз; «сначала» рядом — для тех, кто пересматривает урок целиком. */}
          <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ gap: 14 }}>
            <button data-hover="layer"
              onClick={() => { setStartAt(resumeAt); setStarted(true) }}
              aria-label={resumeAt > 0 ? `${t('Продолжить с')} ${formatClock(resumeAt)}` : t('Смотреть')}
              className="cursor-pointer"
              style={{ border: 'none', background: 'transparent', padding: 0 }}
            >
              <motion.div
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                style={{
                  width: 76, height: 76, borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(var(--glass-rgb), 0.95)', color: 'var(--color-purple)',
                  boxShadow: 'var(--shadow-4)',
                }}
              >
                <Play size={28} fill="var(--color-purple)" style={{ marginLeft: 4 }} />
              </motion.div>
            </button>

            {resumeAt > 0 && (
              <div className="flex items-center" style={{ gap: 8 }}>
                <button data-hover="layer"
                  onClick={() => { setStartAt(resumeAt); setStarted(true) }}
                  className="cursor-pointer"
                  style={{
                    fontSize: 13, fontWeight: 700, color: '#fff',
                    background: 'rgba(0,0,0,0.55)', padding: '6px 12px', borderRadius: 999,
                    border: 'none', backdropFilter: 'blur(8px)',
                  }}
                >
                  <OpticalText as="iskra-button-label">{t('Продолжить с')} {formatClock(resumeAt)}</OpticalText>
                </button>
                <button data-hover="layer"
                  onClick={() => { setStartAt(0); setStarted(true) }}
                  className="cursor-pointer"
                  style={{
                    fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.82)',
                    background: 'rgba(255,255,255,0.16)', padding: '6px 12px', borderRadius: 999,
                    border: 'none', backdropFilter: 'blur(8px)',
                  }}
                >
                  <OpticalText as="iskra-button-label">{t('Сначала')}</OpticalText>
                </button>
              </div>
            )}
          </div>

          {/* Полоска уже отсмотренного по низу заставки — сразу видно, что урок начат. */}
          {ratio > 0.01 && (
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, background: 'rgba(255,255,255,0.18)' }}>
              <div style={{ height: '100%', width: `${ratio * 100}%`, background: 'var(--grad-purple)' }} />
            </div>
          )}

          {durationLabel && (
            <span
              style={{
                position: 'absolute', bottom: 16, right: 16, zIndex: 2,
                fontSize: 12, fontWeight: 600, color: '#fff',
                background: 'rgba(0,0,0,0.5)', padding: '4px 10px', borderRadius: 8,
              }}
            >
              {durationLabel}
            </span>
          )}
        </>
      )}
    </div>
  )
})

// Аудио-файл (mp3/m4a/…, см. lib/videoSource.ts) — не видео: весь корпус
// плеера (16:9-коробка, жесты по кадру, полный экран) для него бессмыслен.
// Отдаём нативный <audio controls> — с ним работают и клавиатура, и фон на
// мобильных. Ветвление вынесено в обёртку, а не внутрь плеера: у того сотня
// хуков, и условный ранний return сломал бы их порядок.
const LessonVideoPlayer = forwardRef<LessonVideoHandle, Props>(function LessonVideoPlayerOuter(props, ref) {
  if (props.source.kind === 'audio') {
    return (
      <audio
        controls
        preload="metadata"
        src={props.source.url}
        title={props.title}
        style={{ width: '100%', maxWidth: 720, display: 'block', borderRadius: 999 }}
      />
    )
  }
  const sourceKey = 'id' in props.source ? `${props.source.kind}:${props.source.id}` : `${props.source.kind}:${props.source.url}`
  return <LessonVideoPlayerInner key={sourceKey} {...props} ref={ref} />
})

export default LessonVideoPlayer
