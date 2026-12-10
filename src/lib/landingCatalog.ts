import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export const LANDING_CATALOG_FLAG = 'landing_catalog'
export const LANDING_CATALOG_ABOUT = 'Показывать каталог курсов на сайте: блок с курсами и пункт «Курсы» в шапке. Включите после наполнения каталога.'

/** Без строки или при ошибке каталог скрыт. Курсы и прямые ссылки сохраняются. */
export function useLandingCatalog(): boolean {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let alive = true
    async function load() {
      try {
        const { data, error } = await supabase.from('app_flags')
          .select('enabled').eq('key', LANDING_CATALOG_FLAG).maybeSingle()
        if (alive) setEnabled(!error && data?.enabled === true)
      } catch {
        if (alive) setEnabled(false)
      }
    }
    void load()
    return () => { alive = false }
  }, [])
  return enabled
}
