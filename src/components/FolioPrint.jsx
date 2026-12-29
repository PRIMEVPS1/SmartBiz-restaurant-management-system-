// src/components/FolioPrint.jsx — printable room bill
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { contactLines, thankYou } from '../lib/billHeader'

const CSS = `.folio-print{display:none}
@media print{
  body.printing-folio{background:#fff!important}
  body.printing-folio>*:not(.folio-print){display:none!important}
  body.printing-folio>.folio-print{display:block!important;color:#000;font:11pt Arial,sans-serif;max-width:180mm;margin:0 auto}
  .folio-print div.r{display:flex;justify-content:space-between;gap:8px;padding:2px 0}
  .folio-print h2,.folio-print p{text-align:center;margin:4px 0}
}`
const day = d => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo' })
const rs = n => 'Rs. ' + Number(n).toLocaleString()
const Row = ({ a, b, bold }) => <div className="r" style={{ fontWeight: bold ? 700 : 400 }}><span>{a}</span><span>{rs(b)}</span></div>

export default function FolioPrint({ tenant, stay, room, bill, onDone }) {
  useEffect(() => {
    document.body.classList.add('printing-folio')
    const t = setTimeout(() => window.print(), 300)
    window.addEventListener('afterprint', onDone)
    return () => { clearTimeout(t); window.removeEventListener('afterprint', onDone); document.body.classList.remove('printing-folio') }
  }, [])
  const items = stay.folio_items || []
  return createPortal(
    <div className="folio-print">
      <style>{CSS}</style>
      {tenant.logo_url && <img src={tenant.logo_url} alt="" style={{ display: 'block', margin: '0 auto', maxHeight: 70, maxWidth: 180 }} />}
      <h2>{tenant.name}</h2>
      {contactLines(tenant).map(x => <p key={x}>{x}</p>)}
      <p><b>{stay.status === 'closed' ? 'ROOM BILL' : 'PRO-FORMA BILL'}</b></p>
      <p>Room {room?.number} · {stay.guest_name} · {day(stay.check_in)} – {day(stay.check_out || Date.now())}</p>
      <hr />
      <Row a={`Room ${bill.nights} night(s) x ${rs(stay.rate)}`} b={bill.room} />
      {items.filter(i => i.kind === 'charge').map(i => <Row key={i.id} a={i.description || 'Charge'} b={i.amount} />)}
      {bill.sc > 0 && <Row a={`Service charge ${bill.sc_rate}%`} b={bill.sc} />}
      {bill.levies.map(l => <Row key={l.name} a={`${l.name} ${l.rate}%`} b={l.amount} />)}
      {bill.vat > 0 && <Row a={`VAT ${bill.vat_rate}%`} b={bill.vat} />}
      <hr />
      <Row a="TOTAL" b={bill.total} bold />
      {items.filter(i => i.kind === 'payment').map(i => <Row key={i.id} a={`Paid (${i.method})`} b={i.amount} />)}
      <Row a="Balance" b={bill.total - bill.paid} bold />
      <p>{thankYou(tenant)}</p>
    </div>, document.body)
}
