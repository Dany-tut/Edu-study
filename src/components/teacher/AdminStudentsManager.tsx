import OpticalText from '../OpticalText'
import FadeText from '../FadeText'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { confirmDialog } from '../ConfirmHost'
import Modal from '../Modal'
import TeacherSaveButton from './TeacherSaveButton'
import { RefreshCw, Search, ChevronDown, X } from '../icons/appIcons'
import { supabase } from '../../lib/supabase'
import Skeleton from '../Skeleton'
import FloatField from '../FloatField'
import TeacherSelect from './TeacherSelect'
import { useLang, useT, useTc } from '../../lib/i18n'
import { Alert } from '../Alert'
import { btn } from '../../lib/pillStyles'
import './adminStudentsManager.css'

// Админский реестр учеников: кто к какому учителю привязан, перевод другому
// учителю / в другую группу, правка карточки и удаление. Владелец хранится
// в students.created_by; для групповых карточек источник — groups.created_by.
// Переназначение выполняет RPC admin_student_reassign.

type StudentRow = {
  id: string
  name: string
  email: string | null
  phone: string | null
  telegram_link: string | null
  parent_contact: string | null
  comment: string | null
  group_id: string | null
  group_name: string | null
  subject: string | null
  is_individual: boolean
  owner_id: string | null
  owner_name: string
  person_id: string | null
  siblings: number
  has_account: boolean
  progress_rows: number
  last_visit: string | null
  created_at: string
}

type GroupOption = {
  id: string
  name: string
  subject: string | null
  is_individual: boolean
  owner_id: string | null
  owner_name: string
  students: number
}

type TeacherOption = { id: string; name: string; role: string }

const NO_OWNER = '__no_owner__'
const SORT_LABELS = { name: 'Ученик', teacher: 'Учитель', visit: 'Последний визит' } as const
type SortKey = keyof typeof SORT_LABELS

export default function AdminStudentsManager({ viewSwitch }: { viewSwitch: ReactNode }) {
  const t = useT()
  const { tc, tn } = useTc()
  const lang = useLang(state => state.lang)
  const [rows, setRows] = useState<StudentRow[]>([])
  const [groups, setGroups] = useState<GroupOption[]>([])
  const [teachers, setTeachers] = useState<TeacherOption[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)

  const [ownerFilter, setOwnerFilter] = useState('')
  const [editing, setEditing] = useState<StudentRow | null>(null)
  const [notice, setNotice] = useState<{ tone: 'danger' | 'success'; text: string } | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'visit', ascending: false })
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(lang, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }), [lang])

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus({ preventScroll: true })
  }, [searchOpen])

  function closeSearch() {
    setQuery('')
    setSearchOpen(false)
    searchButton.current?.focus({ preventScroll: true })
  }

  async function load() {
    setLoading(true)
    const [studentsRes, groupsRes, teachersRes] = await Promise.all([
      supabase.rpc('admin_students_list'),
      supabase.rpc('admin_group_options'),
      supabase.rpc('admin_teacher_list'),
    ])
    if (studentsRes.error || groupsRes.error || teachersRes.error) {
      setNotice({ tone: 'danger', text: t('Не удалось загрузить список учеников. Попробуйте ещё раз.') })
      setLoading(false)
      return
    }
    setRows(Array.isArray(studentsRes.data)
      ? (studentsRes.data as any[]).map(r => ({
          ...r,
          siblings: Number(r.siblings ?? 0),
          progress_rows: Number(r.progress_rows ?? 0),
        })) as StudentRow[]
      : [])
    setGroups(Array.isArray(groupsRes.data)
      ? (groupsRes.data as any[]).map(g => ({ ...g, students: Number(g.students ?? 0) })) as GroupOption[]
      : [])
    setTeachers(Array.isArray(teachersRes.data)
      ? (teachersRes.data as any[]).map(x => ({ id: x.id, name: x.name ?? '—', role: x.role ?? 'teacher' }))
      : [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  // Перевод в личную группу другого учителя рвёт связь с групповым ДЗ старой
  // группы — такой случай спрашиваем отдельно, простой 1:1 переносим сразу.
  function askReassign(row: StudentRow, newOwner: string) {
    if (!newOwner || newOwner === (row.owner_id ?? '')) return
    const grp = groups.find(g => g.id === row.group_id)
    const simple = row.is_individual && (grp?.students ?? 1) <= 1
    if (!row.group_id || simple) void doReassign(row, newOwner)
    else void confirmDialog({
      title: t('Передать ученика?'),
      message: `${tn(row.name)} ${t('сейчас в общей группе')} «${row.group_name}». ${t('Он переедет в новую личную группу учителя')} ${teachers.find(x => x.id === newOwner)?.name ?? ''} ${t('— личный прогресс, журнал и расписание переедут вместе с ним, а групповое ДЗ старой группы останется у прежнего учителя.')}`,
      confirmLabel: t('Передать'),
    }).then(ok => { if (ok) void doReassign(row, newOwner) })
  }

  async function doReassign(row: StudentRow, newOwner: string) {
    setBusyId(row.id)
    const { data, error } = await supabase.rpc('admin_student_reassign', { p_student: row.id, p_owner: newOwner })
    if (!error) setEditing(null)
    const teacher = teachers.find(x => x.id === newOwner)?.name ?? ''
    if (error) setNotice({ tone: 'danger', text: error.message })
    else if (data === 'new_group') setNotice({ tone: 'success', text: `${tn(row.name)} → ${teacher}: ${t('создана личная группа, групповое ДЗ старой группы не перенесено')}` })
    else if (data === 'group_moved' || data === 'owner_changed') setNotice({ tone: 'success', text: `${tn(row.name)} → ${teacher}` })
    await load()
    setBusyId(null)
  }

  async function saveEdit(row: StudentRow, patch: Record<string, string>, groupId: string) {
    setBusyId(row.id)
    setEditing(null)
    const { error } = await supabase.rpc('admin_student_update', { p_id: row.id, p_patch: patch })
    if (error) setNotice({ tone: 'danger', text: error.message })
    if (groupId && groupId !== row.group_id) {
      const { error: mErr } = await supabase.rpc('admin_student_move', { p_student: row.id, p_group: groupId })
      if (mErr) setNotice({ tone: 'danger', text: mErr.message })
    }
    await load()
    setBusyId(null)
  }

  async function doDelete(row: StudentRow) {
    setBusyId(row.id)
    const { error } = await supabase.rpc('admin_student_delete', { p_id: row.id })
    if (error) setNotice({ tone: 'danger', text: error.message })
    else setEditing(null)
    await load()
    setBusyId(null)
  }

  function askDelete(row: StudentRow) {
    void confirmDialog({
      title: t('Удалить безвозвратно?'),
      message: `${t('Ученик')} «${tn(row.name)}» ${t('и весь его прогресс, посещаемость, расписание и платежи будут удалены навсегда.')}${row.has_account ? ' ' + t('Аккаунт входа останется в системе — сбросить его можно на карточке ученика у учителя.') : ''}`,
      confirmLabel: t('Удалить'), tone: 'danger',
    }).then(ok => { if (ok) void doDelete(row) })
  }

  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(lang)
    const matching = rows.filter(row => {
      if (ownerFilter && (ownerFilter === NO_OWNER ? row.owner_id : row.owner_id !== ownerFilter)) return false
      return !q || [row.name, tn(row.name), row.group_name, row.owner_name, tn(row.owner_name), row.subject, row.email]
        .some(value => value?.toLocaleLowerCase(lang).includes(q))
    })
    const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true })
    return matching.sort((a, b) => {
      if (sort.key === 'visit' && !!a.last_visit !== !!b.last_visit) return a.last_visit ? -1 : 1
      const value = sort.key === 'visit'
        ? (a.last_visit ?? '').localeCompare(b.last_visit ?? '')
        : collator.compare(tn(sort.key === 'name' ? a.name : a.owner_name), tn(sort.key === 'name' ? b.name : b.owner_name))
      return (sort.ascending ? value : -value) || collator.compare(tn(a.name), tn(b.name))
    })
  }, [rows, query, ownerFilter, sort, lang, tn])

  const teacherOptions = teachers.map(o => ({
    value: o.id,
    label: `${tn(o.name)}${o.role === 'admin' ? ` (${t('Босс')})` : ''}`,
  }))
  const orphans = rows.some(row => !row.owner_id)

  function sortHeader(key: SortKey) {
    const selected = sort.key === key
    return <th scope="col" aria-sort={selected ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
      <button type="button" data-hover="layer" className="admin-students-sort"
        onClick={() => setSort(state => ({ key, ascending: state.key === key ? !state.ascending : key !== 'visit' }))}>
        {t(SORT_LABELS[key])}
        {selected && <ChevronDown size={12} aria-hidden style={{ rotate: sort.ascending ? '180deg' : undefined }} />}
      </button>
    </th>
  }

  return (
    <section className="admin-students" aria-label={t('Ученики')} aria-busy={loading}>
      <div className="admin-students-toolbar">
        {viewSwitch}
        <div className="admin-students-tools">
          <div className="admin-students-search" data-open={searchOpen || undefined}>
            <button type="button" ref={searchButton} className="admin-students-tool-button" data-hover="layer"
              aria-expanded={searchOpen} aria-controls={searchId}
              aria-label={t(searchOpen ? 'Закрыть поиск' : 'Поиск ученика')}
              onClick={searchOpen ? closeSearch : () => setSearchOpen(true)}>
              {searchOpen ? <X size={16} aria-hidden /> : <Search size={16} aria-hidden />}
            </button>
            <input id={searchId} ref={searchInput} type="search" tabIndex={searchOpen ? 0 : -1}
              style={{ background: 'transparent' }} value={query} onChange={e => setQuery(e.target.value)}
              aria-label={t('Поиск: имя, группа, учитель…')} placeholder={t('Поиск')}
              onKeyDown={e => {
                if (e.key !== 'Escape') return
                e.preventDefault()
                e.stopPropagation()
                closeSearch()
              }} />
          </div>
          <div className="admin-students-filter" role="group" aria-label={t('Фильтр по учителю')}>
            <TeacherSelect
              placeholder={t('Все учителя')}
              value={ownerFilter}
              onChange={setOwnerFilter}
              options={[...teacherOptions, ...(orphans ? [{ value: NO_OWNER, label: t('Без учителя') }] : [])]}
              triggerStyle={{ height: 'var(--admin-tool-size)', paddingBlock: 0, borderRadius: 10 }}
            />
          </div>
          <button type="button" className="admin-students-tool-button admin-students-refresh"
            data-hover="layer" onClick={load} disabled={loading}
            aria-label={t('Обновить')} title={t('Обновить')}>
            <RefreshCw size={16} aria-hidden />
          </button>
        </div>
      </div>

      {notice && <Alert tone={notice.tone} text={notice.text} onClose={() => setNotice(null)} style={{ marginBottom: 12 }} />}
      {loading && rows.length === 0 ? (
        <Skeleton.List rows={5} />
      ) : <>
        <dl className="admin-students-summary">
          <div><dt>{t('Ученики')}</dt><dd>{shown.length}</dd></div>
          <div><dt>{t('С аккаунтом')}</dt><dd>{shown.filter(row => row.has_account).length}</dd></div>
          <div><dt>{t('Без учителя')}</dt><dd>{shown.filter(row => !row.owner_id).length}</dd></div>
        </dl>
        <div className="admin-students-table">
          {shown.length === 0 ? <p className="admin-students-empty">{t('Никого не нашлось.')}</p> : (
            <table role="table" aria-label={t('Ученики')}>
              <thead role="rowgroup"><tr role="row">
                {sortHeader('name')}
                {sortHeader('teacher')}
                <th scope="col">{t('Группа')}</th>
                <th scope="col">{t('Аккаунт')}</th>
                {sortHeader('visit')}
                <th scope="col" aria-label={t('Действия')} />
              </tr></thead>
              <tbody role="rowgroup">{shown.map(row => (
                <tr key={row.id} role="row">
                  <th scope="row" role="rowheader" className="admin-students-name"><FadeText>{tn(row.name) || '—'}</FadeText></th>
                  <td role="cell" className="admin-students-owner"><FadeText>{row.owner_id ? tn(row.owner_name) : t('Без учителя')}</FadeText></td>
                  <td role="cell" className="admin-students-group">
                    <FadeText>{row.is_individual ? t('Индивидуально') : row.group_name || t('Без группы')}</FadeText>
                    {row.subject && <FadeText className="admin-students-muted">{tc(row.subject)}</FadeText>}
                  </td>
                  <td role="cell" className="admin-students-account">
                    <span className="admin-students-badge" data-connected={row.has_account || undefined}>
                      {t(row.has_account ? 'Подключён' : 'Без аккаунта')}
                    </span>
                  </td>
                  <td role="cell" className="admin-students-visit">
                    <span className="admin-students-visit-label">{t('Последний визит')} · </span>
                    {row.last_visit ? <time dateTime={row.last_visit}>{dateFormat.format(new Date(row.last_visit))}</time> : '—'}
                  </td>
                  <td role="cell" className="admin-students-action">
                    <button type="button" data-hover="layer" onClick={() => setEditing(row)}
                      disabled={busyId === row.id} aria-label={`${t('Карточка')} · ${tn(row.name)}`}
                      style={btn('M', 'secondary')}>
                      <OpticalText as="iskra-button-label">{t('Карточка')}</OpticalText>
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </>}

      {editing && (
        <EditStudentModal key={editing.id} row={editing} groups={groups}
          teachers={teacherOptions} busy={busyId === editing.id}
          onClose={() => setEditing(null)}
          onSave={(patch, groupId) => saveEdit(editing, patch, groupId)}
          onReassign={owner => askReassign(editing, owner)}
          onDelete={() => askDelete(editing)}
        />
      )}
    </section>
  )
}

const cardSelectStyle = {
  minHeight: 52, padding: '22px 13px 7px', background: 'transparent', borderRadius: 'inherit',
}

function EditStudentModal({ row, groups, teachers, busy, onClose, onSave, onReassign, onDelete }: {
  row: StudentRow
  groups: GroupOption[]
  teachers: { value: string; label: string }[]
  busy: boolean
  onReassign: (owner: string) => void
  onDelete: () => void
  onClose: () => void
  onSave: (patch: Record<string, string>, groupId: string) => void
}) {
  const t = useT()
  const { tn } = useTc()
  const [name, setName] = useState(row.name ?? '')
  const [email, setEmail] = useState(row.email ?? '')
  const [phone, setPhone] = useState(row.phone ?? '')
  const [telegram, setTelegram] = useState(row.telegram_link ?? '')
  const [parent, setParent] = useState(row.parent_contact ?? '')
  const [comment, setComment] = useState(row.comment ?? '')
  const [groupId, setGroupId] = useState(row.group_id ?? '')

  const groupOptions = groups.map(g => ({
    value: g.id,
    label: `${tn(g.owner_name)} · ${g.name}${g.is_individual ? ` (${t('1:1')})` : ''}`,
  }))

  return (
    <Modal onClose={onClose} title={t('Карточка ученика')} subtitle={tn(row.name)} width={460}>
      <div className="admin-students-card-fields">
        <FloatField label={t('Имя')} value={name} onChange={setName} />
        <FloatField label={t('Email (логин)')} value={email} onChange={setEmail}
          inputMode="email" placeholder="student@example.com" />
        <FloatField label={t('Телефон')} value={phone} onChange={setPhone} type="tel" />
        <FloatField label={t('Telegram')} value={telegram} onChange={setTelegram} />
        <FloatField label={t('Контакт родителя')} value={parent} onChange={setParent} />
        <FloatField label={t('Комментарий')} value={comment} onChange={setComment} multiline rows={1} />

        <div className="ff" data-floated="" role="group" aria-label={t('Группа (и вместе с ней — учитель)')}>
          <div className="ff-box">
            <span className="ff-label" aria-hidden>{t('Группа (и вместе с ней — учитель)')}</span>
            <TeacherSelect clearable={false} placeholder={t('— без группы —')}
              value={groupId} onChange={setGroupId} options={groupOptions} triggerStyle={cardSelectStyle} />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" data-hover="layer" onClick={onClose} style={btn('M', 'secondary')}>
          <OpticalText as="iskra-button-label">{t('Отмена')}</OpticalText>
        </button>
        <TeacherSaveButton
          label={t('Сохранить')}
          disabled={busy}
          onClick={() => onSave({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            telegram_link: telegram.trim(),
            parent_contact: parent.trim(),
            comment: comment.trim(),
          }, groupId)}
        />
      </div>
      <div className="admin-students-card-management">
        <div className="ff" data-floated="" data-disabled={busy || undefined} role="group" aria-label={t('Учитель')}>
          <div className="ff-box">
            <span className="ff-label" aria-hidden>{t('Учитель')}</span>
            <TeacherSelect clearable={false} disabled={busy} placeholder={t('— без учителя —')}
              value={row.owner_id ?? ''} onChange={onReassign} options={teachers} triggerStyle={cardSelectStyle} />
          </div>
        </div>
        <button type="button" data-hover="layer" disabled={busy} onClick={onDelete}
          style={{ ...btn('M', 'secondary'), color: 'var(--color-red-text)' }}>
          <OpticalText as="iskra-button-label">{t('Удалить ученика')}</OpticalText>
        </button>
      </div>
    </Modal>
  )
}
