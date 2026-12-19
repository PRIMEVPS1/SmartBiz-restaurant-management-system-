// src/pages/KitchenPage.jsx — Kitchen Display (KDS)
//   /kitchen                         → everything
//   /kitchen?station=kitchen         → only dishes of categories set to "Kitchen"
//   /kitchen?station=bar             → only dishes of categories set to "Bar"
//   add &display=1                   → full-screen window without the sidebar (one window per monitor)
// Items that still wait for the cashier's acceptance (accepted_at = null) are never shown here.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { localGetAll, localPut } from '../lib/offlineDB'
import { useStore } from '../store/useStore'
import { isOnline } from '../lib/supabase'
import toast from 'react-hot-toast'
import { ChefHat, Wine, LayoutGrid, Maximize2, Monitor, RefreshCw, Check, Play, Undo2, BellRing, Clock, CircleCheck, Circle, Eye } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import './KitchenPage.css'

const STATIONS = { all: { label: 'All', icon: '🍽️' }, kitchen: { label: 'Kitchen', icon: '🍳' }, bar: { label: 'Bar', icon: '🍹' } }
const ST_ICON = { all: LayoutGrid, kitchen: ChefHat, bar: Wine }
const isAccepted = i => i.accepted_at !== null            // undefined (old DB) counts as accepted

export default function KitchenPage() {
  const { tenant } = useStore()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const station = STATIONS[params.get('station')] ? params.get('station') : 'all'
  const display = params.get('display') === '1'

  const [tickets, setTickets] = useState([])
  const [stOf, setStOf]       = useState({})            // menu_item_id → station
  const [filter, setFilter]   = useState('active')      // active | ready | all
  const [loading, setLoading] = useState(true)
  const [, setTick]           = useState(0)
  const [screensOpen, setScreensOpen] = useState(false)
  const seen = useRef(null)                              // accepted item ids already known (for the new-order beep)
  const stRef = useRef(station); stRef.current = station
  const mapAt = useRef(0)

  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 30000); return () => clearInterval(t) }, [])
  useEffect(() => { seen.current = null; loadTickets() }, [tenant?.id, station])

  useEffect(() => {
    if (!tenant) return
    const sub = supabase.channel(`kds-${station}-${tenant.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, () => loadTickets())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items', filter: `tenant_id=eq.${tenant.id}` }, () => loadTickets())
      .subscribe()
    const iv = setInterval(loadTickets, 15000)           // safety net
    return () => { supabase.removeChannel(sub); clearInterval(iv) }
  }, [tenant?.id, station])

  async function loadMap() {
    if (Date.now() - mapAt.current < 60000) return
    try {
      let cats, items
      if (isOnline()) {
        const [c, i] = await Promise.all([
          supabase.from('menu_categories').select('id,station').eq('tenant_id', tenant.id),
          supabase.from('menu_items').select('id,category_id').eq('tenant_id', tenant.id),
        ])
        cats = c.data || []; items = i.data || []
      } else { cats = await localGetAll('menu_categories'); items = await localGetAll('menu_items') }
      const byCat = Object.fromEntries(cats.map(c => [c.id, c.station || 'kitchen']))
      setStOf(Object.fromEntries(items.map(i => [i.id, byCat[i.category_id] || 'kitchen'])))
      mapAt.current = Date.now()
    } catch (e) { console.error(e) }
  }

  async function loadTickets() {
    if (!tenant) return
    try {
      await loadMap()
      let list
      if (isOnline()) {
        const { data } = await supabase.from('orders').select('*, order_items(*), restaurant_tables(number)')
          .eq('tenant_id', tenant.id).in('status', ['pending', 'confirmed', 'preparing', 'ready']).order('created_at', { ascending: true })
        list = data || []
      } else {
        const orders = await localGetAll('orders'), items = await localGetAll('order_items'), tables = await localGetAll('restaurant_tables')
        list = orders.filter(o => ['pending', 'confirmed', 'preparing', 'ready'].includes(o.status))
          .map(o => ({ ...o, order_items: items.filter(i => i.order_id === o.id), restaurant_tables: tables.find(t => t.id === o.table_id) }))
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      }
      setTickets(list)
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  // tickets as THIS screen sees them (accepted items of this station only)
  const view = useMemo(() => tickets.map(t => {
    let items = (t.order_items || []).filter(i => i.status !== 'cancelled' && isAccepted(i))
    if (station !== 'all') items = items.filter(i => i.status !== 'served' && (stOf[i.menu_item_id] || 'kitchen') === station)
    let status = t.status
    if (station !== 'all') {
      status = items.length && items.every(i => i.status === 'ready') ? 'ready'
             : items.some(i => i.status === 'preparing' || i.status === 'ready') ? 'preparing' : 'pending'
    }
    return { ...t, items, vstatus: status }
  }).filter(t => t.items.length > 0), [tickets, station, stOf])

  // beep when NEW accepted items for this screen arrive
  useEffect(() => {
    const ids = new Set(view.flatMap(t => t.items.map(i => i.id)))
    if (seen.current) {
      const fresh = view.filter(t => t.items.some(i => !seen.current.has(i.id)))
      if (fresh.length) { playBeep(); toast(`🔔 New order: ${fresh.map(t => t.restaurant_tables?.number || t.order_number).join(', ')}`, { icon: STATIONS[station].icon }) }
    }
    seen.current = ids
  }, [view])

  function playBeep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      ;[[880, 0], [660, 0.22]].forEach(([f, d]) => {
        const o = ctx.createOscillator(), g = ctx.createGain()
        o.frequency.value = f; g.gain.value = 0.4; o.connect(g); g.connect(ctx.destination)
        o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.18)
      })
    } catch { /* ignore */ }
  }

  async function writeOrder(order, status) {
    await localPut('orders', { ...order, status, updated_at: new Date().toISOString() })
    if (isOnline()) await supabase.from('orders').update({ status }).eq('id', order.id)
  }
  async function writeItems(list, status) {
    for (const i of list) await localPut('order_items', { ...i, status })
    if (isOnline() && list.length) await supabase.from('order_items').update({ status }).in('id', list.map(i => i.id))
  }

  // order-level status follows its items (used by the Kitchen / Bar screens)
  async function syncOrder(orderId, patch) {
    const t = tickets.find(x => x.id === orderId); if (!t) return
    const all = (t.order_items || []).filter(i => i.status !== 'cancelled' && isAccepted(i)).map(i => patch[i.id] ? { ...i, status: patch[i.id] } : i)
    if (!all.length) return
    const st = all.every(i => i.status === 'served') ? 'served'
             : all.every(i => i.status === 'ready' || i.status === 'served') ? 'ready'
             : all.some(i => i.status !== 'pending') ? 'preparing' : null
    if (st && st !== t.status) await writeOrder(t, st)
  }

  // ── actions ──
  async function updateOrderStatus(ticket, status) {          // "All" screen: whole order
    try {
      await writeOrder(ticket, status)
      setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, status } : t))
      toast.success(`Order ${ticket.order_number} → ${status}`)
    } catch { toast.error('Update failed') }
  }
  async function stationAction(ticket, status) {              // Kitchen / Bar screen: this station's items only
    try {
      const mine = ticket.items
      await writeItems(mine, status)
      const patch = Object.fromEntries(mine.map(i => [i.id, status]))
      await syncOrder(ticket.id, patch)
      setTickets(prev => prev.map(t => t.id !== ticket.id ? t : { ...t, order_items: t.order_items.map(i => patch[i.id] ? { ...i, status } : i) }))
      toast.success(`${ticket.restaurant_tables?.number || ticket.order_number} → ${status}`)
      loadTickets()
    } catch { toast.error('Update failed') }
  }
  async function updateItemStatus(item, status) {
    try {
      await writeItems([item], status)
      await syncOrder(item.order_id, { [item.id]: status })
      setTickets(prev => prev.map(t => ({ ...t, order_items: t.order_items?.map(i => i.id === item.id ? { ...i, status } : i) })))
    } catch { toast.error('Update failed') }
  }

  const act = station === 'all' ? updateOrderStatus : stationAction
  const isActive = t => ['pending', 'confirmed', 'preparing'].includes(t.vstatus)
  const filtered = filter === 'active' ? view.filter(isActive) : filter === 'ready' ? view.filter(t => t.vstatus === 'ready') : view
  const warnMin   = Number(tenant?.kds_warn_min)   || 10
  const urgentMin = Number(tenant?.kds_urgent_min) || 20
  const urgency = t => { const m = Math.floor((Date.now() - new Date(t.created_at)) / 60000); return m >= urgentMin ? 'urgent' : m >= warnMin ? 'mid' : 'new' }
  // Kitchen / Bar screens without a touch screen: view only — the cashier moves the order on (Orders page / 🍽 panel)
  const readOnly = (station === 'kitchen' && tenant?.kds_kitchen_touch === false) || (station === 'bar' && tenant?.kds_bar_touch === false)
  const elapsed = ts => { const m = Math.floor((Date.now() - new Date(ts)) / 60000); return m < 1 ? t('kd.justNow') : `${m}m` }
  const setStation = s => setParams(p => { const n = new URLSearchParams(p); if (s === 'all') n.delete('station'); else n.set('station', s); return n }, { replace: true })
  const fullscreen = () => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() } catch { /* ignore */ } }

  const nActive = view.filter(isActive).length
  const nReady  = view.filter(x => x.vstatus === 'ready').length
  const StIcon  = ST_ICON[station]

  return (
    <div className={`page-wrap kds-wrap ${display ? 'kds-display' : ''}`}>
      <div className="topbar">
        <div className="topbar-title">
          <StIcon size={20} className="kds-title-ico" /> {display && station !== 'all' ? t('kd.' + station).toUpperCase() : t('kd.title')} <small>{display ? (tenant?.name || '') : ''}</small>
        </div>
        <div className="kds-tools">
          <span className="live-badge">● {t('kd.live')}</span>
          <span className="kds-count">{filtered.length} {t('kd.tickets')}</span>
          {display && <button className="btn kds-tool" onClick={fullscreen} title={t('kd.fullscreen')}><Maximize2 size={16} /> <span>{t('kd.fullscreen')}</span></button>}
          {!display && <button className="btn kds-tool" onClick={() => setScreensOpen(true)} title={t('kd.screens')}><Monitor size={16} /> <span>{t('kd.screens')}</span></button>}
          <button className="btn kds-tool" onClick={loadTickets} title={t('kd.refresh')}><RefreshCw size={16} /></button>
        </div>
      </div>

      <div className="kds-body">
        {readOnly && <div className="kds-viewonly"><Eye size={16} /> {t('kd.viewOnly')}</div>}
        <div className="kds-filters">
          {!display && (
            <div className="kds-seg">
              {Object.keys(STATIONS).map(s => { const I = ST_ICON[s]; return (
                <button key={s} className={`kds-seg-btn ${station === s ? 'active' : ''}`} onClick={() => setStation(s)}><I size={16} /> {t('kd.' + s)}</button>
              ) })}
            </div>
          )}
          <div className="kds-tabs">
            {[
              { k: 'active', l: t('kd.active'), n: nActive },
              { k: 'ready',  l: t('kd.ready'),  n: nReady },
              { k: 'all',    l: t('kd.allTab'), n: view.length },
            ].map(f => (
              <button key={f.k} className={`kds-tab kt2-${f.k} ${filter === f.k ? 'active' : ''}`} onClick={() => setFilter(f.k)}>{f.l} <b>{f.n}</b></button>
            ))}
          </div>
          {!readOnly && filter === 'ready' && filtered.length > 0 && (
            <button className="btn btn-primary kds-clear"
              onClick={async () => { if (window.confirm(t('kd.confirmClear'))) { for (const x of filtered) await act(x, 'served') } }}><Check size={16} /> {t('kd.clearAll')}</button>
          )}
        </div>

        {loading
          ? <div className="empty-state" style={{ padding: 80 }}>{t('kd.loading')}</div>
          : filtered.length === 0
            ? <div className="kds-empty">
                <div className="kds-empty-ico"><StIcon size={54} strokeWidth={1.4} /></div>
                <div className="kds-empty-title">{filter === 'ready' ? t('kd.noReady') : station === 'bar' ? t('kd.clearBar') : t('kd.clearKitchen')}</div>
                <div className="kds-empty-sub">{t('kd.newAuto')}</div>
              </div>
            : <div className="kds-grid">
                {filtered.map(ticket => (
                  <KDSTicket key={ticket.id} ticket={ticket} urgency={urgency(ticket)} elapsed={elapsed(ticket.created_at)}
                    onStatus={act} onItemStatus={updateItemStatus} stationMode={station !== 'all'} readOnly={readOnly} />
                ))}
              </div>}
      </div>

      {screensOpen && <ScreensModal onClose={() => setScreensOpen(false)} />}
    </div>
  )
}

function KDSTicket({ ticket, urgency, elapsed, onStatus, onItemStatus, stationMode, readOnly }) {
  const { t } = useI18n()
  const isDelivery = ticket.type === 'delivery'
  const tableNum = ticket.restaurant_tables?.number || (ticket.room_id ? t('kd.room') : isDelivery ? '🛵 DELIVERY' : t('kd.takeaway'))
  const pack = !ticket.restaurant_tables?.number && !ticket.room_id          // takeaway / delivery → pack it, no table to serve
  const online = ticket.source === 'online'
  const status = ticket.vstatus
  const waiting = status === 'pending' || status === 'confirmed'
  const total = ticket.items.length
  const nDone = ticket.items.filter(i => i.status === 'ready').length
  const allReady = nDone === total
  return (
    <div className={`kds-card kds-${urgency} ks-${waiting ? 'pending' : status}`}>
      <div className="kds-head">
        <div className="kds-id">
          <div className="kds-table">{tableNum}</div>
          <div className="kds-num">{ticket.order_number}</div>
          <div className={`kds-kind ${pack ? 'pack' : 'serve'}`}>{pack ? '📦 PACK' : '🍽 SERVE'}{online ? ' · ONLINE' : ''}</div>
          {online && ticket.customer_name && <div className="kds-num">{ticket.customer_name}</div>}
        </div>
        <div className="kds-meta">
          <span className={`kds-time kt-${urgency}`}><Clock size={14} /> {elapsed}</span>
          <span className={`kds-status kst-${waiting ? 'pending' : status}`}>{t('kd.' + (waiting ? 'pending' : status))}</span>
        </div>
      </div>
      <div className="kds-progress" title={`${nDone}/${total}`}><i style={{ width: `${total ? (nDone / total) * 100 : 0}%` }} /></div>
      <div className="kds-items">
        {ticket.items.map(item => (
          <div key={item.id} className={`kds-item ki-${item.status}`}>
            <div className="ki-qty">{item.quantity}</div>
            <div className="ki-info">
              <div className="ki-name">{item.name}</div>
              {item.notes && <div className="ki-note">⚠ {item.notes}</div>}
            </div>
            {readOnly
              ? <span className={`ki-check ro ${item.status === 'ready' ? 'done' : ''}`}>{item.status === 'ready' ? <CircleCheck size={26} /> : null}</span>
              : <button className={`ki-check ${item.status === 'ready' ? 'done' : ''}`} aria-label={t('kd.done')}
                  onClick={() => onItemStatus(item, item.status === 'ready' ? 'preparing' : 'ready')}>
                  {item.status === 'ready' ? <CircleCheck size={26} /> : <Circle size={26} />}
                </button>}
          </div>
        ))}
      </div>
      {!readOnly && <div className="kds-foot">
        {waiting && (
          <button className="kds-btn kb-start" onClick={() => onStatus(ticket, 'preparing')}><Play size={18} /> {t('kd.start')}</button>
        )}
        {status === 'preparing' && (
          <>
            <button className="kds-btn kb-bump" onClick={() => onStatus(ticket, 'pending')} aria-label={t('kd.back')}><Undo2 size={18} /></button>
            <button className="kds-btn kb-done" onClick={() => onStatus(ticket, 'ready')} disabled={!stationMode && !allReady}><Check size={18} /> {t('kd.readyToServe')}</button>
          </>
        )}
        {status === 'ready' && (
          <button className="kds-btn kb-served" onClick={() => onStatus(ticket, 'served')}><BellRing size={18} /> {stationMode ? t('kd.doneClear') : t('kd.markServed')}</button>
        )}
      </div>}
    </div>
  )
}

// Open Kitchen / Bar on different monitors of THIS computer
function ScreensModal({ onClose }) {
  const [screens, setScreens] = useState(null)   // null = not asked, [] = not supported
  const [assign, setAssign]   = useState({})
  const url = s => `${location.origin}/kitchen?station=${s}&display=1`

  async function detect() {
    if (!('getScreenDetails' in window)) { setScreens([]); return }
    try {
      const d = await window.getScreenDetails()
      setScreens(d.screens)
      setAssign(Object.fromEntries(d.screens.map((s, i) => [i, i === 0 ? '' : i === 1 ? 'kitchen' : i === 2 ? 'bar' : ''])))
    } catch { setScreens([]) }
  }
  function openAssigned() {
    screens.forEach((s, i) => {
      const st = assign[i]; if (!st) return
      const l = s.availLeft ?? s.left, t = s.availTop ?? s.top, w = s.availWidth ?? s.width, h = s.availHeight ?? s.height
      window.open(url(st), 'sbkds-' + st, `popup=yes,left=${l},top=${t},width=${w},height=${h}`)
    })
    onClose()
  }
  const openOne = st => window.open(url(st), 'sbkds-' + st, 'popup=yes,width=1200,height=800')
  const btn = { padding: '12px 16px', borderRadius: 12, border: '1px solid var(--border2,rgba(255,255,255,.15))', background: 'var(--s2)', color: 'var(--text)', cursor: 'pointer', fontWeight: 700, fontFamily: 'inherit' }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head"><div className="modal-title">🖥 Kitchen / Bar screens</div><button className="modal-close" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <div style={{ fontSize: 13, color: 'var(--t2)', marginBottom: 12, lineHeight: 1.55 }}>
            Show the Kitchen and the Bar on separate monitors of this computer. Each window shows only its own dishes.
          </div>
          {screens === null && <button style={{ ...btn, width: '100%', background: 'var(--accent)', color: '#04131c', border: 0 }} onClick={detect}>🔍 Detect my monitors</button>}
          {screens && screens.length > 0 && (
            <>
              {screens.map((s, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <div style={{ flex: 1, fontSize: 14 }}>🖥 Monitor {i + 1} <span style={{ color: 'var(--t2)', fontSize: 12 }}>{s.label || ''} {s.width}×{s.height}</span></div>
                  <select className="input" style={{ width: 150 }} value={assign[i] || ''} onChange={e => setAssign(a => ({ ...a, [i]: e.target.value }))}>
                    <option value="">— nothing —</option><option value="kitchen">🍳 Kitchen</option><option value="bar">🍹 Bar</option><option value="all">🍽️ All</option>
                  </select>
                </div>
              ))}
              <button style={{ ...btn, width: '100%', background: 'var(--accent)', color: '#04131c', border: 0, marginTop: 6 }} onClick={openAssigned}>▶ Open on these monitors</button>
              <div style={{ fontSize: 12, color: 'var(--t2)', marginTop: 8 }}>Tip: in each window press <b>⛶ Full screen</b>. Allow pop-ups for this site if the browser asks.</div>
            </>
          )}
          {screens && screens.length === 0 && (
            <div style={{ fontSize: 13, color: '#ffb74d', marginBottom: 10 }}>
              This browser cannot place windows automatically. Use Chrome / Edge, or open each window and drag it to the monitor yourself:
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button style={{ ...btn, flex: 1 }} onClick={() => openOne('kitchen')}>🍳 Open Kitchen window</button>
            <button style={{ ...btn, flex: 1 }} onClick={() => openOne('bar')}>🍹 Open Bar window</button>
          </div>
        </div>
      </div>
    </div>
  )
}
