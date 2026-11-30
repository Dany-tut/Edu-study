import { textFadeLines } from '../lib/textFades'
import { useState } from 'react'
import type { QuizQuestion } from '../data/mockData'
import { useT } from '../lib/i18n'
import CanonicalWidgetTask from './CanonicalWidgetTask'
import Modal from './Modal'

/** Every authored quiz item stays reachable; each task keeps its own saved answer. */
export default function CanonicalWidgetQuiz({ questions, dialog = false }: { questions: QuizQuestion[]; dialog?: boolean }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const current = Math.min(index, questions.length - 1)
  const question = questions[current]
  const content = <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
    <CanonicalWidgetTask key={question.id} question={question} dialog />
    {questions.length > 1 && <nav aria-label={t('Вопросы')} style={{display:'flex',alignItems:'center',gap:12,padding:16,flexShrink:0}}>
      <button data-hover="layer" disabled={current === 0} onClick={()=>setIndex(current-1)} style={{minHeight:44,padding:'8px 16px',borderRadius:14,border:0,background:'var(--color-bg-3)',color:'var(--color-text)'}}>{t('Назад')}</button>
      <span style={{flex:1,textAlign:'center'}}>{current+1} / {questions.length}</span>
      <button data-hover="layer" disabled={current === questions.length-1} onClick={()=>setIndex(current+1)} style={{minHeight:44,padding:'8px 16px',borderRadius:14,border:0,background:'var(--color-bg-3)',color:'var(--color-text)'}}>{t('Дальше')}</button>
    </nav>}
  </div>
  if(dialog) return content
  return <>
    <div style={{display:'flex',height:'100%',boxSizing:'border-box',flexDirection:'column',gap:10,padding:18,minWidth:0}}>
      <span style={{fontSize:12,color:'var(--color-text-3)'}}>{t('Викторина')} · {questions.length}</span>
      <strong style={{fontSize:16,...textFadeLines(2)}}>{question.title}</strong>
      <button data-hover="layer" onClick={()=>setOpen(true)} style={{marginTop:'auto',minHeight:44,padding:'10px 16px',border:0,borderRadius:14,background:'var(--color-purple-soft)',color:'var(--color-accent)'}}>{t('Открыть задание')}</button>
    </div>
    {open && <Modal title={t('Викторина')} onClose={()=>setOpen(false)}>{content}</Modal>}
  </>
}
