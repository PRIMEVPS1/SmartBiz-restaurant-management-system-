// src/pages/LoginPage.jsx  (Login — EN / සිං / த)
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'
import LogoMark from '../components/Logo'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useI18n } from '../lib/i18n'
import './LoginPage.css'

export default function LoginPage() {
  const navigate = useNavigate()
  const { t } = useI18n()
  const [email, setEmail]     = useState('')
  const [password, setPass]   = useState('')
  const [show, setShow]       = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleLogin(e) {
    e.preventDefault()
    if (!email || !password) { toast.error(t('login.needBoth')); return }
    setLoading(true)
    try {
      const { data: auth, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
      toast.success(t('login.welcome'))
      const { data: staffRow } = await supabase.from('staff').select('id').eq('auth_id', auth.user.id).maybeSingle()
      if (!staffRow) {
        const { data: isAdmin } = await supabase.rpc('is_platform_admin')
        navigate(isAdmin ? '/admin' : '/register')
        return
      }
      navigate('/dashboard')
    } catch (err) {
      toast.error(err.message || t('login.failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-grid" />

      <div className="login-wrap">
        <div className="login-lang"><LanguageSwitcher /></div>

        <div className="login-card">
          <div className="brand">
            <LogoMark size={56} />
            <div>
              <div className="brand-name">Smart<span>Biz</span></div>
              <div className="brand-sub">{t('brand.sub')}</div>
            </div>
          </div>

          <h1 className="login-title">{t('login.title')}</h1>
          <p className="login-sub">{t('login.sub')}</p>

          <form onSubmit={handleLogin}>
            <label className="lg-label">{t('login.email')}</label>
            <input className="lg-input" type="email" placeholder={t('login.emailPh')}
                   value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />

            <label className="lg-label">{t('login.password')}</label>
            <div className="lg-pass">
              <input className="lg-input" type={show ? 'text' : 'password'} placeholder={t('login.passwordPh')}
                     value={password} onChange={e => setPass(e.target.value)} autoComplete="current-password" />
              <button type="button" className="lg-eye" onClick={() => setShow(s => !s)}
                      aria-label={show ? t('hide') : t('show')}>{show ? '🙈' : '👁'}</button>
            </div>

            <button className="login-btn" type="submit" disabled={loading}>
              {loading ? t('login.loading') : <>⇥ {t('login.btn')}</>}
            </button>
          </form>
        </div>

        <div className="login-footer">
          {t('login.contact')} info.smartbizsoftwares@gmail.com
          <br />{t('login.powered')}
        </div>
      </div>
    </div>
  )
}
