// src/pages/LoginPage.jsx  (Login — EN / සිං / த)
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn, AlertCircle, Loader2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import LogoMark from '../components/Logo'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useI18n } from '../lib/i18n'
import './LoginPage.css'

const BUILD_NO   = typeof __BUILD_NO__   !== 'undefined' ? __BUILD_NO__   : 'dev'
const BUILD_DATE = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : ''

export default function LoginPage() {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [email, setEmail]     = useState('')
  const [password, setPass]   = useState('')
  const [show, setShow]       = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [legal, setLegal]     = useState(null)   // 'terms' | 'privacy' | null

  useEffect(() => {
    if (!legal) return
    const onKey = e => { if (e.key === 'Escape') setLegal(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [legal])

  async function handleLogin(e) {
    e.preventDefault()
    setError('')
    const mail = email.trim()
    if (!mail || !password) { setError(t('login.needBoth')); return }
    if (!/^\S+@\S+\.\S+$/.test(mail)) { setError(t('login.emailBad')); return }
    if (!navigator.onLine) { setError(t('login.offline')); return }

    setLoading(true)
    try {
      const { data: auth, error: err } = await supabase.auth.signInWithPassword({ email: mail, password })
      if (err) throw err
      toast.success(t('login.welcome'))
      const { data: staffRow } = await supabase.from('staff').select('id').eq('auth_id', auth.user.id).maybeSingle()
      if (!staffRow) {
        const { data: isAdmin } = await supabase.rpc('is_platform_admin')
        navigate(isAdmin ? '/admin' : '/register')
        return
      }
      navigate('/dashboard')
    } catch (err) {
      const m = String(err?.message || '')
      setError(/invalid login/i.test(m) ? t('login.invalid') : (m || t('login.failed')))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-grid" aria-hidden="true" />

      <main className="login-wrap">
        <div className="login-lang"><LanguageSwitcher /></div>

        <section className="login-card">
          <div className="brand">
            <LogoMark size={60} />
            <div>
              <div className="brand-name">SmartBiz</div>
              <div className="brand-sub">{t('brand.sub')}</div>
            </div>
          </div>

          <h1 className="login-title">{t('login.title')}</h1>
          <p className="login-sub">{t('login.sub')}</p>

          <form onSubmit={handleLogin} noValidate>
            <label className="lg-label" htmlFor="lg-email">{t('login.email')}</label>
            <input id="lg-email" className="lg-input" type="email" inputMode="email"
                   placeholder={t('login.emailPh')} value={email}
                   onChange={e => setEmail(e.target.value)} autoComplete="email"
                   autoCapitalize="none" spellCheck={false} />

            <label className="lg-label" htmlFor="lg-pass">{t('login.password')}</label>
            <div className="lg-pass">
              <input id="lg-pass" className="lg-input" type={show ? 'text' : 'password'}
                     placeholder={t('login.passwordPh')} value={password}
                     onChange={e => setPass(e.target.value)} autoComplete="current-password" />
              <button type="button" className="lg-eye" onClick={() => setShow(s => !s)}
                      aria-label={show ? t('hide') : t('show')}>
                {show ? <Eye size={22} /> : <EyeOff size={22} />}
              </button>
            </div>

            {error && (
              <div className="lg-error" role="alert">
                <AlertCircle size={18} /> <span>{error}</span>
              </div>
            )}

            <button className="login-btn" type="submit" disabled={loading}>
              {loading
                ? <><Loader2 size={20} className="spin" /> {t('login.loading')}</>
                : <><LogIn size={20} /> {t('login.btn')}</>}
            </button>
          </form>
        </section>

        <footer className="login-footer">
          <div>{t('login.contact')} info.smartbizsoftwares@gmail.com</div>
          <div className="lf-links">
            <button type="button" onClick={() => setLegal('terms')}>{t('login.terms')}</button>
            <span>|</span>
            <button type="button" onClick={() => setLegal('privacy')}>{t('login.privacy')}</button>
          </div>
          <div>© {new Date().getFullYear()} SmartBiz Software Solutions. {t('login.rights')}</div>
          <div className="lf-build">{t('login.build')} {BUILD_NO}{BUILD_DATE ? ` · ${BUILD_DATE}` : ''}</div>
        </footer>
      </main>

      {legal && (
        <div className="lg-overlay" onClick={() => setLegal(null)}>
          <div className="lg-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="lg-modal-head">
              <h2>{legal === 'terms' ? t('legal.termsTitle') : t('legal.privacyTitle')}</h2>
              <button type="button" onClick={() => setLegal(null)} aria-label={t('login.close')}><X size={20} /></button>
            </div>
            <ol className="lg-modal-body">
              {(legal === 'terms' ? ['t1', 't2', 't3', 't4', 't5'] : ['p1', 'p2', 'p3', 'p4']).map(k => <li key={k}>{t('legal.' + k)}</li>)}
            </ol>
            <button type="button" className="login-btn lg-modal-ok" onClick={() => setLegal(null)}>{t('login.close')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
