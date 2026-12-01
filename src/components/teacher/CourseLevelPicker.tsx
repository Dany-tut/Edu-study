// ── «Уровень» в редакторе курса: справочник + свои уровни + подсказка ИИ ─────
//
// Figma стр. 43, вариант B (выбран Дани 01.12.2026).
//  • Справочник — по предмету (lib/courseLevels): школе ЕГЭ/ОГЭ…, языкам их
//    шкалы, своему предмету учителя — нейтральные «С нуля · Базовый · Продвинутый».
//  • Свои уровни учителя (profiles.course_levels) — после справочника. «+ Свой
//    уровень» заводит новый: он сохраняется за учителем по предмету и сразу
//    выбирается у курса.
//  • «Мои уровни ✎» включает правку: у своих чипов появляется ×. Кнопка видна
//    всегда, а не по наведению: на iPad в ландшафте та же раскладка, а наведения
//    там нет. × убирает уровень из своих, но не у курса: уровень курса остаётся
//    отдельным чипом, пока его не сменят.
//  • «✦ Подобрать по описанию» — только при включённых ai_enabled + ai_level_suggest.
//    Модель предлагает 2–3 уровня, касание делает подсказку своим уровнем и
//    выбирает её. Само ничего не добавляется.

import { useEffect, useMemo, useRef, useState } from 'react'
import OpticalText from '../OpticalText'
import { useT } from '../../lib/i18n'
import { useTeacherAccess } from '../../lib/teacherAccess'
import { baseLevelsForSubject, levelSubjectKey, ownLevelsFor } from '../../lib/courseLevels'
import { suggestLevels, useLevelSuggestEnabled } from '../../lib/levelSuggest'

const MAX_LEVEL_LEN = 40

const chipBase: React.CSSProperties = {
  padding: '8px 14px', borderRadius: 10, cursor: 'pointer', border: 'none', fontSize: 13,
  display: 'inline-flex', alignItems: 'center', gap: 6,
  transition: 'background-color 0.15s, color 0.15s, opacity 0.15s',
}

export default function CourseLevelPicker({ subject, level, title, description, onChange }: {
  subject: string
  level: string
  title: string
  description: string
  onChange: (level: string) => void
}) {
  const t = useT()
  const courseLevels = useTeacherAccess(s => s.courseLevels)
  const saveCourseLevels = useTeacherAccess(s => s.saveCourseLevels)
  const aiOn = useLevelSuggestEnabled()

  const key = levelSubjectKey(subject)
  const base = useMemo(() => baseLevelsForSubject(subject), [subject])
  const own = useMemo(() => {
    const seen = new Set(base.map(l => l.toLowerCase()))
    return ownLevelsFor(courseLevels, subject).filter(l => !seen.has(l.toLowerCase()))
  }, [courseLevels, subject, base])
  const known = useMemo(() => new Set([...base, ...own].map(l => l.toLowerCase())), [base, own])
  const keep = level && !known.has(level.toLowerCase()) ? level : ''

  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [saveError, setSaveError] = useState('')
  const [hints, setHints] = useState<string[]>([])
  const [asking, setAsking] = useState(false)
  const [aiError, setAiError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Сменили предмет — подсказки и правка относились к прежнему.
  useEffect(() => { setHints([]); setAiError(''); setEditing(false); setAdding(false) }, [key])
  useEffect(() => { if (adding) inputRef.current?.focus() }, [adding])
  useEffect(() => { if (!own.length) setEditing(false) }, [own.length])

  const addOwn = async (raw: string) => {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_LEVEL_LEN)
    if (!name) return
    setSaveError('')
    // Уровень выбирается сразу: даже если запись в профиль не прошла, у курса
    // он сохранится вместе с курсом и останется видимым чипом.
    onChange(name)
    if (known.has(name.toLowerCase()) || !key) return
    const ok = await saveCourseLevels(key, [...ownLevelsFor(courseLevels, subject), name])
    if (!ok) setSaveError(t('Не удалось сохранить уровень в ваши — у курса он останется'))
  }

  const removeOwn = async (name: string) => {
    setSaveError('')
    const ok = await saveCourseLevels(key, ownLevelsFor(courseLevels, subject).filter(l => l !== name))
    if (!ok) setSaveError(t('Не удалось убрать уровень'))
  }

  const commitDraft = () => {
    const v = draft
    setDraft('')
    setAdding(false)
    void addOwn(v)
  }

  const ask = async () => {
    if (asking) return
    if (!title.trim() && !description.trim()) { setAiError(t('Заполните название или описание курса')); return }
    setAsking(true)
    setAiError('')
    try {
      const got = await suggestLevels({ subject, title, description, existing: [...base, ...own, ...hints] })
      const fresh = got.filter(l => !known.has(l.toLowerCase()))
      setHints(fresh)
      if (!fresh.length) setAiError(t('Новых вариантов нет — попробуйте дописать описание курса'))
    } catch (e) {
      setAiError(e instanceof Error ? e.message : t('Подсказка не ответила'))
    } finally {
      setAsking(false)
    }
  }

  const takeHint = (h: string) => {
    setHints(prev => prev.filter(x => x !== h))
    void addOwn(h)
  }

  const chip = (l: string, removable: boolean) => {
    const active = level === l
    return (
      <button data-hover="layer" key={l} type="button"
        onClick={() => { if (editing && removable) void removeOwn(l); else onChange(l) }}
        aria-label={editing && removable ? `${t('Убрать из своих')}: ${l}` : undefined}
        style={{
          ...chipBase,
          background: active ? 'var(--color-green-soft)' : 'var(--color-bg-3)',
          color: active ? 'var(--color-green-text)' : 'var(--color-text-3)',
          fontWeight: active ? 600 : 400,
        }}
      >
        <OpticalText as="iskra-button-label">{t(l)}</OpticalText>
        {editing && removable && <span aria-hidden style={{ fontSize: 14, lineHeight: 1, opacity: 0.8 }}>×</span>}
      </button>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6, paddingLeft: 13 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', letterSpacing: 0.4 }}>{t('Уровень')}</span>
        {own.length > 0 && (
          <button type="button" data-hover="text" onClick={() => setEditing(v => !v)}
            style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 12, fontWeight: 500,
              color: editing ? 'var(--color-green-text)' : 'var(--color-text-3)' }}>
            {editing ? t('Готово') : t('Мои уровни ✎')}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {base.map(l => chip(l, false))}
        {own.map(l => chip(l, true))}
        {keep && chip(keep, false)}
        {adding ? (
          <span style={{ ...chipBase, cursor: 'text', background: 'transparent', padding: '8px 2px', minWidth: 140 }}>
            <input ref={inputRef} value={draft} maxLength={MAX_LEVEL_LEN}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); commitDraft() }
                else if (e.key === 'Escape') { setDraft(''); setAdding(false) }
              }}
              onBlur={commitDraft}
              placeholder={t('Свой уровень')}
              style={{ border: 'none', borderBottom: '1.5px solid var(--color-green-text)', borderRadius: 0, padding: 0,
                background: 'transparent', color: 'var(--color-text)', fontSize: 13, outline: 'none', width: 160 }} />
          </span>
        ) : (
          <button type="button" data-hover="layer" onClick={() => { setEditing(false); setAdding(true) }}
            style={{ ...chipBase, background: 'var(--color-bg-3)', color: 'var(--color-text-2)', fontWeight: 500 }}>
            <OpticalText as="iskra-button-label">{t('+ Свой уровень')}</OpticalText>
          </button>
        )}
      </div>
      {saveError && <div style={{ fontSize: 12, color: 'var(--color-red-text)', marginTop: 6, paddingLeft: 13 }}>{saveError}</div>}

      {aiOn && (
        <div style={{ marginTop: 10, padding: '10px 12px 12px', borderRadius: 12, background: 'var(--color-purple-soft)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <button type="button" data-hover="text" onClick={() => void ask()} disabled={asking}
              style={{ border: 'none', background: 'none', padding: 0, cursor: asking ? 'default' : 'pointer', fontSize: 13, fontWeight: 600,
                color: 'var(--color-purple-text)', opacity: asking ? 0.6 : 1, textAlign: 'left' }}>
              {asking ? t('✦ Подбираю…') : t('✦ Подобрать по описанию')}
            </button>
            {hints.length > 0 && !asking && (
              <button type="button" data-hover="text" onClick={() => void ask()}
                style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 12, fontWeight: 500, color: 'var(--color-purple-text)' }}>
                {t('ещё')}
              </button>
            )}
          </div>
          {hints.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {hints.map(h => (
                <button type="button" data-hover="layer" key={h} onClick={() => takeHint(h)}
                  style={{ ...chipBase, background: 'var(--color-bg-2)', color: 'var(--color-purple-text)', fontWeight: 500 }}>
                  <OpticalText as="iskra-button-label">{'+ ' + h}</OpticalText>
                </button>
              ))}
            </div>
          )}
          <div style={{ fontSize: 11, lineHeight: 1.35, color: aiError ? 'var(--color-red-text)' : 'var(--color-text-3)' }}>
            {aiError || (hints.length
              ? t('Нажмите — уровень станет вашим и выберется. Ничего не добавляется само.')
              : t('ИИ предложит 2–3 уровня по названию и описанию курса.'))}
          </div>
        </div>
      )}
    </div>
  )
}
