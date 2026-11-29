// ─────────────────────────────────────────────────────────────────────────────
// «Монтаж» во вкладке «Запись» конструктора — шаг перед «Разбором»
// (концепт: Figma «Искра», стр. 34, вариант A, выбран Дани 28.11.2026).
//
// Учитель собирает запись: склеивает файлы, подрезает края, вырезает любой
// отрезок. Ролики не перекодируются — в урок пишется правило плеера
// (lib/lessonEdit.ts). Полоса под плеером — шкала; справа — «Записи урока».
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Check, Clapperboard, Eye, GripVertical, Link2, Lock, Play, Plus, Scissors, Undo2, Upload, Video, X } from '../icons/appIcons'
import type { TranscriptionStatus } from './LocalTranscription'
import OpticalText from '../OpticalText'
import { btn } from '../../lib/pillStyles'
import { textFadeStyle } from '../../lib/textFades'
import { PLATFORM } from '../../lib/platform'
import { addCut, clipOffsets, editSkips, editTotal, keptDuration, removeCut, setTrim, type LessonEdit } from '../../lib/lessonEdit'
import './recordingMontage.css'

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.round(sec)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0')
}

/** Длительность файла по метаданным — без скачивания всего ролика. */
export function probeDuration(src: string | File, timeoutMs = 20000): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const url = typeof src === 'string' ? src : URL.createObjectURL(src)
    const done = (value?: number) => {
      clearTimeout(timer); video.removeAttribute('src'); video.load()
      if (typeof src !== 'string') URL.revokeObjectURL(url)
      if (value && Number.isFinite(value) && value > 0) resolve(value); else reject(new Error('duration'))
    }
    const timer = setTimeout(() => done(), timeoutMs)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () => done(video.duration)
    video.onerror = () => done()
    video.src = url
  })
}

/** Подпись файла склейки: «R2» для нашего хранилища, иначе адрес сайта. */
export function clipSource(url: string) {
  if (/r2\.dev\//.test(url) || /iskra-study\.ru\/media\//.test(url)) return 'R2'
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

// ── Карточки этапов под записью: «Монтаж» и «Разбор» ─────────────────────
// Концепт: Figma «Искра», стр. 36, вариант A (выбран Дани 29.11.2026).
// Видео с главами — сверху, строка записей под ним, ниже две крупные карточки.
// Работа идёт в окнах: «Открыть монтаж» — окно монтажа, «Расшифровать» —
// окно запуска (Review), «Открыть разбор» — окно «Разбор» (паузы и голоса).

/** Мини-дорожка карточки: записи подряд, срезанные края и вырезки. */
function MiniTrack({ edit }: { edit: LessonEdit }) {
  const total = editTotal(edit)
  const offsets = clipOffsets(edit)
  if (!total) return <div className="rmc-mini" aria-hidden />
  const pct = (t: number) => `${Math.max(0, Math.min(100, t / total * 100))}%`
  const trim = edit.trim ?? [0, 0]
  return <div className="rmc-mini" aria-hidden>
    {offsets.slice(1).map((o, i) => <i key={i} className="rmc-mini-seam" style={{ left: pct(o) }} />)}
    {trim[0] > 0 && <i className="rmc-mini-trim" style={{ left: 0, width: pct(trim[0]) }} />}
    {trim[1] > 0 && <i className="rmc-mini-trim" style={{ right: 0, width: pct(trim[1]) }} />}
    {(edit.cuts ?? []).map(([a, b], i) => <i key={i} className="rmc-mini-cut" style={{ left: pct(a), width: pct(b - a) }} />)}
  </div>
}

function StageCard({ tone, icon, title, sub, side, locked, children, className = '' }: {
  tone: 'purple' | 'green'; icon: React.ReactNode; title: string; sub: string; side?: React.ReactNode
  /** Этап недоступен: карточка видна приглушённой и объясняет, чего ждёт. */
  locked?: string; children?: React.ReactNode; className?: string
}) {
  return <section className={'rmc-card ' + className + (locked ? ' is-locked' : '')} aria-label={title}>
    <header>
      <span className={'rmc-card-mark is-' + tone}>{icon}</span>
      <span className="rmc-card-title"><strong>{title}</strong><small style={textFadeStyle}>{sub}</small></span>
      {side && <span className="rmc-card-side">{side}</span>}
    </header>
    {locked ? <div className="rmc-card-wait"><Lock size={20} /><span>{locked}</span></div> : children}
  </section>
}

export function MontageCard({ edit, locked, note, onOpen, onStudent }: {
  edit?: LessonEdit
  locked?: string
  /** Подсказка под дорожкой (нет длины записи, склейка недоступна…). */
  note?: string
  onOpen(): void
  /** «Как будет у ученика» — окно монтажа сразу в этом режиме. */
  onStudent(): void
}) {
  const total = edit ? editTotal(edit) : 0
  const kept = edit ? keptDuration(edit) : 0
  const edited = !!edit && (edit.clips.length > 1 || kept < total - 0.5)
  const cut = edit ? (edit.cuts ?? []).reduce((a, [x, y]) => a + y - x, 0) : 0
  const trimmed = !!edit?.trim && (edit.trim[0] > 0 || edit.trim[1] > 0)
  const chips = !edit ? [] : [
    edit.clips.length > 1 ? `${edit.clips.length} записи · склейка` : '1 запись',
    ...(edit.cuts?.length ? [`${edit.cuts.length === 1 ? '1 вырезка' : edit.cuts.length + ' вырезки'} · ${fmtTime(cut)}`] : []),
    ...(trimmed ? ['края подрезаны'] : []),
    ...(!edited ? ['без правок'] : []),
  ]
  return <StageCard className="rmc-card-montage" tone="purple" icon={<Clapperboard size={17} />} title="Монтаж" sub="Шаг 1 · необязательно" locked={locked}
    side={total > 0 && <><b>{fmtTime(edited ? kept : total)}</b><small>{edited ? 'из ' + fmtTime(total) : 'целиком'}</small></>}>
    {edit ? <MiniTrack edit={edit} /> : <div className="rmc-mini is-empty" aria-hidden />}
    {chips.length > 0 && <div className="rmc-card-chips">{chips.map(c => <span key={c}>{c}</span>)}</div>}
    {note && <p className="rmc-card-note">{note}</p>}
    <footer>
      <button data-hover="layer" type="button" className="rmc-card-main is-purple" disabled={!edit} onClick={onOpen}><Scissors size={15} /><OpticalText as="iskra-button-label">Открыть монтаж</OpticalText></button>
      {edited && <button data-hover="layer" type="button" className="rmc-card-ghost" onClick={onStudent}><Eye size={15} /><OpticalText as="iskra-button-label">Как будет у ученика</OpticalText></button>}
    </footer>
  </StageCard>
}

export type ReviewStats = { words: number; pauses: number; pauseTime: number; voices: number }

export function ReviewCard({ status, stats, tools, locked, length, stale }: {
  status?: TranscriptionStatus
  stats?: ReviewStats
  /** Инструменты готового разбора: «Открыть разбор», «Сохранить», «Повторить»… */
  tools?: React.ReactNode
  locked?: string
  /** Что пойдёт в разбор: «1:04:10 после монтажа» / «1:12:52». */
  length?: string
  /** Склейку поменяли после разбора — текст и паузы на старой шкале. */
  stale?: boolean
}) {
  const state = status?.state ?? 'idle'
  const job = status?.job
  const side = state === 'ready' ? <span className="rmc-card-badge is-green"><Check size={13} />Готово</span>
    : state === 'running' ? <span className={'rmc-card-badge ' + (job?.error ? 'is-red' : 'is-purple')}>{job?.error ? 'Ошибка' : job?.percent !== undefined ? `Идёт · ${job.percent}%` : 'Идёт'}</span>
    : <span className="rmc-card-badge">Не запускали</span>
  return <StageCard className="rmc-card-review" tone="green" icon={<AudioLines size={17} />} title="Разбор" sub="Шаг 2 · текст, паузы, голоса, главы" locked={locked} side={!locked && side}>
    {state === 'idle' && <>
      <div className="rmc-card-tiles is-what">
        {[['Текст', 'реплики с таймкодами'], ['Паузы', 'где сократить'], ['Голоса', 'кто говорит'], ['Главы', 'для ученика']].map(([a, b]) => <span key={a}><b>{a}</b><small style={textFadeStyle}>{b}</small></span>)}
      </div>
      <p className="rmc-card-note">Идёт на вашем Mac{length ? ' · ' + length : ''}</p>
      <footer><button data-hover="layer" type="button" className="rmc-card-main is-green" disabled={!status} onClick={() => status?.start()}><AudioLines size={15} /><OpticalText as="iskra-button-label">{length ? 'Расшифровать ' + length.split(' ')[0] : 'Расшифровать'}</OpticalText></button></footer>
    </>}
    {state === 'running' && job && <>
      {job.error ? <p className="rmc-card-note is-alert" role="alert">{job.error}</p> : <>
        <ol className="rmc-card-steps">{job.steps.map((step, i) => <li key={step} className={i < job.current ? 'is-done' : i === job.current ? 'is-on' : ''}>
          <span>{i < job.current ? <Check size={11} /> : null}</span>{step}{i === job.current && job.percent !== undefined ? ` · ${job.percent}%` : ''}
        </li>)}</ol>
        <div className="rmc-card-bar"><i style={{ width: `${Math.round((job.current + (job.percent ?? 30) / 100) / Math.max(1, job.steps.length) * 100)}%` }} /></div>
        <p className="rmc-card-note" aria-live="polite">Прошло {job.elapsed} · можно закрыть страницу — задание на Mac</p>
      </>}
      <footer><button data-hover="layer" type="button" className="rmc-card-ghost" onClick={() => status?.show()}><OpticalText as="iskra-button-label">Подробнее</OpticalText></button></footer>
    </>}
    {state === 'ready' && <>
      {stats && <div className="rmc-card-tiles">
        <span><b>{stats.words.toLocaleString('ru-RU')}</b><small style={textFadeStyle}>слов в тексте</small></span>
        <span><b>{stats.pauses}</b><small style={textFadeStyle}>{stats.pauses ? 'пауз · ' + fmtTime(stats.pauseTime) : 'пауз'}</small></span>
        <span><b>{stats.voices}</b><small>{stats.voices === 1 ? 'голос' : stats.voices < 5 && stats.voices > 0 ? 'голоса' : 'голосов'}</small></span>
      </div>}
      {stale && <p className="rmc-card-warn"><b>Записи изменились после разбора</b>Запустите расшифровку заново (↺), чтобы текст и паузы легли на новую шкалу.</p>}
      <div className="rmc-card-tools">{tools}</div>
    </>}
  </StageCard>
}

// ── Полоса «Монтаж» под плеером ────────────────────────────────────────────
type Drag = { kind: 'select'; from: number; x: number; moved: boolean } | { kind: 'trim'; side: 'l' | 'r' }
export function MontageStrip({ edit, at, preview, onPreview, onChange, onSeek, onPlay, onAdd, sel, onSel, canUndo, onUndo }: {
  edit: LessonEdit
  /** Секунда плеера на общей шкале. */
  at: number
  preview: boolean; onPreview(on: boolean): void
  onChange(next: LessonEdit): void
  onSeek(seconds: number): void
  onPlay(seconds: number): void
  onAdd(): void
  sel: [number, number] | null; onSel(sel: [number, number] | null): void
  canUndo: boolean; onUndo(): void
}) {
  const ipad = PLATFORM === 'ipad'
  const total = editTotal(edit), kept = keptDuration(edit)
  const lane = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [trimDraft, setTrimDraft] = useState<[number, number] | null>(null)
  const trim = trimDraft ?? edit.trim ?? [0, 0]
  const offsets = useMemo(() => clipOffsets(edit), [edit])
  const skips = useMemo(() => editSkips(trimDraft ? { ...edit, trim: trimDraft } : edit), [edit, trimDraft])
  // «Как будет»: только оставленное, без срезанного и вырезанного.
  const keptParts = useMemo(() => { const out: [number, number][] = []; let a = 0; for (const [x, y] of skips) { if (x > a) out.push([a, x]); a = Math.max(a, y) } if (a < total) out.push([a, total]); return out }, [skips, total])
  const span = preview ? kept : total
  const toView = (t: number) => { if (!preview) return t; let v = 0; for (const [a, b] of keptParts) { if (t <= a) break; v += Math.min(t, b) - a } return v }
  const fromView = (v: number) => { if (!preview) return v; let acc = 0; for (const [a, b] of keptParts) { if (v <= acc + (b - a)) return a + (v - acc); acc += b - a } return total }
  const pct = (t: number) => `${span > 0 ? Math.max(0, Math.min(100, toView(t) / span * 100)) : 0}%`
  const timeAt = (clientX: number) => { const r = lane.current!.getBoundingClientRect(); return fromView(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * span) }
  const step = [60, 300, 600, 900, 1800, 3600].find(s => span / s <= 8) ?? 3600
  const ticks = span > 0 ? Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step).filter(s => s / span < 0.94) : []

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || !lane.current) return
    const target = (e.target as HTMLElement).closest('[data-trim]') as HTMLElement | null
    if (target && !preview) drag.current = { kind: 'trim', side: target.dataset.trim as 'l' | 'r' }
    else if ((e.target as HTMLElement).closest('[data-cut]')) return
    else drag.current = { kind: 'select', from: timeAt(e.clientX), x: e.clientX, moved: false }
    lane.current.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const t = timeAt(e.clientX)
    if (d.kind === 'trim') {
      const [l, r] = trim
      const next: [number, number] = d.side === 'l' ? [Math.min(t, total - r - 1), r] : [l, Math.min(total - t, total - l - 1)]
      setTrimDraft([Math.max(0, next[0]), Math.max(0, next[1])])
      onSeek(d.side === 'l' ? Math.max(0, next[0]) : Math.max(0, total - next[1] - 0.5))
      return
    }
    if (!d.moved && Math.abs(e.clientX - d.x) < 4) return
    d.moved = true
    onSel([Math.min(d.from, t), Math.max(d.from, t)])
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.kind === 'trim') { if (trimDraft) onChange(setTrim(edit, trimDraft[0], trimDraft[1])); setTrimDraft(null); return }
    if (!d.moved) { onSel(null); onSeek(timeAt(e.clientX)) }
  }
  const cut = () => { if (sel) { onChange(addCut(edit, sel[0], sel[1])); onSel(null) } }
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); cut() }
    else if (e.key === 'Escape' && sel) { e.preventDefault(); onSel(null) }
  }
  useEffect(() => { if (preview) onSel(null) }, [preview]) // eslint-disable-line react-hooks/exhaustive-deps

  return <section className="rmc-strip" aria-label="Монтаж записи">
    <header className="rmc-head">
      <Clapperboard size={16} className="rmc-accent" />
      <strong>Монтаж</strong>
      <span className={preview ? 'rmc-accent rmc-semibold' : 'rmc-muted'}>{preview ? 'Как будет у ученика' : 'Шаг 1 · до разбора'}</span>
      <span className="rmc-total"><b>{fmtTime(kept)}</b> из {fmtTime(total)}</span>
    </header>
    <div className="rmc-track">
      <div className="rmc-ruler" aria-hidden>{ticks.map(s => <span key={s} style={{ left: `${s / span * 100}%` }}>{fmtTime(s)}</span>)}</div>
      <div className="rmc-lane-row">
        <div ref={lane} className={'rmc-lane' + (preview ? ' is-preview' : '')} tabIndex={0} role="group"
          aria-label="Шкала записи: протяните, чтобы выделить отрезок; Delete — вырезать"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setTrimDraft(null) }} onKeyDown={onKey}>
          {preview
            ? keptParts.map(([a, b], i) => <div key={i} className="rmc-clip" style={{ left: pct(a), width: `calc(${(b - a) / span * 100}% - ${i < keptParts.length - 1 ? 2 : 0}px)` }} />)
            : edit.clips.map((c, i) => <div key={c.id} className="rmc-clip" style={{ left: pct(offsets[i]), width: `calc(${c.duration / span * 100}% - ${i < edit.clips.length - 1 ? 3 : 0}px)` }}>
              <span className="rmc-chip">{c.url.includes('drive.google') ? <Link2 size={11} /> : <Video size={11} />}<span style={textFadeStyle}>{edit.clips.length > 1 ? `${i + 1} · ` : ''}Запись {i + 1}<i> · {clipSource(c.url)} · {fmtTime(c.duration)}</i></span></span>
            </div>)}
          {preview && keptParts.slice(0, -1).map(([, b], i) => <span key={i} className="rmc-seam" style={{ left: pct(b) }} />)}
          {preview && offsets.slice(1).filter(o => !skips.some(([x, y]) => o > x && o < y)).map(o => <span key={'j' + o} className="rmc-seam" style={{ left: pct(o) }} />)}
          {!preview && trim[0] > 0 && <div className="rmc-trimmed" style={{ left: 0, width: pct(trim[0]) }} />}
          {!preview && trim[1] > 0 && <div className="rmc-trimmed" style={{ right: 0, width: `${trim[1] / span * 100}%` }} />}
          {!preview && (edit.cuts ?? []).map(([a, b], i) => <div key={i} className="rmc-cut" style={{ left: pct(a), width: `${(b - a) / span * 100}%` }}><Scissors size={14} /></div>)}
          {!preview && sel && <div className="rmc-sel" style={{ left: pct(sel[0]), width: `${(sel[1] - sel[0]) / span * 100}%` }} />}
          {!preview && <>
            <span data-trim="l" className={'rmc-handle is-l' + (trimDraft ? ' is-on' : '')} style={{ left: pct(trim[0]) }} role="slider" aria-label="Начало записи" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.round(trim[0])} />
            <span data-trim="r" className={'rmc-handle is-r' + (trimDraft ? ' is-on' : '')} style={{ left: pct(total - trim[1]) }} role="slider" aria-label="Конец записи" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.round(total - trim[1])} />
          </>}
          {!preview && edit.clips.slice(1).map((c, i) => <span key={c.id} className="rmc-joint" style={{ left: pct(offsets[i + 1]) }} title="Склейка"><Link2 size={11} /></span>)}
          <span className="rmc-playhead" style={{ left: pct(at) }} aria-hidden />
        </div>
        {!preview && <button data-hover="layer" type="button" className="rmc-slot" onClick={onAdd} aria-label="Добавить запись в конец"><Plus size={18} /></button>}
      </div>
      <div className="rmc-under">
        {trimDraft && <span className="rmc-tip">{trimDraft[0] !== (edit.trim?.[0] ?? 0) ? `Начало с ${fmtTime(trimDraft[0])}` : `Конец на ${fmtTime(total - trimDraft[1])}`}</span>}
        {!preview && !trimDraft && !sel && (edit.cuts ?? []).map(([a, b], i) => <button data-hover="layer" data-cut key={i} type="button" className="rmc-cut-chip" style={{ left: pct((a + b) / 2) }}
          onClick={() => onChange(removeCut(edit, i))} title="Вернуть вырезанное"><Undo2 size={11} />Вырезано {fmtTime(b - a)} · вернуть</button>)}
        {!preview && sel && <div className="rmc-tools" style={{ left: pct((sel[0] + sel[1]) / 2) }}>
          <button data-hover="layer" type="button" className="rmc-danger" onClick={cut}><Scissors size={14} /><OpticalText as="iskra-button-label">Вырезать {fmtTime(sel[1] - sel[0])}</OpticalText></button>
          <button data-hover="layer" type="button" onClick={() => onPlay(sel[0])}><Play size={14} /><OpticalText as="iskra-button-label">Слушать</OpticalText></button>
          <button data-hover="layer" type="button" aria-label="Снять выделение" onClick={() => onSel(null)}><X size={14} /></button>
        </div>}
        {preview && <small className="rmc-muted">Швы — места склейки и вырезанного. Таймкоды и разбор считаются по этой шкале.</small>}
      </div>
    </div>
    <footer className="rmc-actions">
      {!ipad && <button data-hover="layer" type="button" style={btn('M', 'secondary')} onClick={onAdd}><Plus size={14} /><OpticalText as="iskra-button-label">Добавить запись</OpticalText></button>}
      {!ipad && <button data-hover="layer" type="button" disabled={!sel} className={sel ? 'rmc-danger' : ''} style={btn('M', 'secondary')} onClick={cut}><Scissors size={14} /><OpticalText as="iskra-button-label">Вырезать</OpticalText></button>}
      <button data-hover="layer" type="button" disabled={!canUndo} style={btn('M', 'secondary')} onClick={onUndo} aria-label="Отменить последнюю правку" title="Отменить"><Undo2 size={14} /></button>
      {!ipad && <div className="rmc-toggle" role="group" aria-label="Просмотр">
        <button data-hover="layer" type="button" aria-pressed={!preview} className={!preview ? 'is-on' : ''} onClick={() => onPreview(false)}><OpticalText as="iskra-button-label">Как было</OpticalText></button>
        <button data-hover="layer" type="button" aria-pressed={preview} className={preview ? 'is-on' : ''} onClick={() => onPreview(true)}><Eye size={14} /><OpticalText as="iskra-button-label">Как будет у ученика</OpticalText></button>
      </div>}
    </footer>
  </section>
}

// ── «Записи урока» справа от плеера ────────────────────────────────────────
export function RecordingClipsCard({ edit, onMove, onRemove, onAddFile, onAddLink, busy, error, menu, onMenu }: {
  edit: LessonEdit
  onMove(from: number, to: number): void
  onRemove(index: number): void
  onAddFile(file: File): void
  onAddLink(url: string): void
  busy: string; error: string
  menu: boolean; onMenu(open: boolean): void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [link, setLink] = useState('')
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  return <section className="rmc-clips" aria-label="Записи урока">
    <header><Video size={18} /><strong>Записи урока</strong><small>идут подряд</small></header>
    <ol>
      {edit.clips.map((c, i) => <li key={c.id} className={(over === i && dragFrom !== null && dragFrom !== i ? 'is-over' : '') + (dragFrom === i ? ' is-drag' : '')}
        draggable={i > 0} onDragStart={e => { setDragFrom(i); e.dataTransfer.effectAllowed = 'move' }}
        onDragOver={e => { if (dragFrom !== null && i > 0) { e.preventDefault(); setOver(i) } }}
        onDragLeave={() => setOver(o => o === i ? null : o)}
        onDrop={e => { e.preventDefault(); if (dragFrom !== null && i > 0) onMove(dragFrom, i); setDragFrom(null); setOver(null) }}
        onDragEnd={() => { setDragFrom(null); setOver(null) }}>
        <span className={'rmc-grip' + (i === 0 ? ' is-fixed' : '')} aria-hidden><GripVertical size={16} /></span>
        <span className="rmc-clip-mark"><Video size={16} /></span>
        <span className="rmc-clip-text"><b style={textFadeStyle}>{i + 1}. Запись {i + 1}{i === 0 ? ' · основная' : ''}</b><small style={textFadeStyle}>{clipSource(c.url)} · {fmtTime(c.duration)}</small></span>
        {i > 0 && <button data-hover="layer" type="button" aria-label={`Убрать запись ${i + 1} из склейки`} title="Убрать из склейки" onClick={() => onRemove(i)}><X size={14} /></button>}
      </li>)}
    </ol>
    <input ref={fileInput} type="file" accept="video/*,.mkv" hidden onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) onAddFile(f) }} />
    {!menu
      ? <button data-hover="layer" type="button" className="rmc-add" disabled={!!busy} onClick={() => onMenu(true)}><Plus size={14} /><OpticalText as="iskra-button-label">{busy || 'Добавить запись'}</OpticalText></button>
      : <div className="rmc-add-menu" role="menu" aria-label="Добавить в конец записи">
        <small>Добавить в конец записи</small>
        <button data-hover="layer" type="button" role="menuitem" onClick={() => { onMenu(false); fileInput.current?.click() }}><span className="rmc-clip-mark"><Upload size={16} /></span><span className="rmc-clip-text"><b>Файл с компьютера</b><small>загрузится в R2</small></span></button>
        <form onSubmit={e => { e.preventDefault(); if (link.trim()) { onAddLink(link.trim()); setLink('') } }}>
          <span className="rmc-clip-mark"><Link2 size={16} /></span>
          <input value={link} onChange={e => setLink(e.target.value)} placeholder="Ссылка на файл .mp4 или R2" aria-label="Ссылка на файл записи" />
          <button data-hover="layer" type="submit" disabled={!link.trim()} style={btn('S', 'secondary')}><OpticalText as="iskra-button-label">Добавить</OpticalText></button>
        </form>
        <button data-hover="layer" type="button" className="rmc-menu-close" onClick={() => onMenu(false)}><OpticalText as="iskra-button-label">Отмена</OpticalText></button>
      </div>}
    {error ? <p className="rmc-error" role="alert">{error}</p> : <p className="rmc-hint">Файлы склеиваются без перекодирования: плеер ученика переходит к следующему сам. Перетащите, чтобы поменять порядок.</p>}
  </section>
}

/** Склеенная запись с изменёнными файлами — признак, что разбор устарел. */
export function clipsKey(edit: LessonEdit | undefined) { return edit ? edit.clips.map(c => c.url).join('|') : '' }
