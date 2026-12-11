import { createContext, useContext, type ReactNode } from 'react'
import { Download } from './icons/appIcons'
import FadeText from './FadeText'
import type { AccountingDownload } from '../data/accounting/downloadReferences'
import './accountingFileLinks.css'

const AccountingFiles = createContext(false)
export const useAccountingFileLinks = () => useContext(AccountingFiles)

/** Other courses retain their original rendering, including inside nested sheets. */
export default function AccountingFileLinks({ lessonId, children }: { lessonId?: string; children: ReactNode }) {
  const enabled = !!lessonId?.replace(/^stand-/, '').startsWith('acc-ru-')
  return <AccountingFiles.Provider value={enabled}>{children}</AccountingFiles.Provider>
}

export function AccountingFileLink({ file }: { file: AccountingDownload }) {
  const label = file.archive
    ? `Скачать архив ${file.downloadName} с файлом ${file.name}. Распакуйте архив после скачивания.`
    : `Скачать ${file.name}`
  return (
    <a className="accounting-file-link" href={file.url} download={file.downloadName}
      title={label} aria-label={label} data-hover="layer">
      <FadeText className="accounting-file-link-name">{file.name}</FadeText>
      {file.archive && <span className="accounting-file-link-kind">ZIP</span>}
      <Download size="0.875em" aria-hidden="true" />
    </a>
  )
}
