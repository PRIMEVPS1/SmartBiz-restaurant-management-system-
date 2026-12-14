// src/pages/CashDrawerPage.jsx
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { useTr } from '../lib/tr'
import './CashDrawerPage.css'

export default function CashDrawerPage() {
  const { L } = useTr()
  const { tenant, staff } = useStore()
  const [shifts,     setShifts]     = useState([])
  const [activeShift,setActiveShift]= useState(null)
  const [movements,  setMovements]  = useState([])
  const [loading,    setLoading]    = useState(true)
  const [openModal,  setOpenModal]  = useState(false)
  const [closeModal, setCloseModal] = useState(false)
  const [moveModal,  setMoveModal]  = useState(false)
  const [openFloat,  setOpenFloat]  = useState('')
  const [closeCash,  setCloseCash]  = useState('')
  const [moveForm,   setMoveForm]   = useState({ type:'in', amount:'', reason:'' })
  const [saving,     setSaving]     = useState(false)

  useEffect(() => { if (tenant?.id) loadAll() }, [tenant?.id])

  async function loadAll() {
    setLoading(true)
    try {
      const [shiftRes, moveRes] = await Promise.all([
        supabase.from('cash_shifts').select('*, staff(name)').eq('tenant_id', tenant.id).order('opened_at', { ascending: false }).limit(20),
        supabase.from('cash_movements').select('*, staff(name)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(100),
      ])
      if (shiftRes.error) throw shiftRes.error
      setShifts(shiftRes.data || [])
      setMovements(moveRes.data || [])
      const active = (shiftRes.data || []).find(s => s.status === 'open')
      setActiveShift(active || null)
    } catch(e) { toast.error(e.message) }
    finally    { setLoading(false) }
  }

  async function openShift() {
    if (!openFloat || isNaN(Number(openFloat))) { toast.error(L('Enter opening float', 'ආරම්භක මුදල ඇතුළත් කරන්න', 'தொடக்கத் தொகையை உள்ளிடவும்')); return }
    setSaving(true)
    try {
      const { data, error } = await supabase.from('cash_shifts').insert({
        tenant_id: tenant.id, staff_id: staff.id,
        opening_float: Number(openFloat), status: 'open',
      }).select().single()
      if (error) throw error
      await supabase.from('cash_movements').insert({
        tenant_id: tenant.id, shift_id: data.id, type: 'in',
        amount: Number(openFloat), reason: 'Opening float', staff_id: staff.id,
      })
      toast.success(L('Shift opened!', 'මාරුව විවෘත කළා!', 'ஷிப்ட் திறக்கப்பட்டது!')); setOpenModal(false); setOpenFloat(''); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  async function closeShift() {
    if (!closeCash || isNaN(Number(closeCash))) { toast.error(L('Enter closing cash', 'වසන මුදල ඇතුළත් කරන්න', 'இறுதிப் பணத்தை உள்ளிடவும்')); return }
    if (!activeShift) return
    setSaving(true)
    try {
      // Calculate expected: opening_float + all sales - all payouts
      const shiftMoves = movements.filter(m => m.shift_id === activeShift.id)
      const expected = shiftMoves.reduce((s, m) => s + (['in','sale'].includes(m.type) ? Number(m.amount) : -Number(m.amount)), 0)
      const variance = Number(closeCash) - expected

      const { error } = await supabase.from('cash_shifts').update({
        status: 'closed', closed_at: new Date().toISOString(),
        closing_cash: Number(closeCash), expected_cash: expected, variance,
      }).eq('id', activeShift.id)
      if (error) throw error
      toast.success(`${L('Shift closed. Variance:', 'මාරුව වසා දැමුවා. වෙනස:', 'ஷிப்ட் மூடப்பட்டது. வேறுபாடு:')} Rs.${variance.toFixed(2)}`); setCloseModal(false); setCloseCash(''); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  async function addMovement() {
    if (!activeShift) { toast.error(L('No active shift', 'ක්‍රියාත්මක මාරුවක් නැත', 'செயலில் ஷிப்ட் இல்லை')); return }
    if (!moveForm.amount || isNaN(Number(moveForm.amount))) { toast.error(L('Enter amount', 'මුදල ඇතුළත් කරන්න', 'தொகையை உள்ளிடவும்')); return }
    if (!moveForm.reason.trim()) { toast.error(L('Enter reason', 'හේතුව ඇතුළත් කරන්න', 'காரணத்தை உள்ளிடவும்')); return }
    setSaving(true)
    try {
      const { error } = await supabase.from('cash_movements').insert({
        tenant_id: tenant.id, shift_id: activeShift.id,
        type: moveForm.type, amount: Number(moveForm.amount),
        reason: moveForm.reason.trim(), staff_id: staff.id,
      })
      if (error) throw error
      toast.success(L('Movement recorded!', 'චලනය සටහන් කළා!', 'பதிவு செய்யப்பட்டது!')); setMoveModal(false); setMoveForm({ type:'in', amount:'', reason:'' }); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  const activeMovements = movements.filter(m => m.shift_id === activeShift?.id)
  const currentBalance  = activeMovements.reduce((s, m) => s + (['in','sale'].includes(m.type) ? Number(m.amount) : -Number(m.amount)), 0)

  function fmtTime(d) { return d ? new Date(d).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}) : '—' }

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{L('Cash Drawer', 'මුදල් ලාච්චුව', 'பணப்பெட்டி')}</div>
        <div style={{ display:'flex', gap:8 }}>
          <button className="btn" onClick={loadAll} disabled={loading}>🔄</button>
          {!activeShift
            ? <button className="btn btn-primary" onClick={() => setOpenModal(true)}>{L('🔓 Open Shift', '🔓 මාරුව විවෘත කරන්න', '🔓 ஷிப்ட் திற')}</button>
            : <>
                <button className="btn" onClick={() => setMoveModal(true)}>{L('± Movement', '± මුදල් චලනය', '± பண இயக்கம்')}</button>
                <button className="btn btn-danger" onClick={() => setCloseModal(true)}>{L('🔒 Close Shift', '🔒 මාරුව වසන්න', '🔒 ஷிப்ட் மூடு')}</button>
              </>
          }
        </div>
      </div>

      {/* Active shift banner */}
      {activeShift ? (
        <div className="cash-active-banner">
          <div className="cash-active-info">
            <span className="cash-active-dot">●</span>
            <span>{L('Shift Active — Opened by', 'මාරුව ක්‍රියාත්මකයි — විවෘත කළේ', 'ஷிப்ட் செயலில் — திறந்தவர்')} <strong>{activeShift.staff?.name}</strong> {L('at', 'වේලාව', 'நேரம்')} {fmtTime(activeShift.opened_at)}</span>
          </div>
          <div className="cash-balance">
            <span style={{ fontSize:12, color:'var(--t2)' }}>{L('Current Balance:', 'වත්මන් ශේෂය:', 'தற்போதைய இருப்பு:')}</span>
            <span className="cash-balance-val">Rs. {currentBalance.toLocaleString(undefined,{minimumFractionDigits:2})}</span>
          </div>
        </div>
      ) : (
        <div className="inv-alert" style={{ margin:'16px 24px', cursor:'default' }}>
          {L('🔴 No active shift — open a shift to start accepting payments', '🔴 ක්‍රියාත්මක මාරුවක් නැත — ගෙවීම් ගන්න මාරුවක් විවෘත කරන්න', '🔴 செயலில் ஷிப்ட் இல்லை — கட்டணம் பெற ஷிப்ட் திறக்கவும்')}
        </div>
      )}

      {/* Stats */}
      {activeShift && (
        <div className="mn-stats" style={{ padding:'0 24px 0' }}>
          <div className="mn-stat green">
            <span className="mn-stat-val">Rs.{activeShift.opening_float?.toLocaleString()}</span>
            <span className="mn-stat-lbl">{L('Opening Float', 'ආරම්භක මුදල', 'தொடக்கத் தொகை')}</span>
          </div>
          <div className="mn-stat blue">
            <span className="mn-stat-val">{activeMovements.filter(m=>m.type==='in').length}</span>
            <span className="mn-stat-lbl">{L('Cash In Movements', 'මුදල් ඇතුළු වීම්', 'பணம் உள்வரவு')}</span>
          </div>
          <div className="mn-stat red">
            <span className="mn-stat-val">{activeMovements.filter(m=>m.type==='out').length}</span>
            <span className="mn-stat-lbl">{L('Cash Out Movements', 'මුදල් පිටවීම්', 'பணம் வெளிச்செலவு')}</span>
          </div>
          <div className="mn-stat amber">
            <span className="mn-stat-val">Rs.{currentBalance.toLocaleString(undefined,{minimumFractionDigits:0,maximumFractionDigits:0})}</span>
            <span className="mn-stat-lbl">{L('Expected in Drawer', 'ලාච්චුවේ තිබිය යුතු', 'பெட்டியில் இருக்க வேண்டியது')}</span>
          </div>
        </div>
      )}

      {/* Movement log */}
      {activeShift && (
        <div style={{ padding:'20px 24px' }}>
          <div style={{ fontFamily:'Syne,sans-serif', fontWeight:700, fontSize:15, marginBottom:12 }}>{L('Movement Log — Current Shift', 'මුදල් චලන ලොගය — වත්මන් මාරුව', 'பண இயக்கப் பதிவு — தற்போதைய ஷிப்ட்')}</div>
          {activeMovements.length === 0 ? (
            <div style={{ color:'var(--t2)', fontSize:13 }}>{L('No movements yet', 'තවම චලන නැත', 'இன்னும் இயக்கங்கள் இல்லை')}</div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead><tr><th>{L('Time', 'වේලාව', 'நேரம்')}</th><th>{L('Type', 'වර්ගය', 'வகை')}</th><th>{L('Amount', 'මුදල', 'தொகை')}</th><th>{L('Reason', 'හේතුව', 'காரணம்')}</th><th>{L('Staff', 'කාර්ය මණ්ඩලය', 'ஊழியர்')}</th></tr></thead>
                <tbody>
                  {activeMovements.map(m => (
                    <tr key={m.id}>
                      <td className="inv-date">{fmtTime(m.created_at)}</td>
                      <td><span className={`log-type-pill ${m.type}`}>{m.type === 'in' ? L('▲ In', '▲ ඇතුළු', '▲ உள்') : m.type === 'out' ? L('▼ Out', '▼ පිටත', '▼ வெளி') : m.type === 'sale' ? L('💵 Sale', '💵 විකිණීම', '💵 விற்பனை') : L('↩ Refund', '↩ ආපසු ගෙවීම', '↩ பணத்திருப்பம்')}</span></td>
                      <td className="inv-qty"><span className={`qty-val ${['in','sale'].includes(m.type) ? 'ok' : 'low'}`}>{['in','sale'].includes(m.type) ? '+' : '-'}Rs.{Number(m.amount).toLocaleString()}</span></td>
                      <td className="inv-reason">{m.reason}</td>
                      <td className="inv-staff">{m.staff?.name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Past shifts */}
      {shifts.filter(s => s.status === 'closed').length > 0 && (
        <div style={{ padding:'0 24px 24px' }}>
          <div style={{ fontFamily:'Syne,sans-serif', fontWeight:700, fontSize:15, marginBottom:12 }}>{L('Past Shifts', 'පසුගිය මාරු', 'கடந்த ஷிப்டுகள்')}</div>
          <div className="inv-table-wrap">
            <table className="inv-table">
              <thead><tr><th>{L('Opened', 'විවෘත', 'திறந்தது')}</th><th>{L('Closed', 'වසා', 'மூடியது')}</th><th>{L('Staff', 'කාර්ය මණ්ඩලය', 'ஊழியர்')}</th><th>{L('Opening', 'ආරම්භක', 'தொடக்கம்')}</th><th>{L('Expected', 'අපේක්ෂිත', 'எதிர்பார்ப்பு')}</th><th>{L('Actual', 'සත්‍ය', 'உண்மை')}</th><th>{L('Variance', 'වෙනස', 'வேறுபாடு')}</th></tr></thead>
              <tbody>
                {shifts.filter(s => s.status === 'closed').map(s => (
                  <tr key={s.id}>
                    <td className="inv-date">{fmtTime(s.opened_at)}</td>
                    <td className="inv-date">{fmtTime(s.closed_at)}</td>
                    <td>{s.staff?.name || '—'}</td>
                    <td>Rs.{Number(s.opening_float).toLocaleString()}</td>
                    <td>Rs.{Number(s.expected_cash||0).toLocaleString()}</td>
                    <td>Rs.{Number(s.closing_cash||0).toLocaleString()}</td>
                    <td>
                      <span className={`qty-val ${s.variance >= 0 ? 'ok' : 'low'}`}>
                        {s.variance >= 0 ? '+' : ''}Rs.{Number(s.variance||0).toLocaleString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Open shift modal */}
      {openModal && (
        <div className="mn-overlay" onClick={() => setOpenModal(false)}>
          <div className="mn-modal mn-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head"><div className="mn-modal-title">{L('🔓 Open Shift', '🔓 මාරුව විවෘත කරන්න', '🔓 ஷிப்ட் திற')}</div><button className="mn-modal-close" onClick={() => setOpenModal(false)}>✕</button></div>
            <div className="mn-modal-body">
              <div className="mn-field">
                <label>{L('Opening Float (LKR) *', 'ආරම්භක මුදල (LKR) *', 'தொடக்கத் தொகை (LKR) *')}</label>
                <input className="mn-input" type="number" min="0" step="0.01" placeholder={L('e.g. 5000.00', 'උදා: 5000.00', 'எ.கா. 5000.00')} value={openFloat} onChange={e => setOpenFloat(e.target.value)} autoFocus />
              </div>
              <div style={{ fontSize:12, color:'var(--t2)' }}>{L('Count the cash in the drawer and enter the total amount before opening the shift.', 'මාරුව විවෘත කිරීමට පෙර ලාච්චුවේ මුදල් ගණන් කර මුළු ගණන ඇතුළත් කරන්න.', 'ஷிப்டைத் திறக்கும் முன் பெட்டியிலுள்ள பணத்தை எண்ணி மொத்தத்தை உள்ளிடவும்.')}</div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setOpenModal(false)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={openShift} disabled={saving}>{saving ? L('Opening...', 'විවෘත කරමින්...', 'திறக்கிறது...') : L('Open Shift', 'මාරුව විවෘත කරන්න', 'ஷிப்ட் திற')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Close shift modal */}
      {closeModal && (
        <div className="mn-overlay" onClick={() => setCloseModal(false)}>
          <div className="mn-modal mn-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head"><div className="mn-modal-title">{L('🔒 Close Shift', '🔒 මාරුව වසන්න', '🔒 ஷிப்ட் மூடு')}</div><button className="mn-modal-close" onClick={() => setCloseModal(false)}>✕</button></div>
            <div className="mn-modal-body">
              <div className="inv-calc-box" style={{ marginBottom:14 }}>
                <span>{L('Expected in drawer:', 'ලාච්චුවේ තිබිය යුතු:', 'பெட்டியில் இருக்க வேண்டியது:')}</span>
                <strong>Rs. {currentBalance.toFixed(2)}</strong>
              </div>
              <div className="mn-field">
                <label>{L('Actual Cash Count (LKR) *', 'සැබෑ මුදල් ගණන (LKR) *', 'உண்மையான பணம் (LKR) *')}</label>
                <input className="mn-input" type="number" min="0" step="0.01" placeholder={L('Count and enter actual cash', 'ගණන් කර සැබෑ මුදල ඇතුළත් කරන්න', 'எண்ணி உண்மையான தொகையை உள்ளிடவும்')} value={closeCash} onChange={e => setCloseCash(e.target.value)} autoFocus />
              </div>
              {closeCash && !isNaN(Number(closeCash)) && (
                <div className={`inv-calc-box ${Number(closeCash) - currentBalance < 0 ? '' : ''}`}>
                  <span>{L('Variance:', 'වෙනස:', 'வேறுபாடு:')}</span>
                  <strong style={{ color: (Number(closeCash) - currentBalance) >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {(Number(closeCash) - currentBalance) >= 0 ? '+' : ''}Rs. {(Number(closeCash) - currentBalance).toFixed(2)}
                  </strong>
                </div>
              )}
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setCloseModal(false)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={closeShift} disabled={saving}>{saving ? L('Closing...', 'වසමින්...', 'மூடுகிறது...') : L('Close Shift', 'මාරුව වසන්න', 'ஷிப்ட் மூடு')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Movement modal */}
      {moveModal && (
        <div className="mn-overlay" onClick={() => setMoveModal(false)}>
          <div className="mn-modal mn-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head"><div className="mn-modal-title">{L('± Cash Movement', '± මුදල් චලනය', '± பண இயக்கம்')}</div><button className="mn-modal-close" onClick={() => setMoveModal(false)}>✕</button></div>
            <div className="mn-modal-body">
              <div className="mn-field">
                <label>{L('Type', 'වර්ගය', 'வகை')}</label>
                <div style={{ display:'flex', gap:8 }}>
                  {[{id:'in',label:L('Cash In', 'මුදල් ඇතුළු', 'பணம் உள்')},{id:'out',label:L('Cash Out', 'මුදල් පිටත', 'பணம் வெளி')}].map(t => (
                    <button key={t.id} className={`rm-amenity-btn ${moveForm.type===t.id?'selected':''}`} style={{ flex:1, textAlign:'center' }}
                      onClick={() => setMoveForm(f => ({ ...f, type: t.id }))}>{t.label}</button>
                  ))}
                </div>
              </div>
              <div className="mn-field">
                <label>{L('Amount (LKR) *', 'මුදල (LKR) *', 'தொகை (LKR) *')}</label>
                <input className="mn-input" type="number" min="0" step="0.01" value={moveForm.amount} onChange={e => setMoveForm(f => ({ ...f, amount: e.target.value }))} autoFocus />
              </div>
              <div className="mn-field">
                <label>{L('Reason *', 'හේතුව *', 'காரணம் *')}</label>
                <input className="mn-input" placeholder={L('e.g. Petty cash, Supplier payment...', 'උදා: සුළු මුදල්, සැපයුම්කරුට ගෙවීම...', 'எ.கா. சிறு செலவு, சப்ளையர் கட்டணம்...')} value={moveForm.reason} onChange={e => setMoveForm(f => ({ ...f, reason: e.target.value }))} />
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setMoveModal(false)}>{L('Cancel', 'අවලංගු', 'ரத்து')}</button>
              <button className="btn btn-primary" onClick={addMovement} disabled={saving}>{saving ? L('Saving...', 'සුරකිමින්...', 'சேமிக்கிறது...') : L('Record Movement', 'චලනය සටහන් කරන්න', 'பதிவு செய்')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
