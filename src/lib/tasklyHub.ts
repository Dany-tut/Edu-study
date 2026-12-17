// Канал отчётов Taskly в кабинете: подключение, переключатели видов событий,
// пробное, отключение. Сервер — миграция 20261217210000_taskly_hub (taskly_my_*),
// ссылку https://<taskly-api>/hub/connect?src=iskra&code=<код> собирает Edge
// Function taskly; она же сообщает серверу Taskly об отключении.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

export type TasklyRole = 'student' | 'teacher'
export type TasklyStatus = { linked: boolean; linkedAt: string | null; prefs: Record<string, boolean> }

/** Виды событий — те же id, что объявляет функция taskly при подключении. */
export const TASKLY_PREFS: Record<TasklyRole, { key: string; title: string; hint: string }[]> = {
  student: [
    { key: 'homework', title: 'Задания и оценки', hint: 'Новое, «проверено», «на доработку»' },
    { key: 'lessons', title: 'Уроки и расписание', hint: 'Урок открылся, занятие перенесли' },
    { key: 'reminders', title: 'Напоминания', hint: 'Когда давно не было занятий по курсу' },
  ],
  teacher: [
    { key: 'works', title: 'Сданные работы', hint: 'Домашние задания и тесты учеников' },
    { key: 'lessons', title: 'Уроки и журнал', hint: 'Готовность к уроку, незаполненный журнал' },
    { key: 'students', title: 'Новые ученики', hint: 'Ученик вошёл по приглашению' },
    { key: 'payments', title: 'Оплаты', hint: 'Подходит срок оплаты' },
    { key: 'service', title: 'Курсы и сервис', hint: 'Проверка курса, сбой сохранения' },
  ],
}

async function fetchStatus(role: TasklyRole): Promise<TasklyStatus | null> {
  const { data, error } = await supabase.rpc('taskly_my_status', { p_role: role })
  if (error) return null
  const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined
  if (!r) return null
  const raw = (r.prefs ?? {}) as Record<string, unknown>
  const prefs: Record<string, boolean> = {}
  for (const p of TASKLY_PREFS[role]) prefs[p.key] = typeof raw[p.key] === 'boolean' ? raw[p.key] as boolean : true
  return { linked: Boolean(r.linked), linkedAt: (r.linked_at as string) ?? null, prefs }
}

/** Состояние подключения. Пока открыта ссылка — раз в 3 с спрашиваем, не подтвердил ли человек в Taskly. */
export function useTasklyHub(role: TasklyRole, enabled = true) {
  const [status, setStatus] = useState<TasklyStatus | null>(null)
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null)
  const [busy, setBusy] = useState<'' | 'link' | 'test' | 'unlink'>('')
  const [error, setError] = useState('')
  const [testSent, setTestSent] = useState(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const refresh = useCallback(async () => {
    const s = await fetchStatus(role)
    if (alive.current && s) setStatus(s)
    return s
  }, [role])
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
    const { data, error } = await supabase.functions.invoke('taskly', { body: { action: 'link', role } })
    if (!alive.current) return null
    setBusy('')
    if (error || !data?.url) { setError('Не удалось получить ссылку. Попробуйте ещё раз.'); return null }
    const next = { url: String(data.url), expiresAt: new Date(String(data.expires_at)).getTime() || Date.now() + 15 * 60_000 }
    setLink(next)
    return next
  }, [role])

  const setPref = useCallback(async (key: string, value: boolean) => {
    setStatus(s => s ? { ...s, prefs: { ...s.prefs, [key]: value } } : s)
    const { error } = await supabase.rpc('taskly_my_prefs', { p_role: role, p_prefs: { [key]: value } })
    if (error) { setError('Настройка не сохранилась'); void refresh() }
  }, [role, refresh])

  const sendTest = useCallback(async () => {
    setBusy('test'); setError('')
    const { data, error } = await supabase.rpc('taskly_my_test', { p_role: role })
    if (!alive.current) return
    setBusy('')
    if (error || data === false) { setError('Не получилось. Подключите Taskly заново.'); return }
    setTestSent(true); setTimeout(() => alive.current && setTestSent(false), 4000)
  }, [role])

  const unlink = useCallback(async () => {
    setBusy('unlink'); setError('')
    const { error } = await supabase.functions.invoke('taskly', { body: { action: 'unlink', role } })
    if (!alive.current) return
    setBusy('')
    if (error) { setError('Не удалось отключить'); return }
    setLink(null); await refresh()
  }, [role, refresh])

  return { status, link, busy, error, testSent, createLink, setPref, sendTest, unlink, refresh }
}
