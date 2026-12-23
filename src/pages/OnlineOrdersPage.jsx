// src/pages/OnlineOrdersPage.jsx — cashier / owner: online orders, assign delivery riders (link per rider, no login), see delivered + payment collected, customer reviews
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Phone, Navigation, UserPlus, Copy, MessageCircle, Star } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'
import './OnlineOrdersAdmin.css'

const COLS = 'id,order_number,status,type,created_at,customer_name,customer_phone,delivery_address,customer_lat,customer_lng,total,delivery_fee,payment_pref,pay_ref,rider_id,rider_assigned_at,delivery_status,delivered_at,cash_collected,collected_amount,review_stars,review_comment,order_items(name,quantity,status,accepted_at)'

export default function OnlineOrdersPage() {
  const { L } = useTr()
  const { tenant, staff } = useStore()
  const [orders, setOrders] = useState([])
  const [riders, setRiders] = useState([])
  const [tab, setTab] = useState('active')
  const [showRiders, setShowRiders] = useState(false)
  const [rf, setRf] = useState({ name: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [needSql, setNeedSql] = useState(false)
  const [cash, setCash] = useState([])          // delivered orders where the rider collected money

  const cur = !tenant?.currency || tenant.currency === 'LKR' ? 'Rs.' : tenant.currency
  const money = n => `${cur} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`

  async function load() {
    if (!tenant?.id) return
    const since = new Date(Date.now() - 2 * 86400000).toISOString()
    const [o, r] = await Promise.all([
      supabase.from('orders').select(COLS).eq('tenant_id', tenant.id).eq('source', 'online').gte('created_at', since).order('created_at', { ascending: false }).limit(150),
      supabase.from('delivery_riders').select('*').eq('tenant_id', tenant.id).order('created_at'),
    ])
    if (r.error && /delivery_riders/.test(r.error.message || '')) { setNeedSql(true) }
    if (!o.error) setOrders(o.data || [])
    else {
      // SQL patch 18 not run yet → load without the new columns
      const o2 = await supabase.from('orders').select('id,order_number,status,type,created_at,customer_name,customer_phone,delivery_address,customer_lat,customer_lng,total,delivery_fee,payment_pref,pay_ref,order_items(name,quantity,status,accepted_at)').eq('tenant_id', tenant.id).eq('source', 'online').gte('created_at', since).order('created_at', { ascending: false }).limit(150)
      setOrders(o2.data || []); setNeedSql(true)
    }
    if (!r.error) setRiders(r.data || [])
    const c = await supabase.from('orders').select('id,order_number,rider_id,collected_amount,delivered_at,rider_cash_received_at,customer_name')
      .eq('tenant_id', tenant.id).eq('source', 'online').eq('cash_collected', true)
      .gte('delivered_at', new Date(Date.now() - 14 * 86400000).toISOString()).order('delivered_at', { ascending: false }).limit(300)
    if (!c.error) setCash(c.data || [])
  }

  async function receiveCash(riderId, ids, total) {
    // the money goes into the cashier's OPEN cash shift (Cash Drawer → ▲ In), so the drawer balance stays right
    const { data: shift } = await supabase.from('cash_shifts').select('id').eq('tenant_id', tenant.id).eq('status', 'open').order('opened_at', { ascending: false }).limit(1).maybeSingle()
    const rName = riderOf(riderId)?.name || 'rider'
    const msg = `${L('Received', 'ලැබුණා', 'பெறப்பட்டது')} ${money(total)} ${L('from', 'ගෙන්', 'இடமிருந்து')} ${rName}?`
      + (shift ? '' : `\n\n⚠ ${L('No open cash shift — it will NOT be added to the Cash Drawer. Open a shift first if you want that.', 'ක්‍රියාත්මක cash shift එකක් නැහැ — Cash Drawer එකට එකතු වෙන්නේ නැහැ. ඕන නම් කලින් shift එකක් open කරන්න.', 'திறந்த cash shift இல்லை — Cash Drawer-இல் சேராது.')}`)
    if (!window.confirm(msg)) return
    if (shift) {
      const { error: me } = await supabase.from('cash_movements').insert({
        tenant_id: tenant.id, shift_id: shift.id, type: 'in', amount: Number(total),
        reason: `Rider cash: ${rName} (${ids.length} ${ids.length > 1 ? 'orders' : 'order'})`, staff_id: staff?.id || null,
      })
      if (me) return toast.error(me.message)
    }
    const { error } = await supabase.from('orders').update({ rider_cash_received_at: new Date().toISOString(), rider_cash_received_by: staff?.id || null }).in('id', ids)
    if (error) return toast.error(error.message)
    toast.success('💰 ' + L('Cash received', 'Cash ලැබුණා', 'பணம் பெறப்பட்டது')); load()
  }

  useEffect(() => {
    if (!tenant?.id) return
    load()
    const ch = supabase.channel('onlineorders-' + tenant.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, () => load())
      .subscribe()
    const iv = setInterval(load, 15000)
    return () => { supabase.removeChannel(ch); clearInterval(iv) }
  }, [tenant?.id])

  const isDone = o => o.status === 'cancelled' || (o.type === 'delivery' ? !!o.delivered_at : ['served', 'billed', 'completed', 'paid'].includes(o.status)) || ['completed', 'paid'].includes(o.status)
  const list = useMemo(() => orders.filter(o => tab === 'active' ? !isDone(o) : isDone(o)), [orders, tab])
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0)
  const cashByRider = useMemo(() => {
    const m = {}
    for (const c of cash) {
      const k = c.rider_id || 'none'
      m[k] = m[k] || { out: [], recvToday: 0 }
      if (!c.rider_cash_received_at) m[k].out.push(c)
      else if (new Date(c.rider_cash_received_at) >= todayStart) m[k].recvToday += Number(c.collected_amount || 0)
    }
    return m
  }, [cash])
  const outstandingTotal = Object.values(cashByRider).reduce((a, x) => a + x.out.reduce((s, c) => s + Number(c.collected_amount || 0), 0), 0)
  const activeRiders = riders.filter(r => r.active)
  const riderOf = id => riders.find(r => r.id === id)
  const link = r => `${window.location.origin}/rider/${r.token}`

  const rndPin = () => String(Math.floor(Math.random() * 10000)).padStart(4, '0')
  const rndToken = () => Array.from(crypto.getRandomValues(new Uint8Array(20))).map(b => b.toString(16).padStart(2, '0')).join('')
  async function newPin(r) {
    const { error } = await supabase.from('delivery_riders').update({ pin: rndPin(), pin_fails: 0, pin_locked_until: null }).eq('id', r.id)
    if (error) return toast.error(error.message)
    toast.success(L('New PIN set', 'අලුත් PIN එක දැම්මා', 'புதிய PIN அமைக்கப்பட்டது')); load()
  }
  async function newLink(r) {
    if (!window.confirm(L('The old link will stop working and the rider must open the new one. Continue?', 'පරණ link එක වැඩ කරන්නේ නැහැ, rider අලුත් link එක open කරන්න ඕන. ඉදිරියට යමුද?', 'பழைய இணைப்பு செயல்படாது; ரைடர் புதிய இணைப்பைத் திறக்க வேண்டும். தொடரவா?'))) return
    const { error } = await supabase.from('delivery_riders').update({ token: rndToken(), push_sub: null }).eq('id', r.id)
    if (error) return toast.error(error.message)
    toast.success(L('New link created', 'අලුත් link එක හැදුවා', 'புதிய இணைப்பு உருவாக்கப்பட்டது')); load()
  }
  async function addRider() {
    const name = rf.name.trim()
    if (name.length < 2) return toast.error(L('Enter the rider name', 'Rider ගේ නම ඇතුළත් කරන්න', 'ரைடர் பெயரை உள்ளிடவும்'))
    setBusy(true)
    const { error } = await supabase.from('delivery_riders').insert({ tenant_id: tenant.id, name, phone: rf.phone.trim() || null, pin: rndPin() })
    setBusy(false)
    if (error) return toast.error(/delivery_riders/.test(error.message) ? L('Run SQL patch 18 first', 'මුලින් SQL patch 18 run කරන්න', 'முதலில் SQL patch 18 இயக்கவும்') : error.message)
    setRf({ name: '', phone: '' }); load()
  }
  async function toggleRider(r) {
    const { error } = await supabase.from('delivery_riders').update({ active: !r.active }).eq('id', r.id)
    if (error) return toast.error(error.message)
    load()
  }
  async function assign(o, riderId) {
    if (!riderId) {
      const { error } = await supabase.from('orders').update({ rider_id: null, rider_assigned_at: null, delivery_status: null }).eq('id', o.id)
      if (error) return toast.error(error.message); return load()
    }
    const { error } = await supabase.from('orders').update({ rider_id: riderId, rider_assigned_at: new Date().toISOString(), delivery_status: 'assigned' }).eq('id', o.id)
    if (error) return toast.error(error.message)
    toast.success('🛵 ' + L('Rider assigned', 'Rider assign කළා', 'ரைடர் ஒதுக்கப்பட்டது'))
    try { supabase.functions.invoke('rider-push', { body: { order_id: o.id } }).then(({ data }) => { if (data && data.ok) toast.success('🔔 ' + L('Alert sent to rider', 'Rider ට alert එක ගියා', 'ரைடருக்கு அறிவிப்பு சென்றது')) }).catch(() => {}) } catch { /* push is optional */ }
    load()
  }
  function copy(text) { navigator.clipboard?.writeText(text); toast.success(L('Link copied', 'Link එක copy කළා', 'இணைப்பு நகலெடுக்கப்பட்டது')) }
  function waUrl(r, o) {
    let ph = String(r.phone || '').replace(/[^0-9]/g, '')
    if (ph.startsWith('0')) ph = '94' + ph.slice(1)
    const lines = [`🛵 ${L('New delivery', 'අලුත් delivery එකක්', 'புதிய டெலிவரி')}${o ? ' ' + o.order_number : ''}`]
    if (o) {
      lines.push(`👤 ${o.customer_name || ''} · 📞 ${o.customer_phone || ''}`)
      if (o.delivery_address) lines.push(`📍 ${o.delivery_address}`)
      lines.push(`🗺 ${o.customer_lat != null && o.customer_lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${o.customer_lat},${o.customer_lng}` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(o.delivery_address || '')}`}`)
      lines.push(`${payLabel[o.payment_pref] || ''} ${['cash', 'card_on_delivery'].includes(o.payment_pref) ? '— ' + L('COLLECT', 'අරගන්න', 'வாங்கவும்') + ' ' + money(o.total) : '— ' + L('already paid', 'ගෙවලා තියෙනවා', 'செலுத்தப்பட்டது')}`)
    }
    lines.push(`${link(r)}${r.pin ? `  PIN: ${r.pin}` : ''}`)
    const msg = lines.join('\n')
    return `https://wa.me/${ph}?text=${encodeURIComponent(msg)}`
  }
  const mapUrl = o => o.customer_lat != null && o.customer_lng != null
    ? `https://www.google.com/maps/search/?api=1&query=${o.customer_lat},${o.customer_lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.delivery_address || '')}`
  const payLabel = { cash: '💵 Cash', card_on_delivery: '💳 Card at door', bank_transfer: '🏦 Bank transfer', qr_pay: '📲 QR pay' }
  const statusChip = o => {
    if (o.status === 'cancelled') return ['❌ ' + L('Cancelled', 'අවලංගුයි', 'ரத்து'), 'bad']
    if (o.delivered_at) return ['✅ ' + L('Delivered', 'Delivered', 'டெலிவரி முடிந்தது'), 'ok']
    if (o.type !== 'delivery' && ['served', 'billed', 'completed', 'paid'].includes(o.status)) return ['✅ ' + L('Handed over', 'භාර දුන්නා', 'ஒப்படைக்கப்பட்டது'), 'ok']
    const items = o.order_items || []
    if (items.length && items.every(i => !i.accepted_at && i.status !== 'cancelled')) return ['⏳ ' + L('Waiting for accept', 'Accept බලාපොරොත්තුවෙන්', 'ஏற்கக் காத்திருக்கிறது'), 'warn']
    if (o.delivery_status === 'arrived') return ['📍 ' + L('At the door', 'දොර ගාව', 'வாசலில்'), 'go']
    if (o.delivery_status === 'picked') return ['🛵 ' + L('On the way', 'යනවා', 'வழியில்'), 'go']
    if (o.delivery_status === 'assigned') return ['📦 ' + L('Rider assigned', 'Rider assign කළා', 'ரைடர் ஒதுக்கப்பட்டது'), 'go']
    return ['👨‍🍳 ' + ({ ready: L('Ready', 'සූදානම්', 'தயார்'), preparing: L('Preparing', 'හදනවා', 'தயாராகிறது') }[o.status] || L('Accepted', 'Accept කළා', 'ஏற்கப்பட்டது')), 'go']
  }

  return (
    <div className="oa-wrap">
      {needSql && <div className="oa-warn">⚠ {L('Run SQL patch 18 (RUN_ME_ALL_PATCHES.sql) in Supabase to use riders and reviews.', 'Riders සහ reviews වලට Supabase එකේ SQL patch 18 (RUN_ME_ALL_PATCHES.sql) run කරන්න.', 'ரைடர்கள் மற்றும் மதிப்புரைகளுக்கு Supabase-இல் SQL patch 18 இயக்கவும்.')}</div>}

      <div className="oa-bar">
        <div className="oa-tabs">
          <button className={tab === 'active' ? 'on' : ''} onClick={() => setTab('active')}>{L('Active', 'Active', 'செயலில்')}</button>
          <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>{L('Done', 'අවසන්', 'முடிந்தவை')}</button>
          <button className={tab === 'cash' ? 'on' : ''} onClick={() => setTab('cash')}>💰 {L('Rider cash', 'Rider cash', 'ரைடர் பணம்')}{outstandingTotal > 0 ? ` (${money(outstandingTotal)})` : ''}</button>
        </div>
        <button className="btn" onClick={() => setShowRiders(v => !v)}><UserPlus size={16} /> {L('Delivery riders', 'Delivery riders', 'டெலிவரி ரைடர்கள்')} ({activeRiders.length})</button>
      </div>

      {showRiders && (
        <div className="oa-card">
          <div className="oa-row">
            <input className="mn-input" placeholder={L('Rider name', 'Rider ගේ නම', 'ரைடர் பெயர்')} value={rf.name} onChange={e => setRf(f => ({ ...f, name: e.target.value }))} />
            <input className="mn-input" placeholder={L('Phone (WhatsApp)', 'දුරකථනය (WhatsApp)', 'தொலைபேசி (WhatsApp)')} inputMode="tel" value={rf.phone} onChange={e => setRf(f => ({ ...f, phone: e.target.value }))} />
            <button className="btn btn-primary" disabled={busy} onClick={addRider}>{L('Add', 'එක් කරන්න', 'சேர்')}</button>
          </div>
          {!riders.length && <div className="oa-muted">{L('Add each delivery boy once. He gets his own link — no login needed.', 'හැම delivery boy කෙනෙක්ම එක පාරක් add කරන්න. එයාට වෙනම link එකක් ලැබෙනවා — login ඕන නැහැ.', 'ஒவ்வொரு ரைடரையும் ஒருமுறை சேர்க்கவும். தனி இணைப்பு கிடைக்கும் — login தேவையில்லை.')}</div>}
          {riders.map(r => (
            <div key={r.id} className={`oa-rider ${r.active ? '' : 'off'}`}>
              <div><b>🛵 {r.name}</b>{r.phone && <small> · {r.phone}</small>}{r.pin && <small> · PIN <b>{r.pin}</b></small>}{r.push_sub && <small> · 🔔</small>}</div>
              <div className="oa-btns">
                <button className="btn btn-ghost" onClick={() => copy(link(r))}><Copy size={14} /> {L('Link', 'Link', 'இணைப்பு')}</button>
                {r.phone && <a className="btn btn-ghost" href={waUrl(r)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
                <button className="btn btn-ghost" onClick={() => newPin(r)}>{L('New PIN', 'අලුත් PIN', 'புதிய PIN')}</button>
                <button className="btn btn-ghost" onClick={() => newLink(r)}>{L('New link', 'අලුත් link', 'புதிய இணைப்பு')}</button>
                <button className="btn btn-ghost" onClick={() => toggleRider(r)}>{r.active ? L('Disable', 'Disable', 'முடக்கு') : L('Enable', 'Enable', 'இயக்கு')}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'cash' && (
        <>
          <div className="oa-muted">{L('Money the riders collected from customers. Mark it received when the rider hands it over — whatever is still outstanding is the rider’s to bring.', 'Rider ලා customer ගෙන් අරගත් සල්ලි. Rider ඒක භාර දුන්නම "ලැබුණා" කරන්න — ඉතුරු ඒවා rider ගෙන් ගන්න තියෙන ඒවා.', 'ரைடர்கள் வாடிக்கையாளர்களிடம் வாங்கிய பணம். ரைடர் ஒப்படைத்ததும் "பெறப்பட்டது" என குறிக்கவும்.')}</div>
          {!Object.keys(cashByRider).length && <div className="oa-empty">{L('No rider cash yet', 'Rider cash තාම නැහැ', 'ரைடர் பணம் இன்னும் இல்லை')}</div>}
          {Object.entries(cashByRider).map(([rid, g]) => {
            const r = riderOf(rid)
            const total = g.out.reduce((s, c) => s + Number(c.collected_amount || 0), 0)
            return (
              <div key={rid} className="oa-card">
                <div className="oa-top"><b>🛵 {r?.name || L('Unassigned', 'Assign නැහැ', 'ஒதுக்கப்படவில்லை')}</b>
                  <span className={`oa-chip ${total > 0 ? 'warn' : 'ok'}`}>{total > 0 ? `${L('Outstanding', 'ගන්න තියෙන්නේ', 'நிலுவை')} ${money(total)}` : '✔ ' + L('All received', 'සේරම ලැබුණා', 'அனைத்தும் பெறப்பட்டது')}</span>
                  {g.recvToday > 0 && <small>{L('Received today', 'අද ලැබුණා', 'இன்று பெறப்பட்டது')}: {money(g.recvToday)}</small>}
                </div>
                {g.out.map(c => {
                  const old = new Date(c.delivered_at) < todayStart
                  return <div key={c.id} className="oa-money"><span>{c.order_number} · {c.customer_name} <small style={{ color: old ? '#ef4444' : 'var(--t2)' }}>{new Date(c.delivered_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{old ? ' ⚠ ' + L('older day', 'පරණ දවසක', 'பழைய நாள்') : ''}</small></span><b>{money(c.collected_amount)}</b></div>
                })}
                {total > 0 && <button className="btn btn-primary" onClick={() => receiveCash(rid, g.out.map(c => c.id), total)}>✓ {L('Received', 'ලැබුණා', 'பெறப்பட்டது')} {money(total)}</button>}
              </div>
            )
          })}
        </>
      )}
      {tab !== 'cash' && !list.length && <div className="oa-empty">{tab === 'active' ? L('No active online orders', 'Active online ඇණවුම් නැහැ', 'செயலில் ஆன்லைன் ஆர்டர்கள் இல்லை') : L('Nothing here yet', 'තවම නැහැ', 'இன்னும் இல்லை')}</div>}
      {tab !== 'cash' && list.map(o => {
        const [chip, cls] = statusChip(o)
        const r = riderOf(o.rider_id)
        const delivery = o.type === 'delivery'
        return (
          <div key={o.id} className="oa-card">
            <div className="oa-top">
              <b>{delivery ? '🛵' : '🏪'} {o.order_number}</b>
              <span className={`oa-chip ${cls}`}>{chip}</span>
              <small>{new Date(o.created_at).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</small>
            </div>
            <div>👤 {o.customer_name} · <a href={`tel:${o.customer_phone}`}><Phone size={13} /> {o.customer_phone}</a></div>
            {delivery && o.delivery_address && <div>📍 {o.delivery_address} · <a href={mapUrl(o)} target="_blank" rel="noreferrer"><Navigation size={13} /> Google Maps</a>{o.customer_lat == null && <small style={{ color: '#f59e0b' }}> ⚠ {L('no GPS pin — address only', 'GPS pin එකක් නැහැ — ලිපිනය විතරයි', 'GPS இல்லை — முகவரி மட்டும்')}</small>}</div>}
            <div className="oa-items">{(o.order_items || []).filter(i => i.status !== 'cancelled').map((i, k) => <span key={k}>{i.quantity}× {i.name}</span>)}</div>
            <div className="oa-money"><span>{payLabel[o.payment_pref] || o.payment_pref}{o.pay_ref ? ` · Ref ${o.pay_ref}` : ''}</span><b>{money(o.total)}{Number(o.delivery_fee) > 0 ? ` (${L('incl. delivery', 'delivery ඇතුළුව', 'டெலிவரி உட்பட')} ${money(o.delivery_fee)})` : ''}</b></div>

            {delivery && !o.delivered_at && o.status !== 'cancelled' && (
              <div className="oa-assign">
                <select className="mn-input" value={o.rider_id || ''} onChange={e => assign(o, e.target.value)}>
                  <option value="">{L('— Assign a rider —', '— Rider කෙනෙක් assign කරන්න —', '— ரைடரை ஒதுக்கவும் —')}</option>
                  {activeRiders.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                {r && r.phone && <a className="btn btn-primary" href={waUrl(r, o)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> {L('Send to rider', 'Rider ට යවන්න', 'ரைடருக்கு அனுப்பு')}</a>}
              </div>
            )}
            {delivery && o.delivered_at && (
              <div className="oa-done">✅ {r?.name || ''} · {new Date(o.delivered_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {o.cash_collected ? `💰 ${L('collected', 'ලැබුණා', 'பெறப்பட்டது')} ${money(o.collected_amount)}` : L('nothing to collect', 'අරගන්න දෙයක් නැහැ', 'வாங்க எதுவும் இல்லை')}</div>
            )}
            {o.review_stars && (
              <div className="oa-review">{[1, 2, 3, 4, 5].map(n => <Star key={n} size={16} fill={n <= o.review_stars ? '#f59e0b' : 'none'} color="#f59e0b" />)}{o.review_comment && <span> “{o.review_comment}”</span>}</div>
            )}
          </div>
        )
      })}
    </div>
  )
}
