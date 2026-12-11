import { useState } from 'react'
import { ChevronRight } from '../icons/appIcons'
import { TgBadge } from '../StudentTelegram'
import OpticalText from '../OpticalText'
import { Alert } from '../Alert'
import { useT } from '../../lib/i18n'
import { useAsyncTask } from '../../lib/useAsyncTask'
import { getOwnerId } from '../../lib/owner'
import { supabase } from '../../lib/supabase'
import TgGroupLink, { type TgGroupOption } from './TgGroupLink'
import './teacherTelegramConnection.css'
import TeacherTelegramGroupChat from './TeacherTelegramGroupChat'

/** The same group link and membership status from Groups, accessible from Settings. */
export default function TeacherTelegramConnection({ showHeading = true }: { showHeading?: boolean }) {
  const t = useT()
  const [groups, setGroups] = useState<TgGroupOption[]>([])
  const [open, setOpen] = useState(false)
  const [classOpen, setClassOpen] = useState(false)
  const [error, setError] = useState(false)
  const { busy, run } = useAsyncTask(15_000)
  function connect(common = false) {
    setError(false)
    void run(async signal => {
      const owner = await getOwnerId()
      if (!owner) throw new Error('Not signed in')
      const result = await supabase.from('groups').select('id,name').eq('created_by', owner)
        .eq('is_individual', false).order('name').abortSignal(signal)
      if (result.error) throw result.error
      return result.data as TgGroupOption[]
    }, value => { setGroups(value); if (common) setClassOpen(true); else setOpen(true) }, () => setError(true))
  }
  return <section className="teacher-tg-connection" aria-label={t('Подключения')}>
    {showHeading && <h3>{t('Подключения')}</h3>}
    <button type="button" data-hover="layer" className="teacher-tg-connection-row" disabled={busy} aria-busy={busy} onClick={() => connect()}>
      <TgBadge size={36}/>
      <span className="teacher-tg-connection-copy"><strong>Telegram</strong><span>{t('Задания, оценки и напоминания ученикам')}</span>
        <OpticalText as="iskra-button-label" className="teacher-tg-connection-action">{t(busy ? 'Загрузка…' : 'Выбрать группу и получить ссылку')}</OpticalText>
      </span><ChevronRight size={18}/>
    </button>
    <button type="button" className="tgg-btn" disabled={busy} onClick={() => connect(true)} style={{marginTop:10}}><OpticalText as="iskra-button-label">{t('Общий чат Telegram')}</OpticalText></button>
    {error && <Alert tone="danger" text={t('Не удалось загрузить группы. Нажмите Telegram ещё раз.')} />}
    <TeacherTelegramGroupChat open={classOpen} onClose={() => setClassOpen(false)} groups={groups} mode="connection"/>
    <TgGroupLink open={open} onClose={() => setOpen(false)} groups={groups}/>
  </section>
}
