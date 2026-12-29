// src/components/layout/AppFooter.jsx — footer line (rights | Terms | Privacy | build) + yellow "Report a problem" pill
import { Link } from 'react-router-dom'
import { useI18n } from '../../lib/i18n'

const BUILD_NO   = typeof __BUILD_NO__   !== 'undefined' ? __BUILD_NO__   : 'dev'
const BUILD_DATE = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''

export default function AppFooter({ staff, tenant }) {
  const { t } = useI18n()

  return (
    <>
      <footer className="app-foot">
        <span>{t('login.rights').replace(/\.$/, '')} SmartBiz RMS {new Date().getFullYear()}</span>
        <i>|</i>
        <Link to="/profile">My profile</Link>
        <i>|</i>
        <Link to="/about">About</Link>
        <i>|</i>
        <Link to="/terms">{t('login.terms')}</Link>
        <i>|</i>
        <Link to="/privacy">{t('login.privacy')}</Link>
        <i>|</i>
        <span className="af-build">{t('login.build')} {BUILD_NO}{BUILD_DATE ? ` · ${BUILD_DATE}` : ''}</span>
      </footer>
    </>
  )
}
