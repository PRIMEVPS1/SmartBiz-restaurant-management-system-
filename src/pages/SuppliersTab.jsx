// src/pages/SuppliersTab.jsx — add and manage suppliers, and see which items each one supplies
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useTr } from '../lib/tr'

const EMPTY = { name: '', phone: '', email: '', address: '', notes: '' }

export default function SuppliersTab({ tenant, items, reload }) {
  const { L } = useTr()
  const [list, setList] = useState([])
  const [f, setF] = useState(EMPTY)
  const [edit, setEdit] = useState(null)   // the supplier being edited
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('suppliers').select('*').eq('tenant_id', tenant.id).order('name')
    if (error) return toast.error(error.message)
    setList(data || [])
  }
  useEffect(() => { load() }, [tenant.id])

  async function save() {
    const row = Object.fromEntries(Object.keys(EMPTY).map(k => [k, (f[k] || '').trim() || null]))
    if (!row.name) return toast.error(L('Name is needed', 'නම ඕන', 'பெயர் தேவை'))
    if (list.some(s => s.id !== edit?.id && s.name.toLowerCase() === row.name.toLowerCase())) return toast.error(L('This supplier already exists', 'මේ supplier දැනටමත් ඉන්නවා', 'ஏற்கனவே உள்ளது'))
    setBusy(true)
    const { error } = edit
      ? await supabase.from('suppliers').update(row).eq('id', edit.id)
      : await supabase.from('suppliers').insert({ ...row, tenant_id: tenant.id })
    // items keep the supplier's name, so a rename has to follow through
    if (!error && edit && edit.name !== row.name) {
      const { error: e2 } = await supabase.from('inventory_items').update({ supplier: row.name }).eq('tenant_id', tenant.id).eq('supplier', edit.name)
      if (e2) toast.error(e2.message)
      await reload()
    }
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success('✓'); setF(EMPTY); setEdit(null); await load()
  }
  async function remove(s) {
    if (!window.confirm(`${L('Delete', 'මකන්නද', 'நீக்கவா')} ${s.name}?`)) return
    const { error } = await supabase.from('suppliers').delete().eq('id', s.id)
    if (error) return toast.error(error.code === '23503' ? L('This supplier has purchase orders, so it cannot be deleted', 'මේ supplier ට purchase orders තියෙන නිසා මකන්න බෑ', 'கொள்முதல் ஆணைகள் உள்ளதால் நீக்க முடியாது') : error.message)
    await load()
  }
  const input = (k, label, type = 'text') => <input className="mn-input" type={type} placeholder={label} value={f[k] || ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} />

  return (
    <div className="inv-body" style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gap: 8 }}>
        <h3>{edit ? L('Edit supplier', 'Supplier වෙනස් කරන්න', 'வழங்குநரைத் திருத்து') : L('New supplier', 'අලුත් supplier', 'புதிய வழங்குநர்')}</h3>
        {input('name', L('Name / company *', 'නම / සමාගම *', 'பெயர் / நிறுவனம் *'))}
        {input('phone', L('Phone', 'දුරකථනය', 'தொலைபேசி'), 'tel')}
        {input('email', 'Email', 'email')}
        {input('address', L('Address', 'ලිපිනය', 'முகவரி'))}
        {input('notes', L('Notes', 'සටහන්', 'குறிப்புகள்'))}
        <button className="btn btn-primary" disabled={busy} onClick={save}>💾 {L('Save', 'Save', 'சேமி')}</button>
        {edit && <button className="btn" onClick={() => { setEdit(null); setF(EMPTY) }}>{L('Cancel', 'අවලංගු කරන්න', 'ரத்து')}</button>}
      </div>
      {list.map(s => {
        const mine = items.filter(i => i.supplier === s.name)
        return (
          <div key={s.id} style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <b>{s.name}</b> {s.phone && <a href={`tel:${s.phone}`}>{s.phone}</a>}
            <div style={{ fontSize: 13, color: 'var(--t3)' }}>{[s.email, s.address, s.notes].filter(Boolean).join(' · ')}</div>
            <div style={{ fontSize: 13 }}>{mine.length ? mine.map(i => i.name).join(', ') : L('No items yet', 'තාම items නෑ', 'பொருட்கள் இல்லை')}</div>
            <button className="btn" onClick={() => { setEdit(s); setF({ ...EMPTY, ...s }); window.scrollTo(0, 0) }}>✏️</button>{' '}
            <button className="btn" onClick={() => remove(s)}>🗑️</button>
          </div>
        )
      })}
    </div>
  )
}
