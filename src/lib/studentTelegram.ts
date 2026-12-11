// Telegram-бот ученика: подключение из «Профиль → Настройки», переключатели,
// пробное сообщение, отключение. Сервер — миграция 20261210140000_student_tg_notify
// (tg_my_*), ссылку t.me/<бот>?start=<код> собирает Edge Function tg-link ({self:true}).
// Сами уведомления шлёт tg-notify; кнопки в них ведут сюда через ?open=<урок>.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useDashboard } from '../store/dashboardStore'
import { useStudentData } from '../store/studentDataStore'
import { openStudentWork, studentWorkFromLink } from './studentWorkNavigation'
import { getStudentSession } from './studentSession'

export type TgPrefKey = 'homework' | 'reminders' | 'lessons' | 'digest'
export type TgStatus = {
  linked: boolean; username: string | null; firstName: string | null
  linkedAt: string | null; blocked: boolean; prefs: Record<TgPrefKey, boolean>
}
const DEFAULT_PREFS: Record<TgPrefKey, boolean> = { homework: true, reminders: true, lessons: true, digest: false }

export const TG_PREFS: { key: TgPrefKey; title: string; hint: string }[] = [
  { key: 'homework', title: 'Задания и оценки', hint: 'Новое, «проверено», «на доработку»' },
  { key: 'reminders', title: 'Напоминания', hint: 'Про несданную домашку, не больше двух' },
  { key: 'lessons', title: 'Уроки и расписание', hint: 'Урок открылся, занятие перенесли' },
]

async function fetchStatus(): Promise<TgStatus | null> {
  const { data, error } = await supabase.rpc('tg_my_status')
  if (error) return null
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined
  if (!r) return null
  const prefs = { ...DEFAULT_PREFS }
  const raw = (r.prefs ?? {}) as Record<string, unknown>
  for (const k of Object.keys(prefs) as TgPrefKey[]) if (typeof raw[k] === 'boolean') prefs[k] = raw[k] as boolean
  return {
    linked: Boolean(r.linked), username: (r.username as string) ?? null, firstName: (r.first_name as string) ?? null,
    linkedAt: (r.linked_at as string) ?? null, blocked: Boolean(r.blocked_at), prefs,
  }
}

/** Состояние подключения. Пока открыта ссылка — раз в 3 с спрашиваем, не нажал ли ученик «Запустить». */
export function useStudentTelegram(enabled = true) {
  const [status, setStatus] = useState<TgStatus | null>(null)
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null)
  const [busy, setBusy] = useState<'' | 'link' | 'test' | 'unlink'>('')
  const [error, setError] = useState('')
  const [testSent, setTestSent] = useState(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const refresh = useCallback(async () => {
    const s = await fetchStatus()
    if (alive.current && s) setStatus(s)
    return s
  }, [])
  useEffect(() => { if (enabled) void refresh() }, [enabled, refresh])

  useEffect(() => {
    if (!enabled || !link || status?.linked) return
    const timer = setInterval(async () => {
      if (Date.now() > link.expiresAt) { setLink(null); return }
      const s = await refresh()
      if (s?.linked) setLink(null)
    }, 3000)
    return () => clearInterval(timer)
  }, [enabled, link, status?.linked, refresh])

  const createLink = useCallback(async () => {
    setBusy('link'); setError('')
    const { data, error } = await supabase.functions.invoke('tg-link', { body: { self: true } })
    if (!alive.current) return null
    setBusy('')
    if (error || !data?.url) { setError('Не удалось получить ссылку. Попробуй ещё раз.'); return null }
    const next = { url: String(data.url), expiresAt: new Date(String(data.expires_at)).getTime() || Date.now() + 15 * 60_000 }
    setLink(next)
    return next
  }, [])

  const setPref = useCallback(async (key: TgPrefKey, value: boolean) => {
    setStatus(s => s ? { ...s, prefs: { ...s.prefs, [key]: value } } : s)
    const { error } = await supabase.rpc('tg_my_prefs', { p_prefs: { [key]: value } })
    if (error) { setError('Настройка не сохранилась'); void refresh() }
  }, [refresh])

  const sendTest = useCallback(async () => {
    setBusy('test'); setError('')
    const { data, error } = await supabase.rpc('tg_my_test')
    if (!alive.current) return
    setBusy('')
    if (error || data === false) { setError('Не получилось. Проверь, что бот не заблокирован.'); return }
    setTestSent(true); setTimeout(() => alive.current && setTestSent(false), 4000)
  }, [])

  const unlink = useCallback(async () => {
    setBusy('unlink'); setError('')
    const { error } = await supabase.rpc('tg_my_unlink')
    if (!alive.current) return
    setBusy('')
    if (error) { setError('Не удалось отключить'); return }
    setLink(null); await refresh()
  }, [refresh])

  return { status, link, busy, error, testSent, createLink, setPref, sendTest, unlink, refresh }
}

/**
 * Кнопки уведомлений Telegram ведут в кабинет как ?open=<lessonRef>.
 * Ждём, пока урок появится в загруженных курсах, открываем и убираем параметр.
 */
export function useTelegramDeepLink(enabled = true) {
  const subjects = useStudentData(s => s.subjects)
  const loaded = useStudentData(s => s.loaded)
  const scopeIds = useStudentData(s => s.scopeStudentIds)
  useEffect(() => {
    if (!enabled) return
    const url = new URL(window.location.href)
    const ref = url.searchParams.get('open')
    if (!ref) return
    const clear = () => {
      url.searchParams.delete('open')
      url.searchParams.delete('view')
      url.searchParams.delete('student')
      // Keep the current hash: opening work also changes the dashboard route.
      window.history.replaceState(window.history.state, '', url.pathname + url.search + window.location.hash)
    }
    if (!loaded) return
    const dashboard = useDashboard.getState()
    if (ref === 'home') { dashboard.setActivePage('home'); clear(); return }
    const student = url.searchParams.get('student')
    const owned = !student || student === getStudentSession()?.id || scopeIds.includes(student)
    const entry = owned ? studentWorkFromLink(subjects, ref, student) : null
    if (entry) openStudentWork(entry, dashboard, url.searchParams.get('view') === 'lesson' ? 'lesson' : 'work')
    else dashboard.setActivePage('home')
    clear()
  }, [enabled, subjects, loaded, scopeIds])
}
