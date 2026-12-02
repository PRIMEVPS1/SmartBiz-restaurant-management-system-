// src/components/LanguageSwitcher.jsx — EN | සිං | த
import { LANGS, useI18n } from '../lib/i18n'
import './LanguageSwitcher.css'

export default function LanguageSwitcher({ className = '' }) {
  const { lang, setLang } = useI18n()
  return (
    <div className={`lang-sw ${className}`} role="group" aria-label="Language">
      <svg className="lang-globe" width="20" height="20" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9.5" /><path d="M2.5 12h19" />
        <path d="M12 2.5c2.6 2.7 4 6 4 9.5s-1.4 6.8-4 9.5c-2.6-2.7-4-6-4-9.5s1.4-6.8 4-9.5z" />
      </svg>
      {LANGS.map(l => (
        <button key={l.code} type="button" title={l.name}
                className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>
          {l.short}
        </button>
      ))}
    </div>
  )
}
