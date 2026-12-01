import OpticalText from '../OpticalText'
import { useId, useRef, useState, type CSSProperties } from 'react'
import { FIELD } from '../../lib/fieldStyle'
import AuthFadeInput from '../AuthFadeInput'
import { btn } from '../../lib/pillStyles'
import { useT } from '../../lib/i18n'
import { uploadRecordingFile } from '../../lib/lessonFiles'
import { AlertTriangle, Check, Clapperboard, Cloud, Loader2, Upload, X } from '../icons/appIcons'
import { useDriveFileMeta } from '../../lib/recordingImports'
import { isDriveFileLink } from '../../lib/videoSource'
import TeacherSaveButton, { teacherSaveStyle } from './TeacherSaveButton'

/** Только то, что parseVideoSource узнаёт по расширению как файл или звук:
 *  иначе ссылка R2 ушла бы в iframe и показала бы голый файл. */
const RECORDING_ACCEPT = '.mp4,.m4v,.mov,.webm,.ogv,.mp3,.m4a,.aac,.wav,.opus,.oga,.flac'

/** Подсказка при вставке ссылки на файл Google Диска: что это за файл (название,
 *  тип, длина) и что запись сама переедет в R2. По голой ссылке не видно, что
 *  внутри, — 30.11 в запись урока вставили PDF рабочей тетради. */
export function DriveToStorageHint({ url, style }: { url?: string; style?: CSSProperties }) {
  const t = useT()
  const { meta, error } = useDriveFileMeta(url, !!url && isDriveFileLink(url))
  const notVideo = !!meta && !meta.video
  const mins = meta?.duration ? Math.max(1, Math.round(meta.duration / 60)) : 0
  const Icon = notVideo || error ? AlertTriangle : meta ? Clapperboard : Cloud
  return <div role="note" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 12px', borderRadius: 12,
    background: notVideo || error ? 'var(--color-amber-soft, var(--color-bg-2))' : 'var(--color-bg-2)',
    border: '1px solid var(--color-border-soft)', fontSize: 12, lineHeight: 1.45,
    color: notVideo || error ? 'var(--color-amber-text, var(--color-text-2))' : 'var(--color-text-3)', ...style }}>
    <Icon size={14} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
    {notVideo ? <span>
      {t('Это не видео: ')}<b style={{ overflowWrap: 'anywhere' }}>{meta!.name}</b>{t('. В запись нужен видеофайл — рабочую тетрадь и конспект прикрепляйте на вкладке «Урок».')}
    </span> : error ? <span>
      {error}
    </span> : <span>
      {meta && <><b style={{ color: 'var(--color-text-2)', overflowWrap: 'anywhere' }}>{meta.name}</b>{mins ? ` · ${mins} ${t('мин')}` : ''}. </>}
      {t('Запись перенесём в хранилище Искры — так засчитывается просмотр. Доступ на Диске: ')}
      <b style={{ color: 'var(--color-text-2)' }}>{t('«Все, у кого есть ссылка»')}</b>.
    </span>}
  </div>
}

/**
 * Кнопка «Файл»: выбрать запись с компьютера, залить её в R2 и сохранить
 * ссылкой как обычный адрес записи. Ошибку отдаёт наверх — показывает форма.
 */
export function RecordingFileButton({ onUploaded, onBusy, onError, disabled, label, style }: {
  onUploaded: (url: string) => Promise<boolean>
  onBusy?: (busy: boolean) => void
  onError: (message: string) => void
  disabled?: boolean
  label?: string
  style?: CSSProperties
}) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    onBusy?.(true)
    onError('')
    try {
      const url = await uploadRecordingFile(file)
      if (!await onUploaded(url)) onError(t('Не удалось сохранить. Попробуйте ещё раз.'))
    } catch (e) {
      onError((e as Error).message || t('Не удалось загрузить файл'))
    } finally {
      setBusy(false)
      onBusy?.(false)
    }
  }

  return <>
    <input ref={input} type="file" accept={RECORDING_ACCEPT} hidden
      onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f) }} />
    <button data-hover="layer" type="button" disabled={disabled || busy} onClick={() => input.current?.click()}
      style={{ ...btn('M', 'secondary'), ...style, ...(busy ? { opacity: 1, cursor: 'progress' } : {}) }}>
      <Upload size={14} /> <OpticalText as="iskra-button-label">{busy ? t('Загружаем…') : label ?? t('Файл')}</OpticalText>
    </button>
  </>
}

/** Правка записи прямо в строке над плеером: ссылка или файл, без ухода со
 *  страницы — плеер и главы ниже остаются на месте. Файл заливает экран
 *  (onPickFile), форма только показывает, что идёт загрузка. */
export function RecordingInlineEdit({ initialUrl, onSave, onClose, onPickFile, uploading, uploadError, unavailable }: {
  initialUrl: string
  onSave: (url: string) => Promise<boolean>
  onClose: () => void
  onPickFile: (file: File) => void
  uploading: boolean
  uploadError?: string
  unavailable?: string
}) {
  const t = useT()
  const fileInput = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState(initialUrl)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = saving || uploading

  async function save() {
    if (busy || unavailable) return
    if (url.trim() === initialUrl.trim()) { onClose(); return }
    setSaving(true)
    setFailed(false)
    try {
      if (await onSave(url.trim())) { onClose(); return }
    } catch { /* Keep the editable link for retry. */ }
    setSaving(false)
    setFailed(true)
  }

  const message = unavailable || uploadError || (failed ? t('Не удалось сохранить. Попробуйте ещё раз.') : '')
  // Строка ровно 40 px, как в режиме просмотра: ошибка не добавляет строку
  // снизу, а всплывает поверх — плеер под строкой не двигается.
  return <div style={{ flex: 1, minWidth: 0, height: 40, position: 'relative' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, height: '100%' }}>
      {/* Длинная ссылка уходит за край поля — фейд показывает, что там ещё текст. */}
      <AuthFadeInput value={url} readOnly={busy} autoFocus aria-label={t('Ссылка на запись')}
        onChange={e => { setUrl(e.target.value); setFailed(false) }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save(); if (e.key === 'Escape' && !busy) onClose() }}
        placeholder={t('Вставьте ссылку RuTube / YouTube / Google Диск')}
        fadeColor="var(--color-bg-input)" wrapStyle={{ flex: 1, minWidth: 0 }}
        style={{ ...FIELD, height: 40, padding: '0 12px' }} />
      <input ref={fileInput} type="file" accept="video/mp4,video/webm,video/quicktime,.m4v,.ogv" hidden onChange={e => {
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) onPickFile(file)
      }} />
      {/* Строка над плеером узкая: «Файл» — одной иконкой, поле ссылки важнее подписей. */}
      <button data-hover="layer" type="button" disabled={busy || !!unavailable} onClick={() => fileInput.current?.click()}
        title={uploading ? t('Загружаем…') : t('Загрузить файл')} aria-label={uploading ? t('Загружаем…') : t('Загрузить файл')}
        style={{ ...btn('M', 'secondary'), width: 40, padding: 0, justifyContent: 'center', flexShrink: 0, ...(uploading ? { opacity: 1, cursor: 'progress' } : {}) }}>
        <Upload size={14} />
      </button>
      {/* Сохранить — галочкой того же вида, что TeacherSaveButton: подпись не влезает
          над узким плеером, а Enter в поле сохраняет так же. */}
      <button data-hover="layer" type="button" disabled={busy || !!unavailable} onClick={() => void save()}
        title={saving ? t('Сохраняем…') : t('Сохранить')} aria-label={saving ? t('Сохраняем…') : t('Сохранить')}
        style={{ ...teacherSaveStyle({ disabled: busy || !!unavailable }), width: 40, padding: 0, ...(saving ? { opacity: 1, cursor: 'progress' } : {}) }}>
        {saving ? <Loader2 size={15} strokeWidth={2.5} /> : <Check size={15} strokeWidth={2.5} />}
      </button>
      {/* Крестик — выйти из правки без изменений, на том же месте, где был крестик удаления. */}
      <button data-hover="layer" type="button" disabled={busy} onClick={onClose} title={t('Отмена')} aria-label={t('Отмена')}
        style={{ width: 28, height: 28, borderRadius: 9, border: 'none', background: 'transparent', cursor: busy ? 'default' : 'pointer', color: 'var(--color-text-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 }}>
        <X size={15} />
      </button>
    </div>
    {!message && isDriveFileLink(url) && url.trim() !== initialUrl.trim() && <DriveToStorageHint url={url} style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 2, background: 'var(--color-surface)', boxShadow: '0 4px 14px rgba(0,0,0,0.12)' }} />}
    {message && <div role="alert" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 2, maxWidth: '100%', boxSizing: 'border-box', padding: '6px 12px', borderRadius: 10, background: 'var(--color-surface)', boxShadow: '0 4px 14px rgba(0,0,0,0.12)', fontSize: 12, color: 'var(--color-text)' }}>{message}</div>}
  </div>
}

export default function RecordingLinkForm({ initialUrl, onSave, onClose, unavailable }: {
  initialUrl: string
  onSave: (url: string) => Promise<boolean>
  onClose: () => void
  unavailable?: string
}) {
  const t = useT()
  const id = useId()
  const [url, setUrl] = useState(initialUrl)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const busy = saving || uploading

  async function save() {
    if (busy || unavailable) return
    setSaving(true)
    setFailed(false)
    try {
      if (await onSave(url.trim())) { onClose(); return }
    } catch { /* Keep the editable link for retry. */ }
    setSaving(false)
    setFailed(true)
  }

  return <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px var(--ce-content-gutter, clamp(12px, 3vw, 32px))' }}>
    <div style={{ width: '100%', minWidth: 0, maxWidth: 'var(--ce-content-max-width, 480px)', display: 'grid', gap: 12 }}>
      <label htmlFor={id} style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-3)', paddingLeft: 13 }}>{t('Ссылка на запись')}</label>
      <div style={{ display: 'flex', gap: 8, minWidth: 0 }}>
        <input id={id} value={url} readOnly={busy} onChange={e => { setUrl(e.target.value); setFailed(false) }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save(); if (e.key === 'Escape' && !busy) onClose() }}
          placeholder={t('Вставьте ссылку RuTube / YouTube / Google Диск')}
          style={{ ...FIELD, flex: 1, minWidth: 0, fontSize: 16, padding: '12px 16px' }} autoFocus />
        <RecordingFileButton disabled={busy || !!unavailable} onBusy={setUploading} onError={setUploadError}
          onUploaded={async next => { const ok = await onSave(next); if (ok) onClose(); return ok }}
          style={{ flexShrink: 0, minHeight: 44 }} />
      </div>
      {isDriveFileLink(url) && <DriveToStorageHint url={url} />}
      <div style={{ display: 'flex', gap: 8 }}>
        <button data-hover="layer" disabled={busy} onClick={onClose} style={{ ...btn('M', 'secondary'), minHeight: 44 }}><OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText></button>
        <TeacherSaveButton label={t('Сохранить')} savingLabel={t('Сохраняем…')} saving={saving} disabled={busy || !!unavailable}
          onClick={save} style={{ flex: 1, minHeight: 44, ...(saving ? { opacity: 1 } : {}) }} />
      </div>
      <span role="status" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>{saving ? t('Сохраняем…') : ''}</span>
      {(unavailable || failed || uploadError) && <div role="alert" style={{ fontSize: 14, color: 'var(--color-text)' }}>{unavailable || uploadError || t('Не удалось сохранить. Попробуйте ещё раз.')}</div>}
    </div>
  </div>
}
