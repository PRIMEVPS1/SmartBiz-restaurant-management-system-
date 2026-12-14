// src/components/LegalModal.jsx — Terms & Conditions / Privacy Policy popup (shared by the login page and the app footer)
import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import './LegalModal.css'

export default function LegalModal({ kind, onClose }) {   // kind: 'terms' | 'privacy' | null
  const { t } = useI18n()
  useEffect(() => {
    if (!kind) return
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [kind, onClose])
  if (!kind) return null
  const keys = kind === 'terms' ? ['t1', 't2', 't3', 't4', 't5'] : ['p1', 'p2', 'p3', 'p4']
  return (
    <div className="lgm-overlay" onClick={onClose}>
      <div className="lgm-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="lgm-head">
          <h2>{kind === 'terms' ? t('legal.termsTitle') : t('legal.privacyTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={t('login.close')}><X size={20} /></button>
        </div>
        <ol className="lgm-body">
          {keys.map(k => <li key={k}>{t('legal.' + k)}</li>)}
        </ol>
        <button type="button" className="lgm-ok" onClick={onClose}>{t('login.close')}</button>
      </div>
    </div>
  )
}
