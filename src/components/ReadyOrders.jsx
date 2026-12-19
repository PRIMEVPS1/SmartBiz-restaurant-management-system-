// src/components/ReadyOrders.jsx
// Cashier: orders that the Kitchen / Bar finished ("ready" / "served") and are not billed yet.
// A short chime + toast when a new order becomes ready; the 🍽 button lists them with a Bill shortcut.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { UtensilsCrossed } from 'lucide-react'
import { setOrderStage } from '../lib/orderFlow'

let ctx = null
function unlock() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume() } catch { /* no audio */ } }
function ding() {
  if (!ctx || ctx.state !== 'running') return
  const t0 = ctx.currentTime
  ;[[988, 0], [1318, 0.18]].forEach(([f, d]) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.3)
    o.connect(g); g.connect(ctx.destination); o.start(t0 + d); o.stop(t0 + d + 0.35)
  })
}

export default function ReadyOrders({ inline = false }) {
  const navigate = useNavigate()
  const { tenant, staff } = useStore()
  const enabled = !!tenant?.id && ['owner', 'manager', 'cashier'].includes(staff?.role)
  const touchless = tenant?.kds_kitchen_touch === false || tenant?.kds_bar_touch === false   // cashier moves orders through the kitchen stages
  const [rows, setRows] = useState([])
  const [open, setOpen] = useState(false)
  const seenReady = useRef(null)          // ids already known as "ready" (null = first load, stay silent)

  async function load() {
    if (!enabled || !navigator.onLine) return
    const q = cols => supabase.from('orders').select(cols)
      .eq('tenant_id', tenant.id).in('status', touchless ? ['pending', 'preparing', 'ready', 'served'] : ['ready', 'served']).order('updated_at', { ascending: true }).limit(60)
    let { data, error } = await q('id, order_number, type, status, updated_at, source, customer_name, restaurant_tables(number)')
    if (error) ({ data, error } = await q('id, order_number, type, status, updated_at, restaurant_tables(number)'))   // SQL patch 15 not run yet
    if (error) return
    let list = data || []
    if (list.length) {      // already paid but the status never reached the server → hide and fix
      const { data: paid } = await supabase.from('bills').select('order_id').in('order_id', list.map(o => o.id)).eq('payment_status', 'paid')
      const paidIds = new Set((paid || []).map(b => b.order_id))
      if (paidIds.size) {
        list = list.filter(o => !paidIds.has(o.id))
        supabase.from('orders').update({ status: 'billed' }).in('id', [...paidIds]).then(() => {})
      }
    }
    const nowReady = list.filter(o => o.status === 'ready')
    if (seenReady.current) {
      const fresh = nowReady.filter(o => !seenReady.current.has(o.id))
      if (fresh.length) {
        ding()
        toast(`🍽 Ready: ${fresh.map(o => o.restaurant_tables?.number || o.order_number).join(', ')}`, { duration: 6000 })
      }
    }
    seenReady.current = new Set(nowReady.map(o => o.id))
    setRows(list)
  }

  useEffect(() => {
    if (!enabled) { setRows([]); return }
    seenReady.current = null
    load()
    const ch = supabase.channel('ready-' + tenant.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, () => load())
      .subscribe()
    const iv = setInterval(load, 10000)
    window.addEventListener('pointerdown', unlock)
    return () => { supabase.removeChannel(ch); clearInterval(iv); window.removeEventListener('pointerdown', unlock) }
  }, [enabled, tenant?.id, touchless])

  async function stage(o, st) {
    try { await setOrderStage(o.id, st); load() } catch (e) { toast.error(e.message || 'Failed') }
  }

  if (!enabled) return null
  const n = rows.length
  return (
    <>
      {inline ? (
        <button className={`tb-icon ${n ? 'has-green' : ''}`} onClick={() => setOpen(o => !o)} title="Ready to bill" aria-label="Ready to bill">
          <UtensilsCrossed size={20} />{n > 0 && <span className="tb-badge green">{n}</span>}
        </button>
      ) : (
      <button className="fab-bell" onClick={() => setOpen(o => !o)} title="Ready to bill"
        style={{ position: 'fixed', right: 80, bottom: 16, zIndex: 880, width: 54, height: 54, borderRadius: 27, border: 0, background: n ? '#15803d' : '#182235', color: '#fff', fontSize: 24, cursor: 'pointer', boxShadow: '0 6px 18px rgba(0,0,0,.4)' }}>
        🍽{n > 0 && <span style={{ position: 'absolute', top: -4, right: -4, background: '#fff', color: '#15803d', borderRadius: 11, minWidth: 22, height: 22, fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{n}</span>}
      </button>
      )}

      {open && (
        <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 950, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 640, maxHeight: '88dvh', overflowY: 'auto', background: 'var(--s1,#0f151e)', color: 'var(--text,#f0f4ff)', borderRadius: '20px 20px 0 0', padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 18, flex: 1 }}>🍽 {touchless ? 'Kitchen & billing' : 'Ready to bill'} {n > 0 && `(${n})`}</div>
              <button className="btn" onClick={() => setOpen(false)}>✕</button>
            </div>
            {n === 0 && <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--t2,#9aa7bd)' }}>Nothing waiting for the bill ✅</div>}
            {rows.map(o => (
              <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--border,rgba(255,255,255,.1))', borderRadius: 14, padding: 12, marginBottom: 8, background: 'var(--s2,#151c28)' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 800 }}>{o.restaurant_tables?.number ? `Table ${o.restaurant_tables.number}` : o.source === 'online' ? `${o.type === 'delivery' ? '🛵 Online delivery' : '🥡 Online pickup'}${o.customer_name ? ' · ' + o.customer_name : ''}` : (o.type === 'takeaway' ? 'Takeaway' : 'Order')} <span style={{ fontWeight: 500, color: 'var(--t2,#9aa7bd)' }}>{o.order_number}</span></div>
                  <div style={{ fontSize: 12.5, color: o.status === 'ready' ? '#4ade80' : 'var(--t2,#9aa7bd)' }}>{{ pending: '⏳ Waiting', preparing: '🍳 Cooking', ready: '🟢 Ready — food is out', served: '🛎 Served' }[o.status]}</div>
                </div>
                {o.status === 'pending'   && <button className="btn" onClick={() => stage(o, 'preparing')}>▶ Start</button>}
                {o.status === 'preparing' && <button className="btn" onClick={() => stage(o, 'ready')}>✓ Ready</button>}
                {o.status === 'ready'     && !(o.source === 'online' && o.type === 'delivery') && <button className="btn" onClick={() => stage(o, 'served')}>🛎 {o.source === 'online' ? 'Handed over' : 'Served'}</button>}
                {o.status === 'ready'     && o.source === 'online' && o.type === 'delivery' && <button className="btn btn-primary" onClick={() => { setOpen(false); navigate('/online-orders') }}>🛵 Assign rider</button>}
                {(o.status === 'served' || (o.status === 'ready' && !(o.source === 'online' && o.type === 'delivery'))) && <button className="btn btn-primary" onClick={() => { setOpen(false); navigate(`/pos/${o.id}`) }}>💳 Bill</button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
