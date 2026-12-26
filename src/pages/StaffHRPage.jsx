// src/pages/StaffHRPage.jsx — Staff & HR (staff list, roles, logins)
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import './StaffPage.css'

const ROLES = ['owner','manager','cashier','waiter','kitchen','receptionist']
const COLORS = ['#29b6f6','#10b981','#60a5fa','#a78bfa','#fb923c','#f43f5e','#14b8a6','#8b5cf6']
const EMPTY = { name:'', email:'', phone:'', role:'waiter', pin:'', avatar_color:'#29b6f6', active:true, password:'' }

export default function StaffHRPage() {
  const { L } = useTr()
  const { tenant, staff: me } = useStore()
  const ROLE_NAME = { owner: L('Owner', 'හිමිකරු', 'உரிமையாளர்'), manager: L('Manager', 'කළමනාකරු', 'மேலாளர்'), cashier: L('Cashier', 'කැෂියර්', 'காசாளர்'), waiter: L('Waiter', 'වේටර්', 'பணியாளர்'), kitchen: L('Kitchen', 'කුස්සිය', 'சமையலறை'), receptionist: L('Receptionist', 'පිළිගැනීම', 'வரவேற்பாளர்') }
  const roleLabel = r => ROLE_NAME[r] || r
  const sub = useStore(s => s.sub)
  // the owner may create logins only when SmartBiz Super Admin allowed it for this restaurant
  const canLogin = me?.role === 'owner' && !!sub?.allow_staff_logins
  const [staff,   setStaff]   = useState([])
  const [loading, setLoading] = useState(true)
  const [modal,   setModal]   = useState(null)   // null | 'add' | {staff}
  const [form,    setForm]    = useState(EMPTY)
  const [saving,  setSaving]  = useState(false)
  const [delConfirm, setDelConfirm] = useState(null)
  const [search,  setSearch]  = useState('')
  const [filterRole, setFilterRole] = useState('all')
  const [limit, setLimit] = useState(null)   // { max, used } — set by SmartBiz

  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('staff').select('*')
        .eq('tenant_id', tenant.id)
        .order('role').order('name')
      if (error) throw error
      setStaff(data || [])
      const { data: lim } = await supabase.rpc('my_user_limit')
      setLimit(lim || null)
    } catch(e) { toast.error(e.message) }
    finally    { setLoading(false) }
  }

  function openAdd() { setForm({ ...EMPTY }); setModal('add') }
  function openEdit(s) {
    setForm({ name:s.name, email:s.email||'', phone:s.phone||'',
      role:s.role, pin:s.pin||'', avatar_color:s.avatar_color||'#29b6f6', active:s.active })
    setModal(s)
  }

  async function save() {
    if (!form.name.trim())       { toast.error(L('Name required', 'නම අවශ්‍යයි', 'பெயர் தேவை')); return }
    if (!form.role)              { toast.error(L('Role required', 'තනතුර අවශ්‍යයි', 'பொறுப்பு தேவை')); return }
    if (form.pin && !/^\d{4}$/.test(form.pin)) { toast.error(L('PIN must be 4 digits', 'PIN අංක 4ක් විය යුතුයි', 'PIN 4 இலக்கங்கள் இருக்க வேண்டும்')); return }
    setSaving(true)
    try {
      const isEdit  = modal && modal !== 'add'
      const { password, ...rest } = form
      const payload = { ...rest, name: form.name.trim(), tenant_id: tenant.id }
      if (!isEdit && canLogin && password) {
        // create a real login: temp client signUp (owner session stays) + link it to this restaurant
        if (!form.email.trim()) throw new Error(L('Email is required for a login', 'ලොගින් එකකට විද්‍යුත් තැපෑල අවශ්‍යයි', 'உள்நுழைவுக்கு மின்னஞ்சல் தேவை'))
        if (password.length < 6) throw new Error(L('Password must be 6+ characters', 'මුරපදය අකුරු 6+ විය යුතුයි', 'கடவுச்சொல் 6+ எழுத்துகள் வேண்டும்'))
        if (form.role === 'owner') throw new Error(L('Owner logins are created by SmartBiz', 'හිමිකරු ලොගින් හදන්නේ SmartBiz විසිනි', 'உரிமையாளர் உள்நுழைவை SmartBiz உருவாக்கும்'))
        // check before signUp, so a refused login does not leave an unused account behind
        const { data: lim } = await supabase.rpc('my_user_limit')
        if (lim && lim.used >= lim.max) throw new Error(L(`User limit (${lim.max}) reached. Contact SmartBiz Super Admin.`, `User ${lim.max} සීමාව ඉවරයි. SmartBiz Super Admin ව සම්බන්ධ කරගන්න.`, `பயனர் வரம்பு (${lim.max}) முடிந்தது. SmartBiz Super Admin-ஐ தொடர்பு கொள்ளவும்.`))
        const tmp = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'sb-tmp-staff' },
        })
        const { data: u, error: ue } = await tmp.auth.signUp({ email: form.email.trim(), password })
        if (ue) throw ue
        if (!u.user?.id) throw new Error(L('Could not create login', 'ලොගින් එක සෑදීමට නොහැකි විය', 'உள்நுழைவை உருவாக்க முடியவில்லை'))
        const { data: newId, error: re } = await supabase.rpc('create_staff_login', {
          p_tenant_id: tenant.id, p_user_id: u.user.id, p_name: form.name.trim(),
          p_email: form.email.trim(), p_role: form.role, p_phone: form.phone || null,
        })
        if (re) throw re
        const { error: xe } = await supabase.from('staff').update({
          pin: form.pin || null, avatar_color: form.avatar_color, active: form.active,
        }).eq('id', newId)
        if (xe) throw xe
        toast.success(`${L('Login created:', 'ලොගින් සෑදුවා:', 'உள்நுழைவு உருவாக்கப்பட்டது:')} ${form.email.trim()}`)
        setModal(null); await load(); setSaving(false); return
      }
      const { error } = isEdit
        ? await supabase.from('staff').update(payload).eq('id', modal.id)
        : await supabase.from('staff').insert(payload)
      if (error) throw error
      toast.success(isEdit ? L('Staff updated!', 'කාර්ය මණ්ඩල සාමාජිකයා යාවත්කාලීන කළා!', 'ஊழியர் புதுப்பிக்கப்பட்டார்!') : L('Staff added!', 'කාර්ය මණ්ඩල සාමාජිකයා එක් කළා!', 'ஊழியர் சேர்க்கப்பட்டார்!'))
      setModal(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  async function toggleActive(s) {
    try {
      const { error } = await supabase.from('staff').update({ active: !s.active }).eq('id', s.id)
      if (error) throw error
      setStaff(prev => prev.map(x => x.id === s.id ? { ...x, active: !s.active } : x))
      load()
      toast.success(s.active ? L('Staff deactivated', 'අක්‍රිය කළා', 'செயலிழக்கப்பட்டது') : L('Staff activated', 'සක්‍රිය කළා', 'செயல்படுத்தப்பட்டது'))
    } catch(e) { toast.error(e.message) }
  }

  async function del(s) {
    setSaving(true)
    try {
      const { error } = await supabase.from('staff').delete().eq('id', s.id)
      if (error) throw error
      toast.success(L('Staff removed', 'ඉවත් කළා', 'நீக்கப்பட்டார்')); setDelConfirm(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  const ROLE_COLOR = {
    owner:'#29b6f6', manager:'#60a5fa', cashier:'#10b981',
    waiter:'#a78bfa', kitchen:'#fb923c', receptionist:'#14b8a6'
  }

  const filtered = staff.filter(s => {
    const m = !search || s.name.toLowerCase().includes(search.toLowerCase()) || (s.email||'').toLowerCase().includes(search.toLowerCase())
    const r = filterRole === 'all' || s.role === filterRole
    return m && r
  })

  const initials = s => s.name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{L('Staff & HR', 'කාර්ය මණ්ඩලය සහ HR', 'ஊழியர் & HR')} <small>{staff.length} {L('members', 'සාමාජිකයන්', 'உறுப்பினர்கள்')}</small></div>
        <div style={{display:'flex',gap:8}}>
          <button className="btn" onClick={load} disabled={loading}>🔄</button>
          <button className="btn btn-primary" onClick={openAdd}>{L('＋ Add Staff', '＋ සාමාජිකයෙක් එක් කරන්න', '＋ ஊழியரைச் சேர்')}</button>
        </div>
      </div>

      {/* Stats */}
      <div className="sf-stats">
        {ROLES.map(r => {
          const cnt = staff.filter(s => s.role === r).length
          return (
            <div key={r} className="sf-stat" style={{ borderColor: ROLE_COLOR[r]+'33', cursor:'pointer' }} onClick={() => setFilterRole(r === filterRole ? 'all' : r)}>
              <span className="sf-stat-val" style={{ color: ROLE_COLOR[r] }}>{cnt}</span>
              <span className="sf-stat-lbl">{roleLabel(r)}</span>
            </div>
          )
        })}
      </div>

      {/* Filters */}
      <div className="sf-filters">
        <div className="mn-search-wrap" style={{flex:1,minWidth:180}}>
          <span className="mn-search-icon">🔍</span>
          <input className="mn-search" placeholder={L('Search staff...', 'කාර්ය මණ්ඩලය සොයන්න...', 'ஊழியர்களைத் தேடு...')} value={search} onChange={e=>setSearch(e.target.value)} />
          {search && <button className="mn-search-clear" onClick={()=>setSearch('')}>✕</button>}
        </div>
        <div className="mn-filter-pills">
          <button className={`pill ${filterRole==='all'?'active':''}`} onClick={()=>setFilterRole('all')}>{L('All', 'සියල්ල', 'அனைத்தும்')}</button>
          {ROLES.map(r => (
            <button key={r} className={`pill ${filterRole===r?'active':''}`} onClick={()=>setFilterRole(r)}
              style={filterRole===r?{background:ROLE_COLOR[r]+'22',borderColor:ROLE_COLOR[r]+'55',color:ROLE_COLOR[r]}:{}}>
              {roleLabel(r)}
            </button>
          ))}
        </div>
      </div>

      {canLogin && limit && <div className="sf-detail" style={{ margin: '0 0 10px' }}>🔑 {L('User logins', 'User logins', 'பயனர் உள்நுழைவுகள்')}: {limit.used} / {limit.max}{limit.used >= limit.max ? ` — ${L('contact SmartBiz for more', 'තව ඕනේ නම් SmartBiz ව සම්බන්ධ කරගන්න', 'மேலும் தேவைப்பட்டால் SmartBiz-ஐ தொடர்பு கொள்ளவும்')}` : ''}</div>}

      {/* Grid */}
      {loading ? (
        <div className="mn-loading">{L('Loading staff...', 'load වෙමින්...', 'ஏற்றப்படுகிறது...')}</div>
      ) : filtered.length === 0 ? (
        <div className="mn-empty">
          <div style={{fontSize:48,marginBottom:12}}>👥</div>
          <div className="mn-empty-title">{search ? L('No staff found', 'කිසිවෙක් හමු නොවීය', 'ஊழியர் இல்லை') : L('No staff members yet', 'තවම කාර්ය මණ්ඩලය නැත', 'இன்னும் ஊழியர்கள் இல்லை')}</div>
          <div className="mn-empty-sub">{L('Add your first staff member', 'පළමු සාමාජිකයා එක් කරන්න', 'முதல் ஊழியரைச் சேர்க்கவும்')}</div>
          {!search && <button className="btn btn-primary" style={{marginTop:16}} onClick={openAdd}>{L('＋ Add Staff', '＋ සාමාජිකයෙක් එක් කරන්න', '＋ ஊழியரைச் சேர்')}</button>}
        </div>
      ) : (
        <div className="sf-grid">
          {filtered.map(s => (
            <div key={s.id} className={`sf-card ${!s.active?'inactive':''}`}>
              <div className="sf-card-head">
                <div className="sf-avatar" style={{background:s.avatar_color||'#29b6f6'}}>{initials(s)}</div>
                <div className="sf-info">
                  <div className="sf-name">{s.name}</div>
                  <div className="sf-role-badge" style={{background:ROLE_COLOR[s.role]+'22',color:ROLE_COLOR[s.role]}}>{roleLabel(s.role)}</div>
                </div>
                <button className={`mn-toggle ${s.active?'on':'off'}`} onClick={()=>toggleActive(s)}><span className="mn-toggle-knob"/></button>
              </div>
              <div className="sf-card-body">
                {s.email && <div className="sf-detail">📧 {s.email}</div>}
                {s.phone && <div className="sf-detail">📱 {s.phone}</div>}
                {s.pin   && <div className="sf-detail">🔑 PIN: ••••</div>}
                {!s.active && <div className="sf-inactive-badge">{L('Inactive', 'අක්‍රියයි', 'செயலற்றது')}</div>}
              </div>
              <div className="sf-card-foot">
                <button className="mn-act-btn edit" onClick={()=>openEdit(s)}>{L('✏️ Edit', '✏️ සංස්කරණය', '✏️ திருத்து')}</button>
                <button className="mn-act-btn del"  onClick={()=>setDelConfirm(s)}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modal && (
        <div className="mn-overlay" onClick={()=>setModal(null)}>
          <div className="mn-modal" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{modal==='add'?L('＋ Add Staff', '＋ සාමාජිකයෙක් එක් කරන්න', '＋ ஊழியரைச் சேர்'):L('✏️ Edit Staff', '✏️ සංස්කරණය', '✏️ ஊழியர் திருத்தம்')}</div>
              <button className="mn-modal-close" onClick={()=>setModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="mn-field">
                <label>{L('Full Name *', 'සම්පූර්ණ නම *', 'முழு பெயர் *')}</label>
                <input className="mn-input" placeholder={L('e.g. Kasun Perera', 'උදා: කසුන් පෙරේරා', 'எ.கா. கசுன் பெரேரா')} value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} autoFocus />
              </div>
              <div className="mn-field-row">
                <div className="mn-field">
                  <label>{L('Role *', 'තනතුර *', 'பொறுப்பு *')}</label>
                  <select className="mn-input" value={form.role} onChange={e=>setForm(f=>({...f,role:e.target.value}))}>
                    {ROLES.filter(r => !(canLogin && modal==='add' && r==='owner') && (me?.role==='owner' || r===form.role || (r!=='owner' && r!=='manager'))).map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select>
                </div>
                <div className="mn-field">
                  <label>{L('PIN (4 digits)', 'PIN (ඉලක්කම් 4)', 'PIN (4 இலக்கம்)')}</label>
                  <input className="mn-input" placeholder="1234" maxLength={4} value={form.pin} onChange={e=>setForm(f=>({...f,pin:e.target.value.replace(/\D/g,'')}))} />
                </div>
              </div>
              <div className="mn-field">
                <label>{L('Email', 'විද්‍යුත් තැපෑල', 'மின்னஞ்சல்')}</label>
                <input className="mn-input" type="email" placeholder="staff@example.com" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} />
              </div>
              <div className="mn-field">
                <label>{L('Phone', 'දුරකථන', 'தொலைபேசி')}</label>
                <input className="mn-input" placeholder="+94 77 123 4567" value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))} />
              </div>
              {modal==='add' && (canLogin ? (
                <div className="mn-field">
                  <label>{L('Login password (optional — creates a login for this staff member)', 'ලොගින් මුරපදය (අත්‍යවශ්‍ය නොවේ — මේ සාමාජිකයාට ලොගින් එකක් සාදයි)', 'உள்நுழைவு கடவுச்சொல் (விருப்பம் — இந்த ஊழியருக்கு உள்நுழைவை உருவாக்கும்)')}</label>
                  <input className="mn-input" type="text" placeholder={L('min 6 characters', 'අකුරු 6+', 'குறைந்தது 6 எழுத்துகள்')} value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))} />
                  <div style={{fontSize:11.5,color:'var(--t2,#9aa7bd)',marginTop:4}}>{L('Email above is the login. Leave empty to add a record without login.', 'ඉහත විද්‍යුත් තැපෑල ලොගින් එක වේ. ලොගින් නැතිව එක් කිරීමට හිස්ව තබන්න.', 'மேலுள்ள மின்னஞ்சலே உள்நுழைவு. உள்நுழைவு இல்லாமல் சேர்க்க காலியாக விடவும்.')}</div>
                </div>
              ) : (
                <div style={{fontSize:12,color:'var(--t2,#9aa7bd)',margin:'2px 0 10px'}}>{L('ℹ️ This adds a staff record only. Staff logins are created by SmartBiz — contact support.', 'ℹ️ මෙයින් සාමාජික වාර්තාවක් පමණක් එක් වේ. ලොගින් සාදන්නේ SmartBiz විසිනි — support අමතන්න.', 'ℹ️ இது ஊழியர் பதிவை மட்டுமே சேர்க்கும். உள்நுழைவை SmartBiz உருவாக்கும் — ஆதரவை அணுகவும்.')}</div>
              ))}
              <div className="mn-field">
                <label>{L('Avatar Color', 'Avatar වර්ණය', 'அவதார் நிறம்')}</label>
                <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:4}}>
                  {COLORS.map(c=>(
                    <button key={c} onClick={()=>setForm(f=>({...f,avatar_color:c}))}
                      style={{width:28,height:28,borderRadius:'50%',background:c,border:form.avatar_color===c?'3px solid #fff':'2px solid transparent',cursor:'pointer'}}/>
                  ))}
                </div>
              </div>
              <div className="mn-field mn-inline">
                <label>{L('Active', 'සක්‍රියයි', 'செயலில்')}</label>
                <button className={`mn-toggle ${form.active?'on':'off'}`} onClick={()=>setForm(f=>({...f,active:!f.active}))}><span className="mn-toggle-knob"/></button>
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={()=>setModal(null)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={save} disabled={saving}>{saving?L('Saving...', 'සුරකිමින්...', 'சேமிக்கிறது...'):modal==='add'?L('Add Staff', 'එක් කරන්න', 'சேர்'):L('Save Changes', 'වෙනස්කම් සුරකින්න', 'மாற்றங்களைச் சேமி')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {delConfirm && (
        <div className="mn-overlay" onClick={()=>setDelConfirm(null)}>
          <div className="mn-modal mn-modal-sm" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{L('🗑️ Remove Staff', '🗑️ සාමාජිකයා ඉවත් කරන්න', '🗑️ ஊழியரை நீக்கு')}</div>
              <button className="mn-modal-close" onClick={()=>setDelConfirm(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <p style={{color:'var(--t2)',fontSize:14,lineHeight:1.6}}>
                {L('Remove', 'ඉවත් කරන්නද:', 'நீக்கவா:')} <strong style={{color:'var(--text)'}}>{delConfirm.name}</strong> {L('from the system? This cannot be undone.', 'පද්ධතියෙන්? මෙය ආපසු හැරවිය නොහැක.', 'கணினியிலிருந்து? இதைத் திரும்பப் பெற முடியாது.')}
              </p>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={()=>setDelConfirm(null)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-danger" disabled={saving} onClick={()=>del(delConfirm)}>{saving?L('Removing...', 'ඉවත් කරමින්...', 'நீக்குகிறது...'):L('Yes, Remove', 'ඔව්, ඉවත් කරන්න', 'ஆம், நீக்கு')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
