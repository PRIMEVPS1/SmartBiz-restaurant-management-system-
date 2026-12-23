// src/pages/PurchasingPage.jsx — suppliers, purchase orders and goods received (GRN)
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'

const rs = n => 'Rs. ' + Number(n).toLocaleString()
const sumOf = lines => lines.reduce((s, l) => s + Number(l.qty || 0) * Number(l.cost || 0), 0)

export default function PurchasingPage() {
  const { tenant } = useStore()
  const { L } = useTr()
  const [sups, setSups] = useState([])
  const [items, setItems] = useState([])
  const [pos, setPos] = useState([])
  const [sup, setSup] = useState({ name: '', phone: '' })
  const [po, setPo] = useState({ supplier: '', lines: [] })
  const [grn, setGrn] = useState(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const [a, b, c] = await Promise.all([
      supabase.from('suppliers').select('*').eq('tenant_id', tenant.id).order('name'),
      supabase.from('inventory_items').select('id,name,unit,cost_per_unit').eq('tenant_id', tenant.id).order('name'),
      supabase.from('purchases').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(50),
    ])
    const err = a.error || b.error || c.error
    if (err) return toast.error(err.message)
    setSups(a.data); setItems(b.data); setPos(c.data)
  }
  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function run(q) {
    setBusy(true)
    const { error } = await q
    setBusy(false)
    if (error) { toast.error(error.message); return false }
    toast.success('✓'); await load(); return true
  }
  const supName = id => sups.find(s => s.id === id)?.name || '—'
  const setLine = (list, i, k, v) => list.map((l, j) => j === i ? { ...l, [k]: v } : l)

  async function addSupplier() {
    if (!sup.name.trim()) return
    if (await run(supabase.from('suppliers').insert({ tenant_id: tenant.id, name: sup.name.trim(), phone: sup.phone || null }))) setSup({ name: '', phone: '' })
  }
  function addItem(id) {
    const it = items.find(x => x.id === id)
    if (it) setPo(p => ({ ...p, lines: [...p.lines, { item_id: it.id, name: it.name, unit: it.unit, qty: '', cost: it.cost_per_unit || '' }] }))
  }
  async function saveOrder() {
    if (!po.supplier || !po.lines.length || po.lines.some(l => !(Number(l.qty) > 0))) return toast.error(L('Choose a supplier, items and quantities', 'Supplier, බඩු සහ ප්‍රමාණ දාන්න', 'சப்ளையர், பொருட்கள், அளவை உள்ளிடவும்'))
    if (await run(supabase.from('purchases').insert({ tenant_id: tenant.id, supplier_id: po.supplier, lines: po.lines, total: sumOf(po.lines) }))) setPo({ supplier: '', lines: [] })
  }
  async function receive() {
    if (await run(supabase.rpc('receive_purchase', { p_id: grn.id, p_lines: grn.lines, p_invoice: grn.invoice || null }))) setGrn(null)
  }
  function send(p) {
    const s = sups.find(x => x.id === p.supplier_id)
    const phone = (s?.phone || '').replace(/\D/g, '').replace(/^0/, '94')
    const text = `${tenant.name} - PO-${p.po_no}\n` + p.lines.map(l => `${l.name}: ${l.qty} ${l.unit}`).join('\n')
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank')
  }
  const num = (value, onChange, ph) => <input className="mn-input" type="number" inputMode="decimal" placeholder={ph} value={value} onChange={e => onChange(e.target.value)} />
  const rows = (lines, change) => lines.map((l, i) => (
    <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 90px', gap: 6, alignItems: 'center' }}>
      <span>{l.name} ({l.unit})</span>
      {num(l.qty, v => change(setLine(lines, i, 'qty', v)), L('Qty', 'ප්‍රමාණය', 'அளவு'))}
      {num(l.cost, v => change(setLine(lines, i, 'cost', v)), L('Unit price', 'එකක මිල', 'அலகு விலை'))}
    </div>
  ))
  const box = { display: 'grid', gap: 8 }

  return (
    <div style={{ padding: 14, display: 'grid', gap: 18 }}>
      <details>
        <summary>{L('Suppliers', 'Suppliers', 'சப்ளையர்கள்')} ({sups.length})</summary>
        <div style={box}>
          <input className="mn-input" placeholder={L('Name', 'නම', 'பெயர்')} value={sup.name} onChange={e => setSup(s => ({ ...s, name: e.target.value }))} />
          <input className="mn-input" type="tel" placeholder={L('Phone', 'දුරකථනය', 'தொலைபேசி')} value={sup.phone} onChange={e => setSup(s => ({ ...s, phone: e.target.value }))} />
          <button className="btn btn-ghost" disabled={busy} onClick={addSupplier}>+ {L('Add supplier', 'Supplier කෙනෙක් දාන්න', 'சப்ளையர் சேர்')}</button>
          {sups.map(s => <div key={s.id}>{s.name} · {s.phone}</div>)}
        </div>
      </details>

      <div style={box}>
        <h3>{L('New purchase order', 'අලුත් purchase order', 'புதிய கொள்முதல் ஆணை')}</h3>
        <select className="mn-input" value={po.supplier} onChange={e => setPo(p => ({ ...p, supplier: e.target.value }))}>
          <option value="">— Supplier —</option>
          {sups.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className="mn-input" value="" onChange={e => addItem(e.target.value)}>
          <option value="">+ {L('Add item', 'බඩුවක් එකතු කරන්න', 'பொருள் சேர்')}</option>
          {items.filter(i => !po.lines.some(l => l.item_id === i.id)).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        {rows(po.lines, lines => setPo(p => ({ ...p, lines })))}
        <button className="btn btn-primary" disabled={busy} onClick={saveOrder}>{L('Save order', 'Order එක save කරන්න', 'ஆணையைச் சேமி')} · {rs(sumOf(po.lines))}</button>
      </div>

      <div style={box}>
        <h3>{L('Orders', 'Orders', 'ஆணைகள்')}</h3>
        {pos.map(p => (
          <div key={p.id} style={{ ...box, borderBottom: '1px solid #8884', paddingBottom: 8 }}>
            <div><b>PO-{p.po_no}</b> · {supName(p.supplier_id)} · {p.status} · {rs(p.total)} · {new Date(p.created_at).toLocaleDateString()}</div>
            {p.status === 'ordered' && grn?.id !== p.id && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={() => setGrn({ id: p.id, lines: p.lines, invoice: '' })}>📦 {L('Receive goods', 'බඩු ආවා (GRN)', 'பொருட்கள் பெறு')}</button>
                <button className="btn btn-ghost" onClick={() => send(p)}>WhatsApp</button>
                <button className="btn btn-ghost" disabled={busy} onClick={() => run(supabase.from('purchases').update({ status: 'cancelled' }).eq('id', p.id).eq('status', 'ordered'))}>{L('Cancel', 'අවලංගු කරන්න', 'ரத்து')}</button>
              </div>
            )}
            {grn?.id === p.id && (
              <div style={box}>
                {rows(grn.lines, lines => setGrn(g => ({ ...g, lines })))}
                <input className="mn-input" placeholder={L('Supplier invoice no.', 'Invoice අංකය', 'விலைப்பட்டியல் எண்')} value={grn.invoice} onChange={e => setGrn(g => ({ ...g, invoice: e.target.value }))} />
                <button className="btn btn-primary" disabled={busy} onClick={receive}>✓ {L('Add to stock', 'Stock එකට එකතු කරන්න', 'இருப்பில் சேர்')} · {rs(sumOf(grn.lines))}</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
