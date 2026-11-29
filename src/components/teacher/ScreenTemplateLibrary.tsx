import { useEffect, useRef, useState } from 'react'
import { Plus, Save, X } from '../icons/appIcons'
import FloatField from '../FloatField'
import ScrollFade from '../ScrollFade'
import { useTheme } from '../../store/themeStore'
import { supabase } from '../../lib/supabase'
import { getOwnerId } from '../../lib/owner'
import { createAuthDataChangeGuard } from '../../lib/authDataChange'
import { useT } from '../../lib/i18n'
import { simpleScreenSpec, type SimpleScreenDocument } from '../../lib/simpleScreen'
import { hotspotScreen } from '../../lib/screenHotspotScreen'
import { listScreenTemplates, saveScreenTemplate, type ScreenTemplate } from '../../lib/screenTemplateRepository'
import type { HotspotSpec } from '../../lib/screenHotspot'
import './simpleScreenBuilder.css'

export default function ScreenTemplateLibrary({ document, onUse, onClose }: {
  document?: SimpleScreenDocument
  onUse: (spec: HotspotSpec) => void
  onClose: () => void
}) {
  const t = useT()
  const dark = useTheme(s => s.dark)
  const [items, setItems] = useState<ScreenTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [title, setTitle] = useState(document?.title ?? '')
  const [reload, setReload] = useState(0)
  const [accountChanged, setAccountChanged] = useState(false)
  const documentOwner = useRef<string | null | undefined>(undefined)
  const operation = useRef<{ snapshot: string; id: string } | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  const authEpoch = useRef(0)
  const activeRead = useRef<AbortController | null>(null)
  useEffect(() => {
    mounted.current = true
    const identityChanged = createAuthDataChangeGuard()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!identityChanged(event, session)) return
      const actor = session?.user.id ?? null
      if (documentOwner.current === undefined) documentOwner.current = actor
      else if (documentOwner.current !== actor) setAccountChanged(true)
      authEpoch.current++
      activeRead.current?.abort()
      setItems([]); setError(''); setSaved(false); setLoading(true)
      operation.current = null
      setReload(n => n + 1)
    })
    return () => { mounted.current = false; activeRead.current?.abort(); subscription.unsubscribe() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    activeRead.current = controller
    setLoading(true); setError('')
    void listScreenTemplates(controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Не удалось загрузить шаблоны. Попробуйте ещё раз.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])
  const save = async () => {
    if (!document || accountChanged || !title.trim() || busy.current) return
    const doc = { ...structuredClone(document), title: title.trim() }
    const snapshot = JSON.stringify(doc)
    if (operation.current?.snapshot !== snapshot) operation.current = { snapshot, id: crypto.randomUUID() }
    busy.current = true; setSaving(true); setError('')
    const epoch = authEpoch.current
    const operationId = operation.current.id
    try {
      const owner = await getOwnerId()
      if (!mounted.current || authEpoch.current !== epoch || !owner) return
      await saveScreenTemplate(operationId, doc, owner)
      if (!mounted.current || authEpoch.current !== epoch) return
      setSaved(true); setReload(n => n + 1)
    } catch {
      if (mounted.current && authEpoch.current === epoch) setError(t('Не удалось сохранить шаблон. Экран задания сохранён в редакторе — попробуйте ещё раз.'))
    } finally { busy.current = false; if (mounted.current) setSaving(false) }
  }
  return <section className="ss-library" aria-label={t('Мои шаблоны')}>
    <div className="ss-section"><h3>{t('Мои шаблоны')}</h3><button type="button" data-hover="layer" aria-label={t('Закрыть библиотеку')} onClick={onClose}><X size={18} /></button></div>
    <p className="ss-help">{t('Ваши экраны доступны на ваших устройствах. В задание вставляется отдельная копия; сохранённые задания не изменятся.')}</p>
    {accountChanged && <p className="ss-help" role="status">{t('Аккаунт изменился. Откройте задание заново, прежде чем сохранять его как шаблон.')}</p>}
    {document && !accountChanged && <div className="ss-form">
      <FloatField label={t('Название шаблона')} value={title} maxLength={120} onChange={value => { setTitle(value); setSaved(false) }} />
      <button type="button" data-hover="layer" disabled={!title.trim() || saving || saved} onClick={() => void save()}><Save size={16} />{saving ? t('Сохраняем') : saved ? t('Шаблон сохранён') : t('Сохранить новый шаблон')}</button>
    </div>}
    {error && <div className="ss-status" data-error role="alert">{t(error)}<br /><button type="button" data-hover="layer" onClick={() => setReload(n => n + 1)}>{t('Повторить загрузку')}</button></div>}
    {loading ? <div className="ss-status" role="status">{t('Загружаем шаблоны')}</div> : <>
      {!items.length && !error && <p className="ss-help">{t('Здесь появятся ваши сохранённые экраны. Соберите первый из кнопок, полей и таблицы.')}</p>}
      <ScrollFade maxHeight={420} fadeHeight={20}><div className="ss-gallery">
        {items.map(item => <article className="ss-template" key={item.id}>
          <img src={hotspotScreen(simpleScreenSpec(item.document), dark).src} alt="" />
          <h4>{item.title}</h4>
          <button type="button" data-hover="layer" onClick={() => onUse(simpleScreenSpec(structuredClone(item.document)))}><Plus size={16} />{t('Использовать копию')}</button>
        </article>)}
      </div></ScrollFade>
      {items.length === 100 && <p className="ss-help">{t('Показаны последние 100 шаблонов.')}</p>}
    </>}
  </section>
}
