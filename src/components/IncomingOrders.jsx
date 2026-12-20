// src/components/IncomingOrders.jsx
// Cashier screen: new orders (from waiters and from the QR menu) wait here with a reminder tone.
// Accept → they go to the Kitchen / Bar displays and order tickets.  Used when Settings → Order acceptance = "Cashier accepts first"
// AND always for ONLINE orders (own siren tone, repeats until accepted, red LATE after the accept target — default 60 s).
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { Bell } from 'lucide-react'
import { ringOnlineOrder, unlockAlarm, deviceAlarmOff, setDeviceAlarmOff } from '../lib/alarm'

let audioCtx = null
function unlockAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
    if (audioCtx.state === 'suspended') audioCtx.resume()
  } catch { /* no audio */ }
  return audioCtx && audioCtx.state === 'running'
}
function chime() {            // "ding-dong" ×2
  if (!audioCtx || audioCtx.state !== 'running') return false
  const t0 = audioCtx.currentTime
  ;[[880, 0], [660, 0.28], [880, 0.7], [660, 0.98]].forEach(([f, d]) => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.5, t0 + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.26)
    o.connect(g); g.connect(audioCtx.destination); o.start(t0 + d); o.stop(t0 + d + 0.3)
  })
  return true
}

export default function IncomingOrders({ inline = false }) {
  const { tenant, staff } = useStore()
  const enabled = (tenant?.order_accept_mode === 'cashier' || !!tenant?.online_enabled) && ['owner', 'manager', 'cashier'].includes(staff?.role)
  const limit = Number(tenant?.online_accept_sec) || 60       // online accept target (seconds)
  const [now, setNow] = useState(Date.now())
  const [rows, setRows]   = useState([])
  const [names, setNames] = useState({})
  const [open, setOpen]   = useState(false)
  const [devOff, setDevOff] = useState(deviceAlarmOff())     // this device does not ring
  const [muted, setMuted] = useState(0)          // timestamp until which the tone is muted
  const [soundOk, setSoundOk] = useState(true)
  const [busy, setBusy]   = useState(false)
  const prevCount = useRef(0)

  async function load() {
    if (!tenant?.id || !navigator.onLine) return
    const q = cols => supabase.from('order_items').select(cols)
      .eq('tenant_id', tenant.id).is('accepted_at', null).neq('status', 'cancelled').order('created_at').limit(200)
    let { data, error } = await q('id,name,quantity,notes,created_at,order_id,orders(id,order_number,waiter_id,notes,source,type,customer_name,customer_phone,delivery_address,customer_lat,customer_lng,payment_pref,pay_ref,delivery_fee,total,restaurant_tables(number))')
    if (error) ({ data, error } = await q('id,name,quantity,notes,created_at,order_id,orders(id,order_number,waiter_id,notes,restaurant_tables(number))'))   // SQL patch 15 / 17 not run yet
    if (!error) setRows(data || [])
  }

  useEffect(() => {
    if (!enabled) { setRows([]); return }
    supabase.from('staff').select('id,name').eq('tenant_id', tenant.id).then(({ data }) => setNames(Object.fromEntries((data || []).map(s => [s.id, s.name]))))
    load()
    const ch = supabase.channel('incoming-' + tenant.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items', filter: `tenant_id=eq.${tenant.id}` }, () => load())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, () => load())   // totals of online orders arrive a moment later
      .subscribe()
    const iv = setInterval(load, 8000)
    const unlock = () => { unlockAlarm(); setSoundOk(unlockAudio()) }
    window.addEventListener('pointerdown', unlock)
    return () => { supabase.removeChannel(ch); clearInterval(iv); window.removeEventListener('pointerdown', unlock) }
  }, [enabled, tenant?.id])

  const groups = useMemo(() => {
    const g = {}
    for (const r of rows) {
      const o = r.orders || {}
      const k = r.order_id
      const online = o.source === 'online'
      g[k] = g[k] || {
        id: k, order_no: o.order_number, table: o.restaurant_tables?.number, online,
        by: online ? '🛍 ONLINE order' : o.waiter_id ? `Waiter: ${names[o.waiter_id] || '—'}` : '📱 Customer (QR menu)',
        guest: online ? '' : (o.notes || '').replace(/^Guest:\s*/, ''), time: r.created_at, items: [],
        type: o.type, cname: o.customer_name, phone: o.customer_phone, address: o.delivery_address,
        lat: o.customer_lat, lng: o.customer_lng, pay: o.payment_pref, ref: o.pay_ref, fee: Number(o.delivery_fee || 0), total: Number(o.total || 0),
      }
      g[k].items.push(r)
    }
    return Object.values(g)
  }, [rows, names])

  const hasOnline = groups.some(g => g.online)
  useEffect(() => {
    if (!enabled || !hasOnline) return
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [enabled, hasOnline])

  // reminder tone: normal orders → bell every 8 s (can be muted); ONLINE orders → siren every 5 s (never muted), faster + higher once LATE
  useEffect(() => {
    if (!enabled) return
    const n = groups.length
    const hadNew = n > prevCount.current
    if (hadNew) setOpen(true)
    prevCount.current = n
    if (n === 0) return
    const onl = groups.filter(g => g.online)
    const ivs = []
    if (n - onl.length > 0) {
      if (hadNew && Date.now() > muted) setSoundOk(chime() || soundOk)
      ivs.push(setInterval(() => { if (Date.now() > muted) chime() }, 8000))
    }
    if (onl.length > 0) {
      const ring = () => {
        const late = onl.some(g => Date.now() - new Date(g.time).getTime() > limit * 1000)
        if (!ringOnlineOrder(late)) setSoundOk(false)
      }
      ring()
      ivs.push(setInterval(ring, 5000))
    }
    const title = document.title
    let flip = false
    const label = onl.length ? `🛍 (${onl.length}) ONLINE order!` : `🔔 (${n}) New order!`
    const tv = setInterval(() => { flip = !flip; document.title = flip ? label : title }, 1000)
    return () => { ivs.forEach(clearInterval); clearInterval(tv); document.title = title }
  }, [groups.length, enabled, muted, limit])

  async function accept(list) {
    const ids = list.flatMap(g => g.items.map(i => i.id))
    if (!ids.length || busy) return
    setBusy(true)
    const { error } = await supabase.from('order_items').update({ accepted_at: new Date().toISOString() }).in('id', ids).is('accepted_at', null)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success(list.length > 1 ? `${list.length} orders sent to Kitchen / Bar` : 'Order sent to Kitchen / Bar ✅')
    setRows(r => r.filter(x => !ids.includes(x.id)))
  }
  async function reject(g) {
    if (!window.confirm(`Reject order ${g.order_no || ''}${g.table ? ' (Table ' + g.table + ')' : ''}?`)) return
    setBusy(true)
    const ids = g.items.map(i => i.id)
    const { error } = await supabase.from('order_items').update({ status: 'cancelled' }).in('id', ids)
    if (!error) {
      const { count } = await supabase.from('order_items').select('id', { count: 'exact', head: true }).eq('order_id', g.id).neq('status', 'cancelled')
      if (!count) await supabase.from('orders').update({ status: 'cancelled', notes: 'Rejected by cashier' }).eq('id', g.id)
    }
    setBusy(false)
    if (error) return toast.error(error.message)
    toast('Order rejected', { icon: '✖️' })
    setRows(r => r.filter(x => !ids.includes(x.id)))
  }

  if (!enabled) return null
  const n = groups.length
  return (
    <>
      {n > 0 && !open && (
        <div onClick={() => setOpen(true)} style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 900, background: '#c0392b', color: '#fff', padding: '10px 16px', textAlign: 'center', fontWeight: 700, cursor: 'pointer', animation: 'sbPulse 1.2s infinite' }}>
          {hasOnline ? '🛍 ONLINE order waiting — accept now! ' : '🔔 '}{n} new order{n > 1 ? 's' : ''} waiting for acceptance — tap to review
        </div>
      )}
      {inline ? (
        <button className={`tb-icon ${n ? 'has-red' : ''}`} onClick={() => setOpen(o => !o)} title="Incoming orders" aria-label="Incoming orders">
          <Bell size={20} />{n > 0 && <span className="tb-badge">{n}</span>}
        </button>
      ) : (
      <button className="fab-bell" onClick={() => setOpen(o => !o)} title="Incoming orders"
        style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 880, width: 54, height: 54, borderRadius: 27, border: 0, background: n ? '#c0392b' : '#182235', color: '#fff', fontSize: 24, cursor: 'pointer', boxShadow: '0 6px 18px rgba(0,0,0,.4)' }}>
        🔔{n > 0 && <span style={{ position: 'absolute', top: -4, right: -4, background: '#fff', color: '#c0392b', borderRadius: 11, minWidth: 22, height: 22, fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{n}</span>}
      </button>
      )}
      <style>{`@keyframes sbPulse{0%,100%{opacity:1}50%{opacity:.65}}`}</style>

      {open && (
        <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 950, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 640, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--s1,#0f151e)', color: 'var(--text,#f0f4ff)', borderRadius: '20px 20px 0 0', padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 18, flex: 1 }}>🔔 Incoming orders {n > 0 && `(${n})`}</div>
              {n > 1 && <button className="btn btn-primary" disabled={busy} onClick={() => accept(groups)}>✓ Accept all</button>}
              <button className="btn" onClick={() => setOpen(false)}>✕</button>
            </div>
            {!soundOk && <div onClick={() => { unlockAlarm(); setSoundOk(unlockAudio()) }} style={{ background: '#4a3512', padding: '8px 12px', borderRadius: 10, fontSize: 13, marginBottom: 10, cursor: 'pointer' }}>🔇 Tap here once to switch the reminder tone on</div>}
            <button className="btn btn-ghost" style={{ marginBottom: 10, marginRight: 8 }} onClick={() => { setDeviceAlarmOff(!devOff); setDevOff(!devOff) }}>{devOff ? '🔇 Alarm OFF on this device — tap to turn on' : '🔔 Alarm ON on this device'}</button>
            {n - groups.filter(g => g.online).length > 0 && <button className="btn" style={{ marginBottom: 10 }} onClick={() => setMuted(Date.now() + 60000)}>🔕 Mute bell for 1 min{hasOnline ? ' (online orders keep ringing)' : ''}</button>}
            {n === 0 && <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--t2,#9aa7bd)' }}>No orders waiting ✅</div>}
            {groups.map(g => {
              const el = g.online ? Math.max(0, Math.floor((now - new Date(g.time).getTime()) / 1000)) : 0
              const late = g.online && el > limit
              const mmss = x => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`
              const cur = !tenant?.currency || tenant.currency === 'LKR' ? 'Rs.' : tenant.currency
              const payLabel = { cash: '💵 Cash', card_on_delivery: '💳 Card machine at the door', bank_transfer: '🏦 Bank transfer', qr_pay: '📲 QR pay' }[g.pay] || g.pay
              const mapUrl = g.lat != null && g.lng != null ? `https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lng}` : g.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(g.address)}` : null
              return (
              <div key={g.id} style={{ border: late ? '2px solid #ef4444' : g.online ? '2px solid #f59e0b' : '1px solid var(--border,rgba(255,255,255,.1))', borderRadius: 14, padding: 12, marginBottom: 10, background: 'var(--s2,#151c28)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 800 }}>{g.online ? (g.type === 'delivery' ? '🛵 Delivery' : '🏪 Pickup') : g.table ? `Table ${g.table}` : 'Order'} <span style={{ fontWeight: 500, color: 'var(--t2,#9aa7bd)' }}>{g.order_no}</span></div>
                  <div style={{ fontSize: 12, color: 'var(--t2,#9aa7bd)' }}>{new Date(g.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--accent,#29b6f6)', margin: '2px 0 8px' }}>{g.by}{g.guest ? ` · ${g.guest}` : ''}</div>
                {g.online && (
                  <div style={{ background: late ? 'rgba(239,68,68,.15)' : 'rgba(245,158,11,.12)', borderRadius: 10, padding: '8px 10px', marginBottom: 8, fontSize: 13.5, lineHeight: 1.5 }}>
                    <div style={{ fontWeight: 800, color: late ? '#ef4444' : '#f59e0b' }}>{late ? `🚨 LATE +${mmss(el - limit)}` : `⏱ ${mmss(el)} / ${mmss(limit)}`} — accept quickly</div>
                    <div>👤 {g.cname || '—'} · 📞 {g.phone ? <a href={`tel:${g.phone}`} style={{ color: 'inherit', fontWeight: 700 }}>{g.phone}</a> : '—'}</div>
                    {g.type === 'delivery' && g.address && <div>📍 {g.address}</div>}
                    {mapUrl && g.type === 'delivery' && <a href={mapUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent,#29b6f6)', fontWeight: 700 }}>🗺 {g.lat != null ? 'Open customer location in Google Maps' : 'Search address in Google Maps'}</a>}
                    <div>{payLabel}{g.ref ? ` · Ref: ${g.ref}` : ''}</div>
                    {(g.pay === 'bank_transfer' || g.pay === 'qr_pay') && <div style={{ color: '#f59e0b' }}>⚠ Check the money has arrived before you accept.</div>}
                    <div style={{ fontWeight: 800 }}>Total {cur} {g.total.toLocaleString(undefined, { maximumFractionDigits: 2 })}{g.fee > 0 ? ` (incl. delivery ${cur} ${g.fee.toLocaleString()})` : ''}</div>
                  </div>
                )}
                {g.items.map(i => (
                  <div key={i.id} style={{ fontSize: 14.5, padding: '2px 0' }}>
                    <b>{i.quantity} ×</b> {i.name}
                    {i.notes && <div style={{ fontSize: 12.5, color: '#ffb74d', marginLeft: 22 }}>** {i.notes}</div>}
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button className="btn" style={{ flex: 1, color: '#ff6b6b' }} disabled={busy} onClick={() => reject(g)}>✖ Reject</button>
                  <button className="btn btn-primary" style={{ flex: 2 }} disabled={busy} onClick={() => accept([g])}>✓ Accept & send</button>
                </div>
              </div>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}
