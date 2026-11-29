import { supabase } from './supabase'
import { getOwnerId } from './owner'
import { isSimpleScreen, type SimpleScreenDocument } from './simpleScreen'

export interface ScreenTemplate { id: string; title: string; document: SimpleScreenDocument; created_at: string }
export async function listScreenTemplates(signal?: AbortSignal): Promise<ScreenTemplate[]> {
  const owner = await getOwnerId()
  if (!owner) return []
  let query = supabase.from('teacher_screen_templates').select('id,title,document,created_at').eq('created_by', owner).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100)
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw error
  if (signal?.aborted || await getOwnerId() !== owner) throw new Error('Template owner changed')
  return (data ?? []).filter((r): r is ScreenTemplate => typeof r.id === 'string' && typeof r.title === 'string' && typeof r.created_at === 'string' && isSimpleScreen(r.document))
}
export async function saveScreenTemplate(id: string, document: SimpleScreenDocument, expectedOwner?: string): Promise<void> {
  if (!isSimpleScreen(document) || !document.title.trim()) throw new Error('Invalid template')
  const owner = await getOwnerId()
  if (!owner || (expectedOwner && owner !== expectedOwner)) throw new Error('Sign in required')
  const { error } = await supabase.from('teacher_screen_templates').insert({ id, created_by: owner, title: document.title.trim(), document })
  if (!error) return
  // Retry after a lost response reuses the same UUID and cannot create a duplicate.
  if (error.code === '23505') {
    const saved = await supabase.from('teacher_screen_templates').select('id').eq('id', id).eq('created_by', owner).maybeSingle()
    if (!saved.error && saved.data) return
  }
  throw error
}
