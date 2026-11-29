import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { todayMsk, addDays } from './teacherSchedule'
import type { StudentPerson } from './studentPersonRoster'

export type PersonUpcoming = { id: string; group_id: string | null; student_id: string | null; subject: string | null; date: string; time_start: string | null; lesson_title: string | null }

/** Fetch only the inspected person; a late response cannot replace another person. */
export function useStudentUpcoming(person: StudentPerson | null) {
  const [state, setState] = useState<{ key: string; items: PersonUpcoming[]; error: boolean } | null>(null)
  const ids = person?.cards.map(student => student.id).sort().join(',') ?? ''
  const groupIds = [...new Set(person?.cards.map(student => student.groupId).filter(Boolean))].sort().join(',')
  const key = `${person?.key ?? ''}/${ids}/${groupIds}`
  useEffect(() => {
    if (!person || !ids) return
    let alive = true
    const controller = new AbortController()
    const scope = [`student_id.in.(${ids})`]
    if (groupIds) scope.push(`group_id.in.(${groupIds})`)
    void Promise.resolve(supabase.from('schedule_lessons')
      .select('id, group_id, student_id, subject, date, time_start, lesson_title')
      .or(scope.join(',')).gte('date', todayMsk()).lte('date', addDays(todayMsk(), 42)).neq('status', 'cancelled')
      .order('date').order('time_start').limit(200).abortSignal(controller.signal))
      .then(({ data, error }) => { if (alive) setState({ key, items: data ?? [], error: !!error }) })
      .catch(() => { if (alive) setState({ key, items: [], error: true }) })
    return () => { alive = false; controller.abort() }
    // Identity is the owner-scoped roster plus concrete enrolment IDs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state?.key === key ? { ...state, loading: false } : { items: [], error: false, loading: !!person }
}

export function directionUpcoming(person: StudentPerson, subject: string, items: PersonUpcoming[]) {
  const groups = new Set(person.cards.filter(student => person.directions.some(direction => direction.subject === subject && direction.student.id === student.id && direction.group)).map(student => student.groupId))
  const seen = new Set<string>()
  return items.filter(item => {
    if (item.subject ? item.subject !== subject : !item.group_id || !groups.has(item.group_id)) return false
    const key = `${item.group_id ?? item.student_id}/${item.date}/${item.time_start}/${item.lesson_title}`
    if (seen.has(key)) return false
    seen.add(key); return true
  }).slice(0, 3)
}
