// src/pages/CustomersPage.jsx
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import './CustomersPage.css'

const EMPTY = { name:'', phone:'', id_no:'', email:'', notes:'' }

export default function CustomersPage() {
  const { L } = useTr()
  const { tenant } = useStore()
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [modal,   setModal]   = useState(null)
  const [form,    setForm]    = useState(EMPTY)
  const [saving,  setSaving]  = useState(false)
  const [delConfirm, setDelConfirm] = useState(null)
  const [search,  setSearch]  = useState('')
  const [sortBy,  setSortBy]  = useState('spent')

  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase.from('customers').select('*').eq('tenant_id', tenant.id).order('total_spent', { ascending:false })
      if (error) throw error
      setCustomers(data || [])
    } catch(e) { toast.error(e.message) }
    finally    { setLoading(false) }
  }

  function openAdd() { setForm({ ...EMPTY }); setModal('add') }
  function openEdit(c) { setForm({ name:c.name, phone:c.phone||'', id_no:c.id_no||'', email:c.email||'', notes:c.notes||'' }); setModal(c) }

  async function save() {
    if (!form.name.trim()) { toast.error(L('Name required', 'නම අවශ්‍යයි', 'பெயர் தேவை')); return }
    setSaving(true)
    try {
      const payload = { ...form, name:form.name.trim(), tenant_id:tenant.id }
      const isEdit = modal && modal !== 'add'
      const { error } = isEdit ? await supabase.from('customers').update(payload).eq('id',modal.id) : await supabase.from('customers').insert(payload)
      if (error) throw error
      toast.success(isEdit?L('Customer updated!', 'ගනුදෙනුකරු යාවත්කාලීන කළා!', 'வாடிக்கையாளர் புதுப்பிக்கப்பட்டார்!'):L('Customer added!', 'ගනුදෙනුකරු එක් කළා!', 'வாடிக்கையாளர் சேர்க்கப்பட்டார்!')); setModal(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  async function adjustPoints(c, delta) {
    const newPoints = Math.max(0, c.loyalty_points + delta)
    try {
      await supabase.from('customers').update({ loyalty_points: newPoints }).eq('id', c.id)
      setCustomers(prev => prev.map(x => x.id === c.id ? { ...x, loyalty_points: newPoints } : x))
      toast.success(`${L('Points', 'ලකුණු', 'புள்ளிகள்')} ${delta>0?'+':''}${delta}`)
    } catch(e) { toast.error(e.message) }
  }

  async function del(c) {
    setSaving(true)
    try {
      const { error } = await supabase.from('customers').delete().eq('id', c.id)
      if (error) throw error
      toast.success(L('Customer deleted', 'ගනුදෙනුකරු මකා දැමුවා', 'வாடிக்கையாளர் நீக்கப்பட்டார்')); setDelConfirm(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  let filtered = customers.filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase()) || (c.phone||'').includes(search) || (c.id_no||'').toLowerCase().includes(search.toLowerCase()))
  filtered = [...filtered].sort((a,b) => sortBy==='spent' ? b.total_spent-a.total_spent : sortBy==='points' ? b.loyalty_points-a.loyalty_points : b.visit_count-a.visit_count)

  const totalCustomers = customers.length
  const totalPoints    = customers.reduce((s,c)=>s+c.loyalty_points,0)
  const totalSpent     = customers.reduce((s,c)=>s+Number(c.total_spent),0)
  const vipCount        = customers.filter(c=>c.total_spent >= 10000).length

  function tier(c) {
    if (c.total_spent >= 50000) return { label:L('Platinum', 'ප්ලැටිනම්', 'பிளாட்டினம்'), color:'#a78bfa' }
    if (c.total_spent >= 20000) return { label:L('Gold', 'රන්', 'தங்கம்'),     color:'#29b6f6' }
    if (c.total_spent >= 5000)  return { label:L('Silver', 'රිදී', 'வெள்ளி'),   color:'#94a3b8' }
    return { label:L('Bronze', 'ලෝකඩ', 'வெண்கலம்'), color:'#fb923c' }
  }

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{L('Loyalty & CRM', 'ලෝයල්ටි සහ CRM', 'லாயல்டி & CRM')} <small>{customers.length} {L('customers', 'ගනුදෙනුකරුවන්', 'வாடிக்கையாளர்கள்')}</small></div>
        <div style={{display:'flex',gap:8}}>
          <button className="btn" onClick={load} disabled={loading}>🔄</button>
          <button className="btn btn-primary" onClick={openAdd}>{L('＋ Add Customer', '＋ ගනුදෙනුකරුවෙක් එක් කරන්න', '＋ வாடிக்கையாளரைச் சேர்')}</button>
        </div>
      </div>

      <div className="mn-stats">
        <div className="mn-stat"><span className="mn-stat-val">{totalCustomers}</span><span className="mn-stat-lbl">{L('Customers', 'ගනුදෙනුකරුවන්', 'வாடிக்கையாளர்கள்')}</span></div>
        <div className="mn-stat amber"><span className="mn-stat-val">{vipCount}</span><span className="mn-stat-lbl">{L('VIP (10K+)', 'VIP (10K+)', 'VIP (10K+)')}</span></div>
        <div className="mn-stat blue"><span className="mn-stat-val">{totalPoints.toLocaleString()}</span><span className="mn-stat-lbl">{L('Total Points', 'මුළු ලකුණු', 'மொத்த புள்ளிகள்')}</span></div>
        <div className="mn-stat green"><span className="mn-stat-val">Rs.{totalSpent>=1000?(totalSpent/1000).toFixed(1)+'K':totalSpent.toFixed(0)}</span><span className="mn-stat-lbl">{L('Total Spend', 'මුළු වියදම', 'மொத்த செலவு')}</span></div>
      </div>

      <div className="sf-filters">
        <div className="mn-search-wrap" style={{flex:1,minWidth:180}}>
          <span className="mn-search-icon">🔍</span>
          <input className="mn-search" placeholder={L('Search customers...', 'ගනුදෙනුකරුවන් සොයන්න...', 'வாடிக்கையாளர்களைத் தேடு...')} value={search} onChange={e=>setSearch(e.target.value)} />
          {search && <button className="mn-search-clear" onClick={()=>setSearch('')}>✕</button>}
        </div>
        <div className="mn-filter-pills">
          <button className={`pill ${sortBy==='spent'?'active':''}`}  onClick={()=>setSortBy('spent')}>{L('💰 By Spend', '💰 වියදම අනුව', '💰 செலவு வரிசை')}</button>
          <button className={`pill ${sortBy==='points'?'active':''}`} onClick={()=>setSortBy('points')}>{L('⭐ By Points', '⭐ ලකුණු අනුව', '⭐ புள்ளி வரிசை')}</button>
          <button className={`pill ${sortBy==='visits'?'active':''}`} onClick={()=>setSortBy('visits')}>{L('🔁 By Visits', '🔁 පැමිණීම් අනුව', '🔁 வருகை வரிசை')}</button>
        </div>
      </div>

      {loading ? <div className="mn-loading">{L('Loading customers...', 'ගනුදෙනුකරුවන් load වෙමින්...', 'ஏற்றப்படுகிறது...')}</div> : filtered.length === 0 ? (
        <div className="mn-empty">
          <div style={{fontSize:48,marginBottom:12}}>🎁</div>
          <div className="mn-empty-title">{L('No customers yet', 'තවම ගනුදෙනුකරුවන් නැත', 'இன்னும் வாடிக்கையாளர்கள் இல்லை')}</div>
          <div className="mn-empty-sub">{L('Add your first customer to start building loyalty', 'ලෝයල්ටි ගොඩනගන්න පළමු ගනුදෙනුකරු එක් කරන්න', 'லாயல்டியை உருவாக்க முதல் வாடிக்கையாளரைச் சேர்க்கவும்')}</div>
          <button className="btn btn-primary" style={{marginTop:16}} onClick={openAdd}>{L('＋ Add Customer', '＋ ගනුදෙනුකරුවෙක් එක් කරන්න', '＋ வாடிக்கையாளரைச் சேர்')}</button>
        </div>
      ) : (
        <div className="cust-grid">
          {filtered.map(c => {
            const t = tier(c)
            return (
              <div key={c.id} className="cust-card">
                <div className="cust-head">
                  <div className="cust-avatar" style={{background:t.color}}>{c.name.charAt(0).toUpperCase()}</div>
                  <div className="cust-info">
                    <div className="cust-name">{c.name}</div>
                    <span className="cust-tier" style={{color:t.color,background:t.color+'22'}}>{t.label}</span>
                  </div>
                </div>
                <div className="cust-body">
                  {c.phone && <div className="sf-detail">📱 {c.phone}</div>}
                  {c.email && <div className="sf-detail">📧 {c.email}</div>}
                  <div className="cust-stat-row">
                    <div className="cust-stat"><span>{c.visit_count}</span><small>{L('Visits', 'පැමිණීම්', 'வருகைகள்')}</small></div>
                    <div className="cust-stat"><span>Rs.{Number(c.total_spent)>=1000?(c.total_spent/1000).toFixed(1)+'K':c.total_spent}</span><small>{L('Spent', 'වියදම', 'செலவு')}</small></div>
                    <div className="cust-stat"><span>{c.loyalty_points}</span><small>{L('Points', 'ලකුණු', 'புள்ளிகள்')}</small></div>
                  </div>
                  {c.notes && <div className="cust-notes">💬 {c.notes}</div>}
                </div>
                <div className="cust-points-row">
                  <button className="rm-status-btn" onClick={()=>adjustPoints(c,-10)}>{L('-10 pts', '-10 ලකුණු', '-10 புள்.')}</button>
                  <button className="rm-status-btn" onClick={()=>adjustPoints(c,10)}>{L('+10 pts', '+10 ලකුණු', '+10 புள்.')}</button>
                  <button className="rm-status-btn" onClick={()=>adjustPoints(c,50)}>{L('+50 pts', '+50 ලකුණු', '+50 புள்.')}</button>
                </div>
                <div className="sf-card-foot">
                  <button className="mn-act-btn edit" onClick={()=>openEdit(c)}>{L('✏️ Edit', '✏️ සංස්කරණය', '✏️ திருத்து')}</button>
                  <button className="mn-act-btn del"  onClick={()=>setDelConfirm(c)}>🗑</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modal && (
        <div className="mn-overlay" onClick={()=>setModal(null)}>
          <div className="mn-modal" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{modal==='add'?L('＋ Add Customer', '＋ ගනුදෙනුකරුවෙක් එක් කරන්න', '＋ வாடிக்கையாளரைச் சேர்'):L('✏️ Edit Customer', '✏️ ගනුදෙනුකරු සංස්කරණය', '✏️ வாடிக்கையாளர் திருத்தம்')}</div>
              <button className="mn-modal-close" onClick={()=>setModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="mn-field"><label>{L('Name *', 'නම *', 'பெயர் *')}</label><input className="mn-input" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} autoFocus /></div>
              <div className="mn-field-row">
                <div className="mn-field"><label>{L('Phone', 'දුරකථන', 'தொலைபேசி')}</label><input className="mn-input" value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))} /></div>
                <div className="mn-field"><label>NIC / Passport</label><input className="mn-input" value={form.id_no} onChange={e=>setForm(f=>({...f,id_no:e.target.value}))} /></div>
<div className="mn-field"><label>{L('Email', 'විද්‍යුත් තැපෑල', 'மின்னஞ்சல்')}</label><input className="mn-input" type="email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} /></div>
              </div>
              <div className="mn-field"><label>{L('Notes', 'සටහන්', 'குறிப்புகள்')}</label><textarea className="mn-input mn-textarea" rows={2} value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))} /></div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={()=>setModal(null)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={save} disabled={saving}>{saving?L('Saving...', 'සුරකිමින්...', 'சேமிக்கிறது...'):modal==='add'?L('Add Customer', 'එක් කරන්න', 'சேர்'):L('Save', 'සුරකින්න', 'சேமி')}</button>
            </div>
          </div>
        </div>
      )}

      {delConfirm && (
        <div className="mn-overlay" onClick={()=>setDelConfirm(null)}>
          <div className="mn-modal mn-modal-sm" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head"><div className="mn-modal-title">{L('🗑️ Delete Customer', '🗑️ ගනුදෙනුකරු මකන්න', '🗑️ வாடிக்கையாளரை நீக்கு')}</div><button className="mn-modal-close" onClick={()=>setDelConfirm(null)}>✕</button></div>
            <div className="mn-modal-body"><p style={{color:'var(--t2)',fontSize:14}}>{L('Delete', 'මකන්නද:', 'நீக்கவா:')} <strong style={{color:'var(--text)'}}>{delConfirm.name}</strong>?</p></div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={()=>setDelConfirm(null)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-danger" disabled={saving} onClick={()=>del(delConfirm)}>{saving?L('Deleting...', 'මකමින්...', 'நீக்குகிறது...'):L('Yes, Delete', 'ඔව්, මකන්න', 'ஆம், நீக்கு')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
