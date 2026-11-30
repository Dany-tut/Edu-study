import { useEffect, useState } from 'react'
import { reviewDiagTaskAnswer, type AnonDiagResult } from '../../data/diagnosticData'
import { useT } from '../../lib/i18n'

export function useReviewedDiagResult(input: AnonDiagResult) {
  const [reviewed, setReviewed] = useState<AnonDiagResult | null>(null)
  useEffect(() => { setReviewed(null) }, [input])
  useEffect(() => {
    const update = (event: Event) => { const result = (event as CustomEvent<AnonDiagResult>).detail; if (result.id === input.id) setReviewed(result) }
    window.addEventListener('iskra:diag-reviewed', update)
    return () => window.removeEventListener('iskra:diag-reviewed', update)
  }, [input.id])
  return reviewed ?? input
}
export default function DiagManualReview({ resultId, questionId, onReviewed }: { resultId: string; questionId: string; onReviewed?: () => void }) {
  const t = useT()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  async function submit(correct: boolean) {
    if (pending) return
    setPending(true);setError(false)
    try { await reviewDiagTaskAnswer(resultId,questionId,correct); onReviewed?.() } catch { setError(true) } finally { setPending(false) }
  }
  return <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
    {[true,false].map(correct=><button key={String(correct)} data-hover="layer" disabled={pending} onClick={()=>{void submit(correct)}} style={{minHeight:44,padding:'10px 14px',fontSize:14,borderRadius:12,border:'1px solid var(--color-border)',background:'var(--color-bg-2)',color:'var(--color-text)'}}>{t(correct?'Зачесть':'Не зачесть')}</button>)}
    {error&&<span role="alert">{t('Оценка не сохранена. Попробуйте ещё раз.')}</span>}
  </div>
}
