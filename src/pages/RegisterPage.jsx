// src/pages/RegisterPage.jsx — create a new restaurant (multi-tenant onboarding)
import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import LogoMark from '../components/Logo'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import LanguageSwitcher from '../components/LanguageSwitcher'
import './LoginPage.css'

export default function RegisterPage() {
  const { L } = useTr()
  const navigate = useNavigate()
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ owner:'', email:'', password:'', name:'', slug:'', phone:'', address:'' })
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }))

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const s = data.session
      if (s) {
        const { data: admin } = await supabase.rpc('is_platform_admin')
        if (admin) { navigate('/admin', { replace: true }); return }
        const { data: staffRow } = await supabase.from('staff').select('id').eq('auth_id', s.user.id).maybeSingle()
        if (staffRow) {
          toast.error(L('This account already has a restaurant (it may be suspended). Contact SmartBiz support.', 'මෙම ගිණුමට දැනටමත් අවන්හලක් ඇත (එය අත්හිටුවා තිබිය හැක). SmartBiz support අමතන්න.', 'இந்தக் கணக்கிற்கு ஏற்கனவே உணவகம் உள்ளது (இடைநிறுத்தப்பட்டிருக்கலாம்). SmartBiz ஆதரவை அணுகவும்.'))
          await supabase.auth.signOut(); useStore.getState().logout()
          navigate('/login', { replace: true }); return
        }
      }
      setSession(s); setChecking(false)
    })
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (!form.name.trim()) return toast.error(L('Restaurant name required', 'අවන්හලේ නම අවශ්‍යයි', 'உணவகப் பெயர் தேவை'))
    setLoading(true)
    try {
      let sess = session
      if (!sess) {
        if (!form.email || form.password.length < 6) throw new Error(L('Email and a password (6+ chars) required', 'ඊමේල් සහ මුරපදය (අකුරු 6+) අවශ්‍යයි', 'மின்னஞ்சல் மற்றும் கடவுச்சொல் (6+ எழுத்துகள்) தேவை'))
        const { data, error } = await supabase.auth.signUp({ email: form.email, password: form.password })
        if (error) throw error
        sess = data.session
        if (!sess) {
          toast.success(L('Check your email to confirm, then log in — you will return here to finish.', 'තහවුරු කිරීමට ඔබේ ඊමේල් බලන්න, ඉන්පසු ලොගින් වන්න — ඉතිරිය අවසන් කිරීමට මෙහි ආපසු එනු ඇත.', 'உறுதிப்படுத்த மின்னஞ்சலைப் பார்த்து, பின் உள்நுழையவும் — முடிக்க இங்கே திரும்புவீர்கள்.'), { duration: 8000 })
          navigate('/login'); return
        }
      }
      const { error } = await supabase.rpc('register_restaurant', {
        p_name: form.name, p_slug: form.slug, p_owner_name: form.owner,
        p_phone: form.phone || null, p_address: form.address || null,
      })
      if (error) throw error

      const { data: staff } = await supabase.from('staff').select('*, tenants(*)').eq('auth_id', sess.user.id).single()
      const st = useStore.getState()
      st.setUser(sess.user)
      if (staff) { st.setStaff(staff); st.setTenant(staff.tenants) }
      toast.success(L('Restaurant created! Add your logo in Settings.', 'අවන්හල සෑදුවා! Settings හි ඔබේ logo එක එක් කරන්න.', 'உணவகம் உருவாக்கப்பட்டது! Settings-இல் லோகோவைச் சேர்க்கவும்.'))
      navigate('/settings')
    } catch (err) {
      toast.error(err.message || L('Registration failed', 'ලියාපදිංචිය අසාර්ථකයි', 'பதிவு தோல்வியடைந்தது'))
    } finally { setLoading(false) }
  }

  if (checking) return null

  return (
    <div className="login-page">
      <div className="login-bg" /><div className="login-grid" />
      <div className="login-card">
        <div className="brand">
          <LogoMark size={46} />
          <div>
            <div className="brand-name">Smart<span>Biz</span></div>
            <div className="brand-sub">RESTAURANT MANAGEMENT SYSTEM</div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}><LanguageSwitcher className="light" /></div>
        <h1 className="login-title">{session ? L('Finish setting up', 'සැකසුම අවසන් කරන්න', 'அமைப்பை முடிக்கவும்') : L('Create your restaurant', 'ඔබේ අවන්හල සාදන්න', 'உங்கள் உணவகத்தை உருவாக்கவும்')}</h1>
        <p className="login-sub">{session ? L('Tell us about your restaurant.', 'ඔබේ අවන්හල ගැන කියන්න.', 'உங்கள் உணவகத்தைப் பற்றிச் சொல்லுங்கள்.') : L('Create an owner account and your restaurant workspace.', 'හිමිකරු ගිණුමක් සහ ඔබේ අවන්හලේ වැඩබිම සාදන්න.', 'உரிமையாளர் கணக்கையும் உங்கள் உணவகப் பணியிடத்தையும் உருவாக்கவும்.')}</p>

        <form onSubmit={submit}>
          {!session && (<>
            <div className="fg"><label className="label">{L('Your name', 'ඔබේ නම', 'உங்கள் பெயர்')}</label>
              <input className="input" value={form.owner} onChange={set('owner')} /></div>
            <div className="fg"><label className="label">{L('Email', 'විද්‍යුත් තැපෑල', 'மின்னஞ்சல்')}</label>
              <input className="input" type="email" value={form.email} onChange={set('email')} autoComplete="email" /></div>
            <div className="fg"><label className="label">{L('Password', 'මුරපදය', 'கடவுச்சொல்')}</label>
              <input className="input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" /></div>
          </>)}
          {session && (
            <div className="fg"><label className="label">{L('Your name', 'ඔබේ නම', 'உங்கள் பெயர்')}</label>
              <input className="input" value={form.owner} onChange={set('owner')} /></div>
          )}
          <div className="fg"><label className="label">{L('Restaurant name *', 'අවන්හලේ නම *', 'உணவகப் பெயர் *')}</label>
            <input className="input" value={form.name} onChange={set('name')} /></div>
          <div className="fg"><label className="label">{L('Short ID (optional, letters/numbers)', 'කෙටි ID (අත්‍යවශ්‍ය නොවේ, අකුරු/ඉලක්කම්)', 'சுருக்க ID (விருப்பம், எழுத்துகள்/எண்கள்)')}</label>
            <input className="input" placeholder="my-restaurant" value={form.slug} onChange={set('slug')} /></div>
          <div className="fg"><label className="label">{L('Phone', 'දුරකථන', 'தொலைபேசி')}</label>
            <input className="input" value={form.phone} onChange={set('phone')} /></div>
          <div className="fg"><label className="label">{L('Address', 'ලිපිනය', 'முகவரி')}</label>
            <input className="input" value={form.address} onChange={set('address')} /></div>
          <button className="login-btn" type="submit" disabled={loading}>{loading ? L('⏳ Creating...', '⏳ සාදමින්...', '⏳ உருவாக்குகிறது...') : L('🚀 Create restaurant', '🚀 අවන්හල සාදන්න', '🚀 உணவகத்தை உருவாக்கு')}</button>
        </form>

        {!session && <div className="login-footer">{L('Already have an account?', 'දැනටමත් ගිණුමක් තිබේද?', 'ஏற்கனவே கணக்கு உள்ளதா?')} <Link to="/login"><span>{L('Sign in', 'ඇතුල් වන්න', 'உள்நுழை')}</span></Link></div>}
      </div>
    </div>
  )
}
