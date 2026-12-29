// src/components/BanquetMenus.jsx — banquet menu packages with a price per head
import { useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useTr } from '../lib/tr'

export default function BanquetMenus({ tenantId, list, reload, canEdit }) {
  const { L } = useTr()
  const [f, setF] = useState({ name: '', price: '', items: '' })
  if (!canEdit) return null
  async function add() {
    if (!f.name.trim() || !(Number(f.price) >= 0) || f.price === '') return toast.error(L('Name and price are needed', 'නම සහ ගාණ ඕන', 'பெயர், விலை தேவை'))
    const { error } = await supabase.from('banquet_packages').insert({ tenant_id: tenantId, name: f.name.trim(), price: Number(f.price), items: f.items.trim() || null })
    if (error) return toast.error(error.message)
    setF({ name: '', price: '', items: '' }); reload()
  }
  async function remove(p) {
    if (!window.confirm(`${L('Delete', 'මකන්නද', 'நீக்கவா')} ${p.name}?`)) return
    const { error } = await supabase.from('banquet_packages').delete().eq('id', p.id)
    if (error) return toast.error(error.message)
    reload()
  }
  const input = (k, ph, type = 'text') => <input className="mn-input" type={type} placeholder={ph} value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} />
  return (
    <details>
      <summary>🍽 {L('Banquet menus', 'Banquet menu', 'விருந்து மெனு')} ({list.length})</summary>
      <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
        {input('name', L('Menu name (e.g. Gold buffet)', 'Menu නම (උදා: Gold buffet)', 'மெனு பெயர்'))}
        {input('price', L('Price per head', 'එක්කෙනෙක්ට ගාණ', 'ஒருவருக்கு விலை'), 'number')}
        <textarea className="mn-input" rows={3} placeholder={L('Food items', 'කෑම වර්ග', 'உணவு வகைகள்')} value={f.items} onChange={e => setF(x => ({ ...x, items: e.target.value }))} />
        <button className="btn btn-primary" onClick={add}>➕ {L('Add menu', 'Menu එක එකතු කරන්න', 'மெனு சேர்')}</button>
        {list.map(p => (
          <div key={p.id} style={{ borderTop: '1px solid #8884', paddingTop: 6 }}>
            <b>{p.name}</b> · Rs. {Number(p.price).toLocaleString()} <button className="btn" onClick={() => remove(p)}>🗑️</button>
            <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{p.items}</div>
          </div>
        ))}
      </div>
    </details>
  )
}
