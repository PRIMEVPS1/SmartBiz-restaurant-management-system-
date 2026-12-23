// src/pages/FrontDeskPage.jsx — check-in, room bill (folio), check-out
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'

const day = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
const nights = s => Math.max(1, Math.round((new Date(day(Date.now())) - new Date(day(s.check_in))) / 864e5))
const rs = n => 'Rs. ' + Number(n).toLocaleString()
const COLORS = { available: '#16a34a', occupied: '#dc2626', reserved: '#d97706', cleaning: '#0284c7', maintenance: '#64748b' }

export default function FrontDeskPage() {
  const { tenant } = useStore()
  const { L } = useTr()
  const [rooms, setRooms] = useState([])
  const [stays, setStays] = useState([])
  const [res, setRes] = useState([])
  const [sel, setSel] = useState(null)
  const [f, setF] = useState({})
  const [busy, setBusy] = useState(false)

  async function load() {
    const [a, b, c] = await Promise.all([
      supabase.from('rooms').select('*').eq('tenant_id', tenant.id).order('number'),
      supabase.from('stays').select('*, folio_items(*)').eq('tenant_id', tenant.id).eq('status', 'open'),
      supabase.from('reservations').select('*').eq('tenant_id', tenant.id).eq('type', 'room').eq('status', 'confirmed'),
    ])
    const err = a.error || b.error || c.error
    if (err) return toast.error(err.message)
    setRooms(a.data); setStays(b.data); setRes(c.data)
  }
  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function run(q, ok) {
    setBusy(true)
    const { error } = await q
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(ok); setF({}); await load(); return true
  }

  const room = rooms.find(r => r.id === sel)
  const stay = stays.find(s => s.room_id === sel)
  const sum = k => (stay?.folio_items || []).filter(i => i.kind === k).reduce((t, i) => t + Number(i.amount), 0)
  const total = stay ? nights(stay) * Number(stay.rate) + sum('charge') : 0
  const balance = total - sum('payment')
  const input = (k, ph, type = 'text') => <input className="mn-input" type={type} placeholder={ph} value={f[k] ?? ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} />

  function checkIn() {
    if (!f.name?.trim()) return toast.error(L('Guest name?', 'අමුත්තාගේ නම?', 'விருந்தினர் பெயர்?'))
    run(supabase.from('stays').insert({ tenant_id: tenant.id, room_id: room.id, reservation_id: f.res || null, guest_name: f.name.trim(), guest_phone: f.phone || null, id_no: f.idno || null, guests: Number(f.guests) || 1, rate: Number(f.rate ?? room.rate_per_night) || 0, expected_out: f.out || null }), L('Checked in', 'Check-in කළා', 'செக்-இன் ஆனது'))
  }
  function add(kind) {
    const amount = Number(f.amt)
    if (!(amount > 0)) return toast.error(L('Enter an amount', 'ගාණ දාන්න', 'தொகையை உள்ளிடவும்'))
    run(supabase.from('folio_items').insert({ tenant_id: tenant.id, stay_id: stay.id, kind, amount, description: f.desc || null, method: kind === 'payment' ? f.method || 'cash' : null }), L('Added', 'එකතු කළා', 'சேர்க்கப்பட்டது'))
  }
  async function checkOut() {
    if (await run(supabase.rpc('check_out_stay', { p_stay: stay.id }), L('Checked out', 'Check-out කළා', 'செக்-அவுட் ஆனது'))) setSel(null)
  }

  return (
    <div style={{ padding: 14, display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(105px,1fr))', gap: 8 }}>
        {rooms.map(r => (
          <button key={r.id} className="btn btn-ghost" onClick={() => { setSel(r.id); setF({}) }} style={{ display: 'block', borderTop: `5px solid ${COLORS[r.status]}`, outline: sel === r.id ? '2px solid #0284c7' : 'none' }}>
            <b>{r.number}</b><br /><small>{stays.find(s => s.room_id === r.id)?.guest_name || r.status}</small>
          </button>
        ))}
      </div>
      {!rooms.length && <p>{L('Add rooms on the Rooms page first.', 'මුලින් Rooms page එකෙන් කාමර දාන්න.', 'முதலில் Rooms பக்கத்தில் அறைகளைச் சேர்க்கவும்.')}</p>}

      {room && stay && (
        <div style={{ display: 'grid', gap: 8 }}>
          <h3>{room.number} · {stay.guest_name} {stay.guest_phone}</h3>
          <div>{day(stay.check_in)} → {stay.expected_out || '—'}</div>
          <div>{nights(stay)} × {rs(stay.rate)} = <b>{rs(nights(stay) * stay.rate)}</b></div>
          {(stay.folio_items || []).map(i => <div key={i.id}>{i.kind === 'payment' ? `✓ ${i.method}` : '+'} {i.description} <b>{rs(i.amount)}</b></div>)}
          <h3>{L('Total', 'මුළු එකතුව', 'மொத்தம்')} {rs(total)} · {L('Balance', 'ඉතිරිය', 'நிலுவை')} {rs(balance)}</h3>
          {input('desc', L('Description (laundry, minibar...)', 'විස්තරය (laundry, minibar...)', 'விவரம்'))}
          {input('amt', L('Amount', 'ගාණ', 'தொகை'), 'number')}
          <select className="mn-input" value={f.method || 'cash'} onChange={e => setF(x => ({ ...x, method: e.target.value }))}>
            <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank</option>
          </select>
          <button className="btn btn-ghost" disabled={busy} onClick={() => add('charge')}>+ {L('Add charge', 'ගාස්තුවක් එකතු කරන්න', 'கட்டணம் சேர்')}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => add('payment')}>💵 {L('Take payment / advance', 'ගෙවීමක් / advance ගන්න', 'பணம் பெறு')}</button>
          <button className="btn btn-primary" disabled={busy || balance > 0.009} onClick={checkOut}>Check-out</button>
        </div>
      )}

      {room && !stay && ['available', 'reserved'].includes(room.status) && (
        <div style={{ display: 'grid', gap: 8 }}>
          <h3>{room.number} · Check-in</h3>
          {res.some(r => r.room_id === room.id) && (
            <select className="mn-input" value={f.res || ''} onChange={e => { const r = res.find(x => x.id === e.target.value); setF(r ? { res: r.id, name: r.guest_name, phone: r.guest_phone || '', guests: r.guest_count, out: r.date_to ? day(r.date_to) : '' } : {}) }}>
              <option value="">Walk-in</option>
              {res.filter(r => r.room_id === room.id).map(r => <option key={r.id} value={r.id}>{r.guest_name} · {day(r.date_from)}</option>)}
            </select>
          )}
          {input('name', L('Guest name', 'අමුත්තාගේ නම', 'விருந்தினர் பெயர்'))}
          {input('phone', L('Phone', 'දුරකථනය', 'தொலைபேசி'), 'tel')}
          {input('idno', L('NIC / Passport', 'NIC / Passport', 'NIC / Passport'))}
          {input('guests', L('Guests', 'අමුත්තන් ගණන', 'விருந்தினர்கள்'), 'number')}
          <label>{L('Rate per night', 'රාත්‍රියකට ගාස්තුව', 'ஒரு இரவுக்கு')} ({rs(room.rate_per_night)}){input('rate', String(room.rate_per_night), 'number')}</label>
          <label>{L('Expected check-out', 'පිටවෙන දිනය', 'வெளியேறும் தேதி')}{input('out', '', 'date')}</label>
          <button className="btn btn-primary" disabled={busy} onClick={checkIn}>Check-in</button>
        </div>
      )}

      {room && !stay && !['available', 'reserved'].includes(room.status) && (
        <button className="btn btn-primary" disabled={busy} onClick={() => run(supabase.from('rooms').update({ status: 'available' }).eq('id', room.id), L('Room ready', 'කාමරය ලෑස්තියි', 'அறை தயார்'))}>
          ✓ {room.number} — {L('Mark as ready', 'ලෑස්තියි කියලා දාන්න', 'தயார் எனக் குறி')}
        </button>
      )}
    </div>
  )
}
