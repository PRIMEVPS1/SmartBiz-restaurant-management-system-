// src/components/layout/AppFooter.jsx — footer line (rights | Terms | Privacy | build) + yellow "Report a problem" pill
import { useState } from 'react'
import LegalModal from '../LegalModal'
import { useI18n } from '../../lib/i18n'

const BUILD_NO   = typeof __BUILD_NO__   !== 'undefined' ? __BUILD_NO__   : 'dev'
const BUILD_DATE = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''

export default function AppFooter({ staff, tenant }) {
  const { t } = useI18n()
  const [legal, setLegal] = useState(null)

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
      <LegalModal kind={legal} onClose={() => setLegal(null)} />
    </>
  )
}
