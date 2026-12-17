// Edge Function: модуль «Тестли» в кабинете учителя.
//
// Тестли — отдельный продукт со своей базой. Учитель берёт там код («Подключить
// к Искре»), вводит его в Профиль → Модули, и эта функция меняет код на ключ у
// функции iskra в Тестли. Ключ хранится в teacher_module_secrets и наружу не
// отдаётся: браузер учителя видит только строку teacher_modules и список тестов.
//
// Request (JWT учителя в Authorization):
//   { action: 'connect', code }  → { email, tests }
//   { action: 'tests' }          → { tests: TestlyTest[] }
//   { action: 'disconnect' }     → { ok }
//   { action: 'results', items: [{ testId, studentId }] } → { items }   балл учеников этого учителя (studentId — students.id)
//   { action: 'breakdown', testId, studentId } → { questions }  разбор попытки по вопросам (для учителя ученика)
//   { action: 'student_summary', studentId, from? } → сводка Тестли summary (works, avg, topics, lines, repeats, advice…)
//
// Ученик (JWT ученика) — тест из Тестли в своей домашке:
//   { action: 'start', testId, owner? }  → { path, status }  личная ссылка /t/<id>?i=<token>
//   { action: 'status', testId, owner? } → статус попытки и балл (что показывать — как в Тестли)
// owner — учитель, поставивший тест (TestlyRef.owner); без него ищем среди учителей ученика.
// key ученика в Тестли — 'iskra:<auth id ученика>'.
//
// Секреты функции: TESTLY_URL (https://<проект>.supabase.co) и
// TESTLY_ISKRA_SECRET — тот же, что ISKRA_BRIDGE_SECRET у функции iskra в Тестли.

import { teacherReadContext } from '../_shared/teacherView.ts'
import { applyTestlyResult, ensureTestlySnapshots, testlyManualReviewOf } from '../_shared/testlyProgress.ts'

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { MFA_REQUIRED, mfaPending } from '../_shared/mfa.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

const TESTLY_URL = Deno.env.get('TESTLY_URL') ?? ''
const TESTLY_SECRET = Deno.env.get('TESTLY_ISKRA_SECRET') ?? ''

/** Запрос к функции iskra в Тестли. Ошибку Тестли отдаём кодом, текст — на клиенте. */
async function testly(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${TESTLY_URL}/functions/v1/iskra`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-iskra-secret': TESTLY_SECRET },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  if (!TESTLY_URL || !TESTLY_SECRET) return json({ error: 'not_configured' }, 503)

  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader) return json({ error: 'auth' }, 401)
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userErr } = await caller.auth.getUser()
  if (userErr || !userData.user) return json({ error: 'auth' }, 401)
  if (mfaPending(userData.user, authHeader)) return json(MFA_REQUIRED, 403)
  let teacher = userData.user.id
  // Тестли показывает учителю, к какому аккаунту Искры он подключён.
  const iskraEmail = userData.user.email ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const persistResult = async (studentIds: string[], testId: string, result: Record<string, unknown>, key?: string) => {
    if (!studentIds.length || !['submitted', 'started'].includes(String(result.state))) return
    if (key && result.state === 'submitted') {
      // Homework the student never reopened in Iskra has no snapshot to patch yet.
      const { data: asked, error: askedError } = await admin.from('students').select('auth_user_id').in('id', studentIds)
      if (askedError) throw askedError
      const auth = [...new Set((asked ?? []).map(s => s.auth_user_id).filter(Boolean))]
      const { data: people, error: peopleError } = auth.length
        ? await admin.from('students').select('id, group_id, auth_user_id').in('auth_user_id', auth) : { data: [], error: null }
      if (peopleError) throw peopleError
      await ensureTestlySnapshots(admin, people ?? [], testId, key, result)
    }
    const { data: progress, error } = await admin.from('lesson_progress').select('id, attachments, updated_at, status')
      .in('student_id', studentIds).contains('attachments', { v: 'basic-1' })
    if (error) throw error
    for (const row of progress ?? []) {
      if (row.attachments?.reviewedAt) continue
      if (key && (row.attachments?.testlyKey ?? `iskra:${teacher}`) !== key) continue
      const patch = applyTestlyResult(row.attachments, testId, result, row.status)
      if (!patch) continue
      // A concurrently submitted homework must never be overwritten by an older snapshot.
      const { error: saveError } = await admin.from('lesson_progress').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', row.id).eq('updated_at', row.updated_at)
      if (saveError) throw saveError
    }
  }
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json({ error: 'bad_request' }, 400) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad_request' }, 400)
  const context = teacherReadContext(userData.user, body)
  if ('error' in context) return json({ error: context.error }, context.status)
  teacher = context.teacher
  const viewing = context.viewing

  const tokenOf = async () => {
    const { data } = await admin.from('teacher_module_secrets').select('token')
      .eq('teacher_id', teacher).eq('module', 'testly').maybeSingle()
    return (data?.token as string | undefined) ?? null
  }

  /** Учителя ученика с подключённым Тестли: владелец задания первым, если он среди них. */
  const ownersOfStudent = async (owner: unknown) => {
    // Ученик может быть независимым от группы: у таких записей group_id = null,
    // а владелец хранится прямо в students.created_by.
    const { data: rows } = await admin.from('students').select('id, name, group_id, created_by').eq('auth_user_id', teacher)
    const groups = [...new Set((rows ?? []).map(r => r.group_id).filter(Boolean))]
    const { data: gs } = groups.length
      ? await admin.from('groups').select('created_by').in('id', groups)
      : { data: [] as { created_by: string | null }[] }
    const all = [...new Set([
      ...(rows ?? []).map(r => r.created_by as string | null),
      ...(gs ?? []).map(g => g.created_by as string | null),
    ].filter((id): id is string => !!id))]
    const owners = typeof owner === 'string' && all.includes(owner) ? [owner] : all
    return { name: String(rows?.[0]?.name ?? ''), owners, studentIds: (rows ?? []).map(r => r.id as string) }
  }
  const tokenFor = async (owner: string) => {
    const { data } = await admin.from('teacher_module_secrets').select('token')
      .eq('teacher_id', owner).eq('module', 'testly').maybeSingle()
    return (data?.token as string | undefined) ?? null
  }
  /** Ученику — то, что Тестли разрешает показать после сдачи (настройка «что показывать»). */
  const forStudent = (x: Record<string, unknown>, passingScore: number) => {
    const show = x.showAfter
    const manualReview = x.state === 'submitted' && x.pending ? testlyManualReviewOf(x.manualReview) : undefined
    const needsRework = x.requiresManual === false && typeof x.got === 'number'
      && typeof x.max === 'number' && x.max > 0 && x.got / x.max * 100 < passingScore
    return {
      state: x.state, total: x.total, answered: x.answered, startedAt: x.startedAt, submittedAt: x.submittedAt, updatedAt: x.updatedAt,
      ...(x.state === 'submitted' ? { pending: x.pending, ...(!x.pending ? { got: x.got, max: x.max } : {}) } : {}),
      ...(manualReview ? { manualReview } : {}),
      ...(show === 'review' && x.state === 'submitted' && !x.pending && !needsRework ? { review: x.review } : {}),
    }
  }
  const studentKey = `iskra:${teacher}`

  try {
    switch (body.action) {
      case 'module': {
        const { data, error } = await admin.from('teacher_modules').select('meta')
          .eq('teacher_id', teacher).eq('module', 'testly').maybeSingle()
        if (error) throw error
        return json({ connected: !!data, email: String(data?.meta?.email ?? ''), tests: Number(data?.meta?.tests ?? 0) })
      }
      case 'start':
      case 'status': {
        // Опрос идёт каждые 5 с, пока тест открыт: строки ученика читаем один раз,
        // ключи всех его учителей — одним запросом, попытку урока — параллельно.
        const t0 = Date.now()
        const { name, owners, studentIds } = await ownersOfStudent(body.owner)
        if (!owners.length) return json({ error: 'not_student' }, 403)
        const [{ data: secrets }, progress] = await Promise.all([
          admin.from('teacher_module_secrets').select('teacher_id, token').in('teacher_id', owners).eq('module', 'testly'),
          body.lessonRef && studentIds.length
            ? admin.from('lesson_progress').select('attachments').in('student_id', studentIds).eq('lesson_ref', String(body.lessonRef)).limit(1).maybeSingle()
                .then(({ data }) => data?.attachments ?? null)
            : Promise.resolve(null),
        ])
        const attemptKey = typeof progress?.testlyKey === 'string' ? progress.testlyKey : studentKey
        const passingScore = typeof progress?.recommendationScore === 'number' ? progress.recommendationScore : 80
        const tokens = new Map((secrets ?? []).map(r => [r.teacher_id as string, r.token as string]))
        const tDb = Date.now() - t0
        // Тест ищем у владельца задания; у старых заданий его нет — пробуем учителей ученика по очереди.
        for (const owner of owners) {
          const token = tokens.get(owner)
          if (!token) continue
          if (body.action === 'start') {
            const r = await testly({ action: 'invite', token, testId: String(body.testId ?? ''), key: attemptKey, name })
            if (r.status === 404 || r.status === 401) continue
            if (!r.ok) return json({ error: 'testly' }, 502)
            return json({ path: r.data.path, status: r.data.status })
          }
          const t1 = Date.now()
          const r = await testly({ action: 'status', token, items: [{ testId: String(body.testId ?? ''), key: attemptKey }] })
          const tTestly = Date.now() - t1
          if (!r.ok) continue
          const it = (r.data.items as Record<string, unknown>[] | undefined)?.[0]
          if (!it || it.state === 'gone') continue
          const t2 = Date.now()
          await persistResult(studentIds, String(body.testId), it, attemptKey)
          console.log('[testly-bridge] status result', {
            state: it.state ?? 'missing',
            hasScore: it.got != null && it.max != null,
            pending: !!it.pending,
            showAfter: it.showAfter ?? null,
            ms: { db: tDb, testly: tTestly, persist: Date.now() - t2 },
          })
          return json(forStudent(it, passingScore))
        }
        return json({ error: 'not_connected' }, 409)
      }
      case 'sync': {
        // Сверка идёт фоном раз в 2 минуты на каждого открытого ученика (≈2 тыс.
        // вызовов в сутки), и раньше каждый вызов шёл цепочкой: ученик дважды,
        // прогресс, курсы, уроки, учителя — по очереди, а потом по ~6 запросов на
        // КАЖДЫЙ тест из ответа Тестли, даже если этот балл уже лежит в домашке.
        // Теперь независимые чтения идут разом, а уже применённый результат
        // пропускается без записи и без перечитывания (24.11.2026).
        const { data: rows } = await admin.from('students').select('id, group_id').eq('auth_user_id', teacher)
        const ids = (rows ?? []).map(s => s.id)
        if (!ids.length) return json({ ok: true })
        const groups = [...new Set((rows ?? []).map(r => r.group_id).filter(Boolean))]
        const reach = [`student_ids.ov.{${ids.join(',')}}`, ...(groups.length ? [`group_ids.ov.{${groups.join(',')}}`] : [])].join(',')
        const [{ data: progress }, { data: courses }, { owners }, { data: standalone }] = await Promise.all([
          admin.from('lesson_progress').select('lesson_ref, attachments').in('student_id', ids).contains('attachments', { v: 'basic-1' }),
          admin.from('courses').select('id').or(reach),
          ownersOfStudent(null),
          // ДЗ вне курса (homework без урока): ensureStandaloneTestlySnapshots
          // пишет его под lesson_ref «hw-<id>» — без него «уже записано» пропустило
          // бы сдачу, которая должна создать там домашку. Массив в .contains()
          // supabase-js шлёт как массив Postgres («cs.{…}»), а jsonb ждёт JSON —
          // поэтому фильтр строкой.
          groups.length
            ? admin.from('homework').select('id, status, basic_tasks').in('group_id', groups).is('lesson_id', null).filter('basic_tasks', 'cs', JSON.stringify([{ type: 'testly' }]))
            : Promise.resolve({ data: [] as { id: string; status: string; basic_tasks: unknown }[] }),
        ])
        const tests = new Map<string, { testId: string; key: string }>()
        // Что уже записано по каждой паре «тест + ключ»: по этим строкам решаем,
        // изменит ли ответ Тестли хоть что-то.
        const applied = new Map<string, { lessons: Set<string>; rows: any[] }>()
        for (const p of progress ?? []) for (const row of (p.attachments as any)?.rows ?? []) {
          if (!row.testly?.testId) continue
          const key = (p.attachments as any)?.testlyKey ?? studentKey
          const id = `${row.testly.testId}:${key}`
          tests.set(id, { testId: row.testly.testId, key })
          const seen = applied.get(id) ?? { lessons: new Set<string>(), rows: [] }
          if (p.lesson_ref) seen.lessons.add(String(p.lesson_ref))
          seen.rows.push(row)
          applied.set(id, seen)
        }
        // Tests assigned in the student's courses that were never opened in Iskra.
        const { data: lessons } = courses?.length
          ? await admin.from('lessons').select('short_id, homework').in('course_id', courses.map(c => c.id)).contains('homework', { hwTasks: [{ type: 'testly' }] })
          : { data: [] }
        const assigned = new Map<string, Set<string>>()
        for (const lesson of lessons ?? []) for (const task of (lesson.homework as any)?.hwTasks ?? []) {
          const testId = task?.type === 'testly' ? task.testly?.id : null
          if (!testId) continue
          if (lesson.short_id) assigned.set(testId, (assigned.get(testId) ?? new Set()).add(String(lesson.short_id)))
          if (![...tests.values()].some(t => t.testId === testId)) tests.set(`${testId}:${studentKey}`, { testId, key: studentKey })
        }
        for (const hw of standalone ?? []) {
          if (hw.status === 'draft' || hw.status === 'archived') continue
          for (const task of (hw.basic_tasks as any[]) ?? []) {
            const testId = task?.type === 'testly' ? task.testly?.id : null
            if (testId) assigned.set(testId, (assigned.get(testId) ?? new Set()).add(`hw-${hw.id}`))
          }
        }
        // Ответ ничего не изменит, если он уже записан во все домашки с этим
        // тестом и у каждого урока курса с этим тестом домашка уже есть
        // (иначе ensureTestlySnapshots должна её создать).
        const alreadyApplied = (result: Record<string, unknown>, key: string) => {
          const seen = applied.get(`${result.testId}:${key}`)
          if (!seen?.rows.length) return false
          for (const lesson of assigned.get(String(result.testId)) ?? []) if (!seen.lessons.has(lesson)) return false
          if (result.state === 'started') return seen.rows.every(row => !row.testly.submittedAt || row.testly.returned)
          const max = Number(result.max), got = Number(result.got)
          const manualReview = result.pending ? testlyManualReviewOf(result.manualReview) : undefined
          const verdict = result.pending ? 'review' : max > 0 && got / max >= 1 ? 'correct' : 'wrong'
          return result.state === 'submitted' && !!result.updatedAt && seen.rows.every(({ testly: t, answer, verdict: v }) =>
            t.updatedAt === result.updatedAt && t.submittedAt === result.submittedAt && !t.returned
            && t.got === result.got && t.max === result.max && !!t.pending === !!result.pending
            && (!manualReview || (t.manualReview?.got === manualReview.got &&
              t.manualReview?.max === manualReview.max && t.manualReview?.pending === manualReview.pending))
            && t.requiresManual === (result.requiresManual ?? null)
            && answer === 'сдал тест в Тестли' && v === verdict)
        }
        if (!tests.size) return json({ ok: true })
        for (const owner of owners) {
          const token = await tokenFor(owner)
          if (!token) continue
          const response = await testly({ action: 'status', token, items: [...tests.values()].slice(0, 100) })
          if (!response.ok) continue
          for (const result of (response.data.items ?? []) as Record<string, unknown>[]) {
            const key = String(result.key ?? studentKey)
            if (alreadyApplied(result, key)) continue
            await persistResult(ids, String(result.testId), result, key)
          }
        }
        return json({ ok: true })
      }
      case 'return_homework': {
        const id = String(body.progressId ?? '')
        if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'bad_request' }, 400)
        const { data: progress, error: progressError } = await admin.from('lesson_progress').select('id, student_id, attachments').eq('id', id).maybeSingle()
        if (progressError) throw progressError
        if (!progress) return json({ error: 'forbidden' }, 403)
        if (body.expectedAttemptId && progress.attachments?.attemptId !== body.expectedAttemptId) return json({error:'attempt_changed'},409)
        const { data: student } = await admin.from('students').select('auth_user_id, created_by, group_id').eq('id', progress.student_id).maybeSingle()
        let owns = student?.created_by === teacher
        if (!owns && student?.group_id) {
          const { data: group } = await admin.from('groups').select('created_by').eq('id', student.group_id).maybeSingle()
          owns = group?.created_by === teacher
        }
        if (!owns || !student?.auth_user_id) return json({ error: 'forbidden' }, 403)
        const tests = [...new Set<string>(((progress.attachments as any)?.rows ?? [])
          .filter((row: any) => row.type === 'testly' && row.testly?.testId).map((row: any) => row.testly.testId))]
        if (!tests.length) return json({ error: 'bad_request' }, 400)
        const token = await tokenOf()
        if (!token) return json({ error: 'not_connected' }, 409)
        for (const testId of tests) {
          const response = await testly({ action: 'reopen', token, testId, key: (progress.attachments as any)?.testlyKey ?? `iskra:${student.auth_user_id}` })
          if (!response.ok) return json({ error: 'testly' }, 502)
          await persistResult([progress.student_id], testId, response.data, (progress.attachments as any)?.testlyKey ?? `iskra:${student.auth_user_id}`)
        }
        let returnUpdate = admin.from('lesson_progress').update({ status: 'returned',
          review_comment: typeof body.comment === 'string' ? body.comment.slice(0, 10000) : null,
        }).eq('id', id)
        if (progress.attachments?.attemptId) returnUpdate = returnUpdate.eq('attachments->>attemptId',progress.attachments.attemptId)
        const { data: saved, error } = await returnUpdate.select('id')
        if (error) throw error
        if (!saved?.length) return json({error:'attempt_changed'},409)
        return json({ ok: true })
      }
      case 'results': {
        const token = await tokenOf()
        if (!token) return json({ error: 'not_connected' }, 409)
        const items = (Array.isArray(body.items) ? body.items : []).slice(0, 100) as { testId?: unknown; studentId?: unknown; attemptKey?: unknown }[]
        // Только ученики групп этого учителя: чужой балл по id не отдаём.
        const ids = [...new Set(items.map(i => String(i?.studentId ?? '')).filter(x => /^[0-9a-f-]{36}$/i.test(x)))]
        const { data: groups } = await admin.from('groups').select('id').eq('created_by', teacher)
        const { data: candidates } = ids.length
          ? await admin.from('students').select('id, auth_user_id, created_by, group_id').in('id', ids)
          : { data: [] }
        const groupIds = new Set((groups ?? []).map(g => g.id))
        const mine = (candidates ?? []).filter(s => s.created_by === teacher || groupIds.has(s.group_id))
        const keyOf = new Map((mine ?? []).filter(r => r.auth_user_id).map(r => [r.id as string, `iskra:${r.auth_user_id}`]))
        const { data: currentWork } = await admin.from('lesson_progress').select('student_id,attachments').in('student_id', mine.map(s => s.id))
        const allowedKey = (i: {studentId?: unknown; attemptKey?: unknown}) => currentWork?.some(p => p.student_id === i.studentId && p.attachments?.testlyKey === i.attemptKey) ? String(i.attemptKey) : keyOf.get(String(i.studentId))!
        const asked = items.filter(i => keyOf.has(String(i?.studentId ?? '')))
          .map(i => ({ testId: String(i.testId ?? ''), studentId: String(i.studentId), key: allowedKey(i) }))
        if (!asked.length) return json({ items: [] })
        const r = await testly({ action: 'status', token, items: asked.map(({ testId, key }) => ({ testId, key })) })
        if (r.status === 401) return json({ error: 'revoked' }, 409)
        if (!r.ok) return json({ error: 'testly' }, 502)
        const got = (r.data.items ?? []) as Record<string, unknown>[]
        for (const x of got) {
          const student = asked.find(a => a.testId === x.testId && a.key === x.key)
          if (student && !viewing) await persistResult([student.studentId], student.testId, x, student.key)
        }
        return json({ items: got.map(x => ({ ...x, studentId: asked.find(a => a.testId === x.testId && a.key === x.key)?.studentId })) })
      }
      case 'student_summary': {
        // Сводка Тестли по ученику для его карточки: только чтение, цифры считает Тестли.
        const token = await tokenOf()
        if (!token) return json({ error: 'not_connected' }, 409)
        const studentId = String(body.studentId ?? '')
        if (!/^[0-9a-f-]{36}$/i.test(studentId)) return json({ error: 'bad_request' }, 400)
        const { data: student } = await admin.from('students').select('id, auth_user_id, created_by, group_id').eq('id', studentId).maybeSingle()
        let owns = student?.created_by === teacher
        if (!owns && student?.group_id) {
          const { data: g } = await admin.from('groups').select('created_by').eq('id', student.group_id).maybeSingle()
          owns = g?.created_by === teacher
        }
        if (!owns) return json({ error: 'forbidden' }, 403)
        // Ученик без аккаунта ещё не мог сдавать тесты Тестли.
        if (!student?.auth_user_id) return json({ works: [], avg: null, checked: 0, trend: null, topics: [], lines: [], kinds: [], tagged: null, repeats: [], advice: [] })
        const from = typeof body.from === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.from) ? body.from : undefined
        const r = await testly({ action: 'summary', token, key: `iskra:${student.auth_user_id}`, ...(from ? { from } : {}) })
        if (r.status === 401) return json({ error: 'revoked' }, 409)
        if (!r.ok) return json({ error: 'testly' }, 502)
        return json(r.data)
      }
      case 'breakdown': {
        if (viewing) return json({ error: 'view_only' }, 403)
        const token = await tokenOf()
        if (!token) return json({ error: 'not_connected' }, 409)
        const studentId = String(body.studentId ?? '')
        const testId = String(body.testId ?? '')
        const attemptKey = body.attemptKey ? String(body.attemptKey) : undefined
        if (!studentId || !testId) return json({ error: 'bad_request' }, 400)
        // Verify teacher owns this student
        const { data: sRows } = await admin.from('students').select('id, auth_user_id, created_by, group_id').eq('id', studentId)
        const student = sRows?.[0]
        let owns = student?.created_by === teacher
        if (!owns && student?.group_id) {
          const { data: g } = await admin.from('groups').select('created_by').eq('id', student.group_id).maybeSingle()
          owns = g?.created_by === teacher
        }
        if (!owns || !student?.auth_user_id) return json({ error: 'forbidden' }, 403)
        const key = attemptKey ?? `iskra:${student.auth_user_id}`
        const r = await testly({ action: 'breakdown', token, testId, key })
        if (r.status === 401) return json({ error: 'revoked' }, 409)
        if (!r.ok) return json({ error: 'testly' }, 502)
        return json(r.data)
      }
      case 'student_breakdown': {
        // Student: own breakdown without correct answers
        const { owners, studentIds } = await ownersOfStudent(body.owner)
        if (!owners.length) return json({ error: 'not_student' }, 403)
        const testId = String(body.testId ?? '')
        const attemptKey = body.attemptKey ? String(body.attemptKey) : studentKey
        if (!testId) return json({ error: 'bad_request' }, 400)
        for (const owner of owners) {
          const token = await tokenFor(owner)
          if (!token) continue
          const r = await testly({ action: 'breakdown', token, testId, key: attemptKey })
          if (r.status === 404 || r.status === 401) continue
          if (!r.ok) return json({ error: 'testly' }, 502)
          // Strip correct answers for student view
          const questions = Array.isArray(r.data.questions) ? r.data.questions.map((q: any) => ({
            n: q.n, prompt: q.prompt, answer: q.answer, got: q.got, max: q.max, status: q.status,
          })) : []
          return json({ ...r.data, questions })
        }
        return json({ error: 'not_connected' }, 409)
      }
      case 'retake_mistakes': {
        // Student: start a retake with only the wrong/unanswered questions
        const { owners, studentIds } = await ownersOfStudent(body.owner)
        if (!owners.length) return json({ error: 'not_student' }, 403)
        const testId = String(body.testId ?? '')
        const attemptKey = body.attemptKey ? String(body.attemptKey) : studentKey
        const questionNs = Array.isArray(body.questionNs) ? body.questionNs.map(Number).filter(Number.isFinite) : []
        if (!testId || !questionNs.length) return json({ error: 'bad_request' }, 400)
        for (const owner of owners) {
          const token = await tokenFor(owner)
          if (!token) continue
          const r = await testly({ action: 'retake_subset', token, testId, key: attemptKey, questionNs })
          if (r.status === 404 || r.status === 401) continue
          if (!r.ok) return json({ error: 'testly' }, 502)
          return json(r.data)
        }
        return json({ error: 'not_connected' }, 409)
      }
      case 'connect': {
        const r = await testly({ action: 'exchange', code: String(body.code ?? ''), iskraEmail })
        if (!r.ok) return json({ error: r.data.error === 'bad_code' ? 'bad_code' : 'testly' }, r.status === 400 ? 400 : 502)
        const old = await tokenOf()
        const meta = { email: String(r.data.email ?? ''), tests: Number(r.data.tests ?? 0) }
        const { error: e1 } = await admin.from('teacher_modules').upsert({ teacher_id: teacher, module: 'testly', meta, connected_at: new Date().toISOString() })
        const { error: e2 } = e1 ? { error: e1 } : await admin.from('teacher_module_secrets').upsert({ teacher_id: teacher, module: 'testly', token: String(r.data.token) })
        if (e2) { console.error('[testly-bridge] save', e2); return json({ error: 'save' }, 500) }
        // Переподключение другим кодом: старый ключ в Тестли больше не нужен.
        if (old && old !== r.data.token) await testly({ action: 'revoke', token: old })
        return json(meta)
      }
      case 'tests': {
        const token = await tokenOf()
        if (!token) return json({ error: 'not_connected' }, 409)
        const r = await testly({ action: 'tests', token, ...(!viewing ? { iskraEmail } : {}) })
        if (r.status === 401) return json({ error: 'revoked' }, 409)
        if (!r.ok) return json({ error: 'testly' }, 502)
        const tests = Array.isArray(r.data.tests) ? r.data.tests : []
        // Число тестов в карточке модуля держим свежим — без лишнего запроса из профиля.
        if (!viewing) await admin.from('teacher_modules').update({ meta: { ...(await metaOf(admin, teacher)), tests: tests.length } })
          .eq('teacher_id', teacher).eq('module', 'testly')
        return json({ tests })
      }
      case 'disconnect': {
        const token = await tokenOf()
        if (token) await testly({ action: 'revoke', token })
        await admin.from('teacher_modules').delete().eq('teacher_id', teacher).eq('module', 'testly')
        return json({ ok: true })
      }
      default:
        return json({ error: 'bad_action' }, 400)
    }
  } catch (e) {
    console.error('[testly-bridge]', e)
    return json({ error: 'server' }, 500)
  }
})

async function metaOf(admin: SupabaseClient, teacher: string): Promise<Record<string, unknown>> {
  const { data } = await admin.from('teacher_modules').select('meta').eq('teacher_id', teacher).eq('module', 'testly').maybeSingle()
  return (data?.meta as Record<string, unknown>) ?? {}
}
