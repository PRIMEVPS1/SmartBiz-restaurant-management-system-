// src/pages/LegalPage.jsx — public Terms & Conditions / Privacy Policy pages (/terms, /privacy). Same layout as the SmartBiz DMS legal pages.
import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Box, Mail, ShieldCheck, ArrowLeft, ArrowUp } from 'lucide-react'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useI18n } from '../lib/i18n'
import { LEGAL, LEGAL_UI } from '../lib/legalContent'
import { SUPPORT } from '../lib/support'
import './LegalPage.css'

export default function LegalPage({ kind }) {   // 'terms' | 'privacy'
  const { lang } = useI18n()
  const navigate = useNavigate()
  const doc = (LEGAL[kind] || LEGAL.terms)[lang] || LEGAL[kind].en
  const ui = LEGAL_UI[lang] || LEGAL_UI.en
  const fill = s => s.replace('{email}', SUPPORT.email)
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/'))

  useEffect(() => { window.scrollTo(0, 0); document.title = doc.title + ' · SmartBiz RMS' }, [kind, doc.title])

  return (
    <div className="lg-page">
      <header className="lg-head">
        <Link to="/" className="lg-brand">
          <span className="lg-logo"><Box size={22} /></span>
          <span className="lg-name">SmartBiz</span><span className="lg-tag">RMS</span>
        </Link>
        <a className="lg-mail" href={`mailto:${SUPPORT.email}`}><Mail size={18} /><span>{SUPPORT.email}</span></a>
      </header>

      <main className="lg-main">
        <div className="lg-top-row">
          <button type="button" className="lg-back" onClick={back}><ArrowLeft size={16} /> {ui.back}</button>
          <LanguageSwitcher className="tb" />
        </div>
        <div className="lg-badge"><ShieldCheck size={16} /> {ui.badge}</div>
        <h1>{doc.title}</h1>
        <p className="lg-sub">{doc.sub}</p>
        <div className="lg-meta">
          <div><small>{ui.effective}</small><b>{ui.date}</b></div>
          <div><small>{ui.updated}</small><b>{ui.date}</b></div>
        </div>

        <nav className="lg-card lg-toc" aria-label={ui.onPage}>
          <h3>{ui.onPage}</h3>
          <ol>
            {doc.sections.map((s, i) => <li key={i}><a href={`#s${i + 1}`}>{i + 1}. {s.h}</a></li>)}
          </ol>
        </nav>

        <article className="lg-card lg-body">
          {doc.sections.map((s, i) => (
            <section key={i} id={`s${i + 1}`}>
              <h2>{i + 1}. {s.h}</h2>
              {(s.p || []).map((t, j) => <p key={j}>{fill(t)}</p>)}
              {s.ul && <ul>{s.ul.map((t, j) => <li key={j}>{fill(t)}</li>)}</ul>}
            </section>
          ))}
        </article>

        <footer className="lg-foot">
          <span>SmartBiz RMS</span>
          <a href="#top" onClick={e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{ui.top} <ArrowUp size={14} /></a>
        </footer>
      </main>
    </div>
  )
}
