// src/components/layout/AppFooter.jsx — footer line (rights | Terms | Privacy | build) + yellow "Report a problem" pill
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import LegalModal from '../LegalModal'
import { useI18n } from '../../lib/i18n'
import { SUPPORT } from '../../lib/support'

const BUILD_NO   = typeof __BUILD_NO__   !== 'undefined' ? __BUILD_NO__   : 'dev'
const BUILD_DATE = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''

export default function AppFooter({ staff, tenant }) {
  const { t, lang } = useI18n()
  const loc = useLocation()
  const [legal, setLegal] = useState(null)

  const subject = `SmartBiz problem report - ${tenant?.name || ''} - ${loc.pathname}`
  const body = [
    'Please describe the problem here:', '', '', '----- (do not delete) -----',
    `Page: ${loc.pathname}`, `Build: ${BUILD_NO}`, `Restaurant: ${tenant?.name || '-'}`,
    `User: ${staff?.name || '-'} (${staff?.role || '-'})`, `Language: ${lang}`, `Browser: ${navigator.userAgent}`,
  ].join('\n')
  const mailto = `mailto:${SUPPORT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

  return (
    <>
      <footer className="app-foot">
        <span>{t('login.rights').replace(/\.$/, '')} SmartBiz {new Date().getFullYear()}</span>
        <i>|</i>
        <button type="button" onClick={() => setLegal('terms')}>{t('login.terms')}</button>
        <i>|</i>
        <button type="button" onClick={() => setLegal('privacy')}>{t('login.privacy')}</button>
        <i>|</i>
        <span className="af-build">{t('login.build')} {BUILD_NO}{BUILD_DATE ? ` · ${BUILD_DATE}` : ''}</span>
      </footer>
      <a className="report-pill" href={mailto}><AlertTriangle size={16} /> <span>{t('top.report')}</span></a>
      <LegalModal kind={legal} onClose={() => setLegal(null)} />
    </>
  )
}
