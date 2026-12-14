// src/components/layout/PageHeader.jsx — big page heading: gradient icon + title + one-line description
import { useI18n } from '../../lib/i18n'

export default function PageHeader({ Icon, titleKey, descKey }) {
  const { t } = useI18n()
  const desc = descKey ? t(descKey) : ''
  return (
    <div className="ph">
      <div className="ph-icon"><Icon size={26} strokeWidth={1.9} /></div>
      <div className="ph-text">
        <h1>{t(titleKey)}</h1>
        {desc && desc !== descKey && <p>{desc}</p>}
      </div>
    </div>
  )
}
