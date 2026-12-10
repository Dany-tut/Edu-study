import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/*
 * Новогоднее оформление сайта (лендинга). Отдельный рубильник — часть `landing`
 * сезона «Новый год» в app_seasons: Админка → «Праздничная тема» → Новый год →
 * «Новогоднее оформление сайта». Снял галочку и сохранил — сайт обычный.
 *
 * Свой маленький запрос, а не useSeason из lib/season: тот хук ставит атрибуты
 * темы на <html> и переключает светлый/тёмный режим кабинета под выбор ученика —
 * на сайте это лишнее (сайт всегда светлый, выбор ученика его не касается).
 *
 * Последний ответ помним в браузере: при следующем заходе украшения стоят сразу,
 * без появления через полсекунды. «Показать у меня» в админке (season.preview)
 * включает оформление в этом браузере и вне дат сезона.
 */

const CACHE = 'landing.newYear'
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* без хранилища — не запомним */ } },
}

/** Только в разработке: ?ny=1 / ?ny=0 в адресе включает и выключает без базы. */
function forced(): boolean | null {
  if (!import.meta.env.DEV) return null
  const q = new URLSearchParams(window.location.search).get('ny')
  return q === '1' ? true : q === '0' ? false : null
}

type Row = { enabled: boolean; starts_at: string; ends_at: string; parts: { landing?: boolean } | null }

async function load(): Promise<boolean> {
  const { data, error } = await supabase
    .from('app_seasons')
    .select('enabled, starts_at, ends_at, parts')
    .eq('key', 'new-year')
    .maybeSingle()
  if (error) throw new Error(error.message)
  const r = data as Row | null
  if (!r) return false
  // Нет ключа в parts = включено, как у остальных частей сезона.
  if (r.parts?.landing === false) return false
  if (ls.get('season.preview') === 'new-year') return true
  const now = Date.now()
  return r.enabled && now >= Date.parse(r.starts_at) && now < Date.parse(r.ends_at)
}

export function useLandingNewYear(): boolean {
  const [on, setOn] = useState<boolean>(() => forced() ?? ls.get(CACHE) === '1')
  useEffect(() => {
    if (forced() !== null) return
    let alive = true
    load()
      .then(v => { ls.set(CACHE, v ? '1' : '0'); if (alive) setOn(v) })
      .catch(() => { /* нет связи — оставляем, как было в прошлый раз */ })
    return () => { alive = false }
  }, [])
  return on
}
