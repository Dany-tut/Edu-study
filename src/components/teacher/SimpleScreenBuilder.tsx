import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, Eye, Plus, Save, Table, Trash2, Type, MousePointer2 } from '../icons/appIcons'
import FloatField from '../FloatField'
import { confirmDialog } from '../ConfirmHost'
import { useT } from '../../lib/i18n'
import { emptySimpleScreen, screenItemId, type ScreenItem, type SimpleScreenDocument } from '../../lib/simpleScreen'
import './simpleScreenBuilder.css'

export default function SimpleScreenBuilder({ document: doc, onChange, mode, onMode, onSave, onPreview, children }: {
  children?: ReactNode
  document: SimpleScreenDocument
  onChange: (next: SimpleScreenDocument) => void
  mode: 'build' | 'answer'
  onMode: (next: 'build' | 'answer') => void
  onSave: () => void
  onPreview: () => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const patch = (p: Partial<SimpleScreenDocument>) => onChange({ ...doc, ...p })
  const add = (kind: 'button' | 'field' | 'text' | 'table') => {
    if (kind === 'button' && doc.buttons.length < 12) patch({ buttons: [...doc.buttons, { id: screenItemId(), label: t('Новая кнопка') }] })
    if (kind === 'field' && doc.fields.length < 12) patch({ fields: [...doc.fields, { id: screenItemId(), label: t('Новое поле'), value: '' }] })
    if (kind === 'text') patch({ text: doc.text || t('Ваш текст') })
    if (kind === 'table' && !doc.table) patch({ table: { columns: [{ id: screenItemId(), label: t('Название') }, { id: screenItemId(), label: t('Значение') }], rows: [{ id: screenItemId(), cells: ['', ''] }] } })
    onMode('build')
    setOpen(false)
  }
  const move = <T extends ScreenItem>(list: T[], i: number, by: number): T[] => {
    const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; return next
  }
  const controls = <>
    <button type="button" data-hover="layer" onClick={() => setOpen(v => !v)} aria-expanded={open}><Plus size={18} /><span>{t('Элемент')}</span></button>
    <button type="button" data-hover="layer" aria-pressed={mode === 'answer'} onClick={() => { onMode(mode === 'answer' ? 'build' : 'answer'); setOpen(false) }}><MousePointer2 size={18} /><span>{mode === 'answer' ? t('Собрать') : t('Ответ')}</span></button>
    <button type="button" data-hover="layer" onClick={onPreview}><Eye size={18} /><span>{t('Просмотр')}</span></button>
    <button type="button" data-hover="layer" onClick={onSave}><Save size={18} /><span>{t('Шаблон')}</span></button>
  </>
  const rowActions = (kind: 'buttons' | 'fields', i: number) => <div className="ss-row-actions">
    <button type="button" data-hover="layer" aria-label={t('Поднять элемент')} disabled={i === 0} onClick={() => patch({ [kind]: move(doc[kind], i, -1) })}><ArrowUp size={16} /></button>
    <button type="button" data-hover="layer" aria-label={t('Опустить элемент')} disabled={i === doc[kind].length - 1} onClick={() => patch({ [kind]: move(doc[kind], i, 1) })}><ArrowDown size={16} /></button>
    <button type="button" data-hover="layer" aria-label={t('Удалить элемент')} onClick={() => patch({ [kind]: doc[kind].filter((_, n) => n !== i) })}><Trash2 size={16} /></button>
  </div>
  return <section className="ss-builder" aria-label={t('Конструктор своего экрана')}>
    <div className="ss-tools" role="toolbar" aria-label={t('Инструменты экрана')}>{controls}</div>
    {open && <div className="ss-add" role="group" aria-label={t('Добавить элемент')}>
      <button type="button" data-hover="layer" disabled={doc.buttons.length >= 12} onClick={() => add('button')}><Plus size={17} />{t('Кнопка')}</button>
      <button type="button" data-hover="layer" disabled={doc.fields.length >= 12} onClick={() => add('field')}><Plus size={17} />{t('Поле')}</button>
      <button type="button" data-hover="layer" disabled={!!doc.text} onClick={() => add('text')}><Type size={17} />{t('Текст')}</button>
      <button type="button" data-hover="layer" disabled={!!doc.table} onClick={() => add('table')}><Table size={17} />{t('Таблица')}</button>
    </div>}
    {mode === 'build' ? <div className="ss-form">
      <FloatField label={t('Название экрана')} value={doc.title} maxLength={120} onChange={title => patch({ title })} />
      {doc.buttons.map((b, i) => <div key={b.id} className="ss-edit-row">
        <FloatField label={`${t('Кнопка')} ${i + 1}`} value={b.label} maxLength={120} onChange={label => patch({ buttons: doc.buttons.map(x => x.id === b.id ? { ...x, label } : x) })} />{rowActions('buttons', i)}
      </div>)}
      {doc.fields.map((f, i) => <div key={f.id} className="ss-edit-row ss-field-row">
        <FloatField label={`${t('Поле')} ${i + 1}`} value={f.label} maxLength={120} onChange={label => patch({ fields: doc.fields.map(x => x.id === f.id ? { ...x, label } : x) })} />
        <FloatField label={t('Значение')} value={f.value} maxLength={200} onChange={value => patch({ fields: doc.fields.map(x => x.id === f.id ? { ...x, value } : x) })} />{rowActions('fields', i)}
      </div>)}
      {doc.text && <div className="ss-edit-row"><FloatField label={t('Текст на экране')} value={doc.text} multiline maxLength={2000} onChange={text => patch({ text })} /><button type="button" data-hover="layer" aria-label={t('Удалить текст')} onClick={() => patch({ text: '' })}><Trash2 size={16} /></button></div>}
      {doc.table && <div className="ss-table-editor">
        <div className="ss-section"><strong>{t('Таблица')}</strong><button type="button" data-hover="layer" onClick={async () => { if (await confirmDialog({ title: t('Удалить таблицу из экрана?'), message: t('Её ячейки и отмеченные на них ответы будут удалены.'), tone: 'danger', confirmLabel: t('Удалить') })) patch({ table: undefined }) }}><Trash2 size={16} />{t('Удалить таблицу')}</button></div>
        <div className="ss-columns">{doc.table.columns.map((c, i) => <div className="ss-edit-row" key={c.id}>
          <FloatField label={`${t('Столбец')} ${i + 1}`} value={c.label} maxLength={120} onChange={label => patch({ table: { ...doc.table!, columns: doc.table!.columns.map(x => x.id === c.id ? { ...x, label } : x) } })} />
          <button type="button" data-hover="layer" aria-label={t('Удалить столбец')} disabled={doc.table!.columns.length === 1} onClick={() => patch({ table: { columns: doc.table!.columns.filter(x => x.id !== c.id), rows: doc.table!.rows.map(r => ({ ...r, cells: r.cells.filter((_, n) => n !== i) })) } })}><Trash2 size={16} /></button>
        </div>)}</div>
        <button type="button" data-hover="layer" disabled={doc.table.columns.length >= 6} onClick={() => patch({ table: { columns: [...doc.table!.columns, { id: screenItemId(), label: t('Столбец') }], rows: doc.table!.rows.map(r => ({ ...r, cells: [...r.cells, ''] })) } })}><Plus size={16} />{t('Добавить столбец')}</button>
        {doc.table.rows.map((r, ri) => <fieldset key={r.id} className="ss-table-row"><legend>{t('Строка')} {ri + 1}</legend>
          {doc.table!.columns.map((c, ci) => <FloatField key={c.id} label={c.label || t('Столбец')} value={r.cells[ci] ?? ''} maxLength={200} onChange={value => patch({ table: { ...doc.table!, rows: doc.table!.rows.map(row => row.id === r.id ? { ...row, cells: row.cells.map((cell, i) => i === ci ? value : cell) } : row) } })} />)}
          <button type="button" data-hover="layer" onClick={() => patch({ table: { ...doc.table!, rows: doc.table!.rows.filter(x => x.id !== r.id) } })}><Trash2 size={16} />{t('Удалить строку')}</button>
        </fieldset>)}
        <button type="button" data-hover="layer" disabled={doc.table.rows.length >= 20} onClick={() => patch({ table: { ...doc.table!, rows: [...doc.table!.rows, { id: screenItemId(), cells: doc.table!.columns.map(() => '') }] } })}><Plus size={16} />{t('Добавить строку')}</button>
      </div>}
      {!doc.buttons.length && !doc.fields.length && !doc.table && <p className="ss-help">{t('Это ваш пустой экран. Добавьте кнопку, поле или таблицу — и задайте свои подписи.')}</p>}
      <button type="button" className="ss-primary" data-hover="layer" onClick={() => onMode('answer')} disabled={!doc.buttons.length && !doc.fields.length && !doc.table?.rows.length}><Check size={16} />{t('Отметить правильный ответ')}</button>
    </div> : <p className="ss-help">{t('Нажмите нужный элемент на экране ниже. Первый выбранный элемент — правильный ответ; остальные можно сделать частыми ошибками с подсказками.')}</p>}
    <div className="ss-canvas">{children}</div>
  </section>
}
export { emptySimpleScreen }
