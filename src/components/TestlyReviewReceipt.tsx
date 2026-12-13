import { Check, Clock } from './icons/appIcons'
import { useLang, useT } from '../lib/i18n'
import type { TestlyManualReview } from '../lib/basicAnswers'
import './testlyReviewReceipt.css'

export default function TestlyReviewReceipt({ review, points }: { review?: TestlyManualReview; points?: number }) {
  const t = useT()
  const lang = useLang(state => state.lang)
  const countForm = review ? new Intl.PluralRules(lang).select(review.pending) : undefined
  const manualLabel = countForm === 'one' ? t('задание на ручной проверке')
    : countForm === 'few' ? t('задания на ручной проверке') : t('заданий на ручной проверке')
  const earned = review ? (review.max > 0 ? review.got : undefined) : points
  return (
    <section className="testly-review-receipt" aria-label={t('Тест сдан!')}>
      <div className="testly-review-main">
        <div className="testly-review-success"><Check size={23} aria-hidden /></div>
        <div className="testly-review-heading">
          <h2>{t('Тест сдан!')}</h2>
          <p>{t('Отличная работа. Ответы и вложения получены.')}</p>
        </div>
        {earned !== undefined && <div className="testly-review-score">
          <strong>{earned}{review && <> <span>{t('из')} {review.max}</span></>}</strong>
          <span>{review ? t('Автоматическая часть') : t('Уже учтено в Тестли')}</span>
        </div>}
      </div>
      <div className="testly-review-footer">
        <Clock size={19} aria-hidden />
        <div>
          <strong>{review ? <>{review.pending} {manualLabel}</> : t('На проверке у преподавателя')}</strong>
          <p>{t('Итог появится здесь после проверки.')}</p>
        </div>
      </div>
    </section>
  )
}
