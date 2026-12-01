// ── «Подобрать по описанию»: ИИ предлагает уровни курса ──────────────────────
//
// Модель (edge-функция level-suggest) по предмету, названию и описанию курса
// предлагает 2–3 уровня. Ничего не сохраняется само: учитель касается
// подсказки, и только тогда она становится его уровнем (profiles.course_levels)
// и выбирается у курса. Figma стр. 43, вариант B.
//
// Рубильник — оба флага, как у остальных ИИ-функций: ai_enabled и
// ai_level_suggest. Выключено — кнопки нет, свои уровни заводятся руками.

import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { t } from './i18n'

let flagPromise: Promise<boolean> | null = null
export function levelSuggestEnabled(): Promise<boolean> {
  flagPromise ??= (async () => {
    const { data } = await supabase.from('app_flags').select('key, enabled').in('key', ['ai_enabled', 'ai_level_suggest'])
    const on = new Set((data ?? []).filter(f => f.enabled).map(f => f.key))
    return on.has('ai_enabled') && on.has('ai_level_suggest')
  })().catch(() => false)
  return flagPromise
}

export function useLevelSuggestEnabled(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => { let alive = true; void levelSuggestEnabled().then(v => { if (alive) setOn(v) }); return () => { alive = false } }, [])
  return on
}

export async function suggestLevels(input: { subject: string; title: string; description: string; existing: string[] }): Promise<string[]> {
  const { data, error } = await supabase.functions.invoke('level-suggest', { body: input })
  if (error) {
    const context = (error as { context?: unknown }).context
    const said = context instanceof Response
      ? await context.clone().json().then(b => b?.error as string | undefined).catch(() => undefined)
      : undefined
    throw new Error(said || error.message || t('Подсказка не ответила'))
  }
  if (data?.error) throw new Error(data.error as string)
  return ((data?.levels ?? []) as unknown[]).map(l => String(l ?? '').trim()).filter(Boolean)
}
