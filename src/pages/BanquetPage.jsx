// src/pages/BanquetPage.jsx — hall bookings with advance and balance
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'

const rs = n => 'Rs. ' + Number(n).toLocaleString()
const EMPTY = { hall: '', event_date: '', session: 'day', customer: '', phone: '', guests: '', total: '', notes: '' }

export default function BanquetPage() {
  const { tenant } = useStore()
  const { L } = useTr()
  const [list, setList] = useState([])
  const [f, setF] = useState(EMPTY)
  const [pay, setPay] = useState({})
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('events').select('*, event_payments(*)').eq('tenant_id', tenant.id).order('event_date', { ascending: false }).limit(100)
    if (error) return toast.error(error.message)
    setList(data)
  }
  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function run(q) {
    setBusy(true)
    const { error } = await q
    setBusy(false)
    if (error) { toast.error(error.message); return false }
    toast.success('✓'); await load(); return true
  }
  async function book() {
    if (!f.hall.trim() || !f.event_date || !f.customer.trim() || f.total === '') return toast.error(L('Hall, date, customer and price are needed', 'ශාලාව, දිනය, නම, ගාණ ඕන', 'மண்டபம், தேதி, பெயர், தொகை தேவை'))
    if (await run(supabase.from('events').insert({ ...f, tenant_id: tenant.id, hall: f.hall.trim(), guests: Number(f.guests) || 0, total: Number(f.total) }))) setF(EMPTY)
  }
  async function take(ev) {
    const p = pay[ev.id] || {}
    if (!(Number(p.amt) > 0)) return
    if (await run(supabase.from('event_payments').insert({ tenant_id: tenant.id, event_id: ev.id, amount: Number(p.amt), method: p.method || 'cash' }))) setPay({})
  }
  function receipt(ev) {
    const w = window.open('', '_blank')
    if (!w) return toast.error(L('Allow pop-ups to print', 'Print කරන්න pop-up allow කරන්න', 'அச்சிட pop-up அனுமதிக்கவும்'))
    const x = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    const paid = ev.event_payments.reduce((s, p) => s + Number(p.amount), 0)
    const row = (a, b) => `<tr><td>${x(a)}</td><td style="text-align:right">${x(b)}</td></tr>`
    w.document.write(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Banquet receipt</title>
<style>body{font-family:sans-serif;max-width:420px;margin:auto;padding:16px}table{width:100%;border-collapse:collapse}td{padding:4px 0;border-bottom:1px solid #ddd}h2,p{text-align:center;margin:4px}</style>
<h2>${x(tenant.name)}</h2><p>${x(tenant.address)}</p><p>${x(tenant.phone)}</p><p><b>Banquet receipt</b></p><table>
${row('Date', ev.event_date + ' (' + ev.session + ')')}${row('Hall', ev.hall)}${row('Customer', ev.customer)}${row('Phone', ev.phone)}${row('Guests', ev.guests)}${row('Notes', ev.notes)}
${row('Total', rs(ev.total))}${ev.event_payments.map(p => row('Paid ' + new Date(p.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' }) + ' (' + p.method + ')', rs(p.amount))).join('')}
${row('Total paid', rs(paid))}${row('Balance', rs(ev.total - paid))}</table><p>Thank you</p>`)
    w.document.close()
    setTimeout(() => { w.focus(); w.print() }, 400)
  }
  const input = (k, ph, type = 'text', extra) => <input className="mn-input" type={type} placeholder={ph} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} {...extra} />
  const setP = (id, k, v) => setPay(x => ({ ...x, [id]: { ...x[id], [k]: v } }))
  const box = { display: 'grid', gap: 8 }

  return (
    <div style={{ padding: 14, display: 'grid', gap: 18 }}>
      <div style={box}>
        <h3>{L('New booking', 'අලුත් booking එකක්', 'புதிய முன்பதிவு')}</h3>
        {input('hall', L('Hall name', 'ශාලාවේ නම', 'மண்டபம்'), 'text', { list: 'halls' })}
        <datalist id="halls">{[...new Set(list.map(e => e.hall))].map(h => <option key={h} value={h} />)}</datalist>
        {input('event_date', '', 'date')}
        <select className="mn-input" value={f.session} onChange={e => setF(x => ({ ...x, session: e.target.value }))}>
          <option value="day">{L('Day', 'දවල්', 'பகல்')}</option><option value="night">{L('Night', 'රෑ', 'இரவு')}</option><option value="full">{L('Full day', 'දවසම', 'முழு நாள்')}</option>
        </select>
        {input('customer', L('Customer', 'පාරිභෝගිකයා', 'வாடிக்கையாளர்'))}
        {input('phone', L('Phone', 'දුරකථනය', 'தொலைபேசி'), 'tel')}
        {input('guests', L('Guests', 'අමුත්තන් ගණන', 'விருந்தினர்கள்'), 'number')}
        {input('total', L('Agreed total (with taxes)', 'එකඟ වුණු මුළු ගාණ (tax සමඟ)', 'மொத்தத் தொகை (வரியுடன்)'), 'number')}
        {input('notes', L('Menu / notes', 'Menu / සටහන්', 'குறிப்புகள்'))}
        <button className="btn btn-primary" disabled={busy} onClick={book}>{L('Book', 'Book කරන්න', 'முன்பதிவு')}</button>
      </div>

      {list.map(ev => {
        const paid = ev.event_payments.reduce((s, p) => s + Number(p.amount), 0)
        const balance = ev.total - paid
        return (
          <div key={ev.id} style={{ ...box, borderBottom: '1px solid #8884', paddingBottom: 10, opacity: ev.status === 'cancelled' ? .5 : 1 }}>
            <div><b>{ev.event_date}</b> · {ev.session} · {ev.hall} · {ev.status}</div>
            <div>{ev.customer} <a href={`tel:${ev.phone}`}>{ev.phone}</a> · {ev.guests} pax {ev.notes}</div>
            <div>{rs(ev.total)} · {L('Paid', 'ගෙවලා', 'செலுத்தியது')} {rs(paid)} · <b>{L('Balance', 'ඉතිරිය', 'நிலுவை')} {rs(balance)}</b></div>
            <button className="btn btn-ghost" onClick={() => receipt(ev)}>🖨️ {L('Receipt', 'රිසිට්පත', 'ரசீது')}</button>
            {ev.status !== 'cancelled' && balance > 0 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <input className="mn-input" type="number" placeholder={L('Amount', 'ගාණ', 'தொகை')} value={pay[ev.id]?.amt || ''} onChange={e => setP(ev.id, 'amt', e.target.value)} />
                <select className="mn-input" value={pay[ev.id]?.method || 'cash'} onChange={e => setP(ev.id, 'method', e.target.value)}>
                  <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank</option>
                </select>
                <button className="btn btn-ghost" disabled={busy} onClick={() => take(ev)}>💵</button>
              </div>
            )}
            {ev.status === 'booked' && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-ghost" disabled={busy} onClick={() => run(supabase.from('events').update({ status: 'done' }).eq('id', ev.id))}>✓ {L('Done', 'ඉවරයි', 'முடிந்தது')}</button>
                <button className="btn btn-ghost" disabled={busy} onClick={() => run(supabase.from('events').update({ status: 'cancelled' }).eq('id', ev.id))}>{L('Cancel', 'අවලංගු කරන්න', 'ரத்து')}</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
