// src/pages/VoidsPage.jsx
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import './VoidsPage.css'

export default function VoidsPage() {
  const { L } = useTr()
  const { tenant, staff } = useStore()
  const [voids,   setVoids]   = useState([])
  const [orders,  setOrders]  = useState([])
  const [loading, setLoading] = useState(true)
  const [modal,   setModal]   = useState(false)
  const [form,    setForm]    = useState({ order_id:'', type:'item_void', reason:'', amount:'' })
  const [orderItems, setOrderItems] = useState([])
  const [selectedItem, setSelectedItem] = useState('')
  const [saving,  setSaving]  = useState(false)
  const [filterType, setFilterType] = useState('all')
  const [search,  setSearch]  = useState('')

  useEffect(() => { if (tenant?.id) loadAll() }, [tenant?.id])

  async function loadAll() {
    setLoading(true)
    try {
      const [voidRes, orderRes] = await Promise.all([
        supabase.from('voids')
          .select('*, orders(order_number), order_items(name,price), staff!voids_approved_by_fkey(name), staff!voids_created_by_fkey(name)')
          .eq('tenant_id', tenant.id).order('created_at', { ascending: false }),
        supabase.from('orders').select('id,order_number,status,total').eq('tenant_id', tenant.id)
          .in('status', ['pending','confirmed','preparing','ready','served']).order('created_at', { ascending: false }).limit(50),
      ])
      if (voidRes.error)  throw voidRes.error
      if (orderRes.error) throw orderRes.error
      setVoids(voidRes.data  || [])
      setOrders(orderRes.data || [])
    } catch(e) { toast.error(e.message) }
    finally    { setLoading(false) }
  }

  async function loadOrderItems(orderId) {
    if (!orderId) { setOrderItems([]); return }
    const { data } = await supabase.from('order_items').select('*').eq('order_id', orderId).neq('status','cancelled')
    setOrderItems(data || [])
  }

  async function save() {
    if (!form.order_id)    { toast.error(L('Select an order', 'ඇණවුමක් තෝරන්න', 'ஆர்டரைத் தேர்ந்தெடுக்கவும்')); return }
    if (!form.reason.trim()) { toast.error(L('Reason is required', 'හේතුව අවශ්‍යයි', 'காரணம் தேவை')); return }
    if (form.type === 'item_void' && !selectedItem) { toast.error(L('Select an item to void', 'අවලංගු කරන අයිතමය තෝරන්න', 'ரத்து செய்யும் பொருளைத் தேர்ந்தெடுக்கவும்')); return }
    if (form.type === 'refund' && (!form.amount || isNaN(Number(form.amount)))) { toast.error(L('Enter refund amount', 'ආපසු ගෙවන මුදල ඇතුළත් කරන්න', 'திருப்பும் தொகையை உள்ளிடவும்')); return }

    const canApprove = ['owner','manager'].includes(staff?.role)
    if (!canApprove) { toast.error(L('Only managers and owners can approve voids', 'අවලංගු කිරීම් අනුමත කළ හැක්කේ කළමනාකරුට සහ හිමිකරුට පමණි', 'மேலாளர் மற்றும் உரிமையாளர் மட்டுமே அனுமதிக்க முடியும்')); return }

    setSaving(true)
    try {
      const voidItem = orderItems.find(i => i.id === selectedItem)

      // Insert void record
      const { error: voidErr } = await supabase.from('voids').insert({
        tenant_id:     tenant.id,
        order_id:      form.order_id,
        order_item_id: form.type === 'item_void' ? selectedItem : null,
        type:          form.type,
        reason:        form.reason.trim(),
        amount:        form.type === 'refund' ? Number(form.amount) : (voidItem?.price || 0),
        approved_by:   staff.id,
        created_by:    staff.id,
      })
      if (voidErr) throw voidErr

      // Update item status if item void
      if (form.type === 'item_void' && selectedItem) {
        await supabase.from('order_items').update({ status: 'cancelled' }).eq('id', selectedItem)
      }

      // Cancel order if order void
      if (form.type === 'order_void') {
        await supabase.from('orders').update({ status: 'cancelled' }).eq('id', form.order_id)
        await supabase.from('order_items').update({ status: 'cancelled' }).eq('order_id', form.order_id)
      }

      toast.success(L('Void recorded successfully', 'අවලංගු කිරීම සටහන් කළා', 'ரத்து பதிவு செய்யப்பட்டது'))
      setModal(false)
      setForm({ order_id:'', type:'item_void', reason:'', amount:'' })
      setSelectedItem(''); setOrderItems([])
      await loadAll()
    } catch(e) { toast.error(e.message) }
    finally    { setSaving(false) }
  }

  const filtered = voids.filter(v => {
    const mt = filterType === 'all' || v.type === filterType
    const ms = !search || (v.orders?.order_number||'').includes(search) || (v.reason||'').toLowerCase().includes(search.toLowerCase())
    return mt && ms
  })

  const TYPE_LABEL = { item_void:L('Item Void', 'අයිතම අවලංගුව', 'பொருள் ரத்து'), order_void:L('Order Void', 'ඇණවුම් අවලංගුව', 'ஆர்டர் ரத்து'), refund:L('Refund', 'ආපසු ගෙවීම', 'பணத்திருப்பம்') }
  const TYPE_COLOR = { item_void:'amber', order_void:'red', refund:'blue' }

  const canCreate = ['owner','manager'].includes(staff?.role)

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{L('Void & Refunds', 'අවලංගු සහ ආපසු ගෙවීම්', 'ரத்து & பணத்திருப்பம்')} <small>{voids.length} {L('records', 'වාර්තා', 'பதிவுகள்')}</small></div>
        <div style={{ display:'flex', gap:8 }}>
          <button className="btn" onClick={loadAll} disabled={loading}>🔄</button>
          {canCreate && <button className="btn btn-primary" onClick={() => setModal(true)}>{L('＋ New Void / Refund', '＋ නව අවලංගු / ආපසු ගෙවීම', '＋ புதிய ரத்து / திருப்பம்')}</button>}
        </div>
      </div>

      {!canCreate && (
        <div className="inv-alert" style={{ margin:'16px 24px', cursor:'default' }}>{L('⚠️ Only managers and owners can create voids. Contact your manager.', '⚠️ අවලංගු කිරීම් කළ හැක්කේ කළමනාකරුට සහ හිමිකරුට පමණි. ඔබේ කළමනාකරු අමතන්න.', '⚠️ மேலாளர் மற்றும் உரிமையாளர் மட்டுமே ரத்து செய்ய முடியும். உங்கள் மேலாளரை அணுகவும்.')}</div>
      )}

      <div className="sf-filters">
        <div className="mn-search-wrap" style={{ flex:1, minWidth:180 }}>
          <span className="mn-search-icon">🔍</span>
          <input className="mn-search" placeholder={L('Search order #, reason...', 'ඇණවුම් #, හේතුව සොයන්න...', 'ஆர்டர் #, காரணம் தேடு...')} value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="mn-search-clear" onClick={() => setSearch('')}>✕</button>}
        </div>
        <div className="mn-filter-pills">
          <button className={`pill ${filterType==='all'?'active':''}`}        onClick={() => setFilterType('all')}>{L('All', 'සියල්ල', 'அனைத்தும்')}</button>
          <button className={`pill ${filterType==='item_void'?'active':''}`}  onClick={() => setFilterType('item_void')}>{L('Item Void', 'අයිතම අවලංගුව', 'பொருள் ரத்து')}</button>
          <button className={`pill ${filterType==='order_void'?'active':''}`} onClick={() => setFilterType('order_void')}>{L('Order Void', 'ඇණවුම් අවලංගුව', 'ஆர்டர் ரத்து')}</button>
          <button className={`pill ${filterType==='refund'?'active':''}`}     onClick={() => setFilterType('refund')}>{L('Refund', 'ආපසු ගෙවීම', 'பணத்திருப்பம்')}</button>
        </div>
      </div>

      {loading ? <div className="mn-loading">{L('Loading records...', 'වාර්තා load වෙමින්...', 'ஏற்றப்படுகிறது...')}</div> : filtered.length === 0 ? (
        <div className="mn-empty">
          <div style={{ fontSize:48, marginBottom:12 }}>↩️</div>
          <div className="mn-empty-title">{L('No void records', 'අවලංගු වාර්තා නැත', 'ரத்து பதிவுகள் இல்லை')}</div>
          <div className="mn-empty-sub">{L('Void and refund records will appear here', 'අවලංගු සහ ආපසු ගෙවීම් වාර්තා මෙහි පෙන්වයි', 'ரத்து மற்றும் பணத்திருப்பப் பதிவுகள் இங்கே தோன்றும்')}</div>
        </div>
      ) : (
        <div className="void-list">
          {filtered.map(v => (
            <div key={v.id} className="void-card">
              <div className="void-card-left">
                <span className={`inv-status-pill ${TYPE_COLOR[v.type]}`}>{TYPE_LABEL[v.type]}</span>
                <div className="void-order">{L('Order', 'ඇණවුම', 'ஆர்டர்')} {v.orders?.order_number || '—'}</div>
                {v.order_items && <div className="void-item">{L('Item', 'අයිතමය', 'பொருள்')}: {v.order_items.name}</div>}
                <div className="void-reason">{L('Reason', 'හේතුව', 'காரணம்')}: {v.reason}</div>
              </div>
              <div className="void-card-right">
                <div className="void-amount">Rs. {Number(v.amount).toLocaleString()}</div>
                <div className="void-date">{new Date(v.created_at).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</div>
                <div className="void-staff">{L('Approved by', 'අනුමත කළේ', 'அனுமதித்தவர்')}: {v.staff?.name || '—'}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <div className="mn-overlay" onClick={() => setModal(false)}>
          <div className="mn-modal mn-modal-lg" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{L('↩️ New Void / Refund', '↩️ නව අවලංගු / ආපසු ගෙවීම', '↩️ புதிய ரத்து / திருப்பம்')}</div>
              <button className="mn-modal-close" onClick={() => setModal(false)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="mn-field">
                <label>{L('Type', 'වර්ගය', 'வகை')}</label>
                <div style={{ display:'flex', gap:8 }}>
                  {[{id:'item_void',label:L('Item Void', 'අයිතම අවලංගුව', 'பொருள் ரத்து')},{id:'order_void',label:L('Order Void', 'ඇණවුම් අවලංගුව', 'ஆர்டர் ரத்து')},{id:'refund',label:L('Refund', 'ආපසු ගෙවීම', 'பணத்திருப்பம்')}].map(t => (
                    <button key={t.id} className={`rm-amenity-btn ${form.type===t.id?'selected':''}`} style={{ flex:1, textAlign:'center' }}
                      onClick={() => setForm(f => ({ ...f, type: t.id }))}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mn-field">
                <label>{L('Order *', 'ඇණවුම *', 'ஆர்டர் *')}</label>
                <select className="mn-input" value={form.order_id} onChange={e => { setForm(f => ({ ...f, order_id: e.target.value })); loadOrderItems(e.target.value); setSelectedItem('') }}>
                  <option value="">{L('Select active order', 'සක්‍රීය ඇණවුමක් තෝරන්න', 'செயலில் உள்ள ஆர்டரைத் தேர்ந்தெடு')}</option>
                  {orders.map(o => <option key={o.id} value={o.id}>{o.order_number} — Rs.{o.total} ({o.status})</option>)}
                </select>
              </div>

              {form.type === 'item_void' && orderItems.length > 0 && (
                <div className="mn-field">
                  <label>{L('Item to Void *', 'අවලංගු කරන අයිතමය *', 'ரத்து செய்யும் பொருள் *')}</label>
                  <select className="mn-input" value={selectedItem} onChange={e => setSelectedItem(e.target.value)}>
                    <option value="">{L('Select item', 'අයිතමය තෝරන්න', 'பொருளைத் தேர்ந்தெடு')}</option>
                    {orderItems.map(i => <option key={i.id} value={i.id}>{i.name} × {i.quantity} — Rs.{i.price}</option>)}
                  </select>
                </div>
              )}

              {form.type === 'refund' && (
                <div className="mn-field">
                  <label>{L('Refund Amount (LKR) *', 'ආපසු ගෙවන මුදල (LKR) *', 'திருப்பும் தொகை (LKR) *')}</label>
                  <input className="mn-input" type="number" min="0" step="0.01" placeholder="0.00" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
                </div>
              )}

              <div className="mn-field">
                <label>{L('Reason *', 'හේතුව *', 'காரணம் *')}</label>
                <textarea className="mn-input mn-textarea" rows={3} placeholder={L('Reason for void/refund (required)...', 'අවලංගු/ආපසු ගෙවීමේ හේතුව (අවශ්‍යයි)...', 'ரத்து/திருப்பத்திற்கான காரணம் (தேவை)...')} value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
              </div>

              <div className="inv-calc-box">
                <span>{L('⚠️ This action will be logged and cannot be undone', '⚠️ මෙය ලොග් වන අතර ආපසු හැරවිය නොහැක', '⚠️ இது பதிவு செய்யப்படும்; திரும்பப் பெற முடியாது')}</span>
                <span style={{ color:'var(--red)', fontWeight:700 }}>{L('Requires Manager/Owner', 'කළමනාකරු/හිමිකරු අවශ්‍යයි', 'மேலாளர்/உரிமையாளர் தேவை')}</span>
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setModal(false)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-danger" onClick={save} disabled={saving}>{saving ? L('Processing...', 'සකසමින්...', 'செயலாக்குகிறது...') : L('Confirm Void/Refund', 'තහවුරු කරන්න', 'உறுதிப்படுத்து')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
