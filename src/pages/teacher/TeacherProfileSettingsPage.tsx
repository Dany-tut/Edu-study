import TeacherTelegramConnection from '../../components/teacher/TeacherTelegramConnection'
import OpticalText from '../../components/OpticalText'
import './teacherProfileHeader.css'
import FadeText from '../../components/FadeText'
import ProfileChips from '../../components/ProfileChips'
import { readProfileSection, writeProfileSection, type ProfileSection } from '../../lib/profileSectionState'
import HScrollFade from '../../components/HScrollFade'
import { FriendsContent } from '../../components/DesktopFriends'
import type { FriendsModel } from '../../lib/desktopFriends'
import { useTeacherGuides } from '../../components/teacher/guides/TeacherGuides'
import TeacherPageScroll from '../../components/teacher/TeacherPageScroll'
import { LoopSelect } from '../../components/icons/LoopSelect'
import { profileFormReady } from '../../lib/diagnosticJourney'
import { useState, useEffect, useRef } from 'react'
import BackCircle from '../../components/BackCircle'
import TeacherSaveButton from '../../components/teacher/TeacherSaveButton'
import { motion } from 'framer-motion'
import { Copy, Check, Save, User, Camera, X, Flower2, Cat, Rabbit, Bird, Fish, Bug, Rocket, Star, type LucideIcon } from '../../components/icons/appIcons'
import { supabase } from '../../lib/supabase'
import { TeacherBook } from '../../lib/teacherAvatarIcon'
import SubjectColorPicker, { type ColorSubject } from '../../components/SubjectColorPicker'
import { getSubject, registrySubjectPalette } from '../../lib/subjects'
import { loadTeacherSubjectColors, saveTeacherSubjectColors, type SubjectColorMap } from '../../lib/teacherSubjectColors'
import { useTeacher } from '../../store/teacherStore'
import { usePersistentState, readDraft, clearDrafts } from '../../lib/useDraft'
import { useT } from '../../lib/i18n'
import { authErrorRu } from '../../lib/authErrors'
import { getAuthUser } from '../../lib/owner'
import { AvatarPhotoFill, AvatarCropModal, pickImageFile } from '../../components/AvatarPhoto'
import { uploadAvatarPhoto, removeAvatarPhoto, saveTeacherAvatarPath } from '../../lib/avatarPhoto'
import { useTeacherAccess } from '../../lib/teacherAccess'
import { useTeacherTz, browserTz, tzShortLabel, TZ_OPTIONS } from '../../lib/teacherTz'
import TeacherSubjectsField from '../../components/teacher/TeacherSubjectsField'
import { Alert } from '../../components/Alert'
import TeacherModules from '../../components/teacher/TeacherModules'
import TeacherLoginMethods from '../../components/teacher/TeacherLoginMethods'
import { TasklySection } from '../../components/TasklyConnect'
import TeacherFeatureSettings from '../../components/teacher/TeacherFeatureSettings'
import { openAdminTestData } from '../../lib/journalTasks'
import { copyToClipboard } from '../../lib/clipboard'
import { PAGE_WIDTH } from '../../lib/pageWidth'

// `scale` = optical-size correction so every glyph reads the same visual weight
// inside the circle (lucide icons have different natural fill — a Star looks
// smaller than a Flower at the same px). ~52% of the circle is the base.
type AvatarOption = { id: string; Icon: LucideIcon; gradient: string; glow: string; scale?: number }

const AVATARS: AvatarOption[] = [
  { id: 'teacher', Icon: TeacherBook, gradient: 'linear-gradient(135deg, hsl(228 78% 70%), hsl(248 64% 52%) 60%, hsl(262 60% 42%))', glow: 'hsl(244 70% 58% / 0.5)', scale: 1.08 },
  { id: 'flower', Icon: Flower2, gradient: 'linear-gradient(135deg, hsl(264 82% 72%), hsl(278 70% 58%))', glow: 'hsl(271 76% 65% / 0.45)', scale: 0.96 },
  { id: 'cat',    Icon: Cat,    gradient: 'linear-gradient(135deg, hsl(28 92% 68%), hsl(14 84% 56%))',    glow: 'hsl(21 88% 62% / 0.45)' },
  { id: 'rabbit', Icon: Rabbit, gradient: 'linear-gradient(135deg, hsl(330 88% 74%), hsl(345 76% 60%))', glow: 'hsl(337 82% 67% / 0.45)' },
  { id: 'bird',   Icon: Bird,   gradient: 'linear-gradient(135deg, hsl(205 92% 70%), hsl(220 80% 58%))', glow: 'hsl(212 86% 64% / 0.45)', scale: 1.04 },
  { id: 'fish',   Icon: Fish,   gradient: 'linear-gradient(135deg, hsl(180 72% 62%), hsl(196 78% 50%))', glow: 'hsl(188 74% 56% / 0.45)', scale: 1.06 },
  { id: 'bug',    Icon: Bug,    gradient: 'linear-gradient(135deg, hsl(2 82% 70%), hsl(354 74% 56%))',   glow: 'hsl(358 78% 63% / 0.45)' },
  { id: 'rocket', Icon: Rocket, gradient: 'linear-gradient(135deg, hsl(46 96% 66%), hsl(36 92% 54%))',   glow: 'hsl(41 94% 60% / 0.45)', scale: 1.04 },
  { id: 'star',   Icon: Star,   gradient: 'linear-gradient(135deg, hsl(264 82% 72%), hsl(278 70% 58%))', glow: 'hsl(271 76% 65% / 0.45)', scale: 1.1 },
]

function CopyProfileLabel({ value, isHandle }: { value: string; isHandle: boolean }) {
  const t = useT()
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(''), 1800)
    return () => window.clearTimeout(timer)
  }, [feedback])
  const action = isHandle ? t('Скопировать ник') : t('Скопировать имя')
  return <button data-hover="layer" type="button" className="profile-header-copy" title={action} aria-label={action + ' ' + value}
    onClick={async () => setFeedback(await copyToClipboard(value) ? 'Скопировано' : 'Не удалось скопировать')}>
    <FadeText>{feedback ? t(feedback) : value}</FadeText>
    {feedback === 'Скопировано' ? <Check size={12}/> : <Copy size={12}/>}
    <span className="sr-only" role="status">{feedback && t(feedback)}</span>
  </button>
}

export default function TeacherProfileSettingsPage({ friends, embedded, onNameSaved }: {
  friends: FriendsModel
  embedded?: 'profile' | 'schedule'
  onNameSaved?: (name: string) => void
}) {
  const teacherGuides = useTeacherGuides()
  const t = useT()
  // Переход из уведомления («обновите модуль») открывает сразу «Интеграции».
  const [page, setPage] = useState<ProfileSection>(() => {
    if (embedded) return embedded === 'schedule' ? 'settings' : 'main'
    try {
      const wanted = sessionStorage.getItem('profile_section')
      sessionStorage.removeItem('profile_section')
      if (wanted === 'integrations' || wanted === 'settings') return wanted
    } catch { /* fall back to the last profile section */ }
    return readProfileSection() ?? 'main'
  })
  useEffect(() => { if (!embedded) writeProfileSection(page) }, [embedded, page])
  useEffect(() => {
    const open = (e: Event) => {
      const wanted = (e as CustomEvent<string>).detail
      if (wanted === 'integrations' || wanted === 'settings') { setPage(wanted); try { sessionStorage.removeItem('profile_section') } catch { /* ок */ } }
    }
    window.addEventListener('iskra:profile-section', open)
    return () => window.removeEventListener('iskra:profile-section', open)
  }, [])
  const section = embedded ? (embedded === 'schedule' ? 'settings' : 'main') : friends.account && friends.tab ? 'friends' : page
  const sections = [
    { id: 'main' as const, label: t('Главное') },
    ...(friends.account ? [{ id: 'friends' as const, label: t('Друзья') }] : []),
    { id: 'integrations' as const, label: t('Интеграции') },
    { id: 'settings' as const, label: t('Настройки') },
  ]
  const setActivePage = useTeacher(s => s.setActivePage)
  const isAdmin = useTeacherAccess(s => s.loaded && s.isAdmin)

  // Snapshot before usePersistentState mirrors initial values into storage —
  // an existing draft must win over the async profile load below.
  const [hadDraft] = useState(() => ({
    name: readDraft('profile.name') !== null,
    avatarId: readDraft('profile.avatarId') !== null,
  }))
  // Draft-backed: survives a page reload; cleared on successful save.
  const [name,     setName]     = usePersistentState('profile.name', '')
  const [avatarId, setAvatarId] = usePersistentState('profile.avatarId', 'flower')
  const [copyResult, setCopyResult] = useState('')
  useEffect(() => {
    if (!copyResult) return
    const timer = window.setTimeout(() => setCopyResult(''), 1800)
    return () => window.clearTimeout(timer)
  }, [copyResult])
  const handle = friends.snapshot?.handle
  const canShareHandle = Boolean(handle && friends.snapshot?.searchable && !friends.error)
  const [savedName, setSavedName] = useState('')
  async function copyHandle() {
    if (!handle || !canShareHandle) return
    const copied = await copyToClipboard(handle)
    setCopyResult(copied ? t('Скопировано') : t('Не удалось скопировать ник'))
  }
  const nameInput = useRef<HTMLInputElement>(null)
  const [profileOwner, setProfileOwner] = useState<string | null>(null)
  const [email,    setEmail]    = useState('')
  // Фото сохраняется сразу, без кнопки «Сохранить»: файл уже в хранилище.
  const [avatarPath, setAvatarPath] = useState<string | null>(null)
  const [cropFile,   setCropFile]   = useState<File | null>(null)
  const [role,     setRole]     = useState<'admin' | 'teacher'>('teacher')
  const [saving,   setSaving]   = useState(false)
  const [saved,    setSaved]    = useState(false)
  const [error,    setError]    = useState('')

  useEffect(() => {
    let mounted = true
    getAuthUser().then(u => {
      if (!mounted || !u) return
      setProfileOwner(u.id)
      setSavedName(u.user_metadata?.name ?? '')
      if (!hadDraft.name) setName(u.user_metadata?.name ?? u.email?.split('@')[0] ?? '')
      setEmail(u.email ?? '')
      setRole(u.app_metadata?.role === 'admin' ? 'admin' : 'teacher')
      if (!hadDraft.avatarId) setAvatarId(u.user_metadata?.avatarId ?? 'flower')
      setAvatarPath(u.user_metadata?.avatarPath ?? null)
    })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    if (profileOwner && section === 'main' && nameInput.current?.isConnected && !nameInput.current.disabled) {
      profileFormReady(profileOwner)
      return () => profileFormReady(null)
    }
  }, [profileOwner, section])

  // ── Цвета предметов ────────────────────────────────────────────────────────
  // База учителя: этим цветом его предмет виден и ему, и всем его ученикам —
  // пока ученик не выберет свой в собственных настройках (тот бьёт этот).
  const [subjectColors, setSubjectColors] = useState<SubjectColorMap>({})
  const [colorSubjects, setColorSubjects] = useState<ColorSubject[]>([])
  const [colorSaved, setColorSaved] = useState(false)

  useEffect(() => {
    loadTeacherSubjectColors().then(setSubjectColors)
    // Предметы берём из того, что у учителя реально есть — курсы и группы.
    // Показывать все двенадцать было бы списком настроек ни для чего.
    ;(async () => {
      const [courses, groups] = await Promise.all([
        supabase.from('courses').select('subject'),
        supabase.from('groups').select('subject'),
      ])
      const tags = [...(courses.data ?? []), ...(groups.data ?? [])].map(r => (r as { subject: string | null }).subject)
      const seen = new Map<string, ColorSubject>()
      tags.forEach(tag => {
        const def = getSubject(tag ?? undefined)
        if (def && !seen.has(def.id)) seen.set(def.id, { id: def.id, name: def.name, icon: def.icon })
      })
      setColorSubjects([...seen.values()])
    })()
  }, [])

  async function changeSubjectColor(subjectId: string, hex: string | null) {
    const next = { ...subjectColors }
    if (hex) next[subjectId] = hex
    else delete next[subjectId]
    setSubjectColors(next)
    const ok = await saveTeacherSubjectColors(next)
    if (ok) { setColorSaved(true); setTimeout(() => setColorSaved(false), 2000) }
  }

  // ── Мои предметы ───────────────────────────────────────────────────────────
  // Сохраняются сразу, как цвета: по ним сужаются списки предметов по всему
  // кабинету. У админа строки в profiles нет — он видит всё, поля нет.
  const mySubjects = useTeacherAccess(s => s.subjects)
  const saveSubjects = useTeacherAccess(s => s.saveSubjects)
  const [subjectsNote, setSubjectsNote] = useState<'saved' | 'error' | null>(null)

  async function changeSubjects(next: string[]) {
    const ok = await saveSubjects(next)
    setSubjectsNote(ok ? 'saved' : 'error')
    if (ok) setTimeout(() => setSubjectsNote(n => (n === 'saved' ? null : n)), 2000)
  }

  // ── Часовой пояс ────────────────────────────────────────────────────────────
  const teacherTz = useTeacherTz(s => s.tz)
  const teacherTzMode = useTeacherTz(s => s.mode)
  const inputTz = useTeacherTz(s => s.inputTz)
  const setTeacherTz = useTeacherTz(s => s.setTz)
  const setTeacherTzMode = useTeacherTz(s => s.setMode)
  const setInputTz = useTeacherTz(s => s.setInputTz)
  const [tzNote, setTzNote] = useState<'saved' | 'error' | null>(null)

  async function changeTz(next: string) {
    const ok = await setTeacherTz(next)
    setTzNote(ok ? 'saved' : 'error')
    if (ok) setTimeout(() => setTzNote(n => (n === 'saved' ? null : n)), 2000)
  }

  async function changeTzMode(next: 'auto' | 'manual') {
    const ok = await setTeacherTzMode(next)
    setTzNote(ok ? 'saved' : 'error')
    if (ok) setTimeout(() => setTzNote(n => (n === 'saved' ? null : n)), 2000)
  }

  async function chooseDisplayZone(zone: 'auto' | 'manual') {
    if (zone === 'auto') await changeTzMode('auto')
    else await changeTz(teacherTz)
  }

  async function chooseInputZone(zone: 'local' | 'manual') {
    await changeInputZone(zone === 'local' ? 'local' : browserTz())
  }

  async function changeInputZone(zone: string) {
    const ok = await setInputTz(zone)
    setTzNote(ok ? 'saved' : 'error')
    if (ok) setTimeout(() => setTzNote(n => (n === 'saved' ? null : n)), 2000)
  }

  const tzChoiceStyle = (active: boolean): React.CSSProperties => ({
    flex: 1, minHeight: 44, borderRadius: 12, padding: '8px 10px',
    border: `1px solid ${active ? 'rgba(var(--accent-rgb), 0.45)' : 'var(--color-border-medium)'}`,
    background: active ? 'rgba(var(--accent-rgb), 0.12)' : 'var(--color-bg-3)',
    color: active ? 'var(--color-accent)' : 'var(--color-text-2)',
    font: 'inherit', fontSize: 13, fontWeight: 650, cursor: 'pointer',
  })

  const selectedAvatar = AVATARS.find(a => a.id === avatarId) ?? AVATARS[0]
  const AvatarIcon = selectedAvatar.Icon

  async function savePhoto(blob: Blob) {
    const path = await uploadAvatarPhoto(blob)
    await saveTeacherAvatarPath(path)
    const old = avatarPath
    setAvatarPath(path)
    setCropFile(null)
    removeAvatarPhoto(old)
  }

  async function removePhoto() {
    const old = avatarPath
    if (!old) return
    setAvatarPath(null)
    try {
      await saveTeacherAvatarPath(null)
      removeAvatarPhoto(old)
    } catch {
      setAvatarPath(old)
      setError(t('Не удалось убрать фото. Попробуйте ещё раз.'))
    }
  }

  async function handleSave() {
    setSaving(true); setSaved(false); setError('')
    const { error: err } = await supabase.auth.updateUser({
      data: { name: name.trim(), avatarId },
    })
    setSaving(false)
    if (err) { setError(t(authErrorRu(err, 'Не удалось сохранить профиль. Попробуйте ещё раз.'))); return }
    setSavedName(name.trim())
    onNameSaved?.(name.trim())
    clearDrafts('profile.')
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  // Десктоп: тело камеры нарисовано ниже центра рамки иконки (~1.2px), а подпись
  // поднята на 0.12em — на глаз иконка «ниже строки». Подпись поднимаем меньше, иконку — на 1px.
  const photoLabelLift = embedded === 'profile' ? '-0.12em' : '-0.04em'
  const photoIconStyle: React.CSSProperties | undefined = embedded === 'profile' ? undefined : { position: 'relative', top: -1 }

  const photoBtnStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 6,
    // Десктоп: иконка слева (14px + gap 6) компенсируется равным правым полем —
    // слово стоит по центру кнопки и под подписью роли, а не смещено вправо.
    padding: embedded === 'profile' ? '8px 12px' : '8px 32px 8px 12px', borderRadius: 10, minHeight: 44,
    border: embedded === 'profile' ? 0 : '1px solid var(--color-border-medium)',
    background: embedded === 'profile' ? 'transparent' : 'var(--color-bg-3)',
    color: embedded === 'profile' ? 'var(--color-purple-text)' : 'var(--color-text-2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box',
    padding: '12px 14px', borderRadius: 12,
    border: '1px solid var(--color-border-medium)',
    background: 'var(--color-bg-3)', color: 'var(--color-text)',
    fontSize: 16, fontFamily: 'inherit',
  }

  const content = (
      <div className={embedded ? "teacher-profile-page teacher-more-details" : "teacher-profile-page"} style={embedded ? undefined : { maxWidth: PAGE_WIDTH.wide, margin: '0 auto', padding: '28px clamp(16px, 3vw, 24px) 60px' }}>

        {!embedded && <>
        <header className="teacher-profile-header">
          <div className="teacher-profile-identity">
            <BackCircle onClick={() => setActivePage('home')} label="На главную" />
            <div className="teacher-profile-identity-copy" style={{ minWidth: 0, position: 'relative' }}>
              <h1>{t('Профиль')}</h1>
              {canShareHandle ? (
                <button type="button" className="teacher-profile-name"
                  aria-label={t('Скопировать ник') + ' ' + handle} onClick={copyHandle}>
                  <FadeText>{handle}</FadeText>
                </button>
              ) : friends.account && (friends.snapshot || friends.error) ? (
                <button type="button" className="teacher-profile-name" onClick={() => { setPage('friends'); friends.setTab('profile') }}>
                  <FadeText>{friends.error ? t('Ник и видимость') : handle ? handle + ' · ' + t('Включить поиск') : t('Выбрать ник')}</FadeText>
                </button>
              ) : null}
              <span className="teacher-profile-copy-status" role="status">{copyResult}</span>
            </div>
          </div>
          <HScrollFade padX={2} padTop={3} padBottom={3} fadeWidth={22} style={{ minWidth: 0, maxWidth: '100%', justifySelf: 'center' }}>
            <ProfileChips label={t('Разделы профиля')} value={section} items={sections} onChange={id => {
              setPage(id)
              if (id === 'friends') friends.setTab('contacts')
              else friends.setTab(null)
            }}/>
          </HScrollFade>
          {teacherGuides && <button data-hover="layer" type="button" className="teacher-guides-entry" onClick={teacherGuides.catalog}><OpticalText as="iskra-button-label">{t('Подсказки')}</OpticalText></button>}
        </header>
        <div className="profile-section-heading">
          <h2>{t(section === 'main' ? 'Личные данные' : section === 'friends' ? 'Друзья' : section === 'integrations' ? 'Интеграции' : 'Настройки')}</h2>
          <p>{t(section === 'main' ? 'Как вас видят в Искре.' : section === 'friends' ? 'Поиск людей, заявки и ваш ник.' : section === 'integrations' ? 'Сервисы и инструменты для ваших занятий.' : 'Расписание, вход в аккаунт и оформление.')}</p>
        </div>
        </>}
        {section === 'friends' && <div className="profile-social-grid">
          <div className="profile-social-list">
            <FriendsContent model={{ ...friends, tab: 'contacts' }} overview polished suggestedName={friends.account === profileOwner ? savedName : ''}/>
          </div>
          <aside className="profile-social-identity profile-card" aria-label={t('Ваш профиль для друзей')}>
            <div className="profile-social-monogram" aria-hidden="true">@</div>
            <h3>{t('Ваш ник в Искре')}</h3>
            <p className="profile-social-caption">{t('Один ник, чтобы найти друг друга.')}</p>
            {friends.tab === 'profile' ? <>
              <FriendsContent model={friends} suggestedName={friends.account === profileOwner ? savedName : ''}/>
              <button data-hover="layer" className="profile-social-edit" type="button" onClick={() => friends.setTab('contacts')}><OpticalText as="iskra-button-label">{t('Готово')}</OpticalText></button>
            </> : <>
              <div className="profile-social-handle"><FadeText>{handle ? '@' + handle : t('Ник ещё не выбран')}</FadeText></div>
              <p className="profile-social-visibility">{t(friends.snapshot?.searchable ? 'Вас можно найти по точному нику' : 'Поиск по нику выключен')}</p>
              <button data-hover="layer" className="profile-social-edit" type="button" onClick={() => friends.setTab('profile')}><OpticalText as="iskra-button-label">{t('Изменить ник и видимость')}</OpticalText></button>
            </>}
            <p className="profile-social-privacy">{t('Ваш email остаётся приватным.')}</p>
          </aside>
        </div>}
        {section === 'main' && <div className="profile-main-grid">
        {/* Avatar preview + picker */}
        <div className={embedded === 'profile' ? 'profile-avatar-card' : 'profile-card profile-avatar-card'}>
          {!embedded && <h3>{t('Аватар')}</h3>}
          <motion.div
            key={avatarPath ?? avatarId}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 460, damping: 22 }}
            style={{
              width: 80, height: 80, borderRadius: '50%',
              position: 'relative', overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: embedded ? 'none' : `0 4px 22px ${selectedAvatar.glow}`,
              marginBottom: 12,
            }}
          >
            {/* Gradient on an overshooting layer so its square corners are clipped
                by the circular container (kills GPU corner-bleed on transforms). */}
            <div style={{ position: 'absolute', inset: -2, background: embedded ? 'var(--color-accent-soft)' : selectedAvatar.gradient }} />
            <AvatarIcon size={Math.round(40 * (selectedAvatar.scale ?? 1))} strokeWidth={1.8} style={{ color: embedded ? 'var(--color-purple-text)' : '#fff', position: 'relative' }} />
            <AvatarPhotoFill path={avatarPath} />
          </motion.div>
          {!embedded && <div style={{ fontSize: 12, color: 'var(--color-text-3)', marginBottom: 12 }}>
            {role === 'admin' ? t('Администратор') : t('Учитель')}
          </div>}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 18 }}>
            <motion.button data-hover="layer"
              whileTap={{ scale: 0.96 }}
              onClick={() => pickImageFile(setCropFile)}
              style={photoBtnStyle}
            >
              <Camera size={14} strokeWidth={2} style={photoIconStyle} />
              <span style={{ position: 'relative', top: photoLabelLift }}>{avatarPath ? t('Сменить фото') : t('Загрузить фото')}</span>
            </motion.button>
            {avatarPath && (
              <motion.button data-hover="layer"
                whileTap={{ scale: 0.96 }}
                onClick={removePhoto}
                style={photoBtnStyle}
              >
                <X size={14} strokeWidth={2} style={photoIconStyle} />
                <span style={{ position: 'relative', top: photoLabelLift }}>{t('Убрать фото')}</span>
              </motion.button>
            )}
          </div>

          {/* Avatar grid — same recipe as the student sidebar picker */}
          <div className="profile-avatar-grid">
            {AVATARS.map(opt => {
              const Ic = opt.Icon
              const isSelected = !avatarPath && avatarId === opt.id
              return (
                <motion.button
                  key={opt.id}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => { setAvatarId(opt.id); removePhoto() }}
                  aria-label={opt.id}
                  aria-pressed={isSelected}
                  style={{
                    width: 52, height: 52, justifySelf: 'center',
                    borderRadius: '50%', overflow: 'hidden',
                    background: embedded ? (isSelected ? 'var(--color-control-accent)' : 'var(--color-accent-soft)') : opt.gradient,
                    cursor: 'pointer', padding: 0, border: 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: embedded && !isSelected ? 'var(--color-purple-text)' : '#fff',
                    boxShadow: embedded ? 'none' : isSelected
                      ? 'inset 0 0 0 1px rgba(255,255,255,0.4), 0 0 0 2px var(--color-bg-2), 0 0 0 4px var(--color-accent)'
                      : 'inset 0 0 0 1px rgba(255,255,255,0.4)',
                  }}
                >
                  <Ic size={Math.round(24 * (opt.scale ?? 1))} strokeWidth={2} />
                </motion.button>
              )
            })}
          </div>
        </div>

        {/* Form */}
        <div className={embedded === 'profile' ? 'profile-details-card' : 'profile-card profile-details-card'}>
          {!embedded && <h3>{t('Данные аккаунта')}</h3>}
          <label style={{ display: 'grid', gap: 6, fontSize: 13, color: 'var(--color-text-2)' }}>
            {t('Имя в профиле')}
            <input
              ref={nameInput}
              value={name}
              onChange={e => {
                const value = e.target.value
                setName(value)
                window.dispatchEvent(new CustomEvent('iskra:teacher-name-draft', { detail: value }))
              }}
              onKeyDown={e => e.key === 'Enter' && handleSave()}
              placeholder={t('Имя')}
              style={embedded === 'profile' ? { ...inputStyle, border: 0 } : inputStyle}
            />
          </label>

          {role !== 'admin' && (
            <div>
              <TeacherSubjectsField value={mySubjects} onChange={changeSubjects} look={embedded === 'profile' ? 'sheet' : 'profile'} />
              <div style={{ fontSize: 11, marginTop: 6, color: subjectsNote === 'error' ? 'var(--color-red-text)' : subjectsNote === 'saved' ? 'var(--color-green-text)' : 'var(--color-text-3)' }}>
                {subjectsNote === 'error'
                  ? t('Не удалось сохранить предметы. Попробуйте ещё раз.')
                  : subjectsNote === 'saved'
                    ? t('Сохранено')
                    : t('Остальные предметы уберём из списков в Конструкторе, тренажёре, ДЗ и группах')}
              </div>
            </div>
          )}

          {embedded && friends.account && <FriendsContent model={{ ...friends, tab: 'profile' }}
            suggestedName={friends.account === profileOwner ? savedName : ''} />}
          {embedded ? <div>
            <div style={{ color: 'var(--color-text-3)', fontSize: 13 }}>Email</div>
            <div style={{ overflowWrap: 'anywhere' }}>{email}</div>
          </div> : <div>
            <div style={{ position: 'relative' }}>
              <input aria-label="Email" value={email} readOnly placeholder="Email" style={{ ...inputStyle, paddingRight: 114, color: 'var(--color-text-3)', cursor: 'not-allowed' }} />
              <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--color-text-3)', background: 'var(--color-bg-3)', padding: '2px 6px', borderRadius: 6, border: '1px solid var(--color-border)' }}>
                {t('только чтение')}
              </div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--color-text-3)', marginTop: 6 }}>{t('Для смены email обратитесь в поддержку')}</div>
          </div>}

          {!embedded && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--color-border-medium)', background: 'var(--color-bg-3)' }}>
            <User size={16} strokeWidth={2} style={{ color: 'var(--color-text-3)' }} />
            <span style={{ fontSize: 14, color: 'var(--color-text-3)' }}>{role === 'admin' ? t('Администратор') : t('Учитель')}</span>
          </div>}

          {error && (
            <Alert tone="danger" text={error} />
          )}

          <TeacherSaveButton
            label={t('Сохранить')} savingLabel={t('Сохраняем…')}
            saving={saving} saved={saved} disabled={!name.trim()}
            onClick={handleSave} icon={<Save size={16} strokeWidth={2.5} />} fullWidth
            style={embedded === 'profile' ? { height: 44, boxShadow: 'none' } : undefined}
          />
        </div>

        </div>}
        {section === 'integrations' && <TeacherModules showHeading={false} />}
        {embedded === 'schedule' && <div className="teacher-more-schedule">
          <label>
            <span>{t('Часовой пояс для просмотра расписания')}</span>
            <LoopSelect value={teacherTzMode === 'auto' ? 'auto' : teacherTz}
              onChange={e => { const zone = e.target.value; void (zone === 'auto' ? changeTzMode('auto') : changeTz(zone)) }}
              style={{ ...inputStyle, minHeight: 44, border: 0 }}>
              <option value="auto">{t('По устройству')} · {tzShortLabel(browserTz())}</option>
              {!TZ_OPTIONS.some(o => o.value === teacherTz) && <option value={teacherTz}>{tzShortLabel(teacherTz)}</option>}
              {TZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </LoopSelect>
          </label>
          <label>
            <span>{t('Часовой пояс для ввода времени урока')}</span>
            <LoopSelect value={inputTz} onChange={e => { void changeInputZone(e.target.value) }}
              style={{ ...inputStyle, minHeight: 44, border: 0 }}>
              <option value="local">{t('По устройству')} · {tzShortLabel(browserTz())}</option>
              {inputTz !== 'local' && !TZ_OPTIONS.some(o => o.value === inputTz) && <option value={inputTz}>{tzShortLabel(inputTz)}</option>}
              {TZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </LoopSelect>
          </label>
          <div role="status" style={{ fontSize: 12, color: tzNote === 'error' ? 'var(--color-red-text)' : 'var(--color-muted)' }}>
            {tzNote === 'error' ? t('Не удалось сохранить. Попробуйте ещё раз.') : tzNote === 'saved' ? t('Сохранено') : ''}
          </div>
        </div>}
        {section === 'settings' && !embedded && <>
          <TeacherTelegramConnection />
          {isAdmin && <div className="profile-card">
            <h3>{t('Тестовые данные')}</h3>
            <p>{t('В журнале и группах набор помечен «[Тест]».')}</p>
            <button type="button" data-hover="layer" onClick={openAdminTestData} style={tzChoiceStyle(false)}>
              <OpticalText as="iskra-button-label">{t('Открыть тестовый набор')}</OpticalText>
            </button>
          </div>}
          <div className="profile-card">
          <div>
            {!embedded && <h3 style={{ marginBottom: 18 }}>{t('Время в расписании')}</h3>}
            <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--color-text-3)', marginBottom: 7 }}>{t('Часовой пояс для просмотра расписания')}</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <button data-hover="layer" type="button" onClick={() => chooseDisplayZone('auto')} style={tzChoiceStyle(teacherTzMode === 'auto')}><OpticalText as="iskra-button-label">{t('По устройству')} · {tzShortLabel(browserTz())}</OpticalText></button>
              <button data-hover="layer" type="button" onClick={() => chooseDisplayZone('manual')} style={tzChoiceStyle(teacherTzMode === 'manual')}><OpticalText as="iskra-button-label">{t('Выбрать город')}</OpticalText></button>
            </div>
            {teacherTzMode === 'manual' && <LoopSelect value={teacherTz} onChange={e => changeTz(e.target.value)} style={{ ...inputStyle, cursor: 'pointer', marginTop: 4 }}>
              {!TZ_OPTIONS.some(o => o.value === teacherTz) && <option value={teacherTz}>{tzShortLabel(teacherTz)}</option>}
              {TZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </LoopSelect>}
            <div style={{ fontSize: 11, color: 'var(--color-text-3)', marginBottom: 14 }}>{t('Часы в расписании:')} {teacherTzMode === 'auto' ? tzShortLabel(browserTz()) : tzShortLabel(teacherTz)}</div>

            <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--color-text-3)', marginBottom: 7 }}>{t('Часовой пояс для ввода времени урока')}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button data-hover="layer" type="button" onClick={() => chooseInputZone('local')} style={tzChoiceStyle(inputTz === 'local')}><OpticalText as="iskra-button-label">{t('По устройству')} · {tzShortLabel(browserTz())}</OpticalText></button>
              <button data-hover="layer" type="button" onClick={() => chooseInputZone('manual')} style={tzChoiceStyle(inputTz !== 'local')}><OpticalText as="iskra-button-label">{t('Выбрать город')}</OpticalText></button>
            </div>
            {inputTz !== 'local' && <LoopSelect value={inputTz} onChange={e => { void setInputTz(e.target.value) }} style={{ ...inputStyle, cursor: 'pointer', marginTop: 8 }}>
              {!TZ_OPTIONS.some(o => o.value === inputTz) && <option value={inputTz}>{tzShortLabel(inputTz)}</option>}
              {TZ_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </LoopSelect>}
            <div style={{ fontSize: 11, marginTop: 8, color: tzNote === 'error' ? 'var(--color-red-text)' : tzNote === 'saved' ? 'var(--color-green-text)' : 'var(--color-text-3)' }}>
              {tzNote === 'error' ? t('Не удалось сохранить. Попробуйте ещё раз.') : tzNote === 'saved' ? t('Сохранено') : t('Можно смотреть расписание по устройству, а время уроков задавать в любом городе')}
            </div>
          </div>

          </div>
          {!embedded && <TeacherFeatureSettings />}
          {!embedded && <div style={{ marginTop: 20 }}><TeacherLoginMethods /></div>}
          {!embedded && <div style={{ marginTop: 20 }}><TasklySection role="teacher" /></div>}
        {/* Цвета предметов — сохраняются сразу по выбору, отдельно от имени:
            менять цвет и жать «Сохранить» внизу формы — лишний шаг. */}
        {!embedded && colorSubjects.length > 0 && (
          <div className="profile-card" style={{ marginTop: 20 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
              <h3>{t('Цвета предметов')}</h3>
              {colorSaved && <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-green-text)' }}>{t('Сохранено')}</div>}
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-3)', marginBottom: 12 }}>
              {t('Этим цветом предмет видите вы и ваши ученики. Ученик может выбрать свой — у вас останется этот.')}
            </div>
            <SubjectColorPicker
              subjects={colorSubjects}
              value={subjectColors}
              baseColor={id => registrySubjectPalette(id, false).accent}
              onChange={changeSubjectColor}
              resetLabel={t('Как в приложении')}
            />
          </div>
        )}

        </>}
      </div>
  )

  return (
    <>
      {embedded ? content : <TeacherPageScroll>{content}</TeacherPageScroll>}
      {cropFile && (
        <AvatarCropModal file={cropFile} onCancel={() => setCropFile(null)} onSave={savePhoto} />
      )}
    </>
  )
}
