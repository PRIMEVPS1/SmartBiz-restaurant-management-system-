// src/components/AdminFeedback.jsx — Super Admin: customers' ratings of the ordering system, filtered by restaurant and stars
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'

export default function AdminFeedback({ tenants }) {
  const [rows, setRows] = useState(null)
  const [tid, setTid] = useState('')
  const [stars, setStars] = useState('')

  useEffect(() => {
    let q = supabase.from('software_feedback').select('*').eq('is_test', false).order('created_at', { ascending: false }).limit(500)
    if (tid) q = q.eq('tenant_id', tid)
    if (stars === 'low') q = q.lte('rating', 3)
    else if (stars) q = q.eq('rating', Number(stars))
    let live = true
    q.then(({ data, error }) => { if (!live) return; if (error) toast.error(error.message); setRows(data || []) })
    return () => { live = false }
  }, [tid, stars])

  const name = id => tenants.find(t => t.id === id)?.name || '—'
  const avg = rows?.length ? (rows.reduce((s, r) => s + r.rating, 0) / rows.length).toFixed(1) : '—'

  return (
    <div className="adm-card">
      <div className="adm-name" style={{ marginBottom: 10 }}>⭐ Software feedback</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <select className="adm-input" value={tid} onChange={e => setTid(e.target.value)}>
          <option value="">All restaurants</option>
          {tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="adm-input" value={stars} onChange={e => setStars(e.target.value)}>
          <option value="">All stars</option>
          <option value="low">Low (1–3)</option>
          {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} ★</option>)}
        </select>
      </div>
      {rows === null ? <p>Loading…</p> : <>
        <p>{rows.length} ratings · average {avg}</p>
        {rows.map(r => (
          <div key={r.id} style={{ borderTop: '1px solid rgba(128,128,128,.3)', padding: '8px 0' }}>
            <b style={{ color: r.rating <= 3 ? '#ff8a65' : '#4ade80' }}>{'★'.repeat(r.rating)}</b> {name(r.tenant_id)} · {new Date(r.created_at).toLocaleDateString()}
            {r.comment && <div>{r.comment}</div>}
          </div>
        ))}
      </>}
    </div>
  )
}
