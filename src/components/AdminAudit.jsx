// src/components/AdminAudit.jsx — Super Admin: activity overview and audit log of every restaurant
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'

const line = { borderTop: '1px solid rgba(128,128,128,.3)', padding: '8px 0' }
const when = d => (d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' }) : '—')

export default function AdminAudit({ tenants }) {
  const [overview, setOverview] = useState([])
  const [rows, setRows] = useState(null)
  const [tid, setTid] = useState('')

  useEffect(() => {
    supabase.rpc('admin_overview').then(({ data, error }) => { if (error) toast.error(error.message); setOverview(data || []) })
  }, [])
  useEffect(() => {
    let live = true
    setRows(null)
    supabase.rpc('admin_audit', { p_tenant: tid || null }).then(({ data, error }) => { if (!live) return; if (error) toast.error(error.message); setRows(data || []) })
    return () => { live = false }
  }, [tid])

  return (
    <div className="adm-card">
      <div className="adm-name" style={{ marginBottom: 6 }}>📊 Last 30 days</div>
      {overview.map(o => (
        <div key={o.id} style={line}>
          <b>{o.name}</b>{o.active === false ? ' (inactive)' : ''}
          <div>Orders: {o.orders30} · Extra logins: {o.logins} · Last order: {when(o.last_order)}</div>
        </div>
      ))}
      <div className="adm-name" style={{ margin: '18px 0 8px' }}>📋 Audit log (latest 300)</div>
      <select className="adm-input" value={tid} onChange={e => setTid(e.target.value)}>
        <option value="">All restaurants</option>
        {tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {rows === null ? <p>Loading…</p> : !rows.length ? <p>No activity yet</p> : rows.map(r => (
        <div key={r.id} style={line}>
          <b>{r.action}</b> · {r.restaurant || 'deleted restaurant'}
          {r.detail && <div style={{ wordBreak: 'break-word' }}>{r.detail}{r.amount != null ? ` · Rs. ${r.amount}` : ''}</div>}
          <div style={{ opacity: .7, fontSize: 12 }}>{r.staff_name || 'System / customer'} · {when(r.created_at)}</div>
        </div>
      ))}
    </div>
  )
}
