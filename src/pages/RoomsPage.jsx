// src/pages/RoomsPage.jsx
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import './RoomsPage.css'

const TYPES   = ['standard','deluxe','suite','penthouse']
const STATUSES= ['available','occupied','reserved','maintenance','cleaning']
const STATUS_COLOR = { available:'green', occupied:'red', reserved:'amber', maintenance:'red', cleaning:'blue' }
const EMPTY = { number:'', type:'standard', floor:1, capacity:2, rate_per_night:0, status:'available', amenities:[] }
const AMENITY_LIST = ['WiFi','AC','TV','Mini Bar','Jacuzzi','Sea View','Balcony','Kitchen','Safe','Bathtub']

export default function RoomsPage() {
  const { L } = useTr()
  const { tenant } = useStore()
  const ST = { available: L('Available', 'නිදහස්', 'கிடைக்கும்'), occupied: L('Occupied', 'භාවිතයේ', 'பயன்பாட்டில்'), reserved: L('Reserved', 'වෙන්කර ඇත', 'முன்பதிவு'), maintenance: L('Maintenance', 'නඩත්තුව', 'பராமரிப்பு'), cleaning: L('Cleaning', 'පිරිසිදු කරමින්', 'சுத்தம் செய்கிறது') }
  const TY = { standard: L('Standard', 'සාමාන්‍ය', 'நிலையான'), deluxe: L('Deluxe', 'ඩීලක්ස්', 'டீலக்ஸ்'), suite: L('Suite', 'සූට්', 'சூட்'), penthouse: L('Penthouse', 'පෙන්ට්හවුස්', 'பென்ட்ஹவுஸ்') }
  const AM = { 'WiFi': 'WiFi', 'AC': L('AC', 'වායු සමීකරණය', 'ஏசி'), 'TV': 'TV', 'Mini Bar': L('Mini Bar', 'මිනි බාර්', 'மினி பார்'), 'Jacuzzi': L('Jacuzzi', 'ජකූසි', 'ஜகுஸி'), 'Sea View': L('Sea View', 'මුහුද පෙනුම', 'கடல் காட்சி'), 'Balcony': L('Balcony', 'බැල්කනිය', 'பால்கனி'), 'Kitchen': L('Kitchen', 'මුළුතැන්ගෙය', 'சமையலறை'), 'Safe': L('Safe', 'සේෆ් එක', 'பாதுகாப்புப் பெட்டி'), 'Bathtub': L('Bathtub', 'නාන ටබ් එක', 'குளியல் தொட்டி') }
  const stL = s => ST[s] || s
  const tyL = t => TY[t] || t
  const amL = a => AM[a] || a
  const [rooms,   setRooms]   = useState([])
  const [loading, setLoading] = useState(true)
  const [modal,   setModal]   = useState(null)
  const [form,    setForm]    = useState(EMPTY)
  const [saving,  setSaving]  = useState(false)
  const [delConfirm, setDelConfirm] = useState(null)
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterType,   setFilterType]   = useState('all')

  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase.from('rooms').select('*').eq('tenant_id', tenant.id).order('floor').order('number')
      if (error) throw error
      setRooms(data || [])
    } catch(e) { toast.error(e.message) }
    finally    { setLoading(false) }
  }

  function openAdd() { setForm({ ...EMPTY }); setModal('add') }
  function openEdit(r) {
    setForm({ number:r.number, type:r.type, floor:r.floor, capacity:r.capacity,
      rate_per_night:r.rate_per_night, status:r.status, amenities:r.amenities||[] })
    setModal(r)
  }

  async function save() {
    if (!form.number.trim()) { toast.error(L('Room number required', 'කාමර අංකය අවශ්‍යයි', 'அறை எண் தேவை')); return }
    setSaving(true)
    try {
      const payload = { ...form, number:form.number.trim(), floor:Number(form.floor), capacity:Number(form.capacity), rate_per_night:Number(form.rate_per_night), tenant_id:tenant.id }
      const isEdit = modal && modal !== 'add'
      const { error } = isEdit ? await supabase.from('rooms').update(payload).eq('id',modal.id) : await supabase.from('rooms').insert(payload)
      if (error) throw error
      toast.success(isEdit?L('Room updated!', 'කාමරය යාවත්කාලීන කළා!', 'அறை புதுப்பிக்கப்பட்டது!'):L('Room added!', 'කාමරය එක් කළා!', 'அறை சேர்க்கப்பட்டது!')); setModal(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  async function changeStatus(room, status) {
    try {
      await supabase.from('rooms').update({ status }).eq('id', room.id)
      setRooms(prev => prev.map(r => r.id === room.id ? { ...r, status } : r))
      toast.success(`${L('Room', 'කාමරය', 'அறை')} ${room.number} → ${stL(status)}`)
    } catch(e) { toast.error(e.message) }
  }

  async function del(r) {
    setSaving(true)
    try {
      const { error } = await supabase.from('rooms').delete().eq('id', r.id)
      if (error) throw error
      toast.success(L('Room deleted', 'කාමරය මකා දැමුවා', 'அறை நீக்கப்பட்டது')); setDelConfirm(null); await load()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  const filtered = rooms.filter(r => {
    const ms = filterStatus === 'all' || r.status === filterStatus
    const mt = filterType   === 'all' || r.type   === filterType
    return ms && mt
  })

  const stats = STATUSES.reduce((a,s) => ({ ...a, [s]: rooms.filter(r=>r.status===s).length }), {})

  function toggleAmenity(a) {
    setForm(f => ({ ...f, amenities: f.amenities.includes(a) ? f.amenities.filter(x=>x!==a) : [...f.amenities, a] }))
  }

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{L('Rooms', 'කාමර', 'அறைகள்')} <small>{rooms.length} {L('rooms', 'කාමර', 'அறைகள்')}</small></div>
        <div style={{display:'flex',gap:8}}>
          <button className="btn" onClick={load} disabled={loading}>🔄</button>
          <button className="btn btn-primary" onClick={openAdd}>{L('＋ Add Room', '＋ කාමරයක් එක් කරන්න', '＋ அறையைச் சேர்')}</button>
        </div>
      </div>

      {/* Stats */}
      <div className="rm-stats">
        {STATUSES.map(s => (
          <div key={s} className={`rm-stat ${STATUS_COLOR[s]}`} onClick={()=>setFilterStatus(s===filterStatus?'all':s)} style={{cursor:'pointer'}}>
            <span className="rm-stat-val">{stats[s]||0}</span>
            <span className="rm-stat-lbl">{stL(s)}</span>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="sf-filters">
        <div className="mn-filter-pills">
          <button className={`pill ${filterStatus==='all'?'active':''}`} onClick={()=>setFilterStatus('all')}>{L('All Status', 'සියලු තත්ත්ව', 'அனைத்து நிலைகள்')}</button>
          {STATUSES.map(s=><button key={s} className={`pill ${filterStatus===s?'active':''}`} onClick={()=>setFilterStatus(s)}>{stL(s)}</button>)}
        </div>
        <select className="mn-select" value={filterType} onChange={e=>setFilterType(e.target.value)}>
          <option value="all">{L('All Types', 'සියලු වර්ග', 'அனைத்து வகைகள்')}</option>
          {TYPES.map(t=><option key={t} value={t}>{tyL(t)}</option>)}
        </select>
      </div>

      {/* Grid */}
      {loading ? <div className="mn-loading">{L('Loading rooms...', 'කාමර load වෙමින්...', 'ஏற்றப்படுகிறது...')}</div> : filtered.length === 0 ? (
        <div className="mn-empty">
          <div style={{fontSize:48,marginBottom:12}}>🛏️</div>
          <div className="mn-empty-title">{L('No rooms found', 'කාමර හමු නොවීය', 'அறைகள் இல்லை')}</div>
          <div className="mn-empty-sub">{L('Add your first room', 'පළමු කාමරය එක් කරන්න', 'முதல் அறையைச் சேர்க்கவும்')}</div>
          <button className="btn btn-primary" style={{marginTop:16}} onClick={openAdd}>{L('＋ Add Room', '＋ කාමරයක් එක් කරන්න', '＋ அறையைச் சேர்')}</button>
        </div>
      ) : (
        <div className="rm-grid">
          {filtered.map(r => (
            <div key={r.id} className={`rm-card status-${r.status}`}>
              <div className="rm-card-head">
                <div className="rm-number">🛏 {r.number}</div>
                <span className={`inv-status-pill ${STATUS_COLOR[r.status]}`}>{stL(r.status)}</span>
              </div>
              <div className="rm-card-body">
                <div className="rm-type">{tyL(r.type)} · {L('Floor', 'මහල', 'தளம்')} {r.floor} · {r.capacity} {L('guests', 'අමුත්තන්', 'விருந்தினர்')}</div>
                <div className="rm-rate">Rs. {Number(r.rate_per_night).toLocaleString()} / {L('night', 'රාත්‍රියකට', 'இரவு')}</div>
                {r.amenities?.length > 0 && (
                  <div className="rm-amenities">
                    {r.amenities.slice(0,4).map(a=><span key={a} className="rm-amenity">{amL(a)}</span>)}
                    {r.amenities.length > 4 && <span className="rm-amenity">+{r.amenities.length-4}</span>}
                  </div>
                )}
              </div>
              <div className="rm-status-btns">
                {STATUSES.filter(s=>s!==r.status).map(s=>(
                  <button key={s} className="rm-status-btn" onClick={()=>changeStatus(r,s)}>{stL(s)}</button>
                ))}
              </div>
              <div className="sf-card-foot">
                <button className="mn-act-btn edit" onClick={()=>openEdit(r)}>{L('✏️ Edit', '✏️ සංස්කරණය', '✏️ திருத்து')}</button>
                <button className="mn-act-btn del"  onClick={()=>setDelConfirm(r)}>🗑</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {modal && (
        <div className="mn-overlay" onClick={()=>setModal(null)}>
          <div className="mn-modal mn-modal-lg" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{modal==='add'?L('＋ Add Room', '＋ කාමරයක් එක් කරන්න', '＋ அறையைச் சேர்'):L('✏️ Edit Room', '✏️ කාමරය සංස්කරණය', '✏️ அறை திருத்தம்')}</div>
              <button className="mn-modal-close" onClick={()=>setModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="mn-modal-grid">
                <div>
                  <div className="mn-field">
                    <label>{L('Room Number *', 'කාමර අංකය *', 'அறை எண் *')}</label>
                    <input className="mn-input" placeholder={L('e.g. 101, A2', 'උදා: 101, A2', 'எ.கா. 101, A2')} value={form.number} onChange={e=>setForm(f=>({...f,number:e.target.value}))} autoFocus />
                  </div>
                  <div className="mn-field-row">
                    <div className="mn-field">
                      <label>{L('Type', 'වර්ගය', 'வகை')}</label>
                      <select className="mn-input" value={form.type} onChange={e=>setForm(f=>({...f,type:e.target.value}))}>
                        {TYPES.map(t=><option key={t} value={t}>{tyL(t)}</option>)}
                      </select>
                    </div>
                    <div className="mn-field">
                      <label>{L('Status', 'තත්ත්වය', 'நிலை')}</label>
                      <select className="mn-input" value={form.status} onChange={e=>setForm(f=>({...f,status:e.target.value}))}>
                        {STATUSES.filter(s=>s!=='occupied'||form.status==='occupied').map(s=><option key={s} value={s}>{stL(s)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="mn-field-row">
                    <div className="mn-field">
                      <label>{L('Floor', 'මහල', 'தளம்')}</label>
                      <input className="mn-input" type="number" min="1" value={form.floor} onChange={e=>setForm(f=>({...f,floor:e.target.value}))} />
                    </div>
                    <div className="mn-field">
                      <label>{L('Capacity', 'ධාරිතාව', 'கொள்ளளவு')}</label>
                      <input className="mn-input" type="number" min="1" value={form.capacity} onChange={e=>setForm(f=>({...f,capacity:e.target.value}))} />
                    </div>
                  </div>
                  <div className="mn-field">
                    <label>{L('Rate per Night (LKR)', 'රාත්‍රියකට ගාස්තුව (LKR)', 'இரவுக் கட்டணம் (LKR)')}</label>
                    <input className="mn-input" type="number" min="0" value={form.rate_per_night} onChange={e=>setForm(f=>({...f,rate_per_night:e.target.value}))} />
                  </div>
                </div>
                <div>
                  <div className="mn-field">
                    <label>{L('Amenities', 'පහසුකම්', 'வசதிகள்')}</label>
                    <div className="rm-amenity-grid">
                      {AMENITY_LIST.map(a=>(
                        <button key={a} className={`rm-amenity-btn ${form.amenities.includes(a)?'selected':''}`} onClick={()=>toggleAmenity(a)}>{amL(a)}</button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={()=>setModal(null)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={save} disabled={saving}>{saving?L('Saving...', 'සුරකිමින්...', 'சேமிக்கிறது...'):modal==='add'?L('Add Room', 'කාමරය එක් කරන්න', 'அறையைச் சேர்'):L('Save', 'සුරකින්න', 'சேமி')}</button>
            </div>
          </div>
        </div>
      )}

      {delConfirm && (
        <div className="mn-overlay" onClick={()=>setDelConfirm(null)}>
          <div className="mn-modal mn-modal-sm" onClick={e=>e.stopPropagation()}>
            <div className="mn-modal-head"><div className="mn-modal-title">{L('🗑️ Delete Room', '🗑️ කාමරය මකන්න', '🗑️ அறையை நீக்கு')}</div><button className="mn-modal-close" onClick={()=>setDelConfirm(null)}>✕</button></div>
            <div className="mn-modal-body"><p style={{color:'var(--t2)',fontSize:14,lineHeight:1.6}}>{L('Delete room', 'කාමරය මකන්නද:', 'அறையை நீக்கவா:')} <strong style={{color:'var(--text)'}}>{delConfirm.number}</strong>? {L('This cannot be undone.', 'මෙය ආපසු හැරවිය නොහැක.', 'இதைத் திரும்பப் பெற முடியாது.')}</p></div>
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
